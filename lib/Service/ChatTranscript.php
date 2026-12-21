<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

/**
 * Plain-text export of one guest conversation. Labels are passed in already
 * translated. A staff uid never becomes a name: a blank or uid-shaped staff
 * name is the office label the caller supplies.
 */
final class ChatTranscript {
	/**
	 * @param list<array{at:string,who:string,body:string,file:?string}> $rows
	 */
	public static function text(string $title, string $exportedLine, array $rows, ?string $tail): string {
		$out = [self::oneLine($title), self::oneLine($exportedLine), ''];
		foreach ($rows as $row) {
			$out[] = '[' . self::oneLine($row['at']) . '] ' . self::oneLine($row['who']);
			$body = str_replace(["\r\n", "\r"], "\n", $row['body']);
			foreach (explode("\n", $body) as $line) {
				if (trim($line) === '') {
					continue;
				}
				$out[] = self::safeLine($line);
			}
			if ($row['file'] !== null && $row['file'] !== '') {
				$out[] = self::safeLine($row['file']);
			}
			$out[] = '';
		}
		if ($tail !== null && $tail !== '') {
			$out[] = self::oneLine($tail);
			$out[] = '';
		}
		return implode("\n", $out);
	}

	public static function who(string $author, string $kind, string $viewer, string $publicName, string $you, string $office, string $guest): string {
		if ($author !== '' && $author === $viewer) {
			return $you;
		}
		$named = $publicName !== '' && $publicName !== $author;
		if ($kind === 'staff' || $kind === 'system') {
			return $named ? $publicName : $office;
		}
		return $named ? $publicName : $guest;
	}

	private static function oneLine(string $value): string {
		return trim(str_replace(["\r", "\n", "\0"], ' ', $value));
	}

	/** A leading = + - @ would become a formula if the file is opened in a spreadsheet. */
	private static function safeLine(string $line): string {
		$line = str_replace("\0", '', $line);
		return $line !== '' && preg_match('/^[=+\-@\t]/', $line) === 1 ? "'" . $line : $line;
	}
}
