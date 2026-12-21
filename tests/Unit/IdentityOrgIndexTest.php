<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Service\IdentityOrgIndex;
use PHPUnit\Framework\TestCase;

/**
 * Membership rows become one stable client list per person.
 */
class IdentityOrgIndexTest extends TestCase
{
	public function testGroupsPreserveOrderAndSplitByPerson(): void
	{
		$grouped = IdentityOrgIndex::group([
			['identity_id' => 2, 'org_id' => 9, 'name' => 'Alpha'],
			['identity_id' => 2, 'org_id' => 4, 'name' => 'Beta'],
			['identity_id' => 5, 'org_id' => '7', 'name' => 'Gamma'],
		]);
		$this->assertSame([
			2 => [
				['id' => 9, 'name' => 'Alpha'],
				['id' => 4, 'name' => 'Beta'],
			],
			5 => [
				['id' => 7, 'name' => 'Gamma'],
			],
		], $grouped);
	}

	public function testDuplicateMembershipCollapses(): void
	{
		$grouped = IdentityOrgIndex::group([
			['identity_id' => 1, 'org_id' => 3, 'name' => 'Hansen'],
			['identity_id' => 1, 'org_id' => 3, 'name' => 'Hansen'],
		]);
		$this->assertCount(1, $grouped[1]);
		$this->assertSame('Hansen', $grouped[1][0]['name']);
	}

	public function testBlankAndForeignRowsAreDropped(): void
	{
		$grouped = IdentityOrgIndex::group([
			'nope',
			['identity_id' => 0, 'org_id' => 1, 'name' => 'Zero'],
			['identity_id' => -1, 'org_id' => 1, 'name' => 'Neg'],
			['identity_id' => '01', 'org_id' => 1, 'name' => 'Padded'],
			['identity_id' => 1, 'org_id' => 2, 'name' => '   '],
			['identity_id' => 1, 'org_id' => 2, 'name' => 12],
			['identity_id' => 1.5, 'org_id' => 2, 'name' => 'Float'],
			['identity_id' => 1, 'org_id' => 8, 'name' => '  Kept  '],
		]);
		$this->assertSame([
			1 => [['id' => 8, 'name' => 'Kept']],
		], $grouped);
	}

	public function testEmptyInputStaysEmpty(): void
	{
		$this->assertSame([], IdentityOrgIndex::group([]));
	}
}
