<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Settings;

/**
 * Settings navigation catalog.
 *
 * Live slugs are real pages. Retired slugs (access, documents, diagnostics)
 * redirect to general. The fragment id is a catalog constant, never the
 * request slug, so a bookmark cannot steer the Location header.
 */
final class SettingsSectionCatalog
{
	public const DEFAULT_SECTION = 'general';

	/** @var array<string, string> slug => header icon */
	public const SECTIONS = [
		'general' => 'settings',
		'mail' => 'inbox',
		'license' => 'file-check',
		'transfer' => 'download',
		'about' => 'info',
	];

	/** @var array<string, string> retired slug => fragment id on general */
	public const RETIRED = [
		'access' => 'kzc-settings-access',
		'documents' => 'kzc-settings-documents',
		'diagnostics' => 'kzc-settings-diagnostics',
	];

	public static function isLive(string $section): bool
	{
		return isset(self::SECTIONS[$section]);
	}

	/**
	 * Location for a retired slug, or null when the slug is live or unknown.
	 * An empty general URL, or one that already contains a fragment or a
	 * line break, is refused so the header cannot be split or retargeted.
	 */
	public static function retiredLocation(string $generalUrl, string $section): ?string
	{
		$id = self::RETIRED[$section] ?? null;
		if ($id === null || $generalUrl === '' || strpbrk($generalUrl, "#\r\n") !== false) {
			return null;
		}
		return $generalUrl . '#' . $id;
	}
}
