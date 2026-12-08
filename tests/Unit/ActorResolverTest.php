<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\AppInfo\Application;
use OCA\KanzleiCheck\Db\IdentityMapper;
use OCA\KanzleiCheck\Db\UploadLinkMapper;
use OCA\KanzleiCheck\Service\ActorResolver;
use OCP\IL10N;
use OCP\IUserManager;
use OCP\L10N\IFactory;
use PHPUnit\Framework\TestCase;

/** Actor strings: portal:<id> can never collide with an NC uid (':' illegal). */
class ActorResolverTest extends TestCase
{
	public function testPortalActor(): void
	{
		$this->assertSame('portal:42', ActorResolver::portal(42));
		$this->assertTrue(ActorResolver::isPortalActor('portal:42'));
		$this->assertFalse(ActorResolver::isPortalActor('alice'));
	}

	public function testPortalIdExtraction(): void
	{
		$this->assertSame(42, ActorResolver::portalId('portal:42'));
		$this->assertNull(ActorResolver::portalId('alice'));
		$this->assertNull(ActorResolver::portalId('portal:'));
		$this->assertNull(ActorResolver::portalId('portal:x12'));
		$this->assertNull(ActorResolver::portalId('portal:12x'));
		$this->assertNull(ActorResolver::portalId('portal:42 evil'));
	}

	public function testSystemAndUlink(): void
	{
		$this->assertSame('system:scheduler', ActorResolver::system('scheduler'));
		$this->assertSame('ulink:7', ActorResolver::ulink(7));
	}

	/**
	 * r65 pin: the 'intake:' actor label must resolve through the app
	 * catalog — displayName() is the wire boundary feeding chat/conversation
	 * labels on staff AND portal surfaces, so a raw English literal here
	 * renders locale-blind at core-flow frequency (every inbound member mail
	 * with a body, IntakeMailService). Verdict kzc-r65-intake-actor-label.
	 */
	public function testIntakeLabelResolvesViaL10n(): void
	{
		$l10n = $this->createMock(IL10N::class);
		$l10n->method('t')->willReturnCallback(
			fn(string $t): string => $t === 'e-mail intake' ? 'E-Mail-Eingang' : $t
		);
		$factory = $this->createMock(IFactory::class);
		$factory->expects($this->once())->method('get')
			->with(Application::APP_ID)->willReturn($l10n);
		$r = new ActorResolver(
			$this->createMock(IUserManager::class),
			$this->createMock(IdentityMapper::class),
			$this->createMock(UploadLinkMapper::class),
			$factory,
		);
		$this->assertSame('E-Mail-Eingang', $r->displayName('intake:9f86d081'),
			"intake: actor label must come from the catalog, never a raw literal");
	}

	/**
	 * Ratchet: the 'e-mail intake' msgid literal may only ever appear inside
	 * a ->t('e-mail intake') call in lib/ — a bare return/assign is the
	 * regression signature. Plus the msgid must stay translated in every
	 * shipped catalog (source-scan pin, same mechanism as the r64 enum ban).
	 */
	public function testEmailIntakeLiteralOnlyInsideTCall(): void
	{
		$root = dirname(__DIR__, 2);
		$files = new \RecursiveIteratorIterator(
			new \RecursiveDirectoryIterator($root . '/lib', \FilesystemIterator::SKIP_DOTS)
		);
		$hits = 0;
		foreach ($files as $f) {
			if ($f->getExtension() !== 'php') {
				continue;
			}
			foreach (file($f->getPathname(), FILE_IGNORE_NEW_LINES) ?: [] as $ln => $line) {
				if (!str_contains($line, "'e-mail intake'")) {
					continue;
				}
				$hits++;
				$this->assertMatchesRegularExpression(
					"/->t\(\s*'e-mail intake'\s*\)/", $line,
					substr($f->getPathname(), strlen($root) + 1) . ':' . ($ln + 1)
					. " emits 'e-mail intake' outside a ->t() call — locale-blind label");
			}
		}
		$this->assertGreaterThan(0, $hits, 'intake-label msgid vanished from lib/ — pin lost its target');
		foreach (glob($root . '/l10n/*.json') ?: [] as $path) {
			$cat = json_decode((string)file_get_contents($path), true, 512, JSON_THROW_ON_ERROR)['translations'];
			$this->assertArrayHasKey('e-mail intake', $cat, basename($path) . ' missing intake-label msgid');
			$this->assertNotSame('', trim((string)$cat['e-mail intake']), basename($path) . " has an empty 'e-mail intake' translation");
		}
	}
}
