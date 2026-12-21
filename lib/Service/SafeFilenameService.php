<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Copied from ticketcheck@eb42a0f lib/Service/SafeFilenameService.php
 * (COPIED-SOURCES.md) — static variant for upload paths.
 */

namespace OCA\KanzleiCheck\Service;

/** Filename sanitising for storage + Content-Disposition. */
class SafeFilenameService
{
	private const DEFAULT_FILENAME = 'upload';
	private const MAX_FILENAME_LENGTH = 255;

	public static function sanitize(?string $filename): string
	{
		if ($filename === null || trim($filename) === '') {
			return self::DEFAULT_FILENAME;
		}
		$safe = preg_replace('/[\r\n\x00]/', '', $filename) ?? '';
		// normalize Windows separators before basename — basename() only
		// strips '/' on POSIX (..\..\evil.php would slip through as dots)
		$safe = str_replace('\\', '/', $safe);
		$safe = basename($safe);
		$safe = str_replace(['"', '\\', "'"], '', $safe);
		$safe = preg_replace('/[^\p{L}\p{N}._ -]/u', '_', $safe) ?? '';
		$safe = preg_replace('/_+/', '_', $safe) ?? '';
		$safe = trim($safe, '_ ');
		if ($safe === '' || $safe === '.') {
			return self::DEFAULT_FILENAME;
		}
		return mb_substr($safe, 0, self::MAX_FILENAME_LENGTH) ?: self::DEFAULT_FILENAME;
	}

	public static function sanitizeForContentDisposition(?string $filename): string
	{
		$safe = self::sanitize($filename);
		return str_replace(['"', '\\'], '', $safe);
	}

	/**
	 * Attachment header for a chat download.
	 * The quoted filename is an ASCII fallback with real spaces (never
	 * percent-encoded — that is what the browser saves). filename* carries
	 * the UTF-8 name. sanitize() has already dropped quotes and line breaks,
	 * so the header cannot be split.
	 */
	public static function contentDispositionAttachment(?string $filename): string
	{
		$name = self::sanitizeForContentDisposition($filename);
		$ascii = preg_replace('/[^\x20-\x7E]/u', '_', $name) ?? self::DEFAULT_FILENAME;
		$ascii = trim($ascii);
		if ($ascii === '' || trim($ascii, '._') === '') {
			$ascii = self::DEFAULT_FILENAME;
			$name = self::DEFAULT_FILENAME;
		}
		return 'attachment; filename="' . $ascii . '"; filename*=UTF-8\'\'' . rawurlencode($name);
	}
}
