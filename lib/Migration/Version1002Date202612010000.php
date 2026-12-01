<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * Review metadata on intake holds (US-P24 follow-up): staff can only decide
 * accept/discard on evidence — sender, subject and the bounded text body of
 * the held mail now persist on the row (all attacker-controlled, bounded at
 * capture: sender 320, subject 500, body 4000 = ChatService::MAX_BODY so an
 * accepted body can be posted to the client conversation verbatim).
 *
 * Nullable for backfill: pre-existing hold rows carry hashes only and render
 * as "unknown sender / no subject" in the UI. All additions guarded —
 * idempotent and re-runnable per nextcloud-db-standards.
 */
class Version1002Date202612010000 extends SimpleMigrationStep
{
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper
	{
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if ($schema->hasTable('kzc_intake_hold')) {
			$t = $schema->getTable('kzc_intake_hold');
			if (!$t->hasColumn('sender')) {
				$t->addColumn('sender', 'string', ['notnull' => false, 'length' => 320]);
			}
			if (!$t->hasColumn('subject')) {
				$t->addColumn('subject', 'string', ['notnull' => false, 'length' => 500]);
			}
			if (!$t->hasColumn('body')) {
				$t->addColumn('body', 'text', ['notnull' => false]);
			}
		}

		return $schema;
	}
}
