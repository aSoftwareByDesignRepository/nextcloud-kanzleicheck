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

/** UX-01: kzc_message.pinned_at + pinned_by — multi-pin (staff+client),
 * pinned_by stored for audit, never serialized to portal payloads. */
class Version1006Date202612170000 extends SimpleMigrationStep
{
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper
	{
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		$t = $schema->getTable('kzc_message');
		if (!$t->hasColumn('pinned_at')) {
			$t->addColumn('pinned_at', 'datetime', ['notnull' => false]);
		}
		if (!$t->hasColumn('pinned_by')) {
			$t->addColumn('pinned_by', 'string', ['notnull' => false, 'length' => 190]);
		}
		if (!$t->hasIndex('kzc_msg_pin_idx')) {
			$t->addIndex(['conv_id', 'pinned_at'], 'kzc_msg_pin_idx');
		}
		return $schema;
	}
}
