<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Service;

use OCA\KanzleiCheck\Db\IntakeHold;
use OCA\KanzleiCheck\Db\IntakeHoldMapper;
use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCP\Files\IAppData;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;
use OCP\IDBConnection;
use Psr\Log\LoggerInterface;

/**
 * Quarantined intake mails (US-P24 AC-3). Attachments of held mails are
 * buffered in appdata under holds/<id>/ so staff can still accept → file
 * them into the org's Eingang (or discard and wipe the buffer). Nothing is
 * auto-filed before a human accepts (NN-P18).
 *
 * Decide is row-locked: findForUpdate inside a transaction serializes
 * parallel accept/discard calls — the loser re-reads the settled state and
 * gets a uniform 404 instead of double-filing attachments. The held body
 * posts to the client conversation AFTER commit: ChatService::post owns a
 * nested transaction whose rollback would otherwise void the decide.
 */
class IntakeHoldService
{
	public function __construct(
		private readonly IntakeHoldMapper $holds,
		private readonly OrgMapper $orgs,
		private readonly UploadService $uploads,
		private readonly DocumentService $docs,
		private readonly AuditService $audit,
		private readonly IAppData $appData,
		private readonly LoggerInterface $logger,
		private readonly ChatService $chat,
		private readonly IDBConnection $db,
	) {
	}

	private function bufferDir(int $holdId, bool $create): ?ISimpleFolder
	{
		try {
			$root = $this->appData;
			if ($create) {
				try {
					$root->getFolder('holds');
				} catch (\Throwable) {
					$root->newFolder('holds');
				}
			}
			$holds = $root->getFolder('holds');
			if ($create) {
				try {
					return $holds->getFolder((string)$holdId);
				} catch (\Throwable) {
					return $holds->newFolder((string)$holdId);
				}
			}
			try {
				return $holds->getFolder((string)$holdId);
			} catch (\Throwable) {
				return null;
			}
		} catch (\Throwable) {
			return null;
		}
	}

	/** Persist one extracted attachment into the hold's quarantine dir. */
	public function bufferFile(int $holdId, string $name, string $tmpPath): void
	{
		$dir = $this->bufferDir($holdId, true);
		if ($dir === null) {
			return;
		}
		$safe = SafeFilenameService::sanitize($name);
		$f = $dir->newFile($safe);
		$in = fopen($tmpPath, 'rb');
		$out = $f->write();
		if (is_resource($in) && is_resource($out)) {
			stream_copy_to_stream($in, $out);
		}
		if (is_resource($in)) {
			fclose($in);
		}
		if (is_resource($out)) {
			fclose($out);
		}
	}

	/**
	 * Review evidence: quarantined attachment names + sizes, sorted for
	 * stable API output. Empty when the hold carries no attachments.
	 *
	 * @return list<array{name:string,size:int}>
	 */
	public function bufferedFiles(int $holdId): array
	{
		$dir = $this->bufferDir($holdId, false);
		if ($dir === null) {
			return [];
		}
		$out = [];
		try {
			foreach ($dir->getDirectoryListing() as $node) {
				if ($node instanceof ISimpleFile) {
					$out[] = ['name' => $node->getName(), 'size' => (int)$node->getSize()];
				}
			}
		} catch (\Throwable) {
			return [];
		}
		usort($out, static fn(array $a, array $b): int => strcmp($a['name'], $b['name']));
		return $out;
	}

	private function heldForUpdate(int $holdId): IntakeHold
	{
		$hold = $this->holds->findForUpdate($holdId);
		if ($hold === null || $hold->getState() !== 'held') {
			throw new NotFoundException();
		}
		return $hold;
	}

	private function rollbackQuietly(): void
	{
		try {
			$this->db->rollBack();
		} catch (\Throwable) {
			// no active transaction or driver refused — decide already settled
		}
	}

	/**
	 * Staff accept: validate + file every buffered attachment into Eingang,
	 * mark the hold accepted, then (post-commit, best-effort) post the held
	 * body into the client conversation like a member intake body does.
	 * @return array{stored:int,failed:int,errors:list<string>,bodyPosted:bool,state:string}
	 */
	public function accept(string $actor, int $holdId): array
	{
		$this->db->beginTransaction();
		try {
			$hold = $this->heldForUpdate($holdId);
			$orgId = (int)$hold->getOrgId();
			$org = $this->orgs->find($orgId);
			$stored = 0;
			$failed = 0;
			$errors = [];
			$dir = $this->bufferDir($holdId, false);
			$canFile = $org !== null && $this->docs->rootHealthy();
			if ($canFile && $dir !== null) {
				$orgFolder = $this->docs->orgFolder($orgId, $org->getName(), $org->getFolderId(), $org->getFolderPath());
				$eingang = $orgFolder !== null ? $this->docs->ensureSubFolder($orgFolder, DocumentService::DIR_INBOX) : null;
				foreach ($dir->getDirectoryListing() as $node) {
					if (!$node instanceof ISimpleFile) {
						continue;
					}
					$tmp = tempnam(sys_get_temp_dir(), 'kzc_hold_');
					$out = fopen($tmp, 'wb');
					$in = $node->read();
					if ($in !== false && $out !== false) {
						stream_copy_to_stream($in, $out);
					}
					if (is_resource($in)) {
						fclose($in);
					}
					if (is_resource($out)) {
						fclose($out);
					}
					try {
						if ($eingang === null) {
							throw new \RuntimeException('no eingang');
						}
						$this->uploads->validateFile($tmp, $node->getName(), $this->uploads->maxBytes());
						$this->uploads->store($eingang, $orgId, 'intake:' . $hold->getSenderHash(), $tmp, $node->getName(), 'intake', 'per E-Mail (freigegeben)');
						$stored++;
						try {
							// best-effort: the upload row holds the durable post-accept bytes;
							// a failed buffer delete only leaves a retryable quarantine copy.
							$node->delete();
						} catch (\Throwable $e) {
							$this->logger->warning('kanzleicheck hold accept buffer file delete failed', ['file' => $node->getName(), 'e' => $e->getMessage()]);
						}
					} catch (\Throwable $e) {
						$failed++;
						$errors[] = $node->getName();
						$this->logger->warning('kanzleicheck hold accept file failed', ['file' => $node->getName(), 'e' => $e->getMessage()]);
					}
					@unlink($tmp);
				}
			} elseif ($dir !== null) {
				// no place to file (deleted org or unhealthy doc root): every
				// buffered file counts as unfiled — never silently dropped.
				foreach ($dir->getDirectoryListing() as $node) {
					if ($node instanceof ISimpleFile) {
						$failed++;
						$errors[] = $node->getName();
					}
				}
				$this->logger->warning('kanzleicheck hold accept deferred — no file destination', ['hold' => $holdId, 'org' => $orgId, 'files' => $failed]);
			}
			if ($failed === 0) {
				$hold->setState('accepted');
				$hold->setReviewedBy($actor);
				$hold->setReviewedAt(new \DateTimeImmutable());
				// unique-conflict:ok kzc_intake_hold carries no unique index and these
				// updates only SET state/reviewer columns; this file never writes kzc_org.
				$this->holds->update($hold);
				$this->clearBuffer($holdId);
			}
			// else: the hold stays 'held' and only the unfiled attachments remain
			// quarantined — staff can retry the accept or discard explicitly.
			$this->db->commit();
		} catch (\Throwable $e) {
			$this->rollbackQuietly();
			throw $e;
		}

		$bodyPosted = $hold->getState() === 'accepted' ? $this->postHeldBody($hold) : false;
		$this->audit->log($actor, 'intake_hold.accept', 'intake_hold', $holdId, ['stored' => $stored, 'failed' => $failed, 'errors' => $errors, 'bodyPosted' => $bodyPosted]);
		return ['stored' => $stored, 'failed' => $failed, 'errors' => $errors, 'bodyPosted' => $bodyPosted, 'state' => $hold->getState()];
	}

	/**
	 * Post-commit, best-effort: an accepted held mail's body belongs in the
	 * client conversation (same as a member intake body). Rate limits, an
	 * archived conversation or a post failure must never un-accept the hold
	 * — the files are already filed and the decide is settled.
	 */
	private function postHeldBody(IntakeHold $hold): bool
	{
		$body = trim((string)($hold->getBody() ?? ''));
		if ($body === '') {
			return false;
		}
		try {
			$this->chat->post(
				(int)$hold->getOrgId(),
				'intake:' . $hold->getSenderHash(),
				'client',
				mb_substr($body, 0, ChatService::MAX_BODY),
				IntakeService::chatDedupeKey($hold->getMsgHash()),
				null,
			);
			return true;
		} catch (\Throwable $e) {
			$this->logger->warning('kanzleicheck hold body post failed', ['hold' => $hold->getId(), 'e' => $e->getMessage()]);
			return false;
		}
	}

	public function discard(string $actor, int $holdId): void
	{
		$this->db->beginTransaction();
		try {
			$hold = $this->heldForUpdate($holdId);
			$hold->setState('discarded');
			$hold->setReviewedBy($actor);
			$hold->setReviewedAt(new \DateTimeImmutable());
			$this->holds->update($hold);
			$this->clearBuffer($holdId);
			$this->db->commit();
		} catch (\Throwable $e) {
			$this->rollbackQuietly();
			throw $e;
		}
		$this->audit->log($actor, 'intake_hold.discard', 'intake_hold', $holdId);
	}

	public function clearBuffer(int $holdId): void
	{
		$dir = $this->bufferDir($holdId, false);
		try {
			$dir?->delete();
		} catch (\Throwable $e) {
			// best-effort: hold row already settled — residue reaps next sweep
			$this->logger->warning('kanzleicheck hold buffer delete failed', ['hold' => $holdId, 'e' => $e->getMessage()]);
		}
	}
}
