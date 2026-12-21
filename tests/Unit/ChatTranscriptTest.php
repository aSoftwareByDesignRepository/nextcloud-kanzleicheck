<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Service\ChatTranscript;
use PHPUnit\Framework\TestCase;

final class ChatTranscriptTest extends TestCase {
	public function testNamesNeverFallBackToAUid(): void {
		$this->assertSame('You', ChatTranscript::who('portal:4', 'client', 'portal:4', 'Jonas', 'You', 'The office', 'Guest'));
		$this->assertSame('Ada Berger', ChatTranscript::who('ada', 'staff', 'portal:4', 'Ada Berger', 'You', 'The office', 'Guest'));
		$this->assertSame('The office', ChatTranscript::who('ada', 'staff', 'portal:4', '', 'You', 'The office', 'Guest'));
		$this->assertSame('The office', ChatTranscript::who('ada', 'staff', 'portal:4', 'ada', 'You', 'The office', 'Guest'));
		$this->assertSame('The office', ChatTranscript::who('system:job', 'system', 'portal:4', '', 'You', 'The office', 'Guest'));
		$this->assertSame('Guest', ChatTranscript::who('portal:9', 'client', 'portal:4', 'portal:9', 'You', 'The office', 'Guest'));
	}

	public function testFileKeepsTimesAndDoesNotLookLikeASpreadsheetFormula(): void {
		$text = ChatTranscript::text('Conversation', 'Exported: 2026-12-21 14:40 UTC', [
			['at' => "2026-12-21 14:00 UTC\n", 'who' => 'The office', 'body' => "=cmd\nPlease send it.", 'file' => null],
			['at' => '2026-12-21 14:05 UTC', 'who' => 'You', 'body' => '', 'file' => 'Attachment: invoice.pdf'],
		], 'Stopped.');
		$this->assertStringContainsString("[2026-12-21 14:00 UTC] The office\n'=cmd\nPlease send it.", $text);
		$this->assertStringContainsString("[2026-12-21 14:05 UTC] You\nAttachment: invoice.pdf", $text);
		$this->assertStringContainsString('Exported: 2026-12-21 14:40 UTC', $text);
		$this->assertStringContainsString("Stopped.\n", $text);
		$this->assertStringNotContainsString('portal:', $text);
	}
}
