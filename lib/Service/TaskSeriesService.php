<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

use OCA\KanzleiCheck\Db\Task;
use OCA\KanzleiCheck\Db\TaskCheck;
use OCA\KanzleiCheck\Db\TaskCheckMapper;
use OCA\KanzleiCheck\Db\TaskMapper;
use OCA\KanzleiCheck\Db\TaskSeries;
use OCA\KanzleiCheck\Db\TaskSeriesMapper;
use OCA\KanzleiCheck\Exception\ValidationException;
use OCP\DB\Exception as DbException;

/**
 * TW-02 recurring tasks: a series is a template + schedule; the daily job
 * spawns instances — it never rewrites history. Exactly-once comes from
 * kzc_task UNIQUE(series_id, occurrence_date) (and the anchor=done dedupe
 * UNIQUE(series_id, src_task_id)): concurrent/rerun spawns read the
 * winner row instead of double-spawning.
 *
 * unique-conflict:ok — spawn's task insert catches REASON_UNIQUE and re-reads
 * the winner; checklist snapshot inserts reason-check and skip; the flagged
 * series->update calls only mutate next_run/spawnedCount/enabled/updatedAt —
 * kzc_tser_org_title_uq columns (org_id,title) are never written here.
 */
class TaskSeriesService
{
	/** Catch-up bound: at most 3 missed occurrences materialize per run. */
	public const CATCHUP_MAX = 3;

	public function __construct(
		private readonly TaskSeriesMapper $series,
		private readonly TaskMapper $tasks,
		private readonly TaskCheckMapper $checks,
		private readonly AuditService $audit,
	) {
	}

	/**
	 * Parse + validate the rule JSON (write-time AND job-time — a stored
	 * rule that fails validation disables the series rather than 500ing).
	 * @return array{freq:string,interval:int,byDay:?int,byMonthDay:int|string|null,anchor:string}
	 */
	public static function parseRule(string $json): array
	{
		$r = json_decode($json, true);
		if (!is_array($r) || !in_array($r['freq'] ?? '', ['weekly', 'monthly', 'quarterly', 'yearly'], true)) {
			throw new ValidationException('VALIDATION_FAILED', ['rule' => 'freq']);
		}
		$interval = (int)($r['interval'] ?? 1);
		if ($interval < 1 || $interval > 52) {
			throw new ValidationException('VALIDATION_FAILED', ['rule' => 'interval']);
		}
		// form-encoded rule objects carry strings ('15'), JSON carries ints —
		// accept both (api-security §4) then normalize to int.
		$toInt = static fn($v) => is_int($v) ? $v : (is_string($v) && ctype_digit($v) ? (int)$v : null);
		$byMonthDay = $r['byMonthDay'] ?? null;
		if ($byMonthDay !== 'last') {
			$byMonthDay = $toInt($byMonthDay);
		}
		if ($byMonthDay !== null && $byMonthDay !== 'last' && ($byMonthDay < 1 || $byMonthDay > 28)) {
			// 29–31 are rejected outright — a "monthly on the 31st" series
			// silently skipping February is a shipped lie (spec law).
			throw new ValidationException('VALIDATION_FAILED', ['rule' => 'monthday']);
		}
		$byDay = $toInt($r['byDay'] ?? null);
		if ($byDay !== null && ($byDay < 1 || $byDay > 7)) {
			throw new ValidationException('VALIDATION_FAILED', ['rule' => 'byday']);
		}
		return [
			'freq' => $r['freq'],
			'interval' => $interval,
			'byDay' => $byDay,
			'byMonthDay' => $byMonthDay,
			'anchor' => in_array($r['anchor'] ?? 'created', ['created', 'done'], true) ? (string)($r['anchor'] ?? 'created') : 'created',
		];
	}

	/**
	 * First occurrence ON OR AFTER $startDay (creation/replan semantics —
	 * the dialog promises Startdatum = first next_run, and nextAfter()
	 * steps a full interval past $from, which would land monthly starts
	 * a month late). null = series already ended (until/count).
	 */
	public static function firstOnOrAfter(array $rule, \DateTimeImmutable $startDay, string $endKind, ?string $endValue, int $spawnedCount): ?\DateTimeImmutable
	{
		if ($endKind === 'count' && (int)$endValue > 0 && $spawnedCount >= (int)$endValue) {
			return null;
		}
		$freq = $rule['freq'];
		$n = max(1, (int)$rule['interval']);
		$cand = $startDay;
		if ($freq === 'weekly') {
			$byDay = $rule['byDay'] ?? (int)$startDay->format('N');
			$delta = ((int)$byDay - (int)$startDay->format('N') + 7) % 7;
			$cand = $startDay->modify("+{$delta} days");
		} else {
			$stepMonths = match ($freq) { 'monthly' => $n, 'quarterly' => 3 * $n, default => 12 * $n };
			$dayOf = static function (\DateTimeImmutable $inMonth) use ($rule, $startDay): int {
				$spec = $rule['byMonthDay'] ?? (int)$startDay->format('j');
				if ($spec === 'last') {
					return (int)$inMonth->modify('last day of this month')->format('j');
				}
				return min((int)$spec, (int)$inMonth->modify('last day of this month')->format('j'));
			};
			$thisMonth = $startDay->setDate((int)$startDay->format('Y'), (int)$startDay->format('n'), $dayOf($startDay));
			if ($thisMonth >= $startDay) {
				$cand = $thisMonth;
			} else {
				$base = $startDay->modify('first day of this month')->modify("+{$stepMonths} months");
				$cand = $base->setDate((int)$base->format('Y'), (int)$base->format('n'), $dayOf($base));
			}
		}
		if ($endKind === 'until' && $endValue !== null && $endValue !== '' && $cand > new \DateTimeImmutable($endValue . ' 23:59:59')) {
			return null;
		}
		return $cand;
	}

	/**
	 * Next occurrence strictly AFTER $from, per the rule. null = series
	 * ended (end_kind until/count reached).
	 */
	public static function nextAfter(array $rule, \DateTimeImmutable $from, string $endKind, ?string $endValue, int $spawnedCount): ?\DateTimeImmutable
	{
		if ($endKind === 'count' && (int)$endValue > 0 && $spawnedCount >= (int)$endValue) {
			return null;
		}
		$cand = self::advance($rule, $from);
		if ($endKind === 'until' && $endValue !== null && $endValue !== '' && $cand > new \DateTimeImmutable($endValue . ' 23:59:59')) {
			return null;
		}
		return $cand;
	}

	/** Pure advance: the occurrence after $from under the rule. */
	private static function advance(array $rule, \DateTimeImmutable $from): \DateTimeImmutable
	{
		$freq = $rule['freq'];
		$n = max(1, (int)$rule['interval']);
		if ($freq === 'weekly') {
			$byDay = $rule['byDay'] ?? (int)$from->format('N');
			$d = $from->modify('next ' . self::WEEKDAYS[$byDay]);
			// roll to the interval boundary in whole weeks from $from
			return $d->modify('+' . (($n - 1) * 7) . ' days');
		}
		$months = match ($freq) { 'monthly' => $n, 'quarterly' => 3 * $n, default => 12 * $n };
		$base = $from->modify('first day of this month')->modify("+{$months} months");
		$day = $rule['byMonthDay'] ?? (int)$from->format('j');
		if ($day === 'last') {
			return $base->modify('last day of this month');
		}
		return $base->setDate((int)$base->format('Y'), (int)$base->format('n'), min((int)$day, (int)$base->format('t')));
	}

	private const WEEKDAYS = [1 => 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

	/**
	 * Spawn one instance for $occurrence. Idempotent via the unique key —
	 * returns the pre-existing row on a retry/race.
	 */
	public function spawn(TaskSeries $s, \DateTimeImmutable $occurrence, ?int $srcTaskId = null): Task
	{
		$existing = $this->tasks->findBySeriesOccurrence((int)$s->getId(), $occurrence);
		if ($existing !== null) {
			return $existing;
		}
		if ($srcTaskId !== null) {
			$dup = $this->tasks->findBySeriesSrc((int)$s->getId(), $srcTaskId);
			if ($dup !== null) {
				return $dup; // this completion already consumed (un-done→re-done law)
			}
		}
		$now = new \DateTimeImmutable();
		$t = new Task();
		$t->setOrgId((int)$s->getOrgId());
		$t->setTitle((string)$s->getTitle());
		$t->setNote($s->getNote());
		$t->setStatus('new');
		$t->setPriority((string)$s->getPriority());
		$t->setAssignee($s->getAssignee());
		$t->setPortalVisibility((string)$s->getPortalVisibility());
		$t->setDueDate($s->getDueOffsetDays() !== null ? $occurrence->add(new \DateInterval('P' . (int)$s->getDueOffsetDays() . 'D')) : null);
		$t->setSeriesId((int)$s->getId());
		$t->setOccurrenceDate($occurrence);
		$t->setSrcTaskId($srcTaskId);
		$t->setProvenance('series');
		$t->setRevision(1);
		$t->setCreatedBy('system:series');
		$t->setCreatedAt($now);
		$t->setUpdatedAt($now);
		try {
			$t = $this->tasks->insert($t);
		} catch (DbException $e) {
			if ($e->getReason() === DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
				$existing = $this->tasks->findBySeriesOccurrence((int)$s->getId(), $occurrence);
				if ($existing !== null) {
					return $existing;
				}
			}
			throw $e;
		}
		// materialized checklist snapshot — template later edits/deletes
		// must never retro-mutate spawned tasks (test-map TW-03).
		$items = json_decode((string)$s->getChecklist(), true);
		if (is_array($items)) {
			$pos = 0;
			foreach (array_slice($items, 0, 50) as $item) {
				$text = is_array($item) ? (string)($item['text'] ?? '') : (string)$item;
				$text = trim(mb_substr($text, 0, 500));
				if ($text === '') {
					continue;
				}
				$c = new TaskCheck();
				$c->setTaskId((int)$t->getId());
				$c->setPos($pos++);
				$c->setText($text);
				$c->setDone(false);
				try {
					$this->checks->insert($c);
				} catch (DbException $e) {
					if ($e->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
						throw $e;
					}
				}
			}
		}
		$this->audit->log('system:series', 'task.series.spawn', 'task', (int)$t->getId(), ['seriesId' => (int)$s->getId(), 'taskId' => (int)$t->getId(), 'occurrence' => $occurrence->format('Y-m-d')]);
		return $t;
	}

	/**
	 * TW-02 anchor=done completion hook: when a series instance reaches
	 * done, spawn the next occurrence computed FROM done_at. Exactly-once
	 * via UNIQUE(series_id, src_task_id) — un-done → re-done on a later
	 * day finds the consumed src row and spawns nothing. Returns the
	 * spawned (or pre-existing consuming) task, null when no series
	 * applies / the series ended / anchor ≠ done.
	 */
	public function spawnForDone(Task $doneTask): ?Task
	{
		$seriesId = $doneTask->getSeriesId();
		if ($seriesId === null) {
			return null;
		}
		$s = $this->series->find((int)$seriesId);
		if ($s === null || !(bool)$s->getEnabled()) {
			return null;
		}
		try {
			$rule = self::parseRule((string)$s->getRule());
		} catch (ValidationException) {
			return null;
		}
		if ($rule['anchor'] !== 'done') {
			return null;
		}
		$existing = $this->tasks->findBySeriesSrc((int)$s->getId(), (int)$doneTask->getId());
		if ($existing !== null) {
			return $existing; // this completion already consumed
		}
		$from = $doneTask->getDoneAt() ?? new \DateTimeImmutable();
		$count = (int)$s->getSpawnedCount();
		$occ = self::nextAfter($rule, $from, (string)$s->getEndKind(), $s->getEndValue(), $count);
		if ($occ === null) {
			return null; // series ended (until/count reached)
		}
		$t = $this->spawn($s, $occ, (int)$doneTask->getId());
		if ((int)($t->getSrcTaskId() ?? 0) === (int)$doneTask->getId()) {
			$s->setSpawnedCount($count + 1);
			$s->setNextRun(self::nextAfter($rule, $occ, (string)$s->getEndKind(), $s->getEndValue(), $count + 1));
			$s->setUpdatedAt(new \DateTimeImmutable());
			$this->series->update($s);
		}
		return $t;
	}

	/**
	 * Daily materialize sweep: every enabled series with next_run ≤ today,
	 * catch-up bounded at CATCHUP_MAX per run; next_run advanced past
	 * today so the next run never re-spawns today.
	 */
	public function materializeDue(\DateTimeImmutable $today): array
	{
		$spawned = 0;
		$skipped = 0;
		foreach ($this->series->findDue($today) as $s) {
			try {
				$rule = self::parseRule((string)$s->getRule());
			} catch (ValidationException) {
				$s->setEnabled(false);
				$this->series->update($s);
				continue;
			}
			// anchor=done: after the first instance, occurrences are
			// spawned by completion (spawnForDone), never by calendar —
			// next_run here is only the FIRST instance's start.
			if ($rule['anchor'] === 'done' && (int)$s->getSpawnedCount() > 0) {
				continue;
			}
			$next = $s->getNextRun();
			$made = 0;
			while ($next !== null && $next <= $today && $made < self::CATCHUP_MAX) {
				$this->spawn($s, $next);
				$s->setSpawnedCount((int)$s->getSpawnedCount() + 1);
				$made++;
				$spawned++;
				$next = self::nextAfter($rule, $next, (string)$s->getEndKind(), $s->getEndValue(), (int)$s->getSpawnedCount());
				// anchor=done: the calendar owns ONLY the first instance.
				// Every later occurrence is completion-driven (spawnForDone
				// rebases on done_at) — never catch up calendarically here,
				// or a backdated start would flood the board with instances
				// whose completions were never consumed.
				if ($rule['anchor'] === 'done') {
					break;
				}
			}
			// over-cap remainder: skip forward instead of flooding the board
			// (anchor=done next_run is informational only — leave it be)
			while ($rule['anchor'] !== 'done' && $next !== null && $next <= $today) {
				$next = self::nextAfter($rule, $next, (string)$s->getEndKind(), $s->getEndValue(), (int)$s->getSpawnedCount());
				$skipped++;
			}
			$s->setNextRun($next);
			$s->setUpdatedAt(new \DateTimeImmutable());
			$this->series->update($s);
		}
		return ['spawned' => $spawned, 'skipped' => $skipped];
	}
}
