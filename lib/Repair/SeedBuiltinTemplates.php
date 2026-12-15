<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Repair;

use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\IRepairStep;

/**
 * TW-03 builtin catalog: seeds the global task/checklist presets (org_id
 * NULL) the spec ships — idempotent by title, never overwrites staff
 * edits (a seeded row that was touched is left alone, the preset simply
 * exists once).
 */
class SeedBuiltinTemplates implements IRepairStep
{
	private const PRESETS = [
		[
			'title' => 'Lohnabrechnung monatlich',
			'kind' => 'task',
			'fields' => ['priority' => 'high', 'portalVisibility' => 'status', 'dueOffsetDays' => 5],
			'checklist' => [['text' => 'Lohndaten prüfen'], ['text' => 'Belege abgleichen'], ['text' => 'Abrechnung erstellen'], ['text' => 'Versand an Mandant']],
		],
		[
			'title' => 'Jahresabschluss-Vorbereitung',
			'kind' => 'task',
			'fields' => ['priority' => 'normal', 'portalVisibility' => 'status', 'dueOffsetDays' => 14],
			'checklist' => [['text' => 'Unterlagen vollständig'], ['text' => 'Rückfragen klären'], ['text' => 'Entwurf erstellen'], ['text' => 'Abstimmung mit Mandant'], ['text' => 'Abschluss fertigstellen']],
		],
		[
			'title' => 'Mandanten-Onboarding',
			'kind' => 'checklist',
			'fields' => ['priority' => 'normal'],
			'checklist' => [['text' => 'Vollmacht erhalten'], ['text' => 'Stammdaten erfassen'], ['text' => 'Portalzugang einrichten']],
		],
	];

	public function __construct(private readonly IDBConnection $db)
	{
	}

	public function getName(): string
	{
		return 'kanzleicheck: seed builtin task templates (TW-03)';
	}

	public function run(IOutput $output): void
	{
		$sel = $this->db->getQueryBuilder();
		$sel->select('title')->from('kzc_ttpl')->where($sel->expr()->isNull('org_id'));
		$existing = array_map('strtolower', $sel->executeQuery()->fetchAll(\PDO::FETCH_COLUMN) ?: []);
		$now = new \DateTime();
		$added = 0;
		foreach (self::PRESETS as $p) {
			if (in_array(strtolower($p['title']), $existing, true)) {
				continue;
			}
			$qb = $this->db->getQueryBuilder();
			$qb->insert('kzc_ttpl')->values([
				'org_id' => $qb->createNamedParameter(null),
				'kind' => $qb->createNamedParameter($p['kind']),
				'title' => $qb->createNamedParameter($p['title']),
				'fields' => $qb->createNamedParameter(json_encode($p['fields'])),
				'checklist' => $qb->createNamedParameter(json_encode($p['checklist'])),
				'builtin' => $qb->createNamedParameter(true, \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_BOOL),
				'enabled' => $qb->createNamedParameter(true, \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_BOOL),
				'revision' => $qb->createNamedParameter(1),
				'created_at' => $qb->createNamedParameter($now, 'datetime'),
			]);
			$qb->executeStatement();
			$added++;
		}
		$output->info('kanzleicheck: seeded ' . $added . ' builtin task template(s)');
	}
}
