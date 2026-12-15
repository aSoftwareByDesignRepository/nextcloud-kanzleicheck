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
 * Tasks+chat spec (TW-01…TW-12) — schema per §9 contract: task series,
 * task/checklist templates, per-task checklist items, bounded rule
 * engine + idempotency ledger, task↔file links, task provenance and
 * message replies.
 */
class Version1004Date202612160000 extends SimpleMigrationStep
{
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper
	{
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();

		if (!$schema->hasTable('kzc_tseries')) {
			$t = $schema->createTable('kzc_tseries');
			$t->addColumn('id', 'bigint', ['autoincrement' => true, 'notnull' => true]);
			$t->addColumn('org_id', 'bigint', ['notnull' => true]);
			$t->addColumn('title', 'string', ['notnull' => true, 'length' => 190]);
			$t->addColumn('note', 'text', ['notnull' => false]);
			$t->addColumn('priority', 'string', ['notnull' => true, 'length' => 8, 'default' => 'normal']);
			$t->addColumn('assignee', 'string', ['notnull' => false, 'length' => 64]);
			$t->addColumn('portal_visibility', 'string', ['notnull' => true, 'length' => 8, 'default' => 'status']);
			$t->addColumn('rule', 'text', ['notnull' => true]); // {freq,interval,byDay|byMonthDay,anchor}
			$t->addColumn('due_offset_days', 'integer', ['notnull' => false]);
			$t->addColumn('next_run', 'date', ['notnull' => false]);
			$t->addColumn('end_kind', 'string', ['notnull' => true, 'length' => 8, 'default' => 'never']); // never|until|count
			$t->addColumn('end_value', 'string', ['notnull' => false, 'length' => 32]); // date or count
			$t->addColumn('spawned_count', 'integer', ['notnull' => true, 'default' => 0]);
			$t->addColumn('checklist', 'text', ['notnull' => false]); // materialized item snapshot
			$t->addColumn('enabled', 'boolean', ['notnull' => false, 'default' => true]);
			$t->addColumn('created_by', 'string', ['notnull' => true, 'length' => 64]);
			$t->addColumn('revision', 'integer', ['notnull' => true, 'default' => 1]);
			$t->addColumn('created_at', 'datetime', ['notnull' => true]);
			$t->addColumn('updated_at', 'datetime', ['notnull' => true]);
			$t->setPrimaryKey(['id'], 'kzc_tser_pk');
			$t->addUniqueIndex(['org_id', 'title'], 'kzc_tser_org_title_uq');
			$t->addIndex(['next_run', 'enabled'], 'kzc_tser_due_idx');
		}

		if (!$schema->hasTable('kzc_ttpl')) {
			$t = $schema->createTable('kzc_ttpl');
			$t->addColumn('id', 'bigint', ['autoincrement' => true, 'notnull' => true]);
			$t->addColumn('org_id', 'bigint', ['notnull' => false]); // NULL = global preset
			$t->addColumn('kind', 'string', ['notnull' => true, 'length' => 16]); // task|checklist
			$t->addColumn('title', 'string', ['notnull' => true, 'length' => 190]);
			$t->addColumn('fields', 'text', ['notnull' => false]); // {note,priority,assignee,portalVisibility,dueOffsetDays}
			$t->addColumn('checklist', 'text', ['notnull' => false]); // [{text}]
			$t->addColumn('builtin', 'boolean', ['notnull' => false, 'default' => false]);
			$t->addColumn('enabled', 'boolean', ['notnull' => false, 'default' => true]);
			$t->addColumn('revision', 'integer', ['notnull' => true, 'default' => 1]);
			$t->addColumn('created_at', 'datetime', ['notnull' => true]);
			$t->setPrimaryKey(['id'], 'kzc_ttpl_pk');
			$t->addIndex(['org_id'], 'kzc_ttpl_org_idx');
		}

		if (!$schema->hasTable('kzc_tcheck')) {
			$t = $schema->createTable('kzc_tcheck');
			$t->addColumn('id', 'bigint', ['autoincrement' => true, 'notnull' => true]);
			$t->addColumn('task_id', 'bigint', ['notnull' => true]);
			$t->addColumn('pos', 'integer', ['notnull' => true]);
			$t->addColumn('text', 'string', ['notnull' => true, 'length' => 500]);
			$t->addColumn('done', 'boolean', ['notnull' => false, 'default' => false]);
			$t->addColumn('done_by', 'string', ['notnull' => false, 'length' => 64]);
			$t->addColumn('done_at', 'datetime', ['notnull' => false]);
			$t->setPrimaryKey(['id'], 'kzc_tchk_pk');
			$t->addUniqueIndex(['task_id', 'pos'], 'kzc_tchk_task_pos_uq');
		}

		if (!$schema->hasTable('kzc_trule')) {
			$t = $schema->createTable('kzc_trule');
			$t->addColumn('id', 'bigint', ['autoincrement' => true, 'notnull' => true]);
			$t->addColumn('org_id', 'bigint', ['notnull' => false]); // NULL = global (App-Admin only)
			$t->addColumn('enabled', 'boolean', ['notnull' => false, 'default' => true]);
			$t->addColumn('trigger', 'string', ['notnull' => true, 'length' => 32]); // status_enter|task_created|due_within|checklist_done
			$t->addColumn('tparams', 'text', ['notnull' => false]);
			$t->addColumn('actions', 'text', ['notnull' => true]); // ordered [{action,params}]
			$t->addColumn('created_by', 'string', ['notnull' => true, 'length' => 64]);
			$t->addColumn('revision', 'integer', ['notnull' => true, 'default' => 1]);
			$t->addColumn('created_at', 'datetime', ['notnull' => true]);
			$t->setPrimaryKey(['id'], 'kzc_trule_pk');
			$t->addIndex(['org_id', 'enabled'], 'kzc_trule_org_idx');
		}

		if (!$schema->hasTable('kzc_rulefire')) {
			$t = $schema->createTable('kzc_rulefire');
			$t->addColumn('id', 'bigint', ['autoincrement' => true, 'notnull' => true]);
			$t->addColumn('rule_id', 'bigint', ['notnull' => true]);
			$t->addColumn('task_id', 'bigint', ['notnull' => true]);
			$t->addColumn('fire_day', 'date', ['notnull' => true]);
			$t->addColumn('action_idx', 'integer', ['notnull' => true, 'default' => 0]);
			$t->addColumn('created_at', 'datetime', ['notnull' => true]);
			$t->setPrimaryKey(['id'], 'kzc_rf_pk');
			$t->addUniqueIndex(['rule_id', 'task_id', 'fire_day', 'action_idx'], 'kzc_rf_dedupe_uq');
		}

		if (!$schema->hasTable('kzc_tlink')) {
			$t = $schema->createTable('kzc_tlink');
			$t->addColumn('id', 'bigint', ['autoincrement' => true, 'notnull' => true]);
			$t->addColumn('task_id', 'bigint', ['notnull' => true]);
			$t->addColumn('node_id', 'bigint', ['notnull' => true]);
			$t->addColumn('added_by', 'string', ['notnull' => true, 'length' => 64]);
			$t->addColumn('created_at', 'datetime', ['notnull' => true]);
			$t->setPrimaryKey(['id'], 'kzc_tlink_pk');
			$t->addUniqueIndex(['task_id', 'node_id'], 'kzc_tlink_uq');
			$t->addIndex(['node_id'], 'kzc_tlink_node_idx');
		}

		// kzc_task: series/rule provenance — the second unique is the
		// anchor=done dedupe (one spawn per consumed source task).
		$task = $schema->getTable('kzc_task');
		if (!$task->hasColumn('series_id')) {
			$task->addColumn('series_id', 'bigint', ['notnull' => false]);
			$task->addColumn('occurrence_date', 'date', ['notnull' => false]);
			$task->addColumn('src_task_id', 'bigint', ['notnull' => false]);
			$task->addColumn('provenance', 'string', ['notnull' => false, 'length' => 16]);
			$task->addUniqueIndex(['series_id', 'occurrence_date'], 'kzc_task_series_uq');
			$task->addUniqueIndex(['series_id', 'src_task_id'], 'kzc_task_src_uq');
		}

		// kzc_upload_chunk: chat-only placement flag travels with the
		// chunked session so chunkFinish can route into .kzc-chat (TW-08).
		$chunk = $schema->getTable('kzc_upload_chunk');
		if (!$chunk->hasColumn('chat_only')) {
			$chunk->addColumn('chat_only', 'boolean', ['notnull' => false, 'default' => false]);
		}

		// kzc_approval: TW-12 typed confirmation — the client types their
		// name; stored with decided_at + the bound file hash + audit.
		$appr = $schema->getTable('kzc_approval');
		if (!$appr->hasColumn('confirm_name')) {
			$appr->addColumn('confirm_name', 'string', ['notnull' => false, 'length' => 190]);
		}

		// kzc_message: reply-to (TW-07)
		$msg = $schema->getTable('kzc_message');
		if (!$msg->hasColumn('reply_to_id')) {
			$msg->addColumn('reply_to_id', 'bigint', ['notnull' => false]);
		}
		// TW-04 remind_client: system messages flagged 'reminder' so
		// clients can style them distinctly from plain post_chat lines.
		if (!$msg->hasColumn('reminder')) {
			$msg->addColumn('reminder', 'boolean', ['notnull' => false, 'default' => false]);
		}

		return $schema;
	}
}
