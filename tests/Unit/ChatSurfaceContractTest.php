<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use PHPUnit\Framework\TestCase;

/**
 * Staff chat surface contracts that unit-level PHP cannot execute:
 * the attachment href must include the app base (a root-absolute
 * /api/portal link 404s), the draft paint must stay width-neutral,
 * and sent italics must override Nextcloud's global `em` rule.
 */
class ChatSurfaceContractTest extends TestCase
{
	private string $root;

	protected function setUp(): void
	{
		$this->root = dirname(__DIR__, 2);
	}

	public function testStaffChatUsesTheGuestColumn(): void
	{
		$js = (string)file_get_contents($this->root . '/js/pages/staff-app.js');
		$css = (string)file_get_contents($this->root . '/css/app.css');
		$page = (string)file_get_contents($this->root . '/lib/Controller/PageController.php');
		$api = (string)file_get_contents($this->root . '/lib/Controller/StaffApiController.php');
		$this->assertStringContainsString("Util::addScript(Application::APP_ID, 'chat-transcript')", $page);
		$this->assertLessThan(
			strpos($page, "AssetRegistrar::register("),
			strpos($page, "Util::addScript(Application::APP_ID, 'chat-transcript')")
		);
		$this->assertStringContainsString('kzc-staffchat', $js);
		$this->assertStringContainsString('kzc-fieldpill', $js);
		$this->assertStringContainsString('kzc-pinbar', $js);
		$this->assertStringContainsString('KzcChatTranscript.step', $js);
		$this->assertStringContainsString("id='kzc-hits'", $js);
		$this->assertStringNotContainsString('kzc-pinbanner', $js);
		$this->assertStringContainsString("'/api/portal/orgs/'+orgId+'/transcript'", $js);
		$this->assertStringContainsString("'pinned' => array_map", $api);
		$this->assertStringContainsString('function transcript(int $orgId): DataDownloadResponse', $api);
		$this->assertStringContainsString('ChatTranscript::who(', $api);
		$this->assertStringContainsString('.kzc-staffchat .kzc-fieldpill', $css);
		$this->assertStringContainsString('border-radius:var(--kzc-radius-md,12px)', $css);
		$this->assertStringContainsString("t('Chat')+' - '+name", $js);
		$this->assertStringNotContainsString("tb('link'", $js);
		$portal = (string)file_get_contents($this->root . '/js/portal-app.js');
		$this->assertStringContainsString("if(m.uploadId||m.fileId){\n    const fileUrl=base+'/api/portal/orgs/'+orgId+'/chat/files/'+m.id;", $js);
		$this->assertStringContainsString("{id:'download',label:t('Download')", $js);
		$this->assertStringContainsString("if(m.uploadId||m.fileId){\n    const fileUrl=base+'/portal/api/orgs/'+org+'/chat/files/'+m.id;", $portal);
		$this->assertStringContainsString("{id:'download',label:t('Download')", $portal);
		$this->assertStringContainsString('outline:none !important;outline-offset:0 !important;box-shadow:none !important;border:0 !important;', $css);
	}

	public function testStaffAttachmentHrefUsesAppBase(): void
	{
		$js = (string)file_get_contents($this->root . '/js/pages/staff-app.js');
		$this->assertStringContainsString(
			"const url=base+'/api/portal/orgs/'+orgId+'/chat/files/'+m.id;",
			$js
		);
		$this->assertStringNotContainsString("const url='/api/portal/orgs/'+orgId+'/chat/files/'+m.id;", $js);
	}

	public function testPortalAttachmentHrefUsesAppBase(): void
	{
		$js = (string)file_get_contents($this->root . '/js/portal-app.js');
		$this->assertStringContainsString(
			"const url=base+'/portal/api/orgs/'+org+'/chat/files/'+m.id;",
			$js
		);
	}

	public function testDraftItalicIsWidthNeutralAndSelectionHidesTextareaGlyphs(): void
	{
		$css = (string)file_get_contents($this->root . '/css/app.css');
		$this->assertStringContainsString('.kzc-cm-paint .kzc-cm-i{font-weight:inherit;font-style:normal;color:inherit;', $css);
		$this->assertStringNotContainsString('.kzc-cm-paint .kzc-cm-i{font-style:italic', $css);
		$this->assertStringContainsString('.kzc-cm-paint .kzc-cm-b{font-weight:inherit;font-style:normal;color:inherit;', $css);
		$this->assertStringContainsString('.kzc-cm-stack>.kzc-textarea::selection{color:transparent;', $css);
	}

	public function testSentItalicOverridesNextcloudEmRule(): void
	{
		$css = (string)file_get_contents($this->root . '/css/app.css');
		$this->assertStringContainsString(
			':is(.kzc-msg__body, .kzc-msg__quote, .kzc-replyto__text) em{font-style:italic;color:inherit;}',
			$css
		);
	}

	public function testChatDownloadsUseSafeDisposition(): void
	{
		foreach ([
			'lib/Controller/StaffApiController.php',
			'lib/Controller/PortalApiController.php',
			'lib/Controller/CompanionController.php',
		] as $rel) {
			$src = (string)file_get_contents($this->root . '/' . $rel);
			$this->assertStringContainsString('contentDispositionAttachment(', $src, $rel);
			$this->assertStringNotContainsString('rawurlencode($node->getName())', $src, $rel);
		}
	}
}
