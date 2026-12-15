<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Exception\ValidationException;
use OCA\KanzleiCheck\Service\ChatRender;
use OCA\KanzleiCheck\Service\TaskRuleEngine;
use OCA\KanzleiCheck\Service\TaskSeriesService;
use Test\TestCase;

/** TW-02/TW-04/TW-07 pure layers per §10 testability map. */
class TwCoreTest extends TestCase
{
	// ── TW-02 next_run calculator ──────────────────────────────────

	private function rule(array $r): array
	{
		return TaskSeriesService::parseRule(json_encode($r));
	}

	public function testWeeklyNextAfter(): void
	{
		// from a Monday (2026-12-14 was a Monday) — byDay=5 → next Friday
		$r = $this->rule(['freq' => 'weekly', 'interval' => 1, 'byDay' => 5]);
		$n = TaskSeriesService::nextAfter($r, new \DateTimeImmutable('2026-12-14'), 'never', null, 0);
		self::assertSame('2026-12-18', $n->format('Y-m-d'));
	}

	public function testWeeklyIntervalSkipsWeeks(): void
	{
		$r = $this->rule(['freq' => 'weekly', 'interval' => 2, 'byDay' => 1]);
		$n = TaskSeriesService::nextAfter($r, new \DateTimeImmutable('2026-12-14'), 'never', null, 0);
		self::assertSame('2026-12-28', $n->format('Y-m-d')); // next Monday +1 week
	}

	public function testMonthlyByMonthDay(): void
	{
		$r = $this->rule(['freq' => 'monthly', 'interval' => 1, 'byMonthDay' => 15]);
		$n = TaskSeriesService::nextAfter($r, new \DateTimeImmutable('2026-12-31'), 'never', null, 0);
		self::assertSame('2027-01-15', $n->format('Y-m-d'));
	}

	public function testMonthlyLastDayHandlesShortMonths(): void
	{
		$r = $this->rule(['freq' => 'monthly', 'interval' => 1, 'byMonthDay' => 'last']);
		$n = TaskSeriesService::nextAfter($r, new \DateTimeImmutable('2027-01-31'), 'never', null, 0);
		self::assertSame('2027-02-28', $n->format('Y-m-d')); // Feb clamps, never skips
	}

	public function testMonthday29to31Rejected(): void
	{
		$this->expectException(ValidationException::class);
		$this->rule(['freq' => 'monthly', 'byMonthDay' => 31]);
	}

	public function testQuarterlyAndYearly(): void
	{
		$q = $this->rule(['freq' => 'quarterly', 'interval' => 1, 'byMonthDay' => 10]);
		self::assertSame('2027-03-10', TaskSeriesService::nextAfter($q, new \DateTimeImmutable('2026-12-15'), 'never', null, 0)->format('Y-m-d'));
		$y = $this->rule(['freq' => 'yearly', 'interval' => 1, 'byMonthDay' => 5]);
		self::assertSame('2027-12-05', TaskSeriesService::nextAfter($y, new \DateTimeImmutable('2026-12-15'), 'never', null, 0)->format('Y-m-d'));
	}

	public function testEndCountAndUntil(): void
	{
		$r = $this->rule(['freq' => 'weekly', 'byDay' => 1]);
		// end=count 3, already spawned 3 → ended
		self::assertNull(TaskSeriesService::nextAfter($r, new \DateTimeImmutable('2026-12-14'), 'count', '3', 3));
		// end=until past the next candidate → ended
		self::assertNull(TaskSeriesService::nextAfter($r, new \DateTimeImmutable('2026-12-14'), 'until', '2026-12-20', 0));
		// until covers it → still runs
		self::assertNotNull(TaskSeriesService::nextAfter($r, new \DateTimeImmutable('2026-12-14'), 'until', '2026-12-21', 0));
	}

	public function testAnchorDoneIsValidAndDefaultCreated(): void
	{
		$r = $this->rule(['freq' => 'weekly', 'anchor' => 'done']);
		self::assertSame('done', $r['anchor']);
		self::assertSame('created', $this->rule(['freq' => 'weekly'])['anchor']);
	}

	// ── TW-04 rule validation law ──────────────────────────────────

	public function testSetFieldCanNeverSetStatus(): void
	{
		$this->expectException(ValidationException::class);
		TaskRuleEngine::validateRule(1, 'status_enter', ['status' => 'done'], [['action' => 'set_field', 'params' => ['status' => 'done']]]);
	}

	public function testUnknownTriggerAndActionRejected(): void
	{
		$this->expectException(ValidationException::class);
		TaskRuleEngine::validateRule(1, 'hack', [], [['action' => 'post_chat', 'params' => ['body' => 'x']]]);
	}

	public function testMaxTenActionsPerFiring(): void
	{
		$actions = array_fill(0, 11, ['action' => 'post_chat', 'params' => ['body' => 'x']]);
		$this->expectException(ValidationException::class);
		TaskRuleEngine::validateRule(1, 'task_created', [], $actions);
	}

	public function testPostChatNeedsBody(): void
	{
		$this->expectException(ValidationException::class);
		TaskRuleEngine::validateRule(1, 'task_created', [], [['action' => 'post_chat', 'params' => []]]);
	}

	public function testValidRulePasses(): void
	{
		$out = TaskRuleEngine::validateRule(1, 'status_enter', ['status' => 'done'], [
			['action' => 'post_chat', 'params' => ['body' => 'Done: {task.title}']],
			['action' => 'create_task', 'params' => ['title' => 'Follow-up']],
			['action' => 'set_field', 'params' => ['priority' => 'high']],
		]);
		self::assertCount(3, $out);
	}

	// ── TW-07 render contract ─────────────────────────────────────

	public function testMarkersRender(): void
	{
		self::assertSame('<strong>x</strong>', ChatRender::bodyHtml('*x*'));
		self::assertSame('<em>x</em>', ChatRender::bodyHtml('_x_'));
		self::assertSame('<code>x</code>', ChatRender::bodyHtml('`x`'));
	}

	public function testXssCorpusEscapes(): void
	{
		self::assertStringNotContainsString('<script', ChatRender::bodyHtml('<script>alert(1)</script>'));
		self::assertStringNotContainsString('<img', ChatRender::bodyHtml('<img src=x onerror=alert(1)>'));
		// javascript: URLs are never rendered as links
		self::assertStringNotContainsString('<a href', ChatRender::bodyHtml('javascript:alert(1)'));
		// marker output stays inside whitelisted tags
		$h = ChatRender::bodyHtml('*<b>x</b>*');
		self::assertStringContainsString('<strong>', $h);
		self::assertStringNotContainsString('<b>', $h);
	}

	public function testBareUrlLinksWithSafeAttrs(): void
	{
		$h = ChatRender::bodyHtml('see https://example.org/x');
		self::assertStringContainsString('rel="noopener noreferrer nofollow"', $h);
		self::assertStringContainsString('href="https://example.org/x"', $h);
	}

	public function testPreviewTruncates80(): void
	{
		self::assertSame(80, mb_strlen(ChatRender::preview(str_repeat('a', 100))));
	}

	// ── §10: roster-equality — the status_enter vocab IS the task enum ──
	public function testRuleStatusVocabEqualsTaskStatuses(): void
	{
		foreach (\OCA\KanzleiCheck\Service\TaskService::STATUSES as $st) {
			// every board status must be a valid rule trigger target
			TaskRuleEngine::validateRule(1, 'status_enter', ['status' => $st], [['action' => 'post_chat', 'params' => ['body' => 'x']]]);
		}
		$this->expectException(ValidationException::class);
		TaskRuleEngine::validateRule(1, 'status_enter', ['status' => 'archived'], [['action' => 'post_chat', 'params' => ['body' => 'x']]]);
	}

	// ── §10: board sort whitelist is a pinned contract, not a superset ──
	public function testBoardSortWhitelistIsStable(): void
	{
		self::assertSame(
			['due', 'title', 'priority', 'status', 'created'],
			array_keys(\OCA\KanzleiCheck\Db\TaskMapper::SORT_MAP));
	}

	// ── §10: series spawn dedupe — retry/race returns the existing row ──
	public function testSpawnDedupeReturnsExisting(): void
	{
		$tasks = $this->createMock(\OCA\KanzleiCheck\Db\TaskMapper::class);
		$series = $this->createMock(\OCA\KanzleiCheck\Db\TaskSeriesMapper::class);
		$checks = $this->createMock(\OCA\KanzleiCheck\Db\TaskCheckMapper::class);
		$audit = $this->createMock(\OCA\KanzleiCheck\Service\AuditService::class);
		$svc = new TaskSeriesService($series, $tasks, $checks, $audit);

		$s = new \OCA\KanzleiCheck\Db\TaskSeries();
		$s->setId(7);
		$s->setOrgId(1);
		$s->setTitle('Monthly payroll');
		$s->setPriority('normal');
		$s->setPortalVisibility('status');

		$occ = new \DateTimeImmutable('2026-12-15');
		$spawned = null;
		$inserts = 0;
		$tasks->method('findBySeriesOccurrence')->willReturnCallback(function () use (&$spawned) { return $spawned; });
		$tasks->method('findBySeriesSrc')->willReturn(null);
		$tasks->method('insert')->willReturnCallback(function ($t) use (&$spawned, &$inserts) { $inserts++; $spawned = $t; return $t; });

		$a = $svc->spawn($s, $occ);
		$b = $svc->spawn($s, $occ); // retry must NOT insert a duplicate
		self::assertSame($a, $b);
		self::assertSame(1, $inserts);
	}

	// ── reviewer fix TW-H7: task unfurl chips (TW-08) ──────────────
	public function testTaskChipRenderingAndCap(): void
	{
		$h = ChatRender::bodyHtml('see task:42 please');
		self::assertStringContainsString('<span class="kzc-task-chip" data-task-id="42">task:42</span>', $h);
		// at most 10 chips per message — excess tokens stay literal
		$many = ChatRender::bodyHtml(implode(' ', array_map(static fn (int $i) => 'task:' . $i, range(1, 12))));
		self::assertSame(10, substr_count($many, 'kzc-task-chip'));
		self::assertStringContainsString('task:12', $many);
	}

	// ── reviewer fix TW-H1/H2: shared DTO carries every face's keys ──
	public function testMessageDtoCarriesFileIdReminderAndReplyPreview(): void
	{
		$messages = $this->createMock(\OCA\KanzleiCheck\Db\MessageMapper::class);
		$svc = new \OCA\KanzleiCheck\Service\ChatService(
			$this->createMock(\OCA\KanzleiCheck\Db\ConversationMapper::class),
			$messages,
			$this->createMock(\OCA\KanzleiCheck\Db\ReadMarkerMapper::class),
			$this->createMock(\OCP\IDBConnection::class),
		);
		$target = new \OCA\KanzleiCheck\Db\Message();
		$target->setId(8);
		$target->setConvId(3);
		$target->setAuthorKind('staff');
		$target->setBody('invoice attached');
		$messages->method('find')->with(8)->willReturn($target);

		$m = new \OCA\KanzleiCheck\Db\Message();
		$m->setId(9);
		$m->setConvId(3);
		$m->setAuthor('client-1');
		$m->setAuthorKind('client');
		$m->setBody('thanks, task:7');
		$m->setFileId(123);
		$m->setReminder(true);
		$m->setReplyToId(8);
		$m->setCreatedAt(new \DateTimeImmutable('2026-12-15T10:00:00Z'));

		$d = $svc->messageDto($m);
		self::assertSame(123, $d['fileId']);
		self::assertTrue($d['reminder']);
		self::assertSame('invoice attached', $d['reply_to']['preview']);
		self::assertStringContainsString('kzc-task-chip', $d['bodyHtml']);
	}

	// ── reviewer fix TW-H3: anchor=done spawns from the completion ──
	public function testSpawnForDoneSpawnsFromDoneAtAndDedupes(): void
	{
		$tasks = $this->createMock(\OCA\KanzleiCheck\Db\TaskMapper::class);
		$series = $this->createMock(\OCA\KanzleiCheck\Db\TaskSeriesMapper::class);
		$svc = new TaskSeriesService($series, $tasks, $this->createMock(\OCA\KanzleiCheck\Db\TaskCheckMapper::class), $this->createMock(\OCA\KanzleiCheck\Service\AuditService::class));

		$s = new \OCA\KanzleiCheck\Db\TaskSeries();
		$s->setId(9);
		$s->setOrgId(1);
		$s->setTitle('Monthly closing');
		$s->setPriority('normal');
		$s->setPortalVisibility('status');
		$s->setEnabled(true);
		$s->setSpawnedCount(0);
		$s->setEndKind('never');
		$s->setRule(json_encode(['freq' => 'weekly', 'interval' => 1, 'anchor' => 'done']));
		$series->method('find')->with(9)->willReturn($s);

		$spawned = null;
		$inserts = 0;
		$tasks->method('findBySeriesOccurrence')->willReturn(null);
		$tasks->method('findBySeriesSrc')->willReturnCallback(static function ($sid, $src) use (&$spawned) { return $spawned !== null && (int)$spawned->getSrcTaskId() === (int)$src ? $spawned : null; });
		$tasks->method('insert')->willReturnCallback(static function ($t) use (&$spawned, &$inserts) { $inserts++; $spawned = $t; return $t; });

		$done = new \OCA\KanzleiCheck\Db\Task();
		$done->setId(55);
		$done->setOrgId(1);
		$done->setSeriesId(9);
		$done->setStatus('done');
		$done->setDoneAt(new \DateTimeImmutable('2026-12-15'));

		$out = $svc->spawnForDone($done);
		self::assertNotNull($out);
		self::assertSame(55, (int)$out->getSrcTaskId());
		self::assertSame(1, $inserts);
		self::assertSame(1, (int)$s->getSpawnedCount());
		// un-done → re-done: the completion is consumed, spawns nothing
		self::assertSame($out, $svc->spawnForDone($done));
		self::assertSame(1, $inserts);
	}

	public function testMaterializeDueSkipsAnchorDoneAfterFirstSpawn(): void
	{
		$tasks = $this->createMock(\OCA\KanzleiCheck\Db\TaskMapper::class);
		$series = $this->createMock(\OCA\KanzleiCheck\Db\TaskSeriesMapper::class);
		$svc = new TaskSeriesService($series, $tasks, $this->createMock(\OCA\KanzleiCheck\Db\TaskCheckMapper::class), $this->createMock(\OCA\KanzleiCheck\Service\AuditService::class));

		$s = new \OCA\KanzleiCheck\Db\TaskSeries();
		$s->setId(9);
		$s->setOrgId(1);
		$s->setTitle('Monthly closing');
		$s->setPriority('normal');
		$s->setPortalVisibility('status');
		$s->setEnabled(true);
		$s->setSpawnedCount(1); // first instance already spawned
		$s->setEndKind('never');
		$s->setNextRun(new \DateTimeImmutable('2026-12-01'));
		$s->setRule(json_encode(['freq' => 'weekly', 'interval' => 1, 'anchor' => 'done']));
		$series->method('findDue')->willReturn([$s]);
		$tasks->expects($this->never())->method('insert');

		$res = $svc->materializeDue(new \DateTimeImmutable('2026-12-15'));
		self::assertSame(0, $res['spawned']); // completion-driven only now
	}

	public function testMaterializeDueSpawnsAnchorDoneFirstInstanceOnlyOnce(): void
	{
		$tasks = $this->createMock(\OCA\KanzleiCheck\Db\TaskMapper::class);
		$series = $this->createMock(\OCA\KanzleiCheck\Db\TaskSeriesMapper::class);
		$svc = new TaskSeriesService($series, $tasks, $this->createMock(\OCA\KanzleiCheck\Db\TaskCheckMapper::class), $this->createMock(\OCA\KanzleiCheck\Service\AuditService::class));

		$s = new \OCA\KanzleiCheck\Db\TaskSeries();
		$s->setId(9);
		$s->setOrgId(1);
		$s->setTitle('Monthly closing');
		$s->setPriority('normal');
		$s->setPortalVisibility('status');
		$s->setEnabled(true);
		$s->setSpawnedCount(0); // not-yet-spawned anchor=done series
		$s->setEndKind('never');
		$s->setNextRun(new \DateTimeImmutable('2026-11-24')); // 3 weekly occurrences overdue
		$s->setRule(json_encode(['freq' => 'weekly', 'interval' => 1, 'anchor' => 'done']));
		$series->method('findDue')->willReturn([$s]);
		$tasks->method('findBySeriesOccurrence')->willReturn(null);
		$inserts = 0;
		$tasks->method('insert')->willReturnCallback(static function ($t) use (&$inserts) { $inserts++; return $t; });

		$res = $svc->materializeDue(new \DateTimeImmutable('2026-12-15'));
		self::assertSame(1, $res['spawned']); // calendar spawns the FIRST instance only
		self::assertSame(1, $inserts);
		self::assertSame(1, (int)$s->getSpawnedCount());
	}

	// ── creation semantics: Startdatum = first next_run (on/after) ──
	public function testFirstOnOrAfterCreationSemantics(): void
	{
		$w = $this->rule(['freq' => 'weekly', 'interval' => 1, 'byDay' => 1]);
		// 2026-12-15 is a Tuesday; next Monday is the 21st
		self::assertSame('2026-12-21', TaskSeriesService::firstOnOrAfter($w, new \DateTimeImmutable('2026-12-15'), 'never', null, 0)->format('Y-m-d'));
		// start already on the pattern day → start itself
		self::assertSame('2026-12-14', TaskSeriesService::firstOnOrAfter($w, new \DateTimeImmutable('2026-12-14'), 'never', null, 0)->format('Y-m-d'));
		// weekly without byDay → start day itself
		$w2 = $this->rule(['freq' => 'weekly', 'interval' => 1]);
		self::assertSame('2026-12-15', TaskSeriesService::firstOnOrAfter($w2, new \DateTimeImmutable('2026-12-15'), 'never', null, 0)->format('Y-m-d'));

		$m = $this->rule(['freq' => 'monthly', 'interval' => 1, 'byMonthDay' => 15]);
		self::assertSame('2026-12-15', TaskSeriesService::firstOnOrAfter($m, new \DateTimeImmutable('2026-12-15'), 'never', null, 0)->format('Y-m-d'));
		self::assertSame('2026-12-15', TaskSeriesService::firstOnOrAfter($m, new \DateTimeImmutable('2026-12-10'), 'never', null, 0)->format('Y-m-d'));
		self::assertSame('2027-01-15', TaskSeriesService::firstOnOrAfter($m, new \DateTimeImmutable('2026-12-20'), 'never', null, 0)->format('Y-m-d'));

		$last = $this->rule(['freq' => 'monthly', 'interval' => 1, 'byMonthDay' => 'last']);
		self::assertSame('2027-02-28', TaskSeriesService::firstOnOrAfter($last, new \DateTimeImmutable('2027-02-10'), 'never', null, 0)->format('Y-m-d'));

		$q = $this->rule(['freq' => 'quarterly', 'interval' => 1, 'byMonthDay' => 10]);
		self::assertSame('2026-12-10', TaskSeriesService::firstOnOrAfter($q, new \DateTimeImmutable('2026-12-05'), 'never', null, 0)->format('Y-m-d'));
		self::assertSame('2027-03-10', TaskSeriesService::firstOnOrAfter($q, new \DateTimeImmutable('2026-12-15'), 'never', null, 0)->format('Y-m-d'));

		// ended series stay ended
		self::assertNull(TaskSeriesService::firstOnOrAfter($m, new \DateTimeImmutable('2026-12-10'), 'until', '2026-12-14', 0));
		self::assertNull(TaskSeriesService::firstOnOrAfter($m, new \DateTimeImmutable('2026-12-10'), 'count', '3', 3));
	}

	// ── reviewer fix TW-04 dry-run: rendered preview, no execution ──
	public function testRuleDryRunRendersPreview(): void
	{
		$engine = new TaskRuleEngine(
			$this->createMock(\OCA\KanzleiCheck\Db\TaskRuleMapper::class),
			$this->createMock(\OCA\KanzleiCheck\Db\RuleFireMapper::class),
			$this->createMock(\OCA\KanzleiCheck\Db\TaskMapper::class),
			$this->createMock(\OCA\KanzleiCheck\Db\OrgMapper::class),
			$this->createMock(\OCA\KanzleiCheck\Service\ChatService::class),
			$this->createMock(\OCA\KanzleiCheck\Service\TaskChecklistService::class),
			$this->createMock(\OCP\IDBConnection::class),
			$this->createMock(\OCA\KanzleiCheck\Service\AuditService::class),
			$this->createMock(\Psr\Log\LoggerInterface::class),
		);
		$t = new \OCA\KanzleiCheck\Db\Task();
		$t->setId(7);
		$t->setTitle('Invoice 42');
		$out = $engine->renderActionPreview(['action' => 'post_chat', 'params' => ['body' => 'Finished {task.title} ({task.link})']], $t, 'tester');
		self::assertSame('Finished Invoice 42 (task:7)', $out['rendered']['body']);
		self::assertSame('Finished {task.title} ({task.link})', $out['params']['body']); // params untouched
	}

	// ── reviewer fix FM-C2: prune passes the REAL share deleter ──
	public function testFlagWatchPruneUsesRealDeleter(): void
	{
		$flags = $this->createMock(\OCA\KanzleiCheck\Db\OrgWfoldMapper::class);
		$flagService = $this->createMock(\OCA\KanzleiCheck\Service\FolderWriteFlagService::class);
		$docs = $this->createMock(\OCA\KanzleiCheck\Service\DocumentService::class);
		$watch = new \OCA\KanzleiCheck\Service\FolderFlagWatch($flags, $flagService, $docs, $this->createMock(\Psr\Log\LoggerInterface::class));

		$flag = new \OCA\KanzleiCheck\Db\OrgWfold();
		$flag->setId(4);
		$flags->method('findAll')->willReturn([$flag]);

		$root = $this->createMock(\OCP\Files\Folder::class);
		$node = $this->createMock(\OCP\Files\Node::class);
		$docs->method('rootFolder')->willReturn($root);
		$docs->method('inside')->willReturn(true);
		$flagService->method('flagStillValid')->willReturn(false);

		$captured = null;
		$flagService->method('pruneFlag')->willReturnCallback(static function ($f, $deleter) use (&$captured) { $captured = $deleter; });
		$flagService->expects($this->once())->method('deleteManagedShare');

		$watch->handle($node);
		self::assertIsCallable($captured);
		$captured(new \OCA\KanzleiCheck\Db\SyncWshare()); // must reach the real deleter
	}
}
