<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Db\UploadMapper;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\Files\NotFoundException as NcNotFoundException;

/**
 * Files adapter (§9.6, AF-20 + folder-tree spec FM-01…FM-10).
 *
 * Documents live under an admin-chosen root folder (a Groupfolder or a
 * folder owned by a staff user — never an app-created account). Every
 * resolve is confined by node identity: the returned node MUST sit inside
 * the bound org folder — no `..`, no share resolution, no escape even if
 * the root owner has wider permissions (NN-P11, NN-FT01).
 *
 * Binding is by file id, never by path: kzc_org.folder_id pins the org
 * folder; the published/inbox folders resolve by configured name with
 * legacy-name grace (FM-01) — defaults keep the byte-identical legacy
 * layout (Eingang + Dokumente).
 */
class DocumentService
{
	/** Legacy fallback names — configured values win, these catch upgrades. */
	public const DIR_INBOX = 'Eingang';
	public const DIR_DOCS = 'Dokumente';

	public function __construct(
		private readonly IRootFolder $rootFolder,
		private readonly SettingsService $settings,
		private readonly ?OrgMapper $orgs = null,
		private readonly ?UploadMapper $uploads = null,
	) {
	}

	public function rootFolder(): ?Folder
	{
		$id = (int)$this->settings->get('docs_root_id');
		if ($id <= 0) {
			return null;
		}
		$nodes = $this->rootFolder->getById($id);
		$node = $nodes[0] ?? null;
		return $node instanceof Folder ? $node : null;
	}

	public function hasRoot(): bool
	{
		return $this->rootFolder() !== null;
	}

	/** Health: root exists and is writable — else clients get NO_DOCS_ROOT. */
	public function rootHealthy(): bool
	{
		$root = $this->rootFolder();
		return $root !== null && $root->isCreatable();
	}

	/** Org folder (<root>/<org-slug>-<id>/), created on demand, rebound by id. */
	public function orgFolder(int $orgId, string $orgName, ?int $storedFolderId, ?string $storedPath): ?Folder
	{
		$root = $this->rootFolder();
		if ($root === null) {
			return null;
		}
		if ($storedFolderId !== null && $storedFolderId > 0) {
			$nodes = $root->getById($storedFolderId);
			$node = $nodes[0] ?? null;
			if ($node instanceof Folder && $this->inside($root, $node)) {
				return $node;
			}
		}
		// rebind by stored relative path once (moved/renamed org folder)
		if ($storedPath !== null && $storedPath !== '') {
			try {
				$node = $root->get($storedPath);
				if ($node instanceof Folder) {
					return $node;
				}
			} catch (NcNotFoundException) {
			}
		}
		$slug = $this->slug($orgName) . '-' . $orgId;
		try {
			$f = $root->get($slug);
			if ($f instanceof Folder) {
				return $f;
			}
		} catch (NcNotFoundException) {
		}
		try {
			return $root->newFolder($slug);
		} catch (\Throwable $e) {
			// concurrent first-time creation: another process won the race
			try {
				$f = $root->get($slug);
				if ($f instanceof Folder) {
					return $f;
				}
			} catch (NcNotFoundException) {
			}
			throw $e;
		}
	}

	/**
	 * Bound org folder for a READ path — never creates. Resolution order:
	 * stored folder id → stored relative path → the slug-name convention a
	 * pre-binding folder would carry → any root child named *-<orgId>
	 * (pre-slice confinement accepted exactly this suffix).
	 */
	public function boundOrgFolder(int $orgId): ?Folder
	{
		$root = $this->rootFolder();
		if ($root === null || $this->orgs === null) {
			return null;
		}
		$org = $this->orgs->find($orgId);
		if ($org === null) {
			return null;
		}
		$fid = $org->getFolderId();
		if ($fid !== null && (int)$fid > 0) {
			foreach ($root->getById((int)$fid) as $node) {
				if ($node instanceof Folder && $this->inside($root, $node)) {
					return $node;
				}
			}
		}
		$storedPath = $org->getFolderPath();
		if ($storedPath !== null && $storedPath !== '') {
			try {
				$node = $root->get($storedPath);
				if ($node instanceof Folder) {
					return $node;
				}
			} catch (NcNotFoundException) {
			}
		}
		$suffix = '-' . $orgId;
		$slug = $this->slug((string)$org->getName()) . $suffix;
		try {
			$node = $root->get($slug);
			if ($node instanceof Folder) {
				return $node;
			}
		} catch (NcNotFoundException) {
		}
		foreach ($root->getDirectoryListing() as $node) {
			if ($node instanceof Folder && str_ends_with($node->getName(), $suffix)) {
				return $node;
			}
		}
		return null;
	}

	public function subFolder(Folder $orgFolder, string $name): ?Folder
	{
		try {
			$n = $orgFolder->get($name);
			return $n instanceof Folder ? $n : null;
		} catch (NcNotFoundException) {
			return null;
		}
	}

	public function ensureSubFolder(Folder $orgFolder, string $name): Folder
	{
		$f = $this->subFolder($orgFolder, $name);
		if ($f !== null) {
			return $f;
		}
		try {
			return $orgFolder->newFolder($name);
		} catch (\Throwable $e) {
			$f = $this->subFolder($orgFolder, $name);
			if ($f !== null) {
				return $f;
			}
			throw $e;
		}
	}

	// ── FM-01: configurable folder contract ─────────────────────────

	/**
	 * Published path segments below the org folder. Absent setting → the
	 * legacy 'Dokumente'; stored '' → [] = the org folder itself.
	 * @return list<string>
	 */
	public function publishedSegments(): array
	{
		$cfg = $this->settings->getNullable('docs_published_folder');
		$cfg = $cfg ?? self::DIR_DOCS;
		if (trim($cfg) === '') {
			return [];
		}
		return DocsFolderRules::segments($cfg) ?? [];
	}

	/** Configured inbox folder name (always exactly one segment). */
	public function inboxName(): string
	{
		$cfg = $this->settings->getNullable('docs_inbox_folder');
		$cfg = $cfg !== null ? trim($cfg) : null;
		return ($cfg === null || $cfg === '') ? self::DIR_INBOX : $cfg;
	}

	/**
	 * Published folder: configured name first, legacy 'Dokumente' second,
	 * create only when asked. Listing/download never create; upload,
	 * publish and template paths may (FM-01).
	 */
	public function publishedFolder(Folder $orgFolder, bool $create = false): ?Folder
	{
		$segments = $this->publishedSegments();
		if ($segments === []) {
			return $orgFolder;
		}
		$node = $this->resolvePath($orgFolder, $segments);
		if ($node instanceof Folder) {
			return $node;
		}
		if (mb_strtolower(implode('/', $segments)) !== mb_strtolower(self::DIR_DOCS)) {
			$legacy = $this->subFolder($orgFolder, self::DIR_DOCS);
			if ($legacy !== null) {
				return $legacy;
			}
		}
		return $create ? $this->ensurePath($orgFolder, $segments) : null;
	}

	/** TW-08: per-org chat-attachment area — hidden dot folder, never inside
	 * the managed inbox and never inside the published root (spec §5 TW-08). */
	public function chatFolder(Folder $orgFolder, bool $create = false): ?Folder
	{
		return $create ? $this->ensureSubFolder($orgFolder, '.kzc-chat') : $this->subFolder($orgFolder, '.kzc-chat');
	}

	/** Inbox folder — mirror image of publishedFolder, fallback 'Eingang'. */
	public function inboxFolder(Folder $orgFolder, bool $create = false): ?Folder
	{
		$name = $this->inboxName();
		$node = $this->subFolder($orgFolder, $name);
		if ($node !== null) {
			return $node;
		}
		if (mb_strtolower($name) !== mb_strtolower(self::DIR_INBOX)) {
			$legacy = $this->subFolder($orgFolder, self::DIR_INBOX);
			if ($legacy !== null) {
				return $legacy;
			}
		}
		return $create ? $this->ensurePath($orgFolder, [$name]) : null;
	}

	/** Stepwise resolve under $base; null unless the whole path is a Folder. */
	private function resolvePath(Folder $base, array $segments): ?Folder
	{
		$dir = $base;
		foreach ($segments as $seg) {
			$dir = $this->subFolder($dir, $seg);
			if ($dir === null) {
				return null;
			}
		}
		return $dir;
	}

	/** Stepwise get-or-create; a concurrent create race re-gets the winner. */
	private function ensurePath(Folder $base, array $segments): Folder
	{
		$dir = $base;
		foreach ($segments as $seg) {
			$next = $this->subFolder($dir, $seg);
			if ($next === null) {
				try {
					$next = $dir->newFolder($seg);
				} catch (\Throwable $e) {
					$next = $this->subFolder($dir, $seg);
					if ($next === null) {
						throw $e;
					}
				}
			}
			$dir = $next;
		}
		return $dir;
	}

	// ── FM-02: per-level listing (one implementation, three faces) ──

	/**
	 * One level of the published tree: folders natural-sorted first,
	 * files mtime-desc inside. The managed inbox node is excluded by id
	 * whenever it appears (org-root published mode). Never creates, never
	 * errors on a missing published folder — that is the empty state.
	 *
	 * folder.nodeId is server-internal: staff may map flag state onto it,
	 * portal/companion faces must strip it before serialising (NN-FT05).
	 *
	 * @return array{folders:list<array{name:string,path:string,nodeId:int}>,files:list<array{id:int,name:string,size:float,mtime:int,mime:string}>,path:string,target:?Folder}
	 */
	public function listing(Folder $orgFolder, ?string $path): array
	{
		$published = $this->publishedFolder($orgFolder, false);
		if ($published === null) {
			return ['folders' => [], 'files' => [], 'path' => '', 'target' => null];
		}
		$path = $path ?? '';
		// shipped companion binaries send the trailing-slash form — trim
		// exactly one before validation (AC-FM02-4 both directions).
		if (strlen($path) > 1 && str_ends_with($path, '/')) {
			$path = substr($path, 0, -1);
		}
		$target = $published;
		$rel = '';
		if ($path !== '') {
			$segments = DocsFolderRules::listingPath($path);
			if ($segments === null || $segments === []) {
				throw new NotFoundException();
			}
			$node = $this->resolvePath($published, $segments);
			if (!$node instanceof Folder || !$this->inside($published, $node)) {
				throw new NotFoundException();
			}
			$target = $node;
			$rel = implode('/', $segments);
		}
		$inbox = $this->inboxFolder($orgFolder, false);
		$inboxId = $inbox !== null ? (int)$inbox->getId() : null;
		$chat = $this->chatFolder($orgFolder, false);
		$chatId = $chat !== null ? (int)$chat->getId() : null;
		// FM-C1: direct drill-in (?path=Eingang / ?path=.kzc-chat in
		// org-root mode) must not open a hidden subtree — the target
		// itself is checked by node id, not only its listing row.
		if (($inbox !== null && $this->insideOrEqual($inbox, $target))
			|| ($chat !== null && $this->insideOrEqual($chat, $target))) {
			throw new NotFoundException();
		}
		$folders = [];
		$files = [];
		foreach ($target->getDirectoryListing() as $node) {
			if ($node instanceof Folder) {
				// the managed inbox is never client-listable — excluded by
				// resolved node id, not by name (NN-FT01)
				if ($inboxId !== null && (int)$node->getId() === $inboxId) {
					continue;
				}
				if ($chatId !== null && (int)$node->getId() === $chatId) {
					continue; // .kzc-chat is message-scoped only (TW-08)
				}
				$folders[] = ['name' => $node->getName(), 'path' => ($rel === '' ? '' : $rel . '/') . $node->getName(), 'nodeId' => (int)$node->getId()];
			} elseif ($node instanceof File) {
				$files[] = ['id' => (int)$node->getId(), 'name' => $node->getName(), 'size' => $node->getSize(), 'mtime' => $node->getMTime(), 'mime' => $node->getMimeType()];
			}
		}
		usort($folders, static fn (array $a, array $b): int => strnatcasecmp($a['name'], $b['name']));
		usort($files, static fn (array $a, array $b): int => ($b['mtime'] <=> $a['mtime']) ?: strnatcasecmp($a['name'], $b['name']));
		return ['folders' => $folders, 'files' => $files, 'path' => $rel, 'target' => $target];
	}

	/**
	 * TW-08 chat-attachment resolve: authorization is conversation
	 * membership (checked by the caller), confinement is the bound org
	 * folder ONLY — never the published subtree, because chat-only
	 * attachments live in .kzc-chat/ by design. Returns null on any miss
	 * (callers map to the uniform NOT_FOUND).
	 */
	public function nodeForChatAttachment(int $orgId, int $fileId): ?File
	{
		$orgFolder = $this->boundOrgFolder($orgId);
		if ($orgFolder === null || $fileId <= 0) {
			return null;
		}
		// Chat uploads live in .kzc-chat. The global root's getById builds a
		// path for a shared docs root that does not sit under the org folder,
		// so inside() then rejects a file the same user can open. List the
		// one chat directory and match by id. Documents shared from elsewhere
		// in the org still resolve through the org folder, and a node whose
		// path is outside that folder is refused.
		$chat = $this->chatFolder($orgFolder, false);
		if ($chat !== null) {
			foreach ($chat->getDirectoryListing() as $node) {
				if ($node instanceof File && (int)$node->getId() === $fileId) {
					return $node;
				}
			}
		}
		foreach ($orgFolder->getById($fileId) as $node) {
			if ($node instanceof File && $this->insideOrEqual($orgFolder, $node)) {
				return $node;
			}
		}
		return null;
	}

	public function findNodeById(int $fileId): ?Node
	{
		if ($fileId <= 0) {
			return null;
		}
		$nodes = $this->rootFolder->getById($fileId);
		return $nodes[0] ?? null;
	}

	/**
	 * Single-file reachability in the caller's own mount view — approvals
	 * reference files at any depth, so the per-level helper cannot answer
	 * for them (FM-07).
	 */
	public function userReadableFile(int $fileId, string $uid): bool
	{
		try {
			$userFolder = $this->rootFolder->getUserFolder($uid);
			foreach ($userFolder !== null ? $userFolder->getById($fileId) : [] as $n) {
				if ($n instanceof File && ($n->getPermissions() & \OCP\Constants::PERMISSION_READ) !== 0) {
					return true;
				}
			}
			return false;
		} catch (\Throwable) {
			return false;
		}
	}

	/**
	 * Fileids inside $dir that $uid can actually open in Files — resolved in
	 * the user's own mount view (share mounts + PERMISSION_READ), never the
	 * unscoped root view that serves the list itself. Any failure degrades to
	 * [] so the UI links nothing it cannot prove reachable.
	 * @return array<int, true>
	 */
	public function userReadableFileIds(Folder $dir, string $uid): array
	{
		try {
			$userFolder = $this->rootFolder->getUserFolder($uid);
			$userDir = null;
			foreach ($userFolder !== null ? $userFolder->getById($dir->getId()) : [] as $n) {
				if ($n instanceof Folder) {
					$userDir = $n;
					break;
				}
			}
			if ($userDir === null) {
				return [];
			}
			$ids = [];
			foreach ($userDir->getDirectoryListing() as $node) {
				if ($node instanceof File && ($node->getPermissions() & \OCP\Constants::PERMISSION_READ) !== 0) {
					$ids[(int)$node->getId()] = true;
				}
			}
			return $ids;
		} catch (\Throwable) {
			return [];
		}
	}

	/**
	 * Per-level variant of userReadableFileIds (FM-02 staff face): resolve
	 * the published folder in the caller's mount view, then get(path)
	 * stepwise — any failure marks the level's files inaccessible.
	 * @return array<int, true>
	 */
	public function userReadableFileIdsAt(Folder $published, string $relPath, string $uid): array
	{
		try {
			$userFolder = $this->rootFolder->getUserFolder($uid);
			$userDir = null;
			foreach ($userFolder !== null ? $userFolder->getById($published->getId()) : [] as $n) {
				if ($n instanceof Folder) {
					$userDir = $n;
					break;
				}
			}
			if ($userDir === null) {
				return [];
			}
			if ($relPath !== '') {
				$node = $userDir->get($relPath);
				if (!$node instanceof Folder) {
					return [];
				}
				$userDir = $node;
			}
			$ids = [];
			foreach ($userDir->getDirectoryListing() as $node) {
				if ($node instanceof File && ($node->getPermissions() & \OCP\Constants::PERMISSION_READ) !== 0) {
					$ids[(int)$node->getId()] = true;
				}
			}
			return $ids;
		} catch (\Throwable) {
			return [];
		}
	}

	// ── FM-03: node-identity confinement ────────────────────────────

	/**
	 * Client document resolve (downloads, approval creation): the file must
	 * sit inside the bound org folder AND inside the published subtree —
	 * or, when the published root IS the org folder, outside the managed
	 * inbox subtree and outside every unpublished upload-ledger row.
	 * Every miss is the uniform NOT_FOUND (NN-FT01).
	 */
	public function documentNodeForOrg(int $orgId, int $fileId): File
	{
		$node = $this->orgFileInside($orgId, $fileId);
		$orgFolder = $this->boundOrgFolder($orgId);
		if ($orgFolder === null) {
			throw new NotFoundException();
		}
		$published = $this->publishedFolder($orgFolder, false);
		if ($published === null) {
			throw new NotFoundException();
		}
		if ((int)$published->getId() === (int)$orgFolder->getId()) {
			// org-root mode: the inbox subtree stays invisible even when it
			// sits inside the published tree — resolved node, not name.
			$inbox = $this->inboxFolder($orgFolder, false);
			if ($inbox !== null && $this->insideOrEqual($inbox, $node)) {
				throw new NotFoundException();
			}
			$chat = $this->chatFolder($orgFolder, false);
			if ($chat !== null && $this->insideOrEqual($chat, $node)) {
				throw new NotFoundException(); // chat-only area: msg-ACL download only (TW-08)
			}
			if ($this->isUnpublishedUpload($fileId)) {
				throw new NotFoundException();
			}
		} elseif (!$this->inside($published, $node)) {
			throw new NotFoundException();
		}
		return $node;
	}

	/**
	 * Staff resolve: $subdir null = inside the org folder AND inside either
	 * managed subtree (published or inbox); DIR_INBOX = inside the resolved
	 * inbox; DIR_DOCS = inside the resolved published subtree. Foreign-org,
	 * outside-root and missing nodes collapse to the uniform NOT_FOUND.
	 */
	public function orgNodeForOrg(int $orgId, int $fileId, ?string $subdir): File
	{
		if ($subdir !== null && $subdir !== self::DIR_INBOX && $subdir !== self::DIR_DOCS) {
			throw new NotFoundException();
		}
		$node = $this->orgFileInside($orgId, $fileId);
		$orgFolder = $this->boundOrgFolder($orgId);
		if ($orgFolder === null) {
			throw new NotFoundException();
		}
		$inbox = $this->inboxFolder($orgFolder, false);
		$published = $this->publishedFolder($orgFolder, false);
		if ($subdir === self::DIR_INBOX) {
			if ($inbox === null || !$this->insideOrEqual($inbox, $node)) {
				throw new NotFoundException();
			}
			return $node;
		}
		if ($subdir === self::DIR_DOCS) {
			if ($published === null || !$this->inside($published, $node)) {
				throw new NotFoundException();
			}
			return $node;
		}
		$inManaged = ($published !== null && $this->inside($published, $node))
			|| ($inbox !== null && $this->insideOrEqual($inbox, $node));
		if (!$inManaged) {
			throw new NotFoundException();
		}
		return $node;
	}

	/**
	 * File inside the bound org folder, resolved in the root's own mount
	 * view (mount-view paths of different mounts are not comparable — the
	 * docs root can itself be a share mount).
	 */
	private function orgFileInside(int $orgId, int $fileId): File
	{
		$root = $this->rootFolder();
		$orgFolder = $this->boundOrgFolder($orgId);
		if ($root === null || $orgFolder === null) {
			throw new NotFoundException();
		}
		$nodes = $root->getById($fileId);
		$node = $nodes[0] ?? null;
		if (!$node instanceof File || !$this->inside($orgFolder, $node)) {
			throw new NotFoundException();
		}
		return $node;
	}

	/**
	 * Upload-ledger exclusion for org-root published mode (FM-03 fail-open
	 * edge): a queued upload stays invisible even when the managed inbox
	 * was renamed so its subtree no longer resolves by name. Published
	 * ('abgelegt') rows moved out of the inbox legitimately — they pass.
	 */
	private function isUnpublishedUpload(int $fileId): bool
	{
		if ($this->uploads === null) {
			return false;
		}
		foreach ($this->uploads->findByFileId($fileId) as $u) {
			if ($u->getState() !== 'abgelegt') {
				return true;
			}
		}
		return false;
	}

	public function hashFile(File $f): string
	{
		$ctx = hash_init('sha256');
		$stream = $f->fopen('r');
		if ($stream === false) {
			throw new NotFoundException();
		}
		hash_update_stream($ctx, $stream);
		fclose($stream);
		return hash_final($ctx);
	}

	public function inside(Folder $root, Node $node): bool
	{
		$rp = rtrim($root->getPath(), '/') . '/';
		return str_starts_with($node->getPath() . '/', $rp) || rtrim($node->getPath(), '/') === rtrim($root->getPath(), '/');
	}

	/** inside() including the folder itself (subtree membership test). */
	public function insideOrEqual(Folder $subtree, Node $node): bool
	{
		return $this->inside($subtree, $node);
	}

	/** Collision-safe unique name inside a folder (US-P11 AC-3). */
	public function uniqueName(Folder $dir, string $name): string
	{
		if (!$dir->nodeExists($name)) {
			return $name;
		}
		$dot = strrpos($name, '.');
		$base = $dot === false ? $name : substr($name, 0, $dot);
		$ext = $dot === false ? '' : substr($name, $dot);
		for ($i = 2; $i < 1000; $i++) {
			$candidate = $base . ' (' . $i . ')' . $ext;
			if (!$dir->nodeExists($candidate)) {
				return $candidate;
			}
		}
		return $base . '-' . bin2hex(random_bytes(4)) . $ext;
	}

	private function slug(string $name): string
	{
		$s = strtolower(trim($name));
		$s = preg_replace('/[^a-z0-9äöüß]+/i', '-', $s) ?? 'org';
		$s = trim($s, '-');
		return mb_substr($s !== '' ? $s : 'org', 0, 60);
	}

	// ── FM-06/08/10: skeleton engine ────────────────────────────────

	/**
	 * The ONE folder-skeleton engine (FM-06). All four execution paths —
	 * manual apply, rollover job, on-bind, and the identical-shape preview —
	 * funnel through here, so preview and apply can never drift apart.
	 *
	 * Per-line semantics (a "line" is one expanded template path):
	 *  - leaf folder exists            → skipped/alreadyPresent
	 *  - leaf folder newly created     → created (missing parents are
	 *    auto-created with it but counted by their own template line)
	 *  - a file sits on the path, or an NC filesystem exception occurs
	 *    → failed/conflict; template lines below a failed ancestor are
	 *    skipped (never retried deeper)
	 * Siblings always continue — a failed path never aborts the org, and a
	 * failed org never aborts a bulk apply (caller iterates).
	 *
	 * mode 'preview' performs a get-only walk — zero writes, zero audit.
	 * mode 'apply' additionally materializes FM-10 writable paths through
	 * the flag service (same share-union machinery, origin 'template').
	 *
	 * @return array{created:int,skipped:int,failed:int,flagged:int,flagSkipped:int,
	 *               wouldCreate:int,alreadyPresent:int,conflicts:int}
	 */
	public function skeletonEnsure(int $orgId, string $mode): array
	{
		$apply = $mode === 'apply';
		$org = $this->orgs?->find($orgId);
		if ($org === null) {
			throw new NotFoundException();
		}
		$paths = $this->expandedTemplatePaths(null, (string)$org->getKind());
		$counts = ['created' => 0, 'skipped' => 0, 'failed' => 0, 'flagged' => 0,
			'flagSkipped' => 0, 'wouldCreate' => 0, 'alreadyPresent' => 0, 'conflicts' => 0];
		if ($paths === []) {
			return $counts; // empty template → no-op (NN-FT03)
		}
		if ($apply) {
			$orgFolder = $this->orgFolder($orgId, (string)$org->getName(), $org->getFolderId(), $org->getFolderPath());
			if ($orgFolder !== null && (int)$org->getFolderId() !== (int)$orgFolder->getId()) {
				$org->setFolderId((int)$orgFolder->getId());
				$this->orgs?->update($org);
			}
		} else {
			$orgFolder = $this->boundOrgFolder($orgId);
		}
		if ($orgFolder === null) {
			// Unbound org: preview promises the full expansion; apply has
			// nothing to create under and reports the org as failed.
			if ($apply) {
				$counts['failed'] = count($paths);
			} else {
				$counts['wouldCreate'] = count($paths);
			}
			return $counts;
		}
		$published = $this->publishedFolder($orgFolder, $apply);
		if ($published === null) {
			// Named-published unset + no legacy present: apply would create
			// the root → preview promises everything.
			if ($apply) {
				$counts['failed'] = count($paths);
			} else {
				$counts['wouldCreate'] = count($paths);
			}
			return $counts;
		}
		$blocked = []; // joined ancestor paths that failed — subtree lines skip
		foreach ($paths as $segs) {
			$joined = implode('/', $segs);
			$blockedAncestor = false;
			for ($i = 1; $i < count($segs); $i++) {
				if (isset($blocked[implode('/', array_slice($segs, 0, $i))])) {
					$blockedAncestor = true;
					break;
				}
			}
			if ($blockedAncestor) {
				if ($apply) {
					$counts['skipped']++;
				} else {
					$counts['conflicts']++;
				}
				continue;
			}
			$dir = $published;
			$leaf = null;
			$leafCreated = false;
			$failed = false;
			foreach ($segs as $seg) {
				$leafCreated = false;
				try {
					$child = $dir->nodeExists($seg) ? $dir->get($seg) : null;
				} catch (\Throwable) {
					$child = null;
				}
				if ($child === null) {
					if (!$apply) {
						$leaf = null; // missing → would create
						break;
					}
					try {
						$child = $dir->newFolder($seg);
						$leafCreated = true;
					} catch (\Throwable) {
						$failed = true;
						$blocked[$joined] = true;
						break;
					}
				} elseif (!$child instanceof Folder) {
					$failed = true;
					$blocked[$joined] = true;
					break;
				}
				$leaf = $child;
				$dir = $child;
			}
			if ($failed) {
				$apply ? $counts['failed']++ : $counts['conflicts']++;
				continue;
			}
			if ($leaf === null) {
				$counts['wouldCreate']++;
				continue;
			}
			if ($leafCreated) {
				$counts['created']++;
			} else {
				$counts[$apply ? 'skipped' : 'alreadyPresent']++;
			}
		}
		// FM-10: writable paths materialize only inside a real apply.
		if ($apply) {
			$counts = array_replace($counts, $this->materializeWritablePaths($orgId, $published));
		}
		return [
			'created' => (int)($counts['created'] ?? 0), 'skipped' => (int)($counts['skipped'] ?? 0),
			'failed' => (int)($counts['failed'] ?? 0), 'flagged' => (int)($counts['flagged'] ?? 0),
			'flagSkipped' => (int)($counts['flagSkipped'] ?? 0), 'wouldCreate' => (int)($counts['wouldCreate'] ?? 0),
			'alreadyPresent' => (int)($counts['alreadyPresent'] ?? 0), 'conflicts' => (int)($counts['conflicts'] ?? 0),
		];
	}

	/**
	 * Template lines for an org kind: the kind-specific list wins when
	 * non-empty, otherwise the global default (kind editors inherit).
	 * @return list<string>
	 */
	public function templateLinesForKind(?string $kind): array
	{
		if ($kind !== null && $kind !== '') {
			$own = DocsFolderRules::normalizeLines($this->settings->getList('docs_folder_template_' . $kind));
			if ($own !== []) {
				return $own;
			}
		}
		return DocsFolderRules::normalizeLines($this->settings->getList('docs_folder_template'));
	}

	/** Same fallback for writable paths (template-level write flags). */
	public function writableLinesForKind(?string $kind): array
	{
		if ($kind !== null && $kind !== '') {
			$own = DocsFolderRules::normalizeLines($this->settings->getList('docs_writable_paths_' . $kind));
			if ($own !== []) {
				return $own;
			}
		}
		return DocsFolderRules::normalizeLines($this->settings->getList('docs_writable_paths'));
	}

	/** Any template configured anywhere (global or a kind override). */
	public function hasAnyTemplate(): bool
	{
		if ($this->templateLinesForKind(null) !== []) {
			return true;
		}
		foreach (\OCA\KanzleiCheck\Service\OrgService::KINDS as $kind) {
			if (DocsFolderRules::normalizeLines($this->settings->getList('docs_folder_template_' . $kind)) !== []) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Expanded, deduplicated template paths for the current calendar year.
	 * @return list<list<string>>
	 */
	public function expandedTemplatePaths(?int $year = null, ?string $kind = null): array
	{
		$year = $year ?? (int)(new \DateTimeImmutable())->format('Y');
		$out = [];
		$seen = [];
		foreach ($this->templateLinesForKind($kind) as $line) {
			$segs = DocsFolderRules::segments(DocsFolderRules::expandTokens($line, $year));
			if ($segs === null || $segs === []) {
				continue; // invalid template line — never a 500 (NN-FT04)
			}
			$joined = implode('/', $segs);
			if (!isset($seen[$joined])) {
				$seen[$joined] = true;
				$out[] = $segs;
			}
		}
		usort($out, static fn ($a, $b) => count($a) <=> count($b) ?: strcmp(implode('/', $a), implode('/', $b)));
		return $out;
	}

	/**
	 * FM-08 on-bind entry: apply the skeleton when the toggle is on and a
	 * template is configured. Callers wrap in try/catch — a skeleton
	 * failure must never break the folder bind itself.
	 */
	public function applySkeletonOnBind(int $orgId): void
	{
		if (!$this->settings->getBool('docs_skeleton_on_bind')) {
			return;
		}
		if (!$this->hasAnyTemplate()) {
			return;
		}
		$this->skeletonEnsure($orgId, 'apply');
	}

	/** Materialize docs_writable_paths as folder flags (FM-10). */
	private function materializeWritablePaths(int $orgId, Folder $published): array
	{
		$out = ['flagged' => 0, 'flagSkipped' => 0];
		$lines = $this->writableLinesForKind((string)($this->orgs?->find($orgId)?->getKind() ?? ''));
		if ($lines === []) {
			return $out;
		}
		$flags = \OCP\Server::get(FolderWriteFlagService::class);
		$year = (int)(new \DateTimeImmutable())->format('Y');
		foreach ($lines as $line) {
			$segs = DocsFolderRules::segments(DocsFolderRules::expandTokens($line, $year));
			if ($segs === null) {
				continue;
			}
			$node = $published;
			foreach ($segs as $seg) {
				$node = $this->subFolder($node, $seg);
				if ($node === null) {
					break;
				}
			}
			if ($node === null) {
				$out['flagSkipped']++;
				continue;
			}
			$r = $flags->ensureFlagged('system:docs-template', $orgId, $node, 'template');
			if ($r === 'flagged') {
				$out['flagged']++;
			} elseif ($r === 'skipped') {
				$out['flagSkipped']++;
			}
		}
		return $out;
	}
}
