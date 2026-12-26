<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Db\RuleFire;
use OCA\KanzleiCheck\Db\RuleFireMapper;
use OCA\KanzleiCheck\Db\Task;
use OCA\KanzleiCheck\Db\TaskMapper;
use OCA\KanzleiCheck\Db\TaskRule;
use OCA\KanzleiCheck\Db\TaskRuleMapper;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Exception\ValidationException;
use OCP\DB\Exception as DbException;
use OCP\IDBConnection;
use Psr\Log\LoggerInterface;

/**
 * TW-04 bounded trigger→action engine. Execution law (spec §5):
 *  - synchronous triggers evaluate post-commit in the same request;
 *    action failures are caught + audited, never 500 the write.
 *  - Depth-1: rule-produced writes carry provenance='rule' and never
 *    re-evaluate triggers. set_field can never set status.
 *  - Caps: ≤10 actions per firing, ≤50 rule-actions per org per day,
 *    ≤500 per instance per day; due_within fires once per task per day
 *    (kzc_rulefire UNIQUE dedupe); checklist_done hysteresis = fires on
 *    the open→all-done transition, re-arms when an item re-opens.
 *  - Write door: org rules = staff door on that org; global rules
 *    (org_id NULL) = App-Admin only.
 *
 * unique-conflict:ok — rulefire + rule-task inserts catch
 * REASON_UNIQUE_CONSTRAINT_VIOLATION (dedupe-by-unique by design); the
 * flagged tasks->update bumps revision/updated_at only — series/src columns
 * are never written outside the guarded create_task action.
 */
class TaskRuleEngine
{
	public const TRIGGERS = ['status_enter', 'task_created', 'due_within', 'checklist_done'];
	public const ACTIONS = ['post_chat', 'create_task', 'set_field', 'remind_client'];
	public const MAX_ACTIONS_PER_FIRING = 10;
	public const MAX_ACTIONS_PER_ORG_DAY = 50;
	public const MAX_ACTIONS_PER_INSTANCE_DAY = 500;

	public function __construct(
		private readonly TaskRuleMapper $rules,
		private readonly RuleFireMapper $fires,
		private readonly TaskMapper $tasks,
		private readonly OrgMapper $orgs,
		private readonly ChatService $chat,
		private readonly TaskChecklistService $checklists,
		private readonly IDBConnection $db,
		private readonly AuditService $audit,
		private readonly LoggerInterface $logger,
		private readonly ?NotifyService $notify = null,
		private readonly ?\OCA\KanzleiCheck\Db\TaskTemplateMapper $templates = null,
	) {
	}

	/** Validate rule payload (write-time). Returns normalized actions list. */
	public static function validateRule(?int $orgId, string $trigger, array $tparams, array $actions): array
	{
		if (!in_array($trigger, self::TRIGGERS, true)) {
			throw new ValidationException('VALIDATION_FAILED', ['trigger' => 'invalid']);
		}
		if ($trigger === 'status_enter' && !in_array($tparams['status'] ?? '', ['new', 'in_progress', 'waiting', 'done'], true)) {
			throw new ValidationException('VALIDATION_FAILED', ['tparams' => 'status']);
		}
		if ($trigger === 'due_within' && (!isset($tparams['days']) || (int)$tparams['days'] < 0 || (int)$tparams['days'] > 365)) {
			throw new ValidationException('VALIDATION_FAILED', ['tparams' => 'days']);
		}
		if ($actions === [] || count($actions) > self::MAX_ACTIONS_PER_FIRING) {
			throw new ValidationException('VALIDATION_FAILED', ['actions' => 'count']);
		}
		foreach ($actions as $i => $a) {
			$kind = $a['action'] ?? '';
			if (!in_array($kind, self::ACTIONS, true)) {
				throw new ValidationException('VALIDATION_FAILED', ['actions' => 'action']);
			}
			$p = $a['params'] ?? [];
			// set_field NEVER sets status — the provenance flag can't see
			// status writes (loop vector the depth-1 guard doesn't cover).
			if ($kind === 'set_field' && array_diff(array_keys($p), ['assignee', 'priority', 'dueOffsetDays']) !== []) {
				throw new ValidationException('VALIDATION_FAILED', ['actions' => 'field']);
			}
			if (in_array($kind, ['post_chat', 'remind_client'], true) && trim((string)($p['body'] ?? '')) === '') {
				throw new ValidationException('VALIDATION_FAILED', ['actions' => 'body']);
			}
			if ($kind === 'create_task' && trim((string)($p['title'] ?? '')) === '' && !isset($p['templateId'])) {
				throw new ValidationException('VALIDATION_FAILED', ['actions' => 'title']);
			}
		}
		return $actions;
	}

	/**
	 * Post-commit evaluation for one task event. NEVER throws — an action
	 * failure is audited, not propagated (the triggering write already
	 * committed). Depth-1: rule-provenance tasks skip evaluation.
	 */
	public function evaluate(string $trigger, Task $task, string $actor): void
	{
		if ($task->getProvenance() === 'rule') {
			return; // depth-1 guard — no loops, no cascades
		}
		$orgId = (int)$task->getOrgId();
		$org = $this->orgs->find($orgId);
		if ($org === null || $org->getState() === 'archived') {
			return; // archived orgs evaluate nothing
		}
		try {
			foreach ($this->rules->findEnabledForOrg($orgId, $trigger) as $rule) {
				$this->fireRule($rule, $task, $actor, $trigger);
			}
		} catch (\Throwable $e) {
			$this->logger->warning('kanzleicheck rule evaluation failed', ['trigger' => $trigger, 'task' => (int)$task->getId(), 'e' => $e->getMessage()]);
		}
	}

	/** Rules covering a "status → done" chat/remind notify (TW-05 suppression). */
	public function doneNotifiesByRule(int $orgId): bool
	{
		foreach ($this->rules->findEnabledForOrg($orgId, 'status_enter') as $rule) {
			$tp = json_decode((string)$rule->getTparams(), true);
			if (($tp['status'] ?? '') !== 'done') {
				continue;
			}
			foreach (json_decode((string)$rule->getActions(), true) ?: [] as $a) {
				if (in_array($a['action'] ?? '', ['post_chat', 'remind_client'], true)) {
					return true;
				}
			}
		}
		return false;
	}

	/** Daily due_within sweep (job path). */
	public function dueSweep(\DateTimeImmutable $today): array
	{
		$evaluated = 0;
		$fired = 0;
		foreach ($this->rules->findEnabledForTrigger('due_within') as $rule) {
			$tp = json_decode((string)$rule->getTparams(), true);
			$days = (int)($tp['days'] ?? 0);
			$until = $today->modify("+{$days} days");
			foreach ($this->tasks->findDueWithin($until) as $task) {
				if ($task->getDueDate() === null || $task->getProvenance() === 'rule') {
					continue;
				}
				if ($rule->getOrgId() !== null && (int)$rule->getOrgId() !== (int)$task->getOrgId()) {
					continue;
				}
				$org = $this->orgs->find((int)$task->getOrgId());
				if ($org === null || $org->getState() === 'archived') {
					continue;
				}
				$evaluated++;
				if ($this->fireRule($rule, $task, 'system:rules', 'due_within', $today)) {
					$fired++;
				}
			}
		}
		return ['evaluated' => $evaluated, 'fired' => $fired];
	}

	/**
	 * Fire one rule on one task; per-action dedupe + caps. Returns true
	 * when at least one action executed.
	 */
	private function fireRule(TaskRule $rule, Task $task, string $actor, string $trigger, ?\DateTimeImmutable $today = null): bool
	{
		$today = $today ?? new \DateTimeImmutable('today');
		$actions = json_decode((string)$rule->getActions(), true);
		if (!is_array($actions) || $actions === []) {
			return false;
		}
		// status_enter guards the trigger param server-side too
		if ($trigger === 'status_enter') {
			$tp = json_decode((string)$rule->getTparams(), true);
			if (($tp['status'] ?? '') !== $task->getStatus()) {
				return false;
			}
		}
		$orgId = (int)$task->getOrgId();
		$fired = false;
		foreach (array_slice($actions, 0, self::MAX_ACTIONS_PER_FIRING) as $idx => $action) {
			// Cap check BEFORE consuming the fire row (TW-M3): a capped
			// firing must not burn today's dedupe slot. The injected
			// $today rules (job day ≠ request day at midnight edges).
			if ($this->capBreached($orgId, $today)) {
				$this->audit->log('system:rules', 'rule.cap', 'org', $orgId, ['orgId' => $orgId, 'day' => $today->format('Y-m-d')]);
				break; // cap stops the firing, rule continues next day
			}
			// Once-per-day dedupe exists ONLY where the spec puts it:
			// due_within (insert-first, race-safe). Every other trigger
			// acts on each genuine event; its fire row is a ledger
			// written after success (unique violations ignored).
			$fire = new RuleFire();
			$fire->setRuleId((int)$rule->getId());
			$fire->setTaskId((int)$task->getId());
			$fire->setFireDay($today);
			$fire->setActionIdx((int)$idx);
			$fire->setCreatedAt(new \DateTimeImmutable());
			if ($trigger === 'due_within') {
				try {
					$this->fires->insert($fire);
				} catch (DbException $e) {
					if ($e->getReason() === DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
						continue; // already fired today for this task
					}
					throw $e;
				}
			}
			try {
				$this->runAction($action, $task, $actor);
				if ($trigger !== 'due_within') {
					try {
						$this->fires->insert($fire);
					} catch (DbException $e) {
						if ($e->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
							throw $e;
						}
					}
				}
				$this->audit->log('system:rules', 'rule.fire', 'task', (int)$task->getId(), ['ruleId' => (int)$rule->getId(), 'taskId' => (int)$task->getId(), 'action' => $action['action'] ?? '?', 'result' => 'ok']);
				$fired = true;
			} catch (\Throwable $e) {
				$this->audit->log('system:rules', 'rule.fire', 'task', (int)$task->getId(), ['ruleId' => (int)$rule->getId(), 'taskId' => (int)$task->getId(), 'action' => $action['action'] ?? '?', 'result' => 'error']);
				$this->logger->warning('kanzleicheck rule action failed', ['rule' => (int)$rule->getId(), 'e' => $e->getMessage()]);
			}
		}
		return $fired;
	}

	/** Org-day cap (50) + instance-day cap (500) via fire-row counts. */
	private function capBreached(int $orgId, ?\DateTimeImmutable $today = null): bool
	{
		$today = $today ?? new \DateTimeImmutable('today');
		return $this->fires->countForOrgOnDay($orgId, $today) >= self::MAX_ACTIONS_PER_ORG_DAY
			|| $this->fires->countOnDay($today) >= self::MAX_ACTIONS_PER_INSTANCE_DAY;
	}

	private function runAction(array $action, Task $task, string $actor): void
	{
		$kind = $action['action'] ?? '';
		$p = $action['params'] ?? [];
		$orgId = (int)$task->getOrgId();
		switch ($kind) {
			case 'post_chat':
				// Honest audit (TW-M2): a failed system post throws so
				// fireRule audits result='error', never a fake 'ok'.
				if ($this->chat->postSystem($orgId, $this->renderTemplate((string)($p['body'] ?? ''), $task, $actor)) === null) {
					throw new \RuntimeException('post_chat failed');
				}
				break;
			case 'remind_client':
				// Distinct from post_chat (TW-04 table): flagged
				// 'reminder' message + content-free client mail riding
				// the US-P17 notify path.
				if ($this->chat->postSystem($orgId, $this->renderTemplate((string)($p['body'] ?? ''), $task, $actor), true) === null) {
					throw new \RuntimeException('remind_client post failed');
				}
				$this->notify?->clientMail($orgId, 'reminder');
				break;
			case 'set_field':
				// CAS write (TW-M2): re-read fresh, apply, revision+1 —
				// never overwrite a concurrent edit with stale fields.
				$fresh = $this->tasks->findForUpdate((int)$task->getId()) ?? $task;
				$dirty = false;
				if (array_key_exists('assignee', $p)) {
					$fresh->setAssignee($p['assignee'] === '' ? null : mb_substr((string)$p['assignee'], 0, 64));
					$dirty = true;
				}
				if (array_key_exists('priority', $p) && in_array($p['priority'], ['low', 'normal', 'high', 'urgent'], true)) {
					$fresh->setPriority($p['priority']);
					$dirty = true;
				}
				if (array_key_exists('dueOffsetDays', $p)) {
					$fresh->setDueDate((new \DateTimeImmutable('today'))->modify('+' . max(0, (int)$p['dueOffsetDays']) . ' days'));
					$dirty = true;
				}
				if ($dirty) {
					$fresh->setRevision((int)$fresh->getRevision() + 1);
					$fresh->setUpdatedAt(new \DateTimeImmutable());
					$this->tasks->update($fresh);
				}
				break;
			case 'create_task':
				// TW-M1: {templateId} is honored — template fields are
				// the base, explicit params override; checklist is
				// materialized as a copy (TW-03 apply-copies law).
				$tpl = null;
				$tplFields = [];
				$tplChecklist = [];
				if (isset($p['templateId'])) {
					$tm = $this->templates;
					if ($tm === null) {
						try {
							$tm = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskTemplateMapper::class);
						} catch (\Throwable) {
							$tm = null;
						}
					}
					$cand = $tm !== null ? $tm->find((int)$p['templateId']) : null;
					if ($cand === null || !(bool)$cand->getEnabled()
						|| ($cand->getOrgId() !== null && (int)$cand->getOrgId() !== $orgId)) {
						throw new \RuntimeException('create_task template unavailable');
					}
					$tpl = $cand;
					$tplFields = json_decode((string)$cand->getFields(), true) ?: [];
					$tplChecklist = json_decode((string)$cand->getChecklist(), true) ?: [];
				}
				$pick = static fn (string $k, $dflt = null) => $p[$k] ?? $tplFields[$k] ?? $dflt;
				$now = new \DateTimeImmutable();
				$t = new Task();
				$t->setOrgId($orgId);
				$titleSrc = (string)($p['title'] ?? ($tpl !== null ? (string)$tpl->getTitle() : ''));
				$t->setTitle(mb_substr($this->renderTemplate($titleSrc, $task, $actor) ?: 'Follow-up', 0, 190));
				$note = $pick('note');
				$t->setNote($note !== null ? mb_substr($this->renderTemplate((string)$note, $task, $actor), 0, 4000) : null);
				$t->setStatus('new');
				$t->setPriority(in_array($pick('priority', 'normal'), ['low', 'normal', 'high', 'urgent'], true) ? $pick('priority', 'normal') : 'normal');
				$vis = $pick('portalVisibility', 'status');
				$t->setPortalVisibility(in_array($vis, ['none', 'status'], true) ? $vis : 'status');
				$assignee = $pick('assignee');
				$t->setAssignee($assignee !== null && $assignee !== '' ? mb_substr((string)$assignee, 0, 64) : null);
				$dueOff = $pick('dueOffsetDays');
				$t->setDueDate($dueOff !== null ? (new \DateTimeImmutable('today'))->add(new \DateInterval('P' . max(0, (int)$dueOff) . 'D')) : null);
				$t->setSrcTaskId((int)$task->getId());
				$t->setOccurrenceDate(new \DateTimeImmutable('today'));
				$t->setProvenance('rule'); // depth-1 — never re-evaluated
				$t->setRevision(1);
				$t->setCreatedBy('system:rules');
				$t->setCreatedAt($now);
				$t->setUpdatedAt($now);
				try {
					$t = $this->tasks->insert($t);
				} catch (DbException $e) {
					if ($e->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
						throw $e;
					}
					break;
				}
				if ($tplChecklist !== []) {
					$this->checklists->applyItems((int)$t->getId(), $tplChecklist, 'system:rules');
				}
				break;
		}
	}

	/** {task.title} {task.link} {org.name} {actor} {status} template vars. */
	private function renderTemplate(string $tpl, Task $task, string $actor): string
	{
		$org = $this->orgs->find((int)$task->getOrgId());
		return strtr($tpl, [
			'{task.title}' => (string)$task->getTitle(),
			'{task.link}' => 'task:' . (int)$task->getId(), // TW-08 unfurl token
			'{org.name}' => (string)($org?->getName() ?? ''),
			'{actor}' => $actor,
			'{status}' => (string)$task->getStatus(),
		]);
	}

	/**
	 * checklist_done hysteresis: fires only on the open→all-done
	 * transition; re-arms when ≥1 item re-opens (today's dedupe row is
	 * deleted so a genuine re-completion can fire again same-day — the
	 * once/day cap still holds via the re-inserted row).
	 */
	public function checklistTransition(int $taskId, bool $becameComplete, bool $reopened, string $actor): void
	{
		if ($reopened) {
			$this->fires->deleteForTaskOnDay($taskId, new \DateTimeImmutable('today'), 'checklist_done');
			return;
		}
		if (!$becameComplete) {
			return;
		}
		$task = $this->tasks->find($taskId);
		if ($task === null) {
			return;
		}
		$this->evaluate('checklist_done', $task, $actor);
	}

	/**
	 * TW-04 dry-run preview: one action with its template vars rendered
	 * against $task (body/title/note substituted), nothing executed.
	 * Without a task the params pass through unrendered.
	 * @return array{action:string,params:array,rendered:array}
	 */
	public function renderActionPreview(array $action, ?Task $task, string $actor): array
	{
		$p = $action['params'] ?? [];
		$rendered = $p;
		if ($task !== null && is_array($p)) {
			foreach (['body', 'title', 'note'] as $k) {
				if (isset($p[$k]) && is_string($p[$k])) {
					$rendered[$k] = $this->renderTemplate($p[$k], $task, $actor);
				}
			}
		}
		return ['action' => (string)($action['action'] ?? ''), 'params' => $p, 'rendered' => $rendered];
	}
}
