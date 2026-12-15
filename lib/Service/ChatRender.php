<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

/**
 * TW-07 message render contract (spec §9): `bodyHtml` computed on read,
 * never stored. Whitelist only: <strong>, <em>, <code>, <a https?://…>.
 * Markers: *x* → strong, _x_ → em, `x` → code; bare URLs → links.
 * Flat only — no nesting. Everything else escapes to text.
 */
class ChatRender
{
	public static function bodyHtml(string $body): string
	{
		$esc = htmlspecialchars($body, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
		// TW-08 task unfurl: task:{id} → chip span (≤10 per message, rest
		// literal). The chip carries ONLY the id already present in the
		// body text — title/status resolution happens client-side through
		// the visibility-checked task endpoints, so an invisible task
		// degrades to the literal token with no existence oracle.
		$chips = 0;
		$esc = (string)preg_replace_callback(
			'/task:(\d+)/',
			static function (array $m) use (&$chips): string {
				if (++$chips > 10) {
					return $m[0];
				}
				return '<span class="kzc-task-chip" data-task-id="' . $m[1] . '">' . $m[0] . '</span>';
			},
			$esc
		);
		// bare URLs first (before marker passes so * inside a URL text node
		// can't leak markup)
		$esc = (string)preg_replace_callback(
			'~https?://[^\s<>&"\']+~',
			static fn (array $m) => '<a href="' . $m[0] . '" rel="noopener noreferrer nofollow">' . $m[0] . '</a>',
			$esc
		);
		$esc = (string)preg_replace('/`([^`\n]+)`/', '<code>$1</code>', $esc);
		$esc = (string)preg_replace('/\*([^*\n]+)\*/', '<strong>$1</strong>', $esc);
		$esc = (string)preg_replace('/_([^_\n]+)_/', '<em>$1</em>', $esc);
		return nl2br($esc, false);
	}

	/** 80-char plain preview for reply_to payloads. */
	public static function preview(?string $body): string
	{
		$b = trim((string)$body);
		return mb_strlen($b) > 80 ? mb_substr($b, 0, 80) : $b;
	}
}
