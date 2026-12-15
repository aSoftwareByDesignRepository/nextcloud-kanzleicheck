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
 * Folder-tree spec FM-09: per-org client-writable folder flags
 * (kzc_org_wfold) + the app's tracked rw subshares per ro binding
 * (kzc_sync_wshare). Flag identity is the NC node id — survives
 * rename/move, deliberately not inherited by copies (fail closed).
 */
class Version1003Date202612150000 extends SimpleMigrationStep
{
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper
	{
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('kzc_org_wfold')) {
			$t = $schema->createTable('kzc_org_wfold');
			$t->addColumn('id', 'bigint', ['autoincrement' => true, 'notnull' => true]);
			$t->addColumn('org_id', 'bigint', ['notnull' => true]);
			$t->addColumn('node_id', 'bigint', ['notnull' => true]);
			$t->addColumn('path', 'string', ['notnull' => false, 'length' => 300]);
			$t->addColumn('origin', 'string', ['notnull' => true, 'length' => 16]);
			$t->addColumn('created_by', 'string', ['notnull' => true, 'length' => 64]);
			$t->addColumn('created_at', 'datetime_immutable', ['notnull' => true]);
			$t->setPrimaryKey(['id'], 'kzc_owf_pk');
			$t->addIndex(['org_id'], 'kzc_owf_org_idx');
			$t->addUniqueIndex(['org_id', 'node_id'], 'kzc_owf_org_node_uq');
		}

		if (!$schema->hasTable('kzc_sync_wshare')) {
			$t = $schema->createTable('kzc_sync_wshare');
			$t->addColumn('id', 'bigint', ['autoincrement' => true, 'notnull' => true]);
			$t->addColumn('binding_id', 'bigint', ['notnull' => true]);
			$t->addColumn('node_id', 'bigint', ['notnull' => true]);
			$t->addColumn('share_id', 'string', ['notnull' => true, 'length' => 64]);
			$t->addColumn('created_at', 'datetime_immutable', ['notnull' => true]);
			$t->setPrimaryKey(['id'], 'kzc_sws_pk');
			$t->addIndex(['binding_id'], 'kzc_sws_bind_idx');
			$t->addIndex(['node_id'], 'kzc_sws_node_idx');
			$t->addUniqueIndex(['binding_id', 'node_id'], 'kzc_sws_bind_node_uq');
		}

		return $schema;
	}
}
