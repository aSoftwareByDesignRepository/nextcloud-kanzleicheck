<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Db\Org;
use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Service\DocumentService;
use OCA\KanzleiCheck\Service\SettingsService;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

/**
 * FM-01/02/03: configured folder resolvers, per-level listing and
 * node-identity confinement of the managed inbox.
 */
class DocumentServiceTreeTest extends TestCase
{
	private IRootFolder&MockObject $root;
	private SettingsService&MockObject $settings;
	private DocumentService $svc;

	protected function setUp(): void
	{
		$this->root = $this->createMock(IRootFolder::class);
		$this->settings = $this->createMock(SettingsService::class);
		$this->svc = new DocumentService($this->root, $this->settings);
	}

	/** Folder mock whose get() resolves children by name. */
	private function dir(int $id, string $path, array $children = []): Folder&MockObject
	{
		$f = $this->createMock(Folder::class);
		$f->method('getId')->willReturn($id);
		$f->method('getPath')->willReturn($path);
		$f->method('getName')->willReturn(basename($path));
		$f->method('get')->willReturnCallback(function (string $name) use ($children) {
			if (!isset($children[$name])) {
				throw new \OCP\Files\NotFoundException();
			}
			return $children[$name];
		});
		$f->method('getDirectoryListing')->willReturn(array_values($children));
		$f->method('nodeExists')->willReturnCallback(fn (string $n) => isset($children[$n]));
		return $f;
	}

	private function file(int $id, string $path): File&MockObject
	{
		$f = $this->createMock(File::class);
		$f->method('getId')->willReturn($id);
		$f->method('getPath')->willReturn($path);
		$f->method('getName')->willReturn(basename($path));
		$f->method('getSize')->willReturn(100);
		$f->method('getMTime')->willReturn(1700000000);
		$f->method('getMimeType')->willReturn('application/pdf');
		return $f;
	}

	private function setConfig(?string $published, ?string $inbox): void
	{
		$this->settings->method('getNullable')->willReturnCallback(
			fn (string $k) => match ($k) {
				'docs_published_folder' => $published,
				'docs_inbox_folder' => $inbox,
				default => null,
			});
	}

	public function testListingFoldersFirstAndInboxHiddenByIdentity(): void
	{
		$this->setConfig(null, null);
		$eingang = $this->dir(20, '/r/org/Eingang');
		$ablage = $this->dir(21, '/r/org/Dokumente/Ablage', [$this->file(90, '/r/org/Dokumente/Ablage/inner.pdf')]);
		$published = $this->dir(10, '/r/org/Dokumente', [
			'Zebra' => $this->dir(22, '/r/org/Dokumente/Zebra'),
			'Ablage' => $ablage,
			'b.pdf' => $this->file(30, '/r/org/Dokumente/b.pdf'),
			'A.pdf' => $this->file(31, '/r/org/Dokumente/A.pdf'),
		]);
		// sibling also named "Dokumente" outside — irrelevant here
		$org = $this->dir(5, '/r/org', ['Eingang' => $eingang, 'Dokumente' => $published]);

		$level = $this->svc->listing($org, null);
		$this->assertSame('', $level['path']);
		$this->assertSame(['Ablage', 'Zebra'], array_column($level['folders'], 'name')); // natural sort
		$this->assertSame(['A.pdf', 'b.pdf'], array_column($level['files'], 'name')); // same mtime → name
		$this->assertSame('Ablage', $level['folders'][0]['name']);
		$this->assertSame(21, $level['folders'][0]['nodeId']);

		// drill into subdir — inbox stays invisible only inside org root;
		// the published listing never shows it
		$sub = $this->svc->listing($org, 'Ablage');
		$this->assertSame('Ablage', $sub['path']);
		$this->assertSame(['inner.pdf'], array_column($sub['files'], 'name'));
	}

	public function testListingRejectsTraversalAndTooDeep(): void
	{
		$this->setConfig(null, null);
		$published = $this->dir(10, '/r/org/Dokumente', ['x' => $this->file(1, '/r/org/Dokumente/x')]);
		$org = $this->dir(5, '/r/org', ['Dokumente' => $published]);

		$rejections = 0;
		foreach (['../x', 'a/../b', 'a//b', 'nope'] as $bad) {
			try {
				$this->svc->listing($org, $bad);
				$this->fail("expected 404 for $bad");
			} catch (NotFoundException) {
				$rejections++;
			}
		}
		// path that is a File, not a folder
		try {
			$this->svc->listing($org, 'x');
			$this->fail('file path must 404');
		} catch (NotFoundException) {
			$rejections++;
		}
		$this->assertSame(5, $rejections);
	}

	public function testConfiguredNamesTakePrecedenceOverLegacy(): void
	{
		$this->setConfig('Ablage/Freigabe', 'Post');
		$post = $this->dir(20, '/r/org/Post');
		$legacyEingang = $this->dir(21, '/r/org/Eingang');
		$freigabe = $this->dir(30, '/r/org/Ablage/Freigabe');
		$ablage = $this->dir(29, '/r/org/Ablage', ['Freigabe' => $freigabe]);
		$legacyDocs = $this->dir(28, '/r/org/Dokumente');
		$org = $this->dir(5, '/r/org', [
			'Post' => $post, 'Eingang' => $legacyEingang, 'Ablage' => $ablage, 'Dokumente' => $legacyDocs,
		]);

		$this->assertSame($freigabe, $this->svc->publishedFolder($org, false));
		$this->assertSame($post, $this->svc->inboxFolder($org, false));
	}

	public function testLegacyGraceWhenConfiguredMissing(): void
	{
		$this->setConfig('Ablage/Freigabe', 'Post');
		$legacyEingang = $this->dir(21, '/r/org/Eingang');
		$legacyDocs = $this->dir(28, '/r/org/Dokumente');
		$org = $this->dir(5, '/r/org', ['Eingang' => $legacyEingang, 'Dokumente' => $legacyDocs]);

		// configured paths absent → legacy names still resolve (MH-FT01)
		$this->assertSame($legacyDocs, $this->svc->publishedFolder($org, false));
		$this->assertSame($legacyEingang, $this->svc->inboxFolder($org, false));
		// listing works through the legacy published root
		$level = $this->svc->listing($org, null);
		$this->assertSame([], array_column($level['folders'], 'name'));
	}

	public function testEimerModePublishedIsOrgRoot(): void
	{
		$this->setConfig('', null); // stored '' = org folder itself
		$eingang = $this->dir(20, '/r/org/Eingang');
		$org = $this->dir(5, '/r/org', ['Eingang' => $eingang]);

		$this->assertSame($org, $this->svc->publishedFolder($org, false));
		$level = $this->svc->listing($org, null);
		$this->assertSame([], array_column($level['folders'], 'name')); // inbox filtered
	}

	public function testDrillIntoInboxOrChatInOrgRootModeIs404(): void
	{
		// FM-C1 regression: in org-root (Eimer) mode the published root
		// IS the org folder, so ?path=Eingang / ?path=.kzc-chat would
		// resolve INTO the hidden subtrees even though the parent
		// listing filters their rows by id. Target-side check → 404.
		$this->setConfig('', null);
		$eingang = $this->dir(20, '/r/org/Eingang', ['Sub' => $this->dir(24, '/r/org/Eingang/Sub')]);
		$chat = $this->dir(23, '/r/org/.kzc-chat', ['a.pdf' => $this->file(91, '/r/org/.kzc-chat/a.pdf')]);
		$org = $this->dir(5, '/r/org', ['Eingang' => $eingang, '.kzc-chat' => $chat]);

		foreach (['Eingang', 'Eingang/Sub', '.kzc-chat'] as $bad) {
			try {
				$this->svc->listing($org, $bad);
				$this->fail("expected 404 for drill-in $bad");
			} catch (NotFoundException) {
				$this->assertTrue(true);
			}
		}
		// parent listing still filters both rows by id
		$level = $this->svc->listing($org, null);
		$this->assertSame([], array_column($level['folders'], 'name'));
	}

	public function testInboxNeverClientVisibleEvenRenamedToPublished(): void
	{
		// inbox folder is hidden by node ID — a client-creatable name
		// collision inside published cannot surface it (NN-FT01/FM-03).
		$this->setConfig('Dokumente', 'Eingang');
		$eingang = $this->dir(20, '/r/org/Eingang');
		$trap = $this->dir(40, '/r/org/Dokumente/Eingang'); // name-collision decoy
		$published = $this->dir(10, '/r/org/Dokumente', ['Eingang' => $trap]);
		$org = $this->dir(5, '/r/org', ['Eingang' => $eingang, 'Dokumente' => $published]);

		$level = $this->svc->listing($org, null);
		// decoy INSIDE published is a normal folder — visible; real inbox is
		// a sibling of published and never listed anyway.
		$this->assertSame(['Eingang'], array_column($level['folders'], 'name'));
		$this->assertSame(40, $level['folders'][0]['nodeId']);
		// the real inbox is reachable via its own path under org root only —
		// listing confines to published, so 'Eingang' drills the decoy.
	}

	public function testBoundOrgFolderRequiresBinding(): void
	{
		$this->root->method('getById')->willReturn([]);
		$this->assertNull($this->svc->boundOrgFolder(999));
	}

	public function testChatAttachmentOpensFromTheChatFolderWhenIdLookupMisses(): void
	{
		$note = $this->file(99, '/user/files/KanzleiCheck/acme-7/.kzc-chat/note.txt');
		// A folder carrying the same id is listed first. The resolver must
		// skip it and return the file.
		$decoy = $this->dir(99, '/user/files/KanzleiCheck/acme-7/.kzc-chat/not-a-file');
		$chat = $this->dir(8, '/user/files/KanzleiCheck/acme-7/.kzc-chat', [
			'not-a-file' => $decoy,
			'note.txt' => $note,
		]);
		$orgFolder = $this->dir(7, '/user/files/KanzleiCheck/acme-7', ['.kzc-chat' => $chat]);
		$orgFolder->method('getById')->willReturn([]);
		$docs = $this->dir(10, '/user/files/KanzleiCheck', ['acme-7' => $orgFolder]);
		$svc = $this->svcBoundTo($docs);

		$this->assertSame($note, $svc->nodeForChatAttachment(7, 99));
	}

	public function testChatAttachmentAcceptsAnInFolderIdLookup(): void
	{
		$shared = $this->file(50, '/user/files/KanzleiCheck/acme-7/Dokumente/brief.pdf');
		$folderHit = $this->dir(50, '/user/files/KanzleiCheck/acme-7/Dokumente');
		$chat = $this->dir(8, '/user/files/KanzleiCheck/acme-7/.kzc-chat');
		$orgFolder = $this->dir(7, '/user/files/KanzleiCheck/acme-7', ['.kzc-chat' => $chat]);
		$orgFolder->method('getById')->willReturn([$folderHit, $shared]);
		$docs = $this->dir(10, '/user/files/KanzleiCheck', ['acme-7' => $orgFolder]);
		$svc = $this->svcBoundTo($docs);

		$this->assertSame($shared, $svc->nodeForChatAttachment(7, 50));
	}

	public function testChatAttachmentRejectsANodeOutsideTheOrgFolder(): void
	{
		$leaked = $this->file(50, '/other-user/files/secret.pdf');
		// Id 0 must stay a miss even when the lookup would hand back a file
		// that does sit inside the org folder.
		$insideZero = $this->file(0, '/user/files/KanzleiCheck/acme-7/zero.pdf');
		$chat = $this->dir(8, '/user/files/KanzleiCheck/acme-7/.kzc-chat');
		$orgFolder = $this->dir(7, '/user/files/KanzleiCheck/acme-7', ['.kzc-chat' => $chat]);
		$orgFolder->method('getById')->willReturnCallback(
			fn (int $id) => $id === 0 ? [$insideZero] : [$leaked]
		);
		$docs = $this->dir(10, '/user/files/KanzleiCheck', ['acme-7' => $orgFolder]);
		$svc = $this->svcBoundTo($docs);

		$this->assertNull($svc->nodeForChatAttachment(7, 50));
		$this->assertNull($svc->nodeForChatAttachment(7, 0));
	}

	public function testChatAttachmentDoesNotCreateTheChatFolder(): void
	{
		$shared = $this->file(50, '/user/files/KanzleiCheck/acme-7/Dokumente/brief.pdf');
		$orgFolder = $this->dir(7, '/user/files/KanzleiCheck/acme-7');
		$orgFolder->expects($this->never())->method('newFolder');
		$orgFolder->method('getById')->willReturn([$shared]);
		$docs = $this->dir(10, '/user/files/KanzleiCheck', ['acme-7' => $orgFolder]);
		$svc = $this->svcBoundTo($docs);

		$this->assertSame($shared, $svc->nodeForChatAttachment(7, 50));
	}

	private function svcBoundTo(Folder $docsRoot): DocumentService
	{
		$settings = $this->createMock(SettingsService::class);
		$settings->method('get')->willReturnCallback(
			fn (string $k) => $k === 'docs_root_id' ? '10' : null
		);
		$org = new Org();
		$org->setId(7);
		$org->setName('Acme');
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->with(7)->willReturn($org);
		$root = $this->createMock(IRootFolder::class);
		$root->method('getById')->with(10)->willReturn([$docsRoot]);
		return new DocumentService($root, $settings, $orgs);
	}

	// ── FM-06: skeleton engine ──────────────────────────────────────

	/** Writable fake folder: newFolder mutates a shared children map. */
	private function applyDir(int $id, string $path, \ArrayObject $store): Folder&MockObject
	{
		$children = $store;
		$f = $this->createMock(Folder::class);
		$f->method('getId')->willReturn($id);
		$f->method('getPath')->willReturn($path);
		$f->method('getName')->willReturn(basename($path));
		$f->method('get')->willReturnCallback(function (string $name) use ($children) {
			if (!isset($children[$name])) {
				throw new \OCP\Files\NotFoundException();
			}
			return $children[$name];
		});
		$f->method('nodeExists')->willReturnCallback(fn (string $n) => isset($children[$n]));
		$f->method('getDirectoryListing')->willReturnCallback(fn () => array_values($children->getArrayCopy()));
		$f->method('newFolder')->willReturnCallback(function (string $name) use ($children, $path) {
			static $nextId = 500;
			return $children[$name] = $this->applyDir(++$nextId, $path . '/' . $name, new \ArrayObject());
		});
		return $f;
	}

	private function svcWithOrg(int $folderId, Folder $orgFolder, string $kind = ''): DocumentService
	{
		$orgs = $this->createMock(\OCA\KanzleiCheck\Db\OrgMapper::class);
		$org = new \OCA\KanzleiCheck\Db\Org();
		$org->setId(7);
		$org->setName('Acme');
		$org->setKind($kind);
		$org->setFolderId($folderId);
		$orgs->method('find')->willReturn($org);
		// docs_root_id=1 → docs-root dir; org folder resolves inside it by id
		$docsRoot = $this->dir(1, '/r', []);
		$docsRoot->method('getById')->willReturnCallback(fn (int $id) => $id === $folderId ? [$orgFolder] : []);
		$this->settings->method('get')->willReturnCallback(fn (string $k) => $k === 'docs_root_id' ? '1' : '');
		$this->root->method('getById')->willReturnCallback(fn (int $id) => $id === 1 ? [$docsRoot] : []);
		return new DocumentService($this->root, $this->settings, $orgs);
	}

	public function testPresetRosterCountsAndSpelling(): void
	{
		$tpl = (new \OCA\KanzleiCheck\Service\PresetCatalog())->folderTemplate('tax_office');
		$this->assertCount(54, $tpl);
		$this->assertContains('01_Wichtige Dokumente/01_Gesellschaftsdokumente', $tpl);
		$this->assertContains('02_Buchhaltung {year}/05_Löhne/12_Dezember', $tpl);
		$this->assertSame([], (new \OCA\KanzleiCheck\Service\PresetCatalog())->folderTemplate('unknown'));
	}

	/** Every preset ships a starter layout the "Insert suggested layout"
	 *  button can offer: valid lines, within the entry cap, and every
	 *  suggested writable path resolves inside the same expanded template. */
	public function testPresetSuggestionValidForEveryPreset(): void
	{
		$cat = new \OCA\KanzleiCheck\Service\PresetCatalog();
		foreach (\OCA\KanzleiCheck\Service\PresetCatalog::IDS as $id) {
			$tpl = $cat->folderTemplate($id);
			$this->assertNotEmpty($tpl, $id . ' ships a starter layout');
			$this->assertLessThanOrEqual(\OCA\KanzleiCheck\Service\DocsFolderRules::TEMPLATE_MAX_ENTRIES, count($tpl), $id);
			$expanded = array_map(
				fn (string $l) => \OCA\KanzleiCheck\Service\DocsFolderRules::expandTokens($l, 2026), $tpl);
			foreach ($tpl as $line) {
				$this->assertNull(\OCA\KanzleiCheck\Service\DocsFolderRules::templateLineError($line), $id . ': ' . $line);
			}
			foreach ($cat->writableTemplate($id) as $w) {
				$this->assertContains(
					\OCA\KanzleiCheck\Service\DocsFolderRules::expandTokens($w, 2026), $expanded,
					$id . ': writable suggestion outside the template — ' . $w);
			}
		}
		$this->assertSame([], $cat->writableTemplate('unknown'));
	}

	public function testSkeletonPreviewCountsExpandedTemplate(): void
	{
		$this->settings->method('getNullable')->willReturn(null);
		$this->settings->method('getList')->willReturnCallback(fn (string $k) =>
			$k === 'docs_folder_template' ? (new \OCA\KanzleiCheck\Service\PresetCatalog())->folderTemplate('tax_office') : []);
		$store = new \ArrayObject();
		$orgFolder = $this->applyDir(5, '/r/acme-7', $store);
		$svc = $this->svcWithOrg(5, $orgFolder);
		$r = $svc->skeletonEnsure(7, 'preview');
		$this->assertSame(54, $r['wouldCreate']);
		$this->assertSame(0, $r['alreadyPresent']);
		$this->assertSame(0, $r['conflicts']);
		// preview wrote nothing — the org folder is still empty
		$this->assertSame([], $orgFolder->getDirectoryListing());
	}

	public function testSkeletonApplyIsIdempotentAndCountsLeaves(): void
	{
		$this->settings->method('getNullable')->willReturn(null);
		$this->settings->method('getList')->willReturnCallback(fn (string $k) =>
			$k === 'docs_folder_template' ? ['A', 'A/B', 'C'] : []);
		$store = new \ArrayObject();
		$orgFolder = $this->applyDir(5, '/r/acme-7', $store);
		$svc = $this->svcWithOrg(5, $orgFolder);
		$r = $svc->skeletonEnsure(7, 'apply');
		$this->assertSame(3, $r['created']);
		$this->assertSame(0, $r['failed']);
		// published root was auto-created as 'Dokumente'
		$this->assertTrue($orgFolder->nodeExists('Dokumente'));
		$docs = $orgFolder->get('Dokumente');
		$this->assertTrue($docs->nodeExists('A'));
		$this->assertTrue($docs->get('A')->nodeExists('B'));
		// second run: everything exists → all skipped
		$r2 = $svc->skeletonEnsure(7, 'apply');
		$this->assertSame(0, $r2['created']);
		$this->assertSame(3, $r2['skipped']);
		// preview on the populated tree must match apply semantics
		$p = $svc->skeletonEnsure(7, 'preview');
		$this->assertSame(0, $p['wouldCreate']);
		$this->assertSame(3, $p['alreadyPresent']);
	}

	public function testYearTokensExpandAcrossCalendarBoundary(): void
	{
		$this->settings->method('getList')->willReturnCallback(fn (string $k) =>
			$k === 'docs_folder_template' ? ['{year-1}', '{year}', '{year+1}', '{year}/January'] : []);
		$this->assertSame([['2025'], ['2026'], ['2027'], ['2026', 'January']], $this->svc->expandedTemplatePaths(2026));
		$this->assertSame([['2026'], ['2027'], ['2028'], ['2027', 'January']], $this->svc->expandedTemplatePaths(2027));
	}

	public function testNewYearStructurePreservesPreviousYearAndCustomFolders(): void
	{
		$this->settings->method('getNullable')->willReturn(null);
		$year = 2026;
		$this->settings->method('getList')->willReturnCallback(function (string $k) use (&$year) {
			return $k === 'docs_folder_template' ? [(string)$year, $year . '/January'] : [];
		});
		$store = new \ArrayObject();
		$orgFolder = $this->applyDir(5, '/r/acme-7', $store);
		$svc = $this->svcWithOrg(5, $orgFolder);
		$this->assertSame(2, $svc->skeletonEnsure(7, 'apply')['created']);
		$docs = $orgFolder->get('Dokumente');
		$docs->newFolder('Client-specific');
		$year = 2027;
		$this->assertSame(2, $svc->skeletonEnsure(7, 'apply')['created']);
		$this->assertTrue($docs->get('2026')->nodeExists('January'));
		$this->assertTrue($docs->get('2027')->nodeExists('January'));
		$this->assertTrue($docs->nodeExists('Client-specific'));
		$this->assertSame(0, $svc->skeletonEnsure(7, 'apply')['created']);
	}

	public function testSkeletonReportsMissingWritablePath(): void
	{
		$this->settings->method('getNullable')->willReturn(null);
		$this->settings->method('getList')->willReturnCallback(fn (string $k) => match ($k) {
			'docs_folder_template' => ['A'],
			'docs_writable_paths' => ['Missing'],
			default => [],
		});
		$store = new \ArrayObject();
		$orgFolder = $this->applyDir(5, '/r/acme-7', $store);
		$svc = $this->svcWithOrg(5, $orgFolder);
		$result = $svc->skeletonEnsure(7, 'apply');
		$this->assertSame(1, $result['created']);
		$this->assertSame(1, $result['flagSkipped']);
		$this->assertSame(0, $result['flagged']);
	}

	public function testSkeletonFileConflictFailsPathNotSiblings(): void
	{
		$this->settings->method('getNullable')->willReturn(null);
		$this->settings->method('getList')->willReturnCallback(fn (string $k) =>
			$k === 'docs_folder_template' ? ['A', 'A/B', 'C'] : []);
		$store = new \ArrayObject();
		$pubStore = new \ArrayObject(['A' => $this->file(60, '/r/acme-7/Dokumente/A')]);
		$store['Dokumente'] = $this->applyDir(10, '/r/acme-7/Dokumente', $pubStore);
		$orgFolder = $this->applyDir(5, '/r/acme-7', $store);
		$svc = $this->svcWithOrg(5, $orgFolder);
		$r = $svc->skeletonEnsure(7, 'apply');
		// 'A' conflicts (file), 'A/B' blocked beneath it, 'C' creates fine
		$this->assertSame(1, $r['failed']);
		$this->assertSame(1, $r['created']);
		$this->assertSame(1, $r['skipped']);
	}

	/** Kind overrides win when non-empty; other kinds fall back to the
	 *  global template (empty kind list = inherit "every client"). */
	public function testKindTemplateAndWritableFallback(): void
	{
		$this->settings->method('getList')->willReturnCallback(fn (string $k) => match ($k) {
			'docs_folder_template' => ['G'],
			'docs_folder_template_company' => ['K1'],
			'docs_writable_paths' => ['G/W'],
			'docs_writable_paths_company' => ['K1/W'],
			default => [],
		});
		$this->assertSame(['K1'], $this->svc->templateLinesForKind('company'));
		$this->assertSame(['K1/W'], $this->svc->writableLinesForKind('company'));
		$this->assertSame(['G'], $this->svc->templateLinesForKind('private'));
		$this->assertSame(['G/W'], $this->svc->writableLinesForKind('private'));
		$this->assertSame(['G'], $this->svc->templateLinesForKind(''));
		$this->assertSame(['G'], $this->svc->templateLinesForKind(null));
	}

	/** skeletonEnsure resolves the org's kind: a company org gets the
	 *  company tree, not the global one. */
	public function testSkeletonApplyUsesOrgKindTemplate(): void
	{
		$this->settings->method('getNullable')->willReturn(null);
		$this->settings->method('getList')->willReturnCallback(fn (string $k) => match ($k) {
			'docs_folder_template' => ['G'],
			'docs_folder_template_company' => ['K1', 'K1/Sub'],
			default => [],
		});
		$store = new \ArrayObject();
		$orgFolder = $this->applyDir(5, '/r/acme-7', $store);
		$svc = $this->svcWithOrg(5, $orgFolder, 'company');
		$r = $svc->skeletonEnsure(7, 'apply');
		$this->assertSame(2, $r['created']);
		$docs = $orgFolder->get('Dokumente');
		$this->assertTrue($docs->nodeExists('K1'));
		$this->assertFalse($docs->nodeExists('G'));
	}
}
