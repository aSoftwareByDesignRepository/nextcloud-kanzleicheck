<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use PHPUnit\Framework\TestCase;

/**
 * Personen is not a sidebar item. An old address redirects admins onto
 * the Mandanten pill and everyone else away from that list.
 */
class PeopleDirectoryNavTest extends TestCase
{
	public function testPeopleIsNotInTheSidebarAndAdminsRedirect(): void
	{
		$src = (string)file_get_contents(dirname(__DIR__, 2) . '/lib/Controller/PageController.php');
		$viewsStart = strpos($src, 'private const VIEWS = [');
		$viewsEnd = strpos($src, '];', $viewsStart);
		$this->assertNotFalse($viewsStart);
		$this->assertNotFalse($viewsEnd);
		$views = substr($src, $viewsStart, $viewsEnd - $viewsStart);
		$this->assertStringNotContainsString("'people'", $views);
		$this->assertStringContainsString("'orgs'", $views);

		$indexStart = strpos($src, 'function index()');
		$indexEnd = strpos($src, 'function settings(');
		$this->assertNotFalse($indexStart);
		$this->assertNotFalse($indexEnd);
		$index = substr($src, $indexStart, $indexEnd - $indexStart);
		$this->assertStringContainsString("if (\$view === 'people')", $index);
		$this->assertStringContainsString('staffIsAdmin', $index);
		$this->assertStringContainsString('?view=orgs&tab=people', $index);
		$this->assertLessThan(
			strpos($index, 'new RedirectResponse'),
			strpos($index, 'staffIsAdmin'),
			'the admin check has to gate the redirect'
		);
		$peopleAt = strpos($index, "\$view === 'people'");
		$overviewAt = strpos($index, "\$view = 'overview'");
		$this->assertNotFalse($peopleAt);
		$this->assertNotFalse($overviewAt);
		$this->assertGreaterThan($peopleAt, $overviewAt, 'non-admins fall through to overview');

		$this->assertStringNotContainsString("=== 'people'", substr($src, strpos($src, 'foreach (self::VIEWS')));
		$this->assertStringContainsString("Util::addScript(Application::APP_ID, 'staff-directory')", $src);
	}
}
