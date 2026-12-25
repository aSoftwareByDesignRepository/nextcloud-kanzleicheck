<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

use OCA\KanzleiCheck\Db\TaskCheck;
use OCA\KanzleiCheck\Db\TaskCheckMapper;
use OCA\KanzleiCheck\Db\TaskMapper;
use OCA\KanzleiCheck\Db\TaskTemplateMapper;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Exception\ValidationException;
use OCP\DB\Exception as DbException;

/**
 * TW-03 task checklists + template apply. Toggle is last-write-wins on
 * `done`; audit only on a completion flip. Applies are idempotent per
 * UNIQUE(task_id,pos).
 *
 * unique-conflict:ok — inserts reason-check REASON_UNIQUE (bulk apply skips
 * the dup, addItem retries once then returns a field conflict); the flagged
 * checks->update in setDone only mutates done/done_by/done_at — pos is never
 * written there, so kzc_tchk_task_pos_uq cannot fire on it.
 */
class TaskChecklistService
{
	public const MAX_ITEMS = 50;
	public const MAX_TEXT = 500;

	public function __construct(
		private readonly TaskCheckMapper $checks,
		private readonly TaskMapper $tasks,
		private readonly AuditService $audit,
	) {
	}

	/** @return list<TaskCheck> */
	public function itemsFor(int $taskId): array
	{
		return $this->checks->findByTask($taskId);
	}

	/**
	 * Materialize a checklist onto a task (idempotent — existing pos rows
	 * are kept, staff edits survive a re-apply).
	 * @param list<string|array{text?:string}> $items
	 */
	public function applyItems(int $taskId, array $items, string $actor): int
	{
		$existing = [];
		foreach ($this->checks->findByTask($taskId) as $c) {
			$existing[(int)$c->getPos()] = true;
		}
		$added = 0;
		$pos = count($existing) === 0 ? 0 : max(array_keys($existing)) + 1;
		foreach (array_slice($items, 0, self::MAX_ITEMS) as $item) {
			$text = is_array($item) ? (string)($item['text'] ?? '') : (string)$item;
			$text = trim(mb_substr($text, 0, self::MAX_TEXT));
			if ($text === '') {
				continue;
			}
			$c = new TaskCheck();
			$c->setTaskId($taskId);
			$c->setPos($pos++);
			$c->setText($text);
			$c->setDone(false);
			try {
				$this->checks->insert($c);
				$added++;
			} catch (DbException $e) {
				if ($e->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
					throw $e;
				}
			}
		}
		return $added;
	}

	/**
	 * Toggle one item. Returns ['item'=>TaskCheck,'becameComplete'=>bool]
	 * — the caller (TaskRuleEngine) needs the open→all-done transition for
	 * checklist_done hysteresis.
	 */
	public function toggle(string $actor, int $taskId, int $itemId, bool $done): array
	{
		$item = null;
		foreach ($this->checks->findByTask($taskId) as $c) {
			if ((int)$c->getId() === $itemId || (int)$c->getPos() === $itemId) {
				$item = $c;
				break;
			}
		}
		if ($item === null) {
			throw new NotFoundException();
		}
		$was = (bool)$item->getDone();
		if ($was === $done) {
			return ['item' => $item, 'becameComplete' => false, 'reopened' => false];
		}
		$item->setDone($done);
		$item->setDoneBy($done ? $actor : null);
		$item->setDoneAt($done ? new \DateTimeImmutable() : null);
		$this->checks->update($item);
		$this->audit->log($actor, 'task.check', 'task', $taskId, ['taskId' => $taskId, 'itemId' => (int)$item->getId(), 'done' => $done]);
		$open = $this->checks->countOpenByTask($taskId);
		return ['item' => $item, 'becameComplete' => $done && $open === 0, 'reopened' => !$done];
	}

	/** n/m progress for board chips: [done,total]. */
	public function progress(int $taskId): array
	{
		$items = $this->checks->findByTask($taskId);
		$done = 0;
		foreach ($items as $i) {
			if ($i->getDone()) {
				$done++;
			}
		}
		return [$done, count($items)];
	}

	/** UX-09 ad-hoc add — same caps as template apply, audited. The new
	 *  item lands at the end (pos = max+1); completed tasks keep their
	 *  status — staff decides whether adding work reopens it. */
	public function addItem(string $actor, int $taskId, string $text): TaskCheck
	{
		$existing = $this->checks->findByTask($taskId);
		if (count($existing) >= self::MAX_ITEMS) {
			throw ValidationException::field('text', 'max_items');
		}
		$text = trim(mb_substr($text, 0, self::MAX_TEXT));
		if ($text === '') {
			throw ValidationException::field('text', 'required');
		}
		$pos = count($existing) === 0 ? 0 : max(array_map(static fn($c) => (int)$c->getPos(), $existing)) + 1;
		$c = new TaskCheck();
		$c->setTaskId($taskId);
		$c->setPos($pos);
		$c->setText($text);
		$c->setDone(false);
		try {
			$this->checks->insert($c);
		} catch (DbException $e) {
			if ($e->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
				throw $e;
			}
			// (task_id,pos) raced a concurrent add — claim the next slot once.
			$existing = $this->checks->findByTask($taskId);
			if (count($existing) >= self::MAX_ITEMS) {
				throw ValidationException::field('text', 'max_items');
			}
			$c->setPos(count($existing) === 0 ? 0 : max(array_map(static fn($x) => (int)$x->getPos(), $existing)) + 1);
			try {
				$this->checks->insert($c);
			} catch (DbException $retry) {
				if ($retry->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
					throw $retry;
				}
				throw ValidationException::field('text', 'conflict');
			}
		}
		$this->audit->log($actor, 'task.check.add', 'task', $taskId, ['taskId' => $taskId, 'itemId' => (int)$c->getId()]);
		return $c;
	}

	/** UX-09 ad-hoc remove — uniform 404 on wrong task, audited. */
	public function removeItem(string $actor, int $taskId, int $itemId): void
	{
		$item = null;
		foreach ($this->checks->findByTask($taskId) as $c) {
			if ((int)$c->getId() === $itemId || (int)$c->getPos() === $itemId) {
				$item = $c;
				break;
			}
		}
		if ($item === null) {
			throw new NotFoundException();
		}
		$this->checks->delete($item);
		$this->audit->log($actor, 'task.check.remove', 'task', $taskId, ['taskId' => $taskId, 'itemId' => (int)$item->getId(), 'text' => $item->getText()]);
	}
}
