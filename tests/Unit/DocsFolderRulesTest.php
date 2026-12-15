<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Service\DocsFolderRules;
use PHPUnit\Framework\TestCase;

/**
 * DocsFolderRules — the folder-contract validation the settings save,
 * listing, skeleton and writable-path surfaces share (FM-01/02/06/10).
 */
class DocsFolderRulesTest extends TestCase
{
	public function testPublishedAcceptsEmptyAndShortPaths(): void
	{
		$this->assertNull(DocsFolderRules::publishedError(''));
		$this->assertNull(DocsFolderRules::publishedError('  ')); // trims to org-root
		$this->assertNull(DocsFolderRules::publishedError('Dokumente'));
		$this->assertNull(DocsFolderRules::publishedError('Ablage/2026'));
		$this->assertNull(DocsFolderRules::publishedError('a/b/c'));
	}

	public function testPublishedRejectsInvalid(): void
	{
		$this->assertSame('invalid', DocsFolderRules::publishedError('a/b/c/d')); // >3 segments
		$this->assertSame('invalid', DocsFolderRules::publishedError('a//b'));
		$this->assertSame('invalid', DocsFolderRules::publishedError('a\\b'));
		$this->assertSame('invalid', DocsFolderRules::publishedError('..'));
		$this->assertSame('invalid', DocsFolderRules::publishedError('a/../b'));
		$this->assertSame('invalid', DocsFolderRules::publishedError('/abs'));
		$this->assertSame('too_long', DocsFolderRules::publishedError(str_repeat('a', 301)));
	}

	public function testInboxRequiresExactlyOneSegment(): void
	{
		$this->assertNull(DocsFolderRules::inboxError('Eingang'));
		$this->assertSame('invalid', DocsFolderRules::inboxError(''));
		$this->assertSame('invalid', DocsFolderRules::inboxError('a/b'));
		$this->assertSame('invalid', DocsFolderRules::inboxError('.'));
	}

	public function testConflictRules(): void
	{
		// identical
		$this->assertSame('conflict', DocsFolderRules::conflictError(['Eingang'], 'Eingang'));
		// case-insensitive (SMB/S3 backends would physically nest)
		$this->assertSame('conflict', DocsFolderRules::conflictError(['eingang'], 'Eingang'));
		// published inside inbox
		$this->assertSame('conflict', DocsFolderRules::conflictError(['Eingang', 'Sub'], 'Eingang'));
		// inbox nested under published
		$this->assertSame('conflict', DocsFolderRules::conflictError(['Docs'], 'Docs'));
		// legal neighbours
		$this->assertNull(DocsFolderRules::conflictError(['Dokumente'], 'Eingang'));
		$this->assertNull(DocsFolderRules::conflictError([], 'Eingang')); // Eimer mode
		$this->assertNull(DocsFolderRules::conflictError(['Archiv', 'Mandanten'], 'Eingang'));
	}

	public function testListingPathContract(): void
	{
		$this->assertSame(['a'], DocsFolderRules::listingPath('a'));
		$this->assertSame(['a', 'b'], DocsFolderRules::listingPath('a/b'));
		$this->assertNull(DocsFolderRules::listingPath('a/../b'));
		$this->assertNull(DocsFolderRules::listingPath('a//b'));
		$this->assertNull(DocsFolderRules::listingPath(str_repeat('a/', 10) . 'x')); // 11 segments
		$this->assertNull(DocsFolderRules::listingPath(str_repeat('a', 1100))); // >1024
		$deep = implode('/', array_fill(0, 10, 'x'));
		$this->assertSame(array_fill(0, 10, 'x'), DocsFolderRules::listingPath($deep)); // exactly 10 ok
	}

	public function testTemplateLineValidation(): void
	{
		$this->assertNull(DocsFolderRules::templateLineError('Steuererklärung {year}'));
		$this->assertNull(DocsFolderRules::templateLineError('a/b/c/d')); // 4 ok
		$this->assertSame('invalid', DocsFolderRules::templateLineError('a/b/c/d/e')); // 5 too deep
		$this->assertSame('empty', DocsFolderRules::templateLineError('  '));
		$this->assertSame('token', DocsFolderRules::templateLineError('Ablage {month}'));
		$this->assertSame('token', DocsFolderRules::templateLineError('{year}}/x'));
		$this->assertNull(DocsFolderRules::templateLineError('Archiv 2024')); // literal year legal at save time
	}

	public function testTokenExpansionAndLiteralYearWarning(): void
	{
		$this->assertSame('2026', DocsFolderRules::expandTokens('{year}', 2026));
		$this->assertSame('2025', DocsFolderRules::expandTokens('{year-1}', 2026));
		$this->assertSame('2027', DocsFolderRules::expandTokens('{year+1}', 2026));
		$this->assertSame('Belege 2025/2026', DocsFolderRules::expandTokens('Belege {year-1}/{year}', 2026));

		$this->assertTrue(DocsFolderRules::hasLiteralYear(['Archiv 2024', 'Belege']));
		$this->assertFalse(DocsFolderRules::hasLiteralYear(['Archiv {year}', 'Belege']));
		$this->assertFalse(DocsFolderRules::hasLiteralYear([]));
	}

	public function testNormalizeLines(): void
	{
		$this->assertSame(['a', 'b'], DocsFolderRules::normalizeLines([' a ', '', 'b', 'a']));
		$this->assertSame([], DocsFolderRules::normalizeLines(['', '  ']));
	}
}
