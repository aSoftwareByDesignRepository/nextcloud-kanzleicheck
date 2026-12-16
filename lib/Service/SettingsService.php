<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

use OCA\KanzleiCheck\AppInfo\Application;
use OCP\IConfig;

/**
 * App-scoped settings. Booleans are parsed explicitly (`=== '1'`) — never
 * truthiness (form-encoded "false" is a truthy string, api-security §4).
 */
class SettingsService
{
	public const DEFAULTS = [
		'preset' => 'generic',
		'otp_ttl_min' => '10',
		'sess_days' => '30',
		'upload_max_mb' => '100',
		'poll_ms' => '15000',
		'audit_keep_days' => '1095',
		'approval_keep_days' => '3650',
		'docs_root_id' => '',
		'provider_label' => '',
		'allowed_groups' => '[]',
		'allowed_users' => '[]',
		'app_admins' => '[]',
		'inbound_host' => '',
		'inbound_port' => '993',
		'inbound_user' => '',
		'inbound_pass_enc' => '',
		'inbound_local' => '',
		'inbound_domain' => '',
		'inbound_enabled' => '0',
		'allow_http_login' => '0',
		'inbound_secret' => '',
		'inbound_cursor' => '',
		// folder-tree spec FM-01/06/08/10 — docs_published_folder deliberately
		// absent: '' is a valid stored value (org folder itself), so absence
		// must stay distinguishable via getNullable()
		'docs_inbox_folder' => 'Eingang',
		'docs_folder_template' => '[]',
		'docs_writable_paths' => '[]',
		'portal_landing' => 'start',
		'docs_skeleton_on_bind' => '0',
		'docs_skeleton_rollover' => '0',
		'docs_skeleton_scope' => 'bound',
		'docs_skeleton_last_run' => '0',
	];

	public function __construct(
		private readonly IConfig $config,
		private readonly ?\OCP\Security\ICrypto $crypto = null,
	) {
	}

	public function get(string $key): string
	{
		$default = self::DEFAULTS[$key] ?? '';
		$v = $this->config->getAppValue(Application::APP_ID, $key, $default);
		return is_string($v) ? $v : $default;
	}

	/**
	 * Absent-vs-empty read: returns null only when the key was never stored.
	 * Needed where '' is a deliberate value distinct from the absent default
	 * (docs_published_folder='' = the org folder itself, FM-01).
	 */
	public function getNullable(string $key): ?string
	{
		if (!in_array($key, $this->config->getAppKeys(Application::APP_ID), true)) {
			return null;
		}
		return $this->get($key);
	}

	public function getInt(string $key, int $fallback = 0): int
	{
		$v = $this->get($key);
		return $v !== '' && preg_match('/^-?\d+$/', $v) ? (int)$v : $fallback;
	}

	public function getBool(string $key): bool
	{
		return $this->get($key) === '1';
	}

	public function set(string $key, string $value): void
	{
		$this->config->setAppValue(Application::APP_ID, $key, $value);
	}

	public function setBool(string $key, bool $value): void
	{
		$this->set($key, $value ? '1' : '0');
	}

	/** @return list<string> */
	public function getList(string $key): array
	{
		$v = json_decode($this->get($key), true);
		return is_array($v) ? array_values(array_map('strval', $v)) : [];
	}

	/** @param list<string> $values */
	public function setList(string $key, array $values): void
	{
		$this->set($key, json_encode(array_values($values), JSON_UNESCAPED_SLASHES) ?: '[]');
	}

	/**
	 * Secret settings (mailbox password, …): ICrypto-encrypted at rest.
	 * Reading a legacy plaintext value returns it as-is (migration-safe);
	 * writes always encrypt when ICrypto is available.
	 */
	public function setSecret(string $key, string $value): void
	{
		if ($value !== '' && $this->crypto !== null) {
			try {
				$value = 'v2:' . $this->crypto->encrypt($value);
			} catch (\Throwable $e) {
				// fail closed: a secret we cannot encrypt must never reach the
				// appconfig table in plaintext — refuse the write instead.
				\OCP\Server::get(\Psr\Log\LoggerInterface::class)->error('kanzleicheck secret encrypt failed — refusing write', ['key' => $key, 'e' => $e->getMessage()]);
				throw new \OCA\KanzleiCheck\Exception\ApiException(500, 'SECRET_ENCRYPT_FAILED', 'secret could not be encrypted — nothing stored');
			}
		}
		$this->set($key, $value);
	}

	public function getSecret(string $key): string
	{
		$v = $this->get($key);
		if ($v === '' || !str_starts_with($v, 'v2:') || $this->crypto === null) {
			return $v;
		}
		try {
			return $this->crypto->decrypt(substr($v, 3));
		} catch (\Throwable) {
			return '';
		}
	}
}
