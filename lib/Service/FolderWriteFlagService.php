<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

use OCA\KanzleiCheck\Db\OrgWfold;
use OCA\KanzleiCheck\Db\OrgWfoldMapper;
use OCA\KanzleiCheck\Db\SyncBindingMapper;
use OCA\KanzleiCheck\Db\SyncWshare;
use OCA\KanzleiCheck\Db\SyncWshareMapper;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Exception\ValidationException;
use OCA\KanzleiCheck\Support\SyncShareRef;
use OCP\Constants;
use OCP\Files\Folder;
use OCP\Files\Node;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;

/**
 * Per-org client-writable folder flags (FM-09) — the ONE write path for
 * kzc_org_wfold rows: staff endpoint and the FM-10 ensure hook both call
 * setWritable()/ensureFlagged here, never a second implementation.
 *
 * Semantics: an ro-bound NC client sees the whole org folder but may only
 * write inside flagged folders — enforced by one managed rw TYPE_USER
 * subshare per flagged node per active ro binding (share-union law). Flags
 * govern write, never visibility. rw bindings make flags inert.
 */
class FolderWriteFlagService
{
	public const MAX_FLAGS_PER_ORG = 50;

	public function __construct(
		private readonly OrgWfoldMapper $flags,
		private readonly SyncWshareMapper $wshares,
		private readonly SyncBindingMapper $bindings,
		private readonly DocumentService $docs,
		private readonly IShareManager $shareManager,
		private readonly AuditService $audit,
		private readonly \OCA\KanzleiCheck\Db\IdentityMapper $identities,
		private readonly \OCP\IDBConnection $connection,
	) {
	}

	/** @return array<int, true> node-id set for staff listing decoration. */
	public function flaggedNodeIds(int $orgId): array
	{
		$out = [];
		foreach ($this->flags->findByOrg($orgId) as $f) {
			$out[(int)$f->getNodeId()] = true;
		}
		return $out;
	}

	/** @return list<OrgWfold> */
	public function flagsForOrg(int $orgId): array
	{
		return $this->flags->findByOrg($orgId);
	}

	/**
	 * Flag/unflag a folder node. Caller already passed the staff org door.
	 * Idempotent: re-setting the same value is a no-op.
	 */
	public function setWritable(string $actor, int $orgId, int $nodeId, bool $writable, string $origin = 'manual'): bool
	{
		$orgFolder = $this->docs->boundOrgFolder($orgId);
		if ($orgFolder === null) {
			throw new NotFoundException();
		}
		$existing = $this->flags->findByOrgAndNode($orgId, $nodeId);
		if (!$writable) {
			if ($existing !== null) {
				$this->deleteFlag($existing);
				$this->audit->log($actor, 'docs.folder_write', 'org', $orgId, ['node' => $nodeId, 'on' => false]);
			}
			return true;
		}
		if ($existing !== null) {
			return true; // idempotent no-op
		}
		$node = $this->resolveFlaggableNode($orgFolder, $nodeId, $orgId);
		$this->assertNotCovered($orgId, $orgFolder, $node);
		if ($this->flags->countByOrg($orgId) >= self::MAX_FLAGS_PER_ORG) {
			throw new ValidationException('VALIDATION_FAILED', ['nodeId' => 'too_many']);
		}
		$flag = new OrgWfold();
		$flag->setOrgId($orgId);
		$flag->setNodeId($nodeId);
		$flag->setPath($this->relPathHint($orgFolder, $node));
		$flag->setOrigin($origin);
		$flag->setCreatedBy($actor);
		$flag->setCreatedAt(new \DateTimeImmutable());
		try {
			$this->flags->insert($flag);
		} catch (\OCP\DB\Exception $e) {
			if ($e->getReason() !== \OCP\DB\Exception::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
				throw $e;
			}
			return true; // concurrent set — winner row exists
		}
		$this->audit->log($actor, 'docs.folder_write', 'org', $orgId, ['node' => $nodeId, 'on' => true, 'origin' => $origin]);
		$this->provisionForRoBindings($orgId, $node, $actor);
		return true;
	}

	/**
	 * A new flag must materialize immediately for every active ro binding
	 * of the org (share-union law) — not on the next verify pass.
	 */
	private function provisionForRoBindings(int $orgId, Folder $node, string $actor): void
	{
		foreach ($this->bindings->findByOrg($orgId) as $b) {
			if ($b->isTerminal() || $b->getPerms() !== \OCA\KanzleiCheck\Db\SyncBinding::PERMS_RO) {
				continue;
			}
			$uid = $this->identities->find((int)$b->getIdentityId())?->getNcUid();
			if ($uid === null || $uid === '') {
				continue;
			}
			$this->provisionSubshare($actor, (int)$b->getId(), $uid, $node);
		}
	}

	/**
	 * FM-10 path-match entry: ensure a flag exists for a live folder
	 * resolved under the org's published root. Skips (never errors) nodes
	 * inside the managed inbox subtree — FM-09's rule holds regardless of
	 * who declared the path. Returns 'flagged'|'exists'|'skipped'.
	 */
	public function ensureFlagged(string $actor, int $orgId, Folder $node, string $origin = 'template'): string
	{
		$orgFolder = $this->docs->boundOrgFolder($orgId);
		if ($orgFolder === null) {
			return 'skipped';
		}
		$inbox = $this->docs->inboxFolder($orgFolder, false);
		if ($inbox !== null && $this->docs->inside($inbox, $node)) {
			return 'skipped';
		}
		if ($this->flags->findByOrgAndNode($orgId, (int)$node->getId()) !== null) {
			return 'exists';
		}
		$this->setWritable($actor, $orgId, (int)$node->getId(), true, $origin);
		return 'flagged';
	}

	/**
	 * Eligibility re-validation (move/binding-integrity rule): a flag whose
	 * node moved out of the org folder, into the inbox subtree, or was
	 * deleted is pruned with its managed subshares — fail closed.
	 * Returns true when the flag is still valid.
	 */
	public function flagStillValid(OrgWfold $flag): bool
	{
		$orgFolder = $this->docs->boundOrgFolder((int)$flag->getOrgId());
		if ($orgFolder === null) {
			return false;
		}
		$node = $this->docs->findNodeById((int)$flag->getNodeId());
		if (!$node instanceof Folder || !$this->docs->inside($orgFolder, $node)) {
			return false;
		}
		if ((int)$node->getId() === (int)$orgFolder->getId()) {
			return false;
		}
		$inbox = $this->docs->inboxFolder($orgFolder, false);
		if ($inbox !== null && $this->docs->inside($inbox, $node)) {
			return false;
		}
		return true;
	}

	/**
	 * Prune an invalid flag: delete its managed subshares (through the
	 * provided callback — SyncBindingService stays the single share
	 * writer) and drop the row, audited as actor 'system'.
	 */
	public function pruneFlag(OrgWfold $flag, callable $subshareDeleter): void
	{
		$this->deleteFlag($flag, $subshareDeleter);
		$this->audit->log('system', 'docs.folder_write', 'org', (int)$flag->getOrgId(), ['node' => (int)$flag->getNodeId(), 'on' => false, 'pruned' => true]);
	}

	/**
	 * Delete the flag row + every managed subshare it produced across all
	 * bindings of the org. Manual shares are never touched.
	 */
	private function deleteFlag(OrgWfold $flag, ?callable $subshareDeleter = null): void
	{
		$nodeId = (int)$flag->getNodeId();
		foreach ($this->wshares->findByNode($nodeId) as $ws) {
			$binding = $this->bindings->find((int)$ws->getBindingId());
			if ($binding === null || (int)$binding->getOrgId() !== (int)$flag->getOrgId()) {
				continue;
			}
			if ($subshareDeleter !== null) {
				$subshareDeleter($ws);
			} else {
				$this->deleteManagedShare($ws);
			}
		}
		$this->flags->delete($flag);
	}

	/** Create a managed rw subshare on a flagged node for one ro binding. */
	public function provisionSubshare(string $actor, int $bindingId, string $ncUid, Folder $node): void
	{
		$existing = $this->wshares->findByBindingAndNode($bindingId, (int)$node->getId());
		if ($existing !== null) {
			try {
				$this->shareManager->getShareById(SyncShareRef::fullId($existing->getShareId()));
				return; // live managed share — idempotent no-op
			} catch (\Throwable) {
				// tracked share died externally — drop the row, re-provision
				$this->wshares->delete($existing);
			}
		}
		$share = $this->shareManager->newShare();
		$share->setNode($node);
		$share->setShareType(IShare::TYPE_USER);
		$share->setSharedWith($ncUid);
		$share->setSharedBy($actor);
		// rw without reshare bit — same mask law as the org share (D-B07)
		$share->setPermissions(Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE | Constants::PERMISSION_CREATE | Constants::PERMISSION_DELETE);
		try {
			$share = $this->shareManager->createShare($share);
		} catch (\Throwable) {
			return; // miss surfaces as broken_perms on next verify; repair heals
		}
		$ws = new SyncWshare();
		$ws->setBindingId($bindingId);
		$ws->setNodeId((int)$node->getId());
		$ws->setShareId($share->getId());
		$ws->setCreatedAt(new \DateTimeImmutable());
		try {
			$this->wshares->insert($ws);
		} catch (\OCP\DB\Exception $e) {
			if ($e->getReason() !== \OCP\DB\Exception::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
				throw $e;
			}
			// concurrent provision — winner row exists; the extra share is
			// union-inert (same node, same mask) and reconcile prunes it.
		}
	}

	/** Delete one managed subshare + its tracking row. */
	public function deleteManagedShare(SyncWshare $ws): void
	{
		try {
			$share = $this->shareManager->getShareById(SyncShareRef::fullId($ws->getShareId()));
			$this->shareManager->deleteShare($share);
		} catch (\Throwable) {
			// Manager cannot resolve it (already gone, provider
			// unavailable, owner deleted) — drop the oc_share row
			// directly so the subshare never dangles. Managed shares
			// never carry the reshare bit, so no child rows exist.
			$shareId = (string)$ws->getShareId();
			if (ctype_digit($shareId)) {
				$qb = $this->connection->getQueryBuilder();
				$qb->delete('share')
					->where($qb->expr()->eq('id', $qb->createNamedParameter((int)$shareId)));
				$qb->executeStatement();
			}
		}
		$this->wshares->delete($ws);
	}

	/** Lookup the managed-subshare row for one binding+node (verify read). */
	public function wshareFor(int $bindingId, int $nodeId): ?SyncWshare
	{
		return $this->wshares->findByBindingAndNode($bindingId, $nodeId);
	}

	/** Delete every managed subshare of one binding (revoke/perms drop). */
	public function dropManagedSharesForBinding(int $bindingId): void
	{
		foreach ($this->wshares->findByBinding($bindingId) as $ws) {
			$this->deleteManagedShare($ws);
		}
	}

	/** Resolve the flagged node with full set-time validation (FM-09). */
	private function resolveFlaggableNode(Folder $orgFolder, int $nodeId, int $orgId): Folder
	{
		$node = $this->docs->findNodeById($nodeId);
		if (!$node instanceof Folder || !$this->docs->inside($orgFolder, $node)) {
			throw new NotFoundException();
		}
		if ((int)$node->getId() === (int)$orgFolder->getId()) {
			throw new ValidationException('VALIDATION_FAILED', ['nodeId' => 'root']);
		}
		$inbox = $this->docs->inboxFolder($orgFolder, false);
		if ($inbox !== null && $this->docs->inside($inbox, $node)) {
			throw new ValidationException('VALIDATION_FAILED', ['nodeId' => 'inbox_subtree']);
		}
		return $node;
	}

	/** A flag is redundant when an ancestor is already flagged — the
	 *  ancestor's rw subshare already covers this node (AC-FM09-10). */
	private function assertNotCovered(int $orgId, Folder $orgFolder, Folder $node): void
	{
		$flagged = $this->flaggedNodeIds($orgId);
		$orgPath = rtrim($orgFolder->getPath(), '/') . '/';
		$rel = str_starts_with($node->getPath(), $orgPath) ? substr($node->getPath(), strlen($orgPath)) : '';
		$segments = $rel === '' ? [] : explode('/', $rel);
		$probe = rtrim($orgFolder->getPath(), '/');
		array_pop($segments); // ancestors only, never the node itself
		foreach ($segments as $seg) {
			$probe .= '/' . $seg;
			foreach ($this->flags->findByOrg($orgId) as $f) {
				$fn = $this->docs->findNodeById((int)$f->getNodeId());
				if ($fn !== null && rtrim($fn->getPath(), '/') === $probe) {
					throw new ValidationException('VALIDATION_FAILED', ['nodeId' => 'covered']);
				}
			}
		}
	}

	/** Published-relative display hint — path is never enforcement. */
	private function relPathHint(Folder $orgFolder, Node $node): string
	{
		$orgPath = rtrim($orgFolder->getPath(), '/') . '/';
		$rel = str_starts_with($node->getPath(), $orgPath) ? substr($node->getPath(), strlen($orgPath)) : $node->getName();
		return mb_substr($rel, 0, 300);
	}
}
