<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Service\PresetCatalog;
use PHPUnit\Framework\TestCase;

/** Preset labels are chrome: de stays de, every unsupported/non-German
 * client locale resolves to English, and legacy clients without a locale
 * signal keep the historical German default. */
class PresetCatalogLabelLangTest extends TestCase
{
	public function testResolveLabelLang(): void
	{
		$catalog = new PresetCatalog();
		$this->assertSame('de', $catalog->resolveLabelLang(null, null));
		$this->assertSame('de', $catalog->resolveLabelLang('de-DE,de;q=0.9'));
		$this->assertSame('en', $catalog->resolveLabelLang('en-US,en;q=0.9'));
		$this->assertSame('en', $catalog->resolveLabelLang('tr'));
		$this->assertSame('en', $catalog->resolveLabelLang('', 'en'));
		$this->assertSame('de', $catalog->resolveLabelLang('', 'de'));
	}
}
