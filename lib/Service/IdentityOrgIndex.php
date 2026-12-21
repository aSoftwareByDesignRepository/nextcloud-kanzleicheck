<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

/**
 * Groups membership rows onto identity ids for the Personen list.
 * One query, stable order, duplicate memberships collapsed.
 */
final class IdentityOrgIndex
{
	/**
	 * @param list<array<string, mixed>> $rows identity_id, org_id, name
	 * @return array<int, list<array{id:int, name:string}>>
	 */
	public static function group(array $rows): array
	{
		$out = [];
		$seen = [];
		foreach ($rows as $row) {
			if (!is_array($row)) {
				continue;
			}
			$identityId = self::positiveInt($row['identity_id'] ?? null);
			$orgId = self::positiveInt($row['org_id'] ?? null);
			$name = $row['name'] ?? null;
			if ($identityId === null || $orgId === null || !is_string($name)) {
				continue;
			}
			$name = trim($name);
			if ($name === '') {
				continue;
			}
			$key = $identityId . ':' . $orgId;
			if (isset($seen[$key])) {
				continue;
			}
			$seen[$key] = true;
			$out[$identityId][] = ['id' => $orgId, 'name' => $name];
		}
		return $out;
	}

	private static function positiveInt(mixed $value): ?int
	{
		if (is_int($value) && $value > 0) {
			return $value;
		}
		if (is_string($value) && preg_match('/^[1-9]\d*$/', $value) === 1) {
			return (int)$value;
		}
		return null;
	}
}
