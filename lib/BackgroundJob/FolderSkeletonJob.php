<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\BackgroundJob;

use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Service\AuditService;
use OCA\KanzleiCheck\Service\DocsFolderRules;
use OCA\KanzleiCheck\Service\DocumentService;
use OCA\KanzleiCheck\Service\SettingsService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;
use Psr\Log\LoggerInterface;

/**
 * FM-08 daily skeleton rollover: catches {year}/{year-1} drift by
 * re-running skeletonEnsure(apply) over the scoped org set. Same engine
 * as manual apply — idempotent, so a no-change day writes nothing.
 *
 * Stamp discipline: docs_skeleton_last_run is written only after a run
 * that actually executed (toggle on + non-empty template) — never when
 * the feature is off, so diagnostics can't show a stale heartbeat.
 */
class FolderSkeletonJob extends TimedJob
{
	public function __construct(
		ITimeFactory $time,
		private readonly OrgMapper $orgs,
		private readonly DocumentService $docs,
		private readonly SettingsService $settings,
		private readonly AuditService $audit,
		private readonly LoggerInterface $logger,
	) {
		parent::__construct($time);
		$this->setInterval(86400);
	}

	protected function run($argument): void
	{
		if (!$this->settings->getBool('docs_skeleton_rollover')) {
			return;
		}
		if (DocsFolderRules::normalizeLines($this->settings->getList('docs_folder_template')) === []) {
			return; // empty template → no-op, no stamp (NN-FT03)
		}
		$scope = $this->settings->get('docs_skeleton_scope') === 'active' ? 'active' : 'bound';
		$totals = ['created' => 0, 'skipped' => 0, 'failed' => 0, 'flagged' => 0, 'flagSkipped' => 0, 'orgs' => 0];
		foreach ($this->orgs->findAllOrdered() as $org) {
			$bound = $org->getFolderId() !== null && (int)$org->getFolderId() > 0;
			if ($scope === 'bound' && !$bound) {
				continue;
			}
			if ($scope === 'active' && (!$bound || $org->getState() !== 'active')) {
				continue;
			}
			$totals['orgs']++;
			try {
				$r = $this->docs->skeletonEnsure((int)$org->getId(), 'apply');
				foreach (['created', 'skipped', 'failed', 'flagged', 'flagSkipped'] as $k) {
					$totals[$k] += $r[$k];
				}
			} catch (\Throwable $e) {
				$totals['failed']++;
				$this->logger->warning('kanzleicheck skeleton rollover failed', ['org' => (int)$org->getId(), 'e' => $e->getMessage()]);
			}
		}
		$this->settings->set('docs_skeleton_last_run', (string)time());
		if ($totals['created'] > 0 || $totals['failed'] > 0 || $totals['flagged'] > 0) {
			$this->audit->log('system:docs-template', 'docs.template_auto', 'settings', 0, $totals);
		}
	}
}
