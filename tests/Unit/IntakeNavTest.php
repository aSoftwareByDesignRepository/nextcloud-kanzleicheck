<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use PHPUnit\Framework\TestCase;

/**
 * Einreichungen is not a sidebar item. The old address redirects onto
 * the Dateien pill of Eingang.
 */
class IntakeNavTest extends TestCase
{
	public function testUploadsIsNotInTheSidebarAndRedirectsToFiles(): void
	{
		$src = (string)file_get_contents(dirname(__DIR__, 2) . '/lib/Controller/PageController.php');
		$viewsStart = strpos($src, 'private const VIEWS = [');
		$viewsEnd = strpos($src, '];', $viewsStart);
		$this->assertNotFalse($viewsStart);
		$this->assertNotFalse($viewsEnd);
		$views = substr($src, $viewsStart, $viewsEnd - $viewsStart);
		$this->assertStringNotContainsString("'uploads'", $views);
		$this->assertStringContainsString("'intake'", $views);

		$indexStart = strpos($src, 'function index()');
		$indexEnd = strpos($src, 'function settings(');
		$index = substr($src, $indexStart, $indexEnd - $indexStart);
		$this->assertStringContainsString("if (\$view === 'uploads')", $index);
		$this->assertStringContainsString('?view=intake&tab=files', $index);
		$this->assertLessThan(
			strpos($index, 'in_array($view, self::LEGACY_VIEWS, true)'),
			strpos($index, "\$view === 'uploads'"),
			'the uploads redirect happens before the legacy intake rewrite'
		);
		$this->assertStringContainsString("Util::addScript(Application::APP_ID, 'staff-intake')", $src);
	}
}
