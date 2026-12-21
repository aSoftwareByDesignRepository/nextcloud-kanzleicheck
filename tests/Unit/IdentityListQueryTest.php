<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Exception\ValidationException;
use OCA\KanzleiCheck\Service\IdentityListQuery;
use PHPUnit\Framework\TestCase;

/**
 * People-list window. Scope is a whitelist: disabled and active are not
 * filters, they stay on the working list. Offset is a bounded integer.
 */
class IdentityListQueryTest extends TestCase
{
	public function testBlankAndLiveAreTheWorkingList(): void
	{
		$this->assertSame(IdentityListQuery::LIVE, IdentityListQuery::scope(''));
		$this->assertSame(IdentityListQuery::LIVE, IdentityListQuery::scope('   '));
		$this->assertSame(IdentityListQuery::LIVE, IdentityListQuery::scope('live'));
		$this->assertSame(IdentityListQuery::LIVE, IdentityListQuery::scope(' LIVE '));
		$this->assertSame(IdentityListQuery::LIVE, IdentityListQuery::scope('Live'));
	}

	public function testErasedIsItsOwnScope(): void
	{
		$this->assertSame(IdentityListQuery::ERASED, IdentityListQuery::scope('erased'));
		$this->assertSame(IdentityListQuery::ERASED, IdentityListQuery::scope(' ERASED '));
	}

	public function testStatusTokensAreNotScopes(): void
	{
		foreach (['disabled', 'active', 'erased;drop', 'live,erased', '0', 'null'] as $raw) {
			try {
				IdentityListQuery::scope($raw);
				$this->fail('scope must reject ' . $raw);
			} catch (ValidationException $e) {
				$this->assertSame(['scope' => 'invalid'], $e->getFields(), $raw);
			}
		}
	}

	public function testOffsetBounds(): void
	{
		$this->assertSame(0, IdentityListQuery::offset(0));
		$this->assertSame(50, IdentityListQuery::offset(50));
		$this->assertSame(IdentityListQuery::MAX_OFFSET, IdentityListQuery::offset(IdentityListQuery::MAX_OFFSET));
	}

	public function testOffsetRejectsNegativeAndHuge(): void
	{
		foreach ([-1, -50, IdentityListQuery::MAX_OFFSET + 1] as $offset) {
			try {
				IdentityListQuery::offset($offset);
				$this->fail('offset must reject ' . $offset);
			} catch (ValidationException $e) {
				$this->assertSame(['offset' => 'invalid'], $e->getFields(), (string)$offset);
			}
		}
	}

	public function testIdentitiesRouteRequiresAdminAndDoesNotUseTheUnscopedSearch(): void
	{
		$src = (string)file_get_contents(dirname(__DIR__, 2) . '/lib/Controller/StaffApiController.php');
		$start = strpos($src, 'function identities()');
		$end = strpos($src, 'function orgDetail(');
		$this->assertNotFalse($start);
		$this->assertNotFalse($end);
		$this->assertGreaterThan($start, $end);
		$method = substr($src, $start, $end - $start);
		$this->assertStringContainsString('requireAdmin()', $method);
		$this->assertStringContainsString('IdentityListQuery::scope(', $method);
		$this->assertStringContainsString('IdentityListQuery::offset(', $method);
		$this->assertStringContainsString('searchScoped(', $method);
		$this->assertStringContainsString('countByScope(', $method);
		$this->assertStringContainsString('orgsForIdentities(', $method);
		$this->assertStringContainsString("'orgs'", $method);
		$this->assertStringNotContainsString('->search(', $method);
		$this->assertSame(50, IdentityListQuery::LIMIT);
	}
}
