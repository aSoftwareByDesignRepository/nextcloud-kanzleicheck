<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Settings\SettingsSectionCatalog;
use PHPUnit\Framework\TestCase;

/**
 * Retired settings URLs redirect to general with a catalog fragment.
 * Each assertion kills one mutant of retiredLocation(): wrong fragment,
 * user-supplied slug in the Location, header splitting, empty base URL.
 */
class SettingsSectionRedirectTest extends TestCase
{
	private const GENERAL = '/index.php/apps/kanzleicheck/settings/general';

	public function testAccessLandsOnItsSection(): void
	{
		$this->assertSame(
			self::GENERAL . '#kzc-settings-access',
			SettingsSectionCatalog::retiredLocation(self::GENERAL, 'access')
		);
	}

	public function testDocumentsLandsOnItsSection(): void
	{
		$this->assertSame(
			self::GENERAL . '#kzc-settings-documents',
			SettingsSectionCatalog::retiredLocation(self::GENERAL, 'documents')
		);
	}

	public function testDiagnosticsLandsOnItsSection(): void
	{
		$this->assertSame(
			self::GENERAL . '#kzc-settings-diagnostics',
			SettingsSectionCatalog::retiredLocation(self::GENERAL, 'diagnostics')
		);
	}

	public function testLiveAndUnknownSlugsAreNotRetired(): void
	{
		foreach (['general', 'mail', 'license', 'transfer', 'about', '', 'nope', 'documents/../evil', "documents\n"] as $section) {
			$this->assertNull(
				SettingsSectionCatalog::retiredLocation(self::GENERAL, $section),
				$section === '' ? 'empty slug' : $section
			);
		}
	}

	public function testLiveCatalogMatchesThePagesThatStay(): void
	{
		$this->assertSame(
			['general', 'mail', 'license', 'transfer', 'about'],
			array_keys(SettingsSectionCatalog::SECTIONS)
		);
		$this->assertTrue(SettingsSectionCatalog::isLive('general'));
		$this->assertFalse(SettingsSectionCatalog::isLive('access'));
		$this->assertFalse(SettingsSectionCatalog::isLive('documents'));
		$this->assertFalse(SettingsSectionCatalog::isLive('diagnostics'));
		$this->assertFalse(SettingsSectionCatalog::isLive(''));
	}

	public function testEmptyOrSplitBaseUrlIsRefused(): void
	{
		$this->assertNull(SettingsSectionCatalog::retiredLocation('', 'documents'));
		$this->assertNull(SettingsSectionCatalog::retiredLocation(self::GENERAL . '#other', 'documents'));
		$this->assertNull(SettingsSectionCatalog::retiredLocation(self::GENERAL . "\r\nX: y", 'documents'));
		$this->assertNull(SettingsSectionCatalog::retiredLocation(self::GENERAL . "\nSet-Cookie: x", 'diagnostics'));
	}

	public function testFragmentIsTheCatalogIdNotTheRequestSlug(): void
	{
		$location = SettingsSectionCatalog::retiredLocation(self::GENERAL, 'documents');
		$this->assertIsString($location);
		$this->assertStringEndsWith('#kzc-settings-documents', $location);
		$this->assertStringNotContainsString('#documents', $location);
	}
}
