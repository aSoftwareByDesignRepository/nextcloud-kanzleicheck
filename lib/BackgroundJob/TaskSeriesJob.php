<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\BackgroundJob;

use OCA\KanzleiCheck\Service\TaskRuleEngine;
use OCA\KanzleiCheck\Service\TaskSeriesService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;
use OCP\Server;

/** TW-02/TW-04 daily: series materialize (catch-up ≤3) + due_within sweep.
 * Runs hourly — the per-task/day dedupe ledger (kzc_rulefire) and the
 * UNIQUE(series_id,occurrence_date) key make reruns no-ops. */
class TaskSeriesJob extends TimedJob
{
	public function __construct(ITimeFactory $time)
	{
		parent::__construct($time);
		$this->setInterval(3600);
	}

	protected function run($argument): void
	{
		$today = new \DateTimeImmutable('today');
		Server::get(TaskSeriesService::class)->materializeDue($today);
		Server::get(TaskRuleEngine::class)->dueSweep($today);
	}
}
