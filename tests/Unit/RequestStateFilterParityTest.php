<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Service\RequestService;
use PHPUnit\Framework\TestCase;

/**
 * r67 regression: the staff requests filter may only offer states the
 * committed request lifecycle can actually produce. The JS control is pinned
 * to RequestService::STATES so a dead enum cannot drift back in unnoticed.
 */
class RequestStateFilterParityTest extends TestCase
{
	public function testFilterOptionsExactlyMatchProducibleRequestStates(): void
	{
		$js = file_get_contents(dirname(__DIR__, 2) . '/js/pages/staff-app.js');
		$stateOptions = implode(',', array_map(
			static fn (string $s): string => "['{$s}',t('" . ucfirst($s) . "')]",
			RequestService::STATES
		));
		$this->assertStringContainsString($stateOptions, $js, 'requests filter is not contractually tied to RequestService::STATES');
		$this->assertStringNotContainsString("'cancelled'", $js, 'unproducible cancelled enum reintroduced in labels, filter or badge severity map');
		$this->assertStringContainsString("const sv={open:'info',complete:'success',closed:'success'};", $js);
	}

	public function testRequestServiceWritesOnlyTheDeclaredRequestStates(): void
	{
		$src = file_get_contents(dirname(__DIR__, 2) . '/lib/Service/RequestService.php');
		$this->assertStringContainsString("\$r->setState('open')", $src);
		$this->assertStringContainsString("\$state === 'complete' ? 'complete' : 'closed'", $src);
		$this->assertStringNotContainsString('cancelled', $src);
		$this->assertSame(['open', 'complete', 'closed'], RequestService::STATES);
	}
}
