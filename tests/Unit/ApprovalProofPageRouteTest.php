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
	/**
	 * Exhaustive enum-field inventory (r64 ratchet): every server-persisted
	 * enum field that can reach a web label position. A new field (or a new
	 * enum-labelled column) belongs here BEFORE a raw render can ship —
	 * this is the single maintained list, not scattered literals.
	 *
	 * Fields: approval state+confirm_method+requestedBy/decidedBy actor
	 * tokens+void reason literals, upload source/uploader+state, identity
	 * status, member role, device platform, license status, sync_binding
	 * state, org kind/state, req_item kind/state, doc_request state, task
	 * status/priority/portalVisibility, mail_outbox kind/state, intake_hold
	 * state, portal_form state, conversation state, message author_kind/
	 * author token, invoice status. Actor-token fields the API emits
	 * already-resolved (uploader, requestedBy, decidedBy via
	 * ActorResolver::displayName) are legitimately rendered and stay OUT
	 * of the JS ban; raw-token fields (author, lastAuthor, authorKind)
	 * are IN the ban — render only via the *Name variants.
	 */
	private const ENUM_LABEL_FIELDS = 'state|status|kind|priority|method|source|platform|type|severity|role|visibility|recurrence|domain|author|authorKind|confirmMethod|lastAuthor';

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
		require_once dirname(__DIR__, 2) . '/tests/Unit/Support/kernel_template_stubs.php';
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
			$this->assertStringContainsString('Vier-Augen-Prinzip', $html,
				"approval-proof must render the translated confirm-method label under de — raw 'four_eyes' enum reached the page");
			$this->assertStringNotContainsString('four_eyes', $html,
				"raw confirm-method enum rendered on the Decided row under de");
		}
		// e-mail-code method + void reason literals must localize too
		$_ = [
			'state' => 'void', 'fileName' => 'contract-scan.pdf', 'sha' => str_repeat('a', 64),
			'requestedBy' => 'staff@example.test', 'requestedAt' => '01.01.2026 10:00',
			'decidedBy' => 'system', 'decidedAt' => '02.01.2026 09:00',
			'method' => 'email_code', 'reason' => 'changed',
		];
		ob_start();
		include dirname(__DIR__, 2) . '/templates/staff/approval-proof.php';
		$html = (string)ob_get_clean();
		$this->assertStringContainsString('E-Mail-Code', $html, 'email_code method must localize under de');
		$this->assertStringContainsString('Dokument geändert', $html, 'void reason literal must localize under de');
		$this->assertStringNotContainsString('email_code', $html, 'raw method enum rendered under de');
		$this->assertStringNotContainsString('>changed<', $html, 'raw void-reason literal rendered under de');
		// free-text reject reasons stay verbatim (they are client prose, not enum)
		$_ = [
			'state' => 'rejected', 'fileName' => 'contract-scan.pdf', 'sha' => str_repeat('a', 64),
			'requestedBy' => 'staff@example.test', 'requestedAt' => '01.01.2026 10:00',
			'decidedBy' => 'portal-contact', 'decidedAt' => '02.01.2026 09:00',
			'method' => null, 'reason' => 'changed — not the right file',
		];
		ob_start();
		include dirname(__DIR__, 2) . '/templates/staff/approval-proof.php';
		$html = (string)ob_get_clean();
		$this->assertStringContainsString('changed — not the right file', $html,
			'reject free-text reason must render verbatim — the void-literal map must not mistranslate client prose');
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
		// identity status 'erased' (GdprService:85) must be in the map —
		// it was the r64 residue class instance on the People list badge.
		$this->assertContains('erased', $jsStates, "identity 'erased' status missing from STATE_LABEL");

		// Additional enum→msgid maps (descriptive msgids, enum ≠ msgid):
		// extract every t('…') literal each named map feeds a label from.
		$labelMsgids = [];
		// staff-app.js SOURCE_LABEL / PRESET_LABEL, portal-app.js PLATFORM_LABEL
		foreach ([
			'js/pages/staff-app.js' => ['SOURCE_LABEL', 'PRESET_LABEL'],
			'js/portal-app.js' => ['PLATFORM_LABEL'],
		] as $rel => $maps) {
			$js = (string)file_get_contents($root . '/' . $rel);
			foreach ($maps as $map) {
				$this->assertMatchesRegularExpression('/' . $map . '=\{(.*?)\};/s', $js, "$map missing in $rel");
				preg_match('/' . $map . '=\{(.*?)\};/s', $js, $mm2);
				preg_match_all("/t\\('([^']+)'\\)/", $mm2[1], $tm);
				$this->assertNotEmpty($tm[1], "$map in $rel maps no msgids — map body unreadable");
				foreach ($tm[1] as $msgid) {
					$labelMsgids[$msgid] = true;
				}
			}
		}
		// approval-proof.php $methodLabels + $reasonLabels (literal msgids only)
		$tpl = (string)file_get_contents($root . '/templates/staff/approval-proof.php');
		$tplMapKeys = [];
		foreach (['methodLabels', 'reasonLabels'] as $var) {
			$this->assertMatchesRegularExpression('/\$' . $var . '\s*=\s*\[(.*?)\];/s', $tpl, "\$$var map missing in approval-proof.php");
			preg_match('/\$' . $var . '\s*=\s*\[(.*?)\];/s', $tpl, $pm);
			preg_match_all('/\'([a-z_]+)\'\s*=>\s*\$l->t\(\'([^\']+)\'\)/', $pm[1], $pm2);
			$this->assertNotEmpty($pm2[1], "\$$var must map enum literals to literal msgids");
			$tplMapKeys[$var] = $pm2[1];
			foreach ($pm2[2] as $msgid) {
				$labelMsgids[$msgid] = true;
			}
		}
		// enum whitelist coverage: every confirm-method + upload-source +
		// device-platform + preset literal produced server-side has a map entry
		$approvalService = (string)file_get_contents($root . '/lib/Service/ApprovalService.php');
		preg_match_all("/setConfirmMethod\\('([a-z_]+)'\\)/", $approvalService, $cm);
		foreach (array_unique($cm[1]) as $m) {
			$this->assertContains($m, $tplMapKeys['methodLabels'], "confirm-method '$m' (ApprovalService) missing from approval-proof \$methodLabels");
		}
		$this->assertContains('four_eyes', $tplMapKeys['methodLabels'], 'reserved four_eyes confirm-method must have a msgid');
		$uploadService = (string)file_get_contents($root . '/lib/Service/UploadService.php');
		preg_match('/setSource\(in_array\(\$source,\s*\[([^\]]+)\]/s', $uploadService, $sw);
		$this->assertNotEmpty($sw[1] ?? '', 'upload source whitelist unreadable');
		preg_match_all("/'([a-z_]+)'/", $sw[1], $sv);
		$staffJs2 = (string)file_get_contents($root . '/js/pages/staff-app.js');
		preg_match('/SOURCE_LABEL=\{(.*?)\};/s', $staffJs2, $slm);
		preg_match_all("/([a-z_]+):\\(\\)=>t\\('/", $slm[1] ?? '', $slk);
		foreach ($sv[1] as $src) {
			$this->assertContains($src, $slk[1] ?? [], "upload source '$src' missing from SOURCE_LABEL");
		}
		$deviceService = (string)file_get_contents($root . '/lib/Service/DeviceService.php');
		preg_match('/in_array\(\$platform,\s*\[([^\]]+)\]/s', $deviceService, $pw);
		preg_match_all("/'([a-z_]+)'/", $pw[1] ?? '', $pv);
		$portalJs = (string)file_get_contents($root . '/js/portal-app.js');
		preg_match('/PLATFORM_LABEL=\{(.*?)\};/s', $portalJs, $plm);
		preg_match_all("/([a-z_]+):\\(\\)=>t\\('/", $plm[1] ?? '', $plk);
		foreach ($pv[1] as $plat) {
			$this->assertContains($plat, $plk[1] ?? [], "device platform '$plat' missing from PLATFORM_LABEL");
		}
		$presetCatalog = (string)file_get_contents($root . '/lib/Service/PresetCatalog.php');
		preg_match("/IDS\\s*=\\s*\\[([^\\]]+)\\]/s", $presetCatalog, $pi);
		preg_match_all("/'([a-z_]+)'/", $pi[1] ?? '', $pik);
		preg_match('/PRESET_LABEL=\{(.*?)\};/s', $staffJs2, $prm);
		preg_match_all("/([a-z_]+):\\(\\)=>t\\('/", $prm[1] ?? '', $prk);
		foreach ($pik[1] as $preset) {
			$this->assertContains($preset, $prk[1] ?? [], "preset '$preset' missing from PRESET_LABEL");
		}

		foreach (glob($root . '/l10n/*.json') ?: [] as $catalogPath) {
			$locale = basename($catalogPath, '.json');
			$catalog = json_decode((string)file_get_contents($catalogPath), true, 512, JSON_THROW_ON_ERROR)['translations'];
			foreach ($jsStates as $s) {
				$this->assertArrayHasKey($s, $catalog, "$locale catalog missing msgid '$s' (rendered enum label)");
				$this->assertNotSame('', trim((string)$catalog[$s]), "$locale msgid '$s' has an empty translation");
			}
			foreach (array_keys($labelMsgids) as $msgid) {
				$this->assertArrayHasKey($msgid, $catalog, "$locale catalog missing label msgid '$msgid'");
				$this->assertNotSame('', trim((string)$catalog[$msgid]), "$locale label msgid '$msgid' has an empty translation");
			}
		}
	}

	/**
	 * No raw enum in label positions: badge()/esc()/textContent sites that
	 * feed a *.<enum field> straight into visible text are the class
	 * signature — all label renders go through *Label() maps. The field set
	 * is ENUM_LABEL_FIELDS (the exhaustive inventory), not only the fields
	 * that once regressed. A `// enumraw:ok` comment on the source line
	 * waives a verbatim-by-contract site (e.g. staff-authored role_label,
	 * a control's type= attribute) — the waiver is the audit trail.
	 */
	public function testJsHasNoRawEnumLabels(): void
	{
		$root = dirname(__DIR__, 2);
		$fields = self::ENUM_LABEL_FIELDS;
		foreach (['js/pages/staff-app.js', 'js/portal-app.js'] as $rel) {
			foreach (file($root . '/' . $rel, FILE_IGNORE_NEW_LINES) ?: [] as $ln => $line) {
				if (str_contains($line, 'enumraw:ok')) {
					continue; // verbatim-by-contract waiver — see class note
				}
				$this->assertDoesNotMatchRegularExpression(
					'/badge\\([^,]+,\\s*(?!(?:state|source|platform|preset|method|reason)Label\\b)[a-zA-Z_$]+\\.(' . $fields . ')\\b/',
					$line, "$rel:" . ($ln + 1) . " feeds a raw enum into badge() label position");
				$this->assertDoesNotMatchRegularExpression(
					'/esc\\(\\s*(?!(?:state|source|platform|preset|method|reason)Label\\b)[a-zA-Z_$]+\\.(' . $fields . ')\\b/',
					$line, "$rel:" . ($ln + 1) . " feeds a raw enum into esc() label position");
				$this->assertDoesNotMatchRegularExpression(
					'/textContent=(?!.*Label\\()[a-zA-Z_$]+\\.(' . $fields . ')\\b/',
					$line, "$rel:" . ($ln + 1) . " feeds a raw enum into textContent label position");
			}
		}
		$staff = (string)file_get_contents($root . '/js/pages/staff-app.js');
		$this->assertStringContainsString("syncChip(b.state)", $staff);
		$this->assertMatchesRegularExpression(
			'/SYNC_CHIP\\[state\\]\\|\\|\\[\'neutral\',\\(\\)=>stateLabel\\(state\\)\\]/',
			$staff, 'syncChip fallback must translate unknown states via stateLabel, not render raw');
	}

	/**
	 * PHP-side twin: templates must never print an enum-typed view key raw.
	 * Resolved labels ($stateLabel/$methodLabel/$reasonLabel, displayName'd
	 * actors) are the only legit render of these fields.
	 */
	public function testTemplatesHaveNoRawEnumLabels(): void
	{
		$root = dirname(__DIR__, 2);
		$tpl = (string)file_get_contents($root . '/templates/staff/approval-proof.php');
		foreach (['state', 'method', 'source', 'platform', 'kind', 'status', 'priority'] as $key) {
			$this->assertDoesNotMatchRegularExpression(
				'/p\\([^)]*\\$_\\[\'' . $key . '\'\\]/', $tpl,
				"approval-proof.php prints view key '$key' raw — route it through a label map first");
		}
	}
}
