<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use PHPUnit\Framework\TestCase;

/**
 * US-P23 regression (seed approval-proof-json-blob-dead-page-route):
 * the printable proof page must stay wired — staff "Proof" opens the
 * chrome'd TemplateResponse page, never the raw JSON blob again.
 */
class ApprovalProofPageRouteTest extends TestCase
{
	private function routes(): array
	{
		$map = [];
		foreach ((include dirname(__DIR__, 2) . '/appinfo/routes.php')['routes'] as $r) {
			$map[$r['name']] = $r;
		}
		return $map;
	}

	public function testProofPageRouteIsWired(): void
	{
		$route = $this->routes()['page#approvalProof'] ?? null;
		$this->assertNotNull($route, 'page#approvalProof route missing — proof page is dead code again');
		$this->assertSame('/approvals/{id}/proof', $route['url']);
		$this->assertSame('GET', $route['verb']);
		$this->assertSame('\d+', $route['requirements']['id'] ?? null);
	}

	public function testControllerMethodKeepsPageGuardPosture(): void
	{
		$src = file_get_contents(dirname(__DIR__, 2) . '/lib/Controller/PageController.php');
		$this->assertMatchesRegularExpression(
			'/#\[NoAdminRequired\]\s*#\[NoCSRFRequired\]\s*public function approvalProof\(int \$id\): TemplateResponse/',
			$src,
			'approvalProof lost its page-route attributes (staff door lives in StaffAccessMiddleware, not the admin flag)'
		);
		$this->assertStringContainsString('staff/approval-proof', $src);
		$this->assertFileExists(dirname(__DIR__, 2) . '/templates/staff/approval-proof.php');
	}

	public function testStaffJsOpensPageNotJsonBlob(): void
	{
		$js = file_get_contents(dirname(__DIR__, 2) . '/js/pages/staff-app.js');
		$this->assertStringContainsString("'/approvals/'+", $js, 'Proof anchor must point at the page route');
		$this->assertStringNotContainsString("'/api/portal/approvals/'+a.id+'/proof'", $js,
			'Proof anchor reverted to the raw JSONResponse blob (dead surface for humans)');
	}

	/**
	 * Seed proof-page-state-enum-untranslated: the Status row must render the
	 * catalog label for the user's locale, never the raw DB enum.
	 */
	public function testProofPageRendersTranslatedStateLabelUnderDe(): void
	{
		require_once dirname(__DIR__, 2) . '/tests/Unit/Support/template_stubs.php';
		$catalog = json_decode(
			(string)file_get_contents(dirname(__DIR__, 2) . '/l10n/de.json'),
			true, 512, JSON_THROW_ON_ERROR
		)['translations'];
		$l = new class ($catalog) {
			/** @param array<string, string> $map */
			public function __construct(private array $map) {
			}

			public function t(string $text, array $parameters = []): string {
				return $this->map[$text] ?? $text;
			}
		};

		foreach (['pending' => 'wartend', 'approved' => 'genehmigt', 'rejected' => 'abgelehnt', 'withdrawn' => 'zurückgezogen'] as $state => $deLabel) {
			$_ = [
				'state' => $state, 'fileName' => 'contract-scan.pdf', 'sha' => str_repeat('a', 64),
				'requestedBy' => 'client@example.test', 'requestedAt' => '01.01.2026 10:00',
				'decidedBy' => 'staff@example.test', 'decidedAt' => '02.01.2026 09:00',
				'method' => 'four_eyes', 'reason' => null,
			];
			ob_start();
			include dirname(__DIR__, 2) . '/templates/staff/approval-proof.php';
			$html = (string)ob_get_clean();
			$this->assertStringContainsString($deLabel, $html,
				"approval-proof must render '$deLabel' for state '$state' under de — raw enum reached the localized proof page");
			$this->assertStringNotContainsString('<b>' . $state . '</b>', $html,
				"raw enum '$state' rendered as the Status value under de");
		}
	}

	/**
	 * Coverage pin: every enum literal rendered on a user surface has a msgid
	 * in every shipped catalog. Sources: ApprovalService setState literals,
	 * RequestService/FormService/IdentityService/OrgService enums, SyncBinding
	 * ST_* constants, license statuses, and the JS STATE_LABEL maps.
	 */
	public function testEveryRenderedEnumHasMsgidInEveryCatalog(): void
	{
		$root = dirname(__DIR__, 2);
		$approvalService = (string)file_get_contents($root . '/lib/Service/ApprovalService.php');
		preg_match_all("/setState\\('([a-z_]+)'\\)/", $approvalService, $m);
		$approvalStates = array_values(array_unique($m[1]));
		sort($approvalStates);
		$this->assertSame(['approved', 'pending', 'rejected', 'void', 'withdrawn'], $approvalStates,
			'approval state enum drifted — extend the template map + catalogs for the new literal');

		$staffJs = (string)file_get_contents($root . '/js/pages/staff-app.js');
		preg_match('/STATE_LABEL=\{(.*?)\};/s', $staffJs, $mm);
		$this->assertNotEmpty($mm[1] ?? '', 'STATE_LABEL map missing in staff-app.js');
		preg_match_all("/([a-z_]+):\\(\\)=>t\\('([a-z_]+)'\\)/", $mm[1], $lm);
		$jsStates = $lm[1];
		foreach ($approvalStates as $s) {
			$this->assertContains($s, $jsStates, "approval state '$s' missing from staff STATE_LABEL map");
		}
		// enum -> literal msgid must be identical (label maps the enum itself)
		foreach ($lm[1] as $i => $enum) {
			$this->assertSame($enum, $lm[2][$i],
				"STATE_LABEL['$enum'] must map to the same-literal msgid — no indirection");
		}

		foreach (glob($root . '/l10n/*.json') ?: [] as $catalogPath) {
			$locale = basename($catalogPath, '.json');
			$catalog = json_decode((string)file_get_contents($catalogPath), true, 512, JSON_THROW_ON_ERROR)['translations'];
			foreach ($jsStates as $s) {
				$this->assertArrayHasKey($s, $catalog, "$locale catalog missing msgid '$s' (rendered enum label)");
				$this->assertNotSame('', trim((string)$catalog[$s]), "$locale msgid '$s' has an empty translation");
			}
		}
	}

	/**
	 * No raw enum in label positions: badge()/esc()/string-concat sites that
	 * feed a *.state/*.status/*.kind/*.priority straight into visible text are
	 * the class signature — all label renders must go through stateLabel().
	 */
	public function testJsHasNoRawEnumLabels(): void
	{
		$root = dirname(__DIR__, 2);
		foreach (['js/pages/staff-app.js', 'js/portal-app.js'] as $rel) {
			$js = (string)file_get_contents($root . '/' . $rel);
			$this->assertDoesNotMatchRegularExpression(
				'/badge\\([^,]+,\\s*(?!stateLabel)[a-zA-Z_$]+\\.(state|status|kind|priority)\\)/',
				$js, "$rel still feeds a raw enum into badge() label position");
			$this->assertDoesNotMatchRegularExpression(
				'/esc\\(\\s*(?!stateLabel)[a-zA-Z_$]+\\.(state|status|kind|priority)\\)/',
				$js, "$rel still feeds a raw enum into esc() label position");
			$this->assertDoesNotMatchRegularExpression(
				'/textContent=(?!stateLabel)[a-zA-Z_$]+\\.(state|status|kind)\\b/',
				$js, "$rel still feeds a raw enum into textContent label position");
		}
		$staff = (string)file_get_contents($root . '/js/pages/staff-app.js');
		$this->assertStringContainsString("syncChip(b.state)", $staff);
		$this->assertMatchesRegularExpression(
			'/SYNC_CHIP\\[state\\]\\|\\|\\[\'neutral\',\\(\\)=>stateLabel\\(state\\)\\]/',
			$staff, 'syncChip fallback must translate unknown states via stateLabel, not render raw');
	}
}
