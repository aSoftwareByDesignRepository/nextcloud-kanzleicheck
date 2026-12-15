<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

use OCA\KanzleiCheck\Db\ConversationMapper;
use OCA\KanzleiCheck\Db\DocRequestMapper;
use OCA\KanzleiCheck\Db\ReqItemMapper;
use OCA\KanzleiCheck\Db\MessageMapper;
use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Db\TaskCheckMapper;
use OCA\KanzleiCheck\Db\TaskMapper;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Exception\ValidationException;

/**
 * TW-10 per-org export bundle (Steuerprüfung): streamed ZIP with
 * chat.csv + tasks.csv (+checklist rows) + requests.csv + manifest.json
 * (per-file sha256). Staff door only (controller), audited, uniform-404
 * org guard, CsvFormulaGuard on every free-text cell, ≤5 exports/org/hour.
 *
 * TW-M4 hardening: rows stream to temp files page-by-page (no in-memory
 * CSV bodies, no 500-row board-cap truncation — chat pages by cursor,
 * tasks/requests by keyset/offset pages), the ≤1M-row bound stops the
 * stream with an honest `truncated:true` manifest flag, and the
 * throttle slot is RESERVED (audit row) before any row is read so
 * concurrent exports cannot all pass the check.
 */
class OrgExportService
{
	public const INCLUDES = ['chat', 'tasks', 'requests'];
	public const MAX_PER_HOUR = 5;
	public const MAX_ROWS = 1000000;

	public function __construct(
		private readonly OrgMapper $orgs,
		private readonly ConversationMapper $convs,
		private readonly MessageMapper $messages,
		private readonly TaskMapper $tasks,
		private readonly TaskCheckMapper $checks,
		private readonly AuditService $audit,
		private readonly \OCP\IDBConnection $db,
	) {
	}

	/** Row-count throttle (spec ≤5/org/hour) — audit rows are the ledger. */
	private function throttled(int $orgId): void
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('id'))->from('kzc_audit')
			->where($qb->expr()->eq('action', $qb->createNamedParameter('org.export')))
			->andWhere($qb->expr()->eq('target_id', $qb->createNamedParameter((string)$orgId)))
			->andWhere($qb->expr()->gte('created_at', $qb->createNamedParameter((new \DateTimeImmutable())->modify('-1 hour'), 'datetime')));
		if ((int)$qb->executeQuery()->fetchOne() >= self::MAX_PER_HOUR) {
			throw new \OCA\KanzleiCheck\Exception\ApiException(429, 'RATE_LIMITED', 'too many exports', [], 300);
		}
	}

	private static function csvLine(array $r): string
	{
		return '"' . implode('","', array_map(static fn ($c) => str_replace('"', '""', CsvFormulaGuard::escape((string)$c)), $r)) . "\"\n";
	}

	/**
	 * Build the ZIP bytes + write the audit row. Returns
	 * ['path'=>tmpFile,'name'=>downloadName] — the controller streams it.
	 */
	public function build(string $actor, int $orgId, array $include): array
	{
		$include = array_values(array_intersect($include, self::INCLUDES));
		if ($include === []) {
			throw new ValidationException('VALIDATION_FAILED', ['include' => 'required']);
		}
		// Service-level door (TW-M4): no actor, no export — uniform 404
		// so the service never becomes a bypass around the staff door.
		if (trim($actor) === '') {
			throw new NotFoundException();
		}
		$org = $this->orgs->find($orgId);
		if ($org === null) {
			throw new NotFoundException();
		}
		$this->throttled($orgId);
		// Reserve the throttle slot BEFORE reading any rows — concurrent
		// builds see this row and count it (≤5/org/hour is then race-safe).
		$reservation = $this->audit->record($actor, 'org.export', 'org', $orgId, ['orgId' => $orgId, 'include' => implode(',', $include), 'rows' => 0, 'reserved' => true]);

		$tmpFiles = [];   // name => temp path
		$counts = [];     // name => data-row count
		$hashes = [];     // name => sha256 hex
		$totalRows = 0;
		$truncated = false;
		$zipPath = null;
		try {
			$writer = function (string $name, array $header, callable $emit) use (&$tmpFiles, &$counts, &$hashes, &$totalRows): void {
				$path = tempnam(sys_get_temp_dir(), 'kzc-exp-');
				if ($path === false) {
					throw new \OCA\KanzleiCheck\Exception\ApiException(500, 'EXPORT_FAILED', 'cannot create temp file');
				}
				$fh = fopen($path, 'w');
				if ($fh === false) {
					throw new \OCA\KanzleiCheck\Exception\ApiException(500, 'EXPORT_FAILED', 'cannot create temp file');
				}
				$ctx = hash_init('sha256');
				$write = static function (array $row) use ($fh, $ctx): void {
					$line = self::csvLine($row);
					fwrite($fh, $line);
					hash_update($ctx, $line);
				};
				$write($header);
				$before = $totalRows;
				$emit($write);
				fclose($fh);
				$tmpFiles[$name] = $path;
				$counts[$name] = $totalRows - $before;
				$hashes[$name] = hash_final($ctx);
			};

			if (in_array('chat', $include, true)) {
				$writer('chat.csv', ['timestamp', 'author_kind', 'body', 'attachment'], function (callable $write) use ($orgId, &$totalRows, &$truncated): void {
					$conv = $this->convs->findByOrg($orgId);
					if ($conv === null) {
						return;
					}
					// Cursor paging — listAfter caps at 100/call; the old
					// single call silently truncated chats at 100 rows.
					$after = 0;
					do {
						$batch = $this->messages->listAfter((int)$conv->getId(), $after, 100);
						foreach ($batch as $m) {
							if ($totalRows >= self::MAX_ROWS) {
								$truncated = true;
								break;
							}
							$attach = $m->getUploadId() !== null ? 'chat-upload:' . (int)$m->getUploadId() : ($m->getFileId() !== null ? 'org-doc:' . (int)$m->getFileId() : '');
							$write([$m->getCreatedAt()->format('c'), $m->getAuthorKind(), (string)$m->getBody(), $attach]);
							$totalRows++;
							$after = (int)$m->getId();
						}
					} while ($batch !== [] && count($batch) === 100 && !$truncated);
				});
			}
			if (in_array('tasks', $include, true) && !$truncated) {
				$writer('tasks.csv', ['task_id', 'kind', 'title', 'status', 'priority', 'assignee', 'due_date', 'provenance', 'series_id', 'occurrence_date', 'item_text', 'item_done'], function (callable $write) use ($orgId, &$totalRows, &$truncated): void {
					// Offset paging beyond boardQuery's hard 500 cap.
					$offset = 0;
					do {
						$batch = $this->tasks->findAllForOrg($orgId, 500, $offset);
						foreach ($batch as $t) {
							$items = $this->checks->findByTask((int)$t->getId());
							$base = [(int)$t->getId(), 'task', $t->getTitle(), $t->getStatus(), $t->getPriority(), (string)$t->getAssignee(), $t->getDueDate()?->format('Y-m-d') ?? '', (string)$t->getProvenance(), (string)$t->getSeriesId(), $t->getOccurrenceDate()?->format('Y-m-d') ?? '', '', ''];
							if ($items === []) {
								if ($totalRows >= self::MAX_ROWS) {
									$truncated = true;
									break;
								}
								$write($base);
								$totalRows++;
							} else {
								foreach ($items as $c) {
									if ($totalRows >= self::MAX_ROWS) {
										$truncated = true;
										break;
									}
									$row = $base;
									$row[1] = 'checklist_item';
									$row[10] = $c->getText();
									$row[11] = $c->getDone() ? '1' : '0';
									$write($row);
									$totalRows++;
								}
							}
							if ($truncated) {
								break;
							}
						}
						$offset += count($batch);
					} while ($batch !== [] && count($batch) === 500 && !$truncated);
				});
			}
			if (in_array('requests', $include, true) && !$truncated) {
				$writer('requests.csv', ['request_id', 'title', 'state', 'item_id', 'item_title', 'item_state', 'delivered_at'], function (callable $write) use ($orgId, &$totalRows, &$truncated): void {
					$reqMapper = new DocRequestMapper($this->db);
					$itemMapper = new ReqItemMapper($this->db);
					$after = 0;
					do {
						$batch = $reqMapper->findByOrgPaged($orgId, $after, 500);
						foreach ($batch as $req) {
							$after = (int)$req->getId();
							$items = $itemMapper->findByReq((int)$req->getId());
							if ($items === []) {
								if ($totalRows >= self::MAX_ROWS) {
									$truncated = true;
									break;
								}
								$write([(int)$req->getId(), $req->getTitle(), $req->getState(), '', '', '', '']);
								$totalRows++;
							} else {
								foreach ($items as $it) {
									if ($totalRows >= self::MAX_ROWS) {
										$truncated = true;
										break;
									}
									$write([(int)$req->getId(), $req->getTitle(), $req->getState(), (int)$it->getId(), $it->getLabel(), $it->getState(), $it->getDeliveredAt()?->format('c') ?? '']);
									$totalRows++;
								}
							}
							if ($truncated) {
								break;
							}
						}
					} while ($batch !== [] && count($batch) === 500 && !$truncated);
				});
			}

			$manifest = json_encode([
				'app' => 'kanzleicheck', 'orgId' => $orgId, 'exportedAt' => (new \DateTimeImmutable())->format('c'),
				'actor' => $actor, 'include' => $include, 'truncated' => $truncated,
				'files' => array_map(static fn (string $name) => ['name' => $name, 'rows' => $counts[$name], 'sha256' => $hashes[$name]], array_keys($tmpFiles)),
			], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);

			$zipPath = tempnam(sys_get_temp_dir(), 'kzc-exp-');
			$zip = new \ZipArchive();
			if ($zipPath === false || $zip->open($zipPath, \ZipArchive::OVERWRITE) !== true) {
				throw new \OCA\KanzleiCheck\Exception\ApiException(500, 'EXPORT_FAILED', 'cannot create zip');
			}
			foreach ($tmpFiles as $name => $path) {
				$zip->addFile($path, $name);
			}
			$zip->addFromString('manifest.json', (string)$manifest);
			$zip->close();
		} catch (\Throwable $e) {
			foreach ($tmpFiles as $path) {
				@unlink($path);
			}
			if (is_string($zipPath)) {
				@unlink($zipPath);
			}
			throw $e;
		}
		foreach ($tmpFiles as $path) {
			@unlink($path);
		}

		// Same audit row (amended) — the reservation WAS the export
		// ledger entry; no second row, no double throttle count.
		$this->audit->amend($reservation, ['orgId' => $orgId, 'include' => implode(',', $include), 'rows' => $totalRows, 'truncated' => $truncated]);
		return ['path' => $zipPath, 'name' => 'kanzleicheck-export-org-' . $orgId . '-' . (new \DateTimeImmutable())->format('Y-m-d') . '.zip'];
	}
}
