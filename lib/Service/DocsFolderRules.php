<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

/**
 * Folder-contract validation + token expansion (folder-tree spec FM-01/06/10).
 * Pure, dependency-free rules shared by the settings save path, the config
 * transfer hooks and the skeleton engine — one obvious place, tested in
 * isolation. Industry literals live in PresetCatalog data, never here
 * (NN-FT07).
 */
final class DocsFolderRules
{
	public const YEAR_TOKENS = ['{year}' => 0, '{year-1}' => -1, '{year+1}' => 1];
	public const TEMPLATE_MAX_ENTRIES = 200;
	public const TEMPLATE_MAX_CHARS = 65536;
	public const WRITABLE_MAX_ENTRIES = 50;
	public const LISTING_MAX_SEGMENTS = 10;
	public const LISTING_MAX_CHARS = 1024;

	/** One path segment: 1–255 chars, no \, NUL, CR, LF, never '.' or '..'. */
	public static function validSegment(string $seg): bool
	{
		$len = mb_strlen($seg);
		if ($len < 1 || $len > 255) {
			return false;
		}
		if ($seg === '.' || $seg === '..') {
			return false;
		}
		return !preg_match('/[\\\\\x00\r\n]/', $seg);
	}

	/**
	 * Split a raw configured path into segments after trimming outer
	 * whitespace. Returns null when the value is structurally invalid
	 * (empty segment, bad segment chars). Canonicalises outer whitespace
	 * only — never silently repairs.
	 * @return ?list<string>
	 */
	public static function segments(string $raw): ?array
	{
		$raw = trim($raw);
		if ($raw === '') {
			return [];
		}
		$parts = explode('/', $raw);
		foreach ($parts as $seg) {
			if (!self::validSegment($seg)) {
				return null;
			}
		}
		return $parts;
	}

	/** docs_published_folder: '' (=org root) or 1–3 segments, ≤300 chars. */
	public static function publishedError(string $raw): ?string
	{
		if (mb_strlen(trim($raw)) > 300) {
			return 'too_long';
		}
		$segments = self::segments($raw);
		if ($segments === null || count($segments) > 3) {
			return 'invalid';
		}
		return null;
	}

	/** docs_inbox_folder: exactly 1 segment. */
	public static function inboxError(string $raw): ?string
	{
		$segments = self::segments($raw);
		return ($segments === null || count($segments) !== 1) ? 'invalid' : null;
	}

	/**
	 * Conflict rule (FM-01): case-insensitive because case-insensitive
	 * storage backends (SMB/S3) would physically nest the folders anyway.
	 * Invalid: P=[I]; P starts with I (published inside inbox); I is the
	 * first segment of a named P (inbox nested directly under published).
	 *
	 * @param list<string> $p published segments ([] = org root)
	 */
	public static function conflictError(array $p, string $inbox): ?string
	{
		$i = mb_strtolower($inbox);
		$lowerP = array_map('mb_strtolower', $p);
		if ($lowerP === [$i]) {
			return 'conflict';
		}
		if ($lowerP !== [] && $lowerP[0] === $i) {
			return 'conflict';
		}
		return null;
	}

	/**
	 * Listing ?path= contract (FM-02): ≤10 segments, each valid, total ≤1024.
	 * Returns the segment list or null on any violation (caller → 404).
	 * @return ?list<string>
	 */
	public static function listingPath(string $raw): ?array
	{
		if (mb_strlen($raw) > self::LISTING_MAX_CHARS) {
			return null;
		}
		$segments = self::segments($raw);
		if ($segments === null || count($segments) > self::LISTING_MAX_SEGMENTS) {
			return null;
		}
		return $segments;
	}

	/**
	 * Skeleton/writable-path line validity (FM-06/FM-10): 1–4 segments;
	 * {year}/{year-1}/{year+1} tokens allowed inside a segment, every other
	 * {…} rejected. Literal years are legal at save time (the diagnostics
	 * warning is a render concern, not a validation error).
	 */
	public static function templateLineError(string $line): ?string
	{
		$line = trim($line);
		if ($line === '') {
			return 'empty';
		}
		// strip legal tokens, then reject any remaining braces
		$probe = str_replace(array_keys(self::YEAR_TOKENS), '', $line);
		if (str_contains($probe, '{') || str_contains($probe, '}')) {
			return 'token';
		}
		$segments = self::segments($line);
		if ($segments === null || count($segments) < 1 || count($segments) > 4) {
			return 'invalid';
		}
		return null;
	}

	/**
	 * Normalise an admin-typed list (textarea lines or transfer array):
	 * trim, drop empty lines, collapse duplicates (first wins).
	 * @param list<string> $lines
	 * @return list<string>
	 */
	public static function normalizeLines(array $lines): array
	{
		$out = [];
		$seen = [];
		foreach ($lines as $line) {
			$line = trim((string)$line);
			if ($line === '' || isset($seen[$line])) {
				continue;
			}
			$seen[$line] = true;
			$out[] = $line;
		}
		return $out;
	}

	/**
	 * Expand {year}/{year-1}/{year+1} tokens against the given base year.
	 * Literal braces are impossible here — templateLineError runs first.
	 */
	public static function expandTokens(string $line, int $year): string
	{
		foreach (self::YEAR_TOKENS as $token => $offset) {
			$line = str_replace($token, (string)($year + $offset), $line);
		}
		return $line;
	}

	/** True when a segment hard-codes a 19xx/20xx year without a token —
	 * the rollover footgun the diagnostics warning exists for (FM-08). */
	public static function hasLiteralYear(array $lines): bool
	{
		foreach ($lines as $line) {
			if (str_contains($line, '{')) {
				continue;
			}
			foreach (explode('/', trim($line)) as $seg) {
				if (preg_match('/(?:19|20)\d\d/', $seg)) {
					return true;
				}
			}
		}
		return false;
	}
}
