<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

use OCA\KanzleiCheck\Exception\ValidationException;

/**
 * Staff people-list window. Tombstones (status=erased) are a separate
 * scope so they cannot consume the page of people who can still sign in.
 * Offset is a strict non-negative integer capped so a huge value cannot
 * turn the query into an unbounded scan.
 */
final class IdentityListQuery
{
	public const LIMIT = 50;
	public const MAX_OFFSET = 10000;
	public const LIVE = 'live';
	public const ERASED = 'erased';

	/**
	 * @return 'live'|'erased'
	 */
	public static function scope(string $raw): string
	{
		$raw = strtolower(trim($raw));
		if ($raw === '' || $raw === self::LIVE) {
			return self::LIVE;
		}
		if ($raw === self::ERASED) {
			return self::ERASED;
		}
		throw new ValidationException('VALIDATION_FAILED', ['scope' => 'invalid']);
	}

	public static function offset(int $offset): int
	{
		if ($offset < 0 || $offset > self::MAX_OFFSET) {
			throw new ValidationException('VALIDATION_FAILED', ['offset' => 'invalid']);
		}
		return $offset;
	}
}
