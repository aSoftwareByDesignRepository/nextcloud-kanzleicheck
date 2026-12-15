<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Nextcloud DB-Standards (auto-generated)
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Tables that must exist after kanzleicheck's current migrations ran —
 * every table ever created minus those intentionally dropped by later
 * migrations. Schema-repair (Ensure*Schema) and schema-readiness probes
 * use EXPECTED_TABLES; uninstall drop lists use UninstallDropTables::TABLES
 * (which deliberately keeps dropped legacy tables for complete cleanup).
 *
 * Regenerate via:
 *     php scripts/check-nextcloud-db-standards.php sync-uninstall --app=kanzleicheck
 */
namespace OCA\KanzleiCheck\Repair;

final class SchemaTableCatalog
{
	/** @var list<string> */
	public const EXPECTED_TABLES = [
		'kzc_approval',
		'kzc_audit',
		'kzc_contact',
		'kzc_conv',
		'kzc_device',
		'kzc_form',
		'kzc_form_ans',
		'kzc_form_tpl',
		'kzc_identity',
		'kzc_intake',
		'kzc_intake_hold',
		'kzc_job_cursor',
		'kzc_license_state',
		'kzc_mail_outbox',
		'kzc_member',
		'kzc_message',
		'kzc_mobile_seat',
		'kzc_notify',
		'kzc_org',
		'kzc_org_wfold',
		'kzc_otp',
		'kzc_read',
		'kzc_req',
		'kzc_req_file',
		'kzc_req_item',
		'kzc_req_remind',
		'kzc_req_tpl',
		'kzc_req_tpl_org',
		'kzc_rulefire',
		'kzc_session',
		'kzc_sync',
		'kzc_sync_wshare',
		'kzc_task',
		'kzc_tcheck',
		'kzc_tlink',
		'kzc_trule',
		'kzc_tseries',
		'kzc_ttpl',
		'kzc_ulink',
		'kzc_upload',
		'kzc_upload_chunk',
	];

	/** @var list<string> tables dropped intentionally by later migrations */
	public const DROPPED_LEGACY_TABLES = [

	];
}
