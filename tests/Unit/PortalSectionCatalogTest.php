<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Portal\PortalSectionCatalog;
use OCA\KanzleiCheck\Service\IconCatalog;
use PHPUnit\Framework\TestCase;

/**
 * The logged-in client menu is this catalog: Home (the consolidated
 * to-do stack) first, then Chat/Documents/Tasks/Settings. The template
 * and portal-app.js must follow it; portal_landing picks the entry view.
 */
class PortalSectionCatalogTest extends TestCase
{
	public function testSectionsAreStartChatDocumentsTasksSettings(): void
	{
		$ids = PortalSectionCatalog::ids();
		self::assertSame(['start', 'chat', 'docs', 'tasks', 'settings'], $ids);
		$labels = array_map(static fn (array $s): string => $s['label'], PortalSectionCatalog::sections());
		self::assertSame(['Home', 'Chat', 'Documents', 'Tasks', 'Settings'], $labels);
		self::assertNotContains('more', $ids);
	}

	public function testEveryIconExistsOrIsThePortalChatGlyph(): void
	{
		foreach (PortalSectionCatalog::sections() as $section) {
			if ($section['icon'] === 'chat') {
				self::assertArrayNotHasKey('chat', array_flip(IconCatalog::names()));
				continue;
			}
			self::assertTrue(IconCatalog::has($section['icon']), $section['id'] . ' icon ' . $section['icon']);
		}
		self::assertTrue(IconCatalog::has('shield'));
		self::assertTrue(IconCatalog::has('menu'));
	}

	public function testTemplateRendersTheCatalogAndNotTheOldTabBar(): void
	{
		$tpl = (string)file_get_contents(dirname(__DIR__, 2) . '/templates/portal/app.php');
		self::assertStringContainsString('PortalSectionCatalog::sections()', $tpl);
		self::assertStringContainsString('data-kzc-sections', $tpl);
		self::assertStringContainsString("script(\$appId, 'portal-nav');", $tpl);
		self::assertStringContainsString("script(\$appId, 'portal-tasks');", $tpl);
		$nav = strpos($tpl, "script(\$appId, 'portal-nav');");
		$tasks = strpos($tpl, "script(\$appId, 'portal-tasks');");
		$app = strpos($tpl, "script(\$appId, 'portal-app');");
		self::assertIsInt($nav);
		self::assertIsInt($tasks);
		self::assertIsInt($app);
		self::assertLessThan($app, $nav, 'portal-nav.js must load before portal-app.js');
		self::assertLessThan($app, $tasks, 'portal-tasks.js must load before portal-app.js');
		self::assertStringNotContainsString('kzc-tabbar', $tpl);
		self::assertStringNotContainsString('data-view="more"', $tpl);
		self::assertStringNotContainsString("t('More')", $tpl);
		foreach (PortalSectionCatalog::ids() as $id) {
			self::assertStringContainsString('data-view=', $tpl);
			self::assertMatchesRegularExpression('/data-view="<\?php p\(\$sid\); \?>"/', $tpl);
		}
		self::assertStringContainsString('id="kzc-portal-nav"', $tpl);
		self::assertStringContainsString('id="kzc-portal-nav-toggle"', $tpl);
		self::assertStringContainsString('aria-controls="kzc-portal-nav"', $tpl);
	}

	public function testClientScriptKeepsAViewForEverySectionAndDropsMore(): void
	{
		$js = (string)file_get_contents(dirname(__DIR__, 2) . '/js/portal-app.js');
		self::assertStringContainsString('tasks:viewTasks', $js);
		self::assertStringContainsString('settings:viewSettings', $js);
		self::assertStringNotContainsString('viewMore', $js);
		self::assertStringNotContainsString("t('More')", $js);
		self::assertStringContainsString("t('Tasks')", $js);
		self::assertStringContainsString("t('Settings')", $js);
		self::assertStringContainsString('/tasks', $js);
		self::assertStringContainsString('KzcPortalTasks.arrange', $js);
		self::assertStringNotContainsString('boardOrder', $js);
		self::assertStringNotContainsString("api('/portal/api/orgs/'+org+'/tasks')", $this->settingsBody($js));
	}

	/** The settings painter must not fetch the tasks list. */
	private function settingsBody(string $js): string
	{
		$start = strpos($js, 'async function viewSettings()');
		$end = strpos($js, 'async function viewTasks()');
		self::assertNotFalse($start);
		if ($end === false || $end < $start) {
			$end = strpos($js, 'document.querySelectorAll(\'.kzc-nav__link[data-view]\')', $start);
		}
		self::assertNotFalse($end);
		self::assertGreaterThan($start, $end);
		return substr($js, $start, $end - $start);
	}
}
