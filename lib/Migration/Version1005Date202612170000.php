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

/** AC-TW03-3: kzc_ttpl.shadow_of — an org-scoped row that disables a
 * global builtin for THIS org only, never touching other orgs. */
class Version1005Date202612170000 extends SimpleMigrationStep
{
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper
	{
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		$t = $schema->getTable('kzc_ttpl');
		if (!$t->hasColumn('shadow_of')) {
			$t->addColumn('shadow_of', 'bigint', ['notnull' => false]);
			$t->addIndex(['org_id', 'shadow_of'], 'kzc_ttpl_shadow_idx');
		}
		return $schema;
	}
}
