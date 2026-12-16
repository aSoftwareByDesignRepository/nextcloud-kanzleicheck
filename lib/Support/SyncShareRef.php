<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Software by Design
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Normalizes stored share ids for {@see \OCP\Share\IManager::getShareById}.
 * The app persists {@see IShare::getId()} — the provider-local numeric id —
 * while getShareById requires the full `provider:id` form and throws
 * ShareNotFound for a plain "42". The only provider this app ever creates
 * shares through is the built-in `ocinternal` one (TYPE_USER shares), so a
 * bare id resolves by prefixing it; ids already carrying a provider pass
 * through untouched.
 */
namespace OCA\KanzleiCheck\Support;

final class SyncShareRef
{
	public const INTERNAL_PROVIDER = 'ocinternal';

	public static function fullId(string $storedId): string
	{
		return str_contains($storedId, ':')
			? $storedId
			: self::INTERNAL_PROVIDER . ':' . $storedId;
	}
}
