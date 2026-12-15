<?php

declare(strict_types=1);

/**
 * Tables and app-data paths included in pre-update upgrade backups.
 *
 * SPDX-FileCopyrightText: 2026 Nextcloud DB-Standards (auto-generated)
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Regenerate via:
 *     php scripts/sync-upgrade-backup.php --app=kanzleicheck
 */
namespace OCA\KanzleiCheck\Service;

final class UpgradeBackupCatalog
{
	public const APP_ID = 'kanzleicheck';

	public const FORMAT_VERSION = 1;

	public const APPDATA_ROOT = 'upgrade-backups';

	/** @var list<string> App-data folder names (under appdata_<instance>/kanzleicheck/) to include in snapshots. */
	public const APPDATA_FOLDERS = [
		'holds',
	];

	public const CONFIG_MAX_SNAPSHOTS = 'upgrade_backup_max_snapshots';

	public const CONFIG_LAST_SNAPSHOT_ID = 'upgrade_backup_last_snapshot_id';

	public const DEFAULT_MAX_SNAPSHOTS = 5;

	public const MAX_SNAPSHOTS_LIMIT = 20;

	/** @var list<string> */
	public const BACKUP_TABLES = [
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

	/** @var list<string> */
	public const RESTORE_TABLE_ORDER = [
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

	public static function isBackupTable(string $table): bool
	{
		return in_array($table, self::BACKUP_TABLES, true);
	}

	public static function clampMaxSnapshots(int $requested): int
	{
		return max(1, min(self::MAX_SNAPSHOTS_LIMIT, $requested));
	}

	/**
	 * @return list<string>
	 */
	public static function existingBackupTables(callable $tableExists): array
	{
		$existing = [];
		foreach (self::BACKUP_TABLES as $table) {
			if ($tableExists($table)) {
				$existing[] = $table;
			}
		}

		return $existing;
	}

	/**
	 * @param list<string> $presentTables
	 * @return list<string>
	 */
	public static function sortedRestoreTables(array $presentTables): array
	{
		$present = array_fill_keys($presentTables, true);
		$ordered = [];
		foreach (self::RESTORE_TABLE_ORDER as $table) {
			if (isset($present[$table])) {
				$ordered[] = $table;
			}
		}

		foreach ($presentTables as $table) {
			if (!in_array($table, $ordered, true)) {
				$ordered[] = $table;
			}
		}

		return $ordered;
	}
}
