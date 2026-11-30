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
}
