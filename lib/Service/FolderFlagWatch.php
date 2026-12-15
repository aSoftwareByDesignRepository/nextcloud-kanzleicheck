<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

use OCA\KanzleiCheck\Db\OrgWfoldMapper;
use OCA\KanzleiCheck\Db\SyncWshare;
use OCA\KanzleiCheck\Db\TaskLinkMapper;
use OCA\KanzleiCheck\Db\TaskMapper;
use OCP\Files\Node;
use Psr\Log\LoggerInterface;

/**
 * FM-09 continuous eligibility: a folder moved out of its org folder,
 * moved into the managed inbox subtree, or deleted loses its flag —
 * flag row + managed subshares pruned, system-audited (spec §3.4).
 * TW-06 reuse: the same sweep prunes task↔doc links whose node left
 * the task's org folder (one sweep, two consumers).
 * Triggered by NodeRenamed/NodeDeleted events under the docs root;
 * revalidation is id-based (paths are never enforcement) and bounded
 * by the per-org flag cap.
 */
class FolderFlagWatch
{
	public function __construct(
		private readonly OrgWfoldMapper $flags,
		private readonly FolderWriteFlagService $flagService,
		private readonly DocumentService $docs,
		private readonly LoggerInterface $logger,
		private readonly ?TaskLinkMapper $tlinks = null,
		private readonly ?TaskMapper $tasks = null,
		private readonly ?AuditService $audit = null,
	) {
	}

	public function handle(Node $node): void
	{
		$root = $this->docs->rootFolder();
		if ($root === null || !$this->docs->inside($root, $node)) {
			return;
		}
		foreach ($this->flags->findAll() as $flag) {
			try {
				if (!$this->flagService->flagStillValid($flag)) {
					// FM-C2: the REAL deleter — a no-op here would leave
					// live rw subshares (and their tracking rows) behind
					// after pruning, i.e. fail-open confinement.
					$this->flagService->pruneFlag($flag, fn (SyncWshare $ws) => $this->flagService->deleteManagedShare($ws));
				}
			} catch (\Throwable $e) {
				$this->logger->warning('kanzleicheck flag revalidation failed', ['flag' => (int)$flag->getId(), 'e' => $e->getMessage()]);
			}
		}
		$this->sweepTaskLinks();
	}

	/** TW-06: prune links whose node left the task's org folder or vanished. */
	private function sweepTaskLinks(): void
	{
		if ($this->tlinks === null || $this->tasks === null) {
			return;
		}
		try {
			foreach ($this->tlinks->findAllLinks() as $link) {
				try {
					$task = $this->tasks->find((int)$link->getTaskId());
					$keep = false;
					if ($task !== null) {
						$orgFolder = $this->docs->boundOrgFolder((int)$task->getOrgId());
						$node = $this->docs->findNodeById((int)$link->getNodeId());
						$keep = $orgFolder !== null && $node !== null && $this->docs->insideOrEqual($orgFolder, $node);
					}
					if (!$keep) {
						$this->tlinks->delete($link);
						$this->audit?->log('system', 'tlink.remove', 'task', (int)$link->getTaskId(), ['nodeId' => (int)$link->getNodeId(), 'pruned' => true]);
					}
				} catch (\Throwable $e) {
					$this->logger->warning('kanzleicheck tlink revalidation failed', ['link' => (int)$link->getId(), 'e' => $e->getMessage()]);
				}
			}
		} catch (\Throwable $e) {
			$this->logger->warning('kanzleicheck tlink sweep failed', ['e' => $e->getMessage()]);
		}
	}
}
