<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

use OCA\KanzleiCheck\Db\Conversation;
use OCA\KanzleiCheck\Db\ConversationMapper;
use OCA\KanzleiCheck\Db\Message;
use OCA\KanzleiCheck\Db\MessageMapper;
use OCA\KanzleiCheck\Db\ReadMarkerMapper;
use OCA\KanzleiCheck\Exception\ApiException;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Exception\ValidationException;
use OCP\DB\Exception as DbException;
use OCP\IDBConnection;

/**
 * One conversation per org (US-P09/P10). client_uuid + UNIQUE dedupe makes
 * retries exactly-once. Read markers are per-actor, monotonic. Org archived
 * → conversation read-only for staff, invisible to clients.
 */
class ChatService
{
	public const MAX_BODY = 4000;
	public const RATE_LIMIT = 30; // messages/min per identity

	public function __construct(
		private readonly ConversationMapper $convs,
		private readonly MessageMapper $messages,
		private readonly ReadMarkerMapper $reads,
		private readonly IDBConnection $db,
	) {
	}

	public function convForOrg(int $orgId, bool $create = true): ?Conversation
	{
		$c = $this->convs->findByOrg($orgId);
		if ($c === null && $create) {
			$c = new Conversation();
			$c->setOrgId($orgId);
			$c->setState('open');
			$c->setCreatedAt(new \DateTimeImmutable());
			try {
				$c = $this->convs->insert($c);
			} catch (DbException $e) {
				// kzc_conv_org_uq race: concurrent first message in an org — read the winner
				if ($e->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
					throw $e;
				}
				$c = $this->convs->findByOrg($orgId);
			}
		}
		return $c;
	}

	/** TW-07/TW-08 render contract: bodyHtml computed on read (never
	 * stored); reply_to resolved server-side; attach block per §9.
	 * UX-01: `pinned` flag on all faces; `pinned_by` never serialized
	 * (stored for audit only — no staff-UID disclosure to portals).
	 * UX-03: `attach` carries name/size/mime so every face can render a
	 * real card; `preview` flags raster mimes the client may scale.
	 * Single DTO used by portal, staff and companion faces alike. */
	public function messageDto(Message $m): array
	{
		$d = [
			'id' => (int)$m->getId(),
			'convId' => (int)$m->getConvId(),
			'author' => $m->getAuthor(),
			'authorKind' => $m->getAuthorKind(),
			'body' => $m->getBody(),
			'bodyHtml' => ChatRender::bodyHtml((string)$m->getBody()),
			'clientUuid' => $m->getClientUuid(),
			'uploadId' => $m->getUploadId(),
			'fileId' => $m->getFileId(),
			'reminder' => (bool)$m->getReminder(),
			'pinned' => $m->getPinnedAt() !== null,
			'replyToId' => $m->getReplyToId(),
			'createdAt' => $m->getCreatedAt()->format('c'),
		];
		if ($m->getReplyToId() !== null) {
			$t = $this->messages->find((int)$m->getReplyToId());
			if ($t !== null && (int)$t->getConvId() === (int)$m->getConvId()) {
				$d['reply_to'] = ['id' => (int)$t->getId(), 'authorKind' => $t->getAuthorKind(), 'preview' => ChatRender::preview($t->getBody())];
			} else {
				$d['reply_to'] = null; // target gone/hidden → quiet degrade (spec)
			}
		}
		$attach = $this->attachMeta($m);
		if ($attach !== null) {
			$d['attach'] = $attach;
		}
		return $d;
	}

	/** UX-03 join: upload-backed messages read name/size from the upload
	 *  row; org-doc shares (fileId) resolve the confined node for the same
	 *  fields. Mime falls back to the name's detected type so previews and
	 *  icons never guess from extension alone on one path and mime on the
	 *  other. */
	private function attachMeta(Message $m): ?array
	{
		if ($m->getUploadId() !== null) {
			$up = \OCP\Server::get(\OCA\KanzleiCheck\Db\UploadMapper::class)->find((int)$m->getUploadId());
			if ($up === null) {
				return null; // gone — the message still renders as text
			}
			$name = (string)$up->getFileName();
			return [
				'name' => $name,
				'size' => (int)$up->getSizeBytes(),
				'mime' => \OCP\Server::get(\OCP\Files\IMimeTypeDetector::class)->detectPath($name) ?: 'application/octet-stream',
			];
		}
		if ($m->getFileId() !== null) {
			$conv = $this->convs->find((int)$m->getConvId());
			if ($conv === null) {
				return null;
			}
			$node = \OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class)
				->nodeForChatAttachment((int)$conv->getOrgId(), (int)$m->getFileId());
			if ($node === null) {
				return null;
			}
			return [
				'name' => $node->getName(),
				'size' => $node->getSize(),
				'mime' => $node->getMimeType() ?: 'application/octet-stream',
			];
		}
		return null;
	}

	/** UX-01 idempotent pin/unpin — uniform 404 on org/conv/msg mismatch. */
	public function setPinned(int $orgId, int $msgId, bool $pinned, string $actor): Message
	{
		$conv = $this->convForOrg($orgId, false);
		$msg = $this->messages->find($msgId);
		if ($conv === null || $msg === null || (int)$msg->getConvId() !== (int)$conv->getId()) {
			throw new NotFoundException();
		}
		if (($msg->getPinnedAt() !== null) !== $pinned) {
			$this->messages->setPinned((int)$msg->getId(), $pinned, $actor);
			$msg->setPinnedAt($pinned ? new \DateTimeImmutable() : null);
			$msg->setPinnedBy($pinned ? $actor : null);
		}
		return $msg;
	}

	/** @return array{count:int,latest:?Message,list:list<Message>} */
	public function pinnedForConv(int $convId): array
	{
		$list = $this->messages->listPinned($convId);
		return ['count' => $this->messages->countPinned($convId), 'latest' => $list[0] ?? null, 'list' => $list];
	}

	/**
	 * UX-05 ?around={msgId}: ±window around the anchor. Uniform 404 when the
	 * anchor is not in this org's conversation (cross-org probe ≡ missing).
	 * @return array{before:int,after:int,messages:list<Message>}
	 */
	public function listAround(int $orgId, int $msgId, int $radius = 25): array
	{
		$conv = $this->convForOrg($orgId, false);
		if ($conv === null) {
			throw new NotFoundException();
		}
		$win = $this->messages->listAround((int)$conv->getId(), $msgId, $radius);
		if ($win['messages'] === []) {
			throw new NotFoundException();
		}
		return $win;
	}

	/**
	 * UX-06 conv-scoped search: LIKE-escaped, ≤50 hits newest-first. The
	 * caller enforces the ≥2-char floor (named-field error on 'q').
	 * @return list<Message>
	 */
	public function searchInConv(int $convId, string $q, int $limit = 50): array
	{
		return $this->messages->searchConv($convId, $q, $limit);
	}

	public function lastReadFor(int $convId, string $actor): int
	{
		return $this->reads->get($convId, $actor);
	}

	/**
	 * How far the other side has read. Portal viewers get the staff cursor.
	 * Staff viewers get the portal cursor. System and link actors get 0.
	 * The number is a message id, never an account id.
	 */
	public function counterpartRead(int $convId, string $viewer): int
	{
		if (ActorResolver::isPortalActor($viewer)) {
			return $this->reads->maxRead($convId, true);
		}
		if (ActorResolver::isOfficeActor($viewer)) {
			return $this->reads->maxRead($convId, false);
		}
		return 0;
	}

	public function postSystem(int $orgId, string $body, bool $reminder = false): ?Message
	{
		try {
			$r = $this->post($orgId, 'system', 'system', $body, null, null, null, null, $reminder);
			return $r['message'];
		} catch (\Throwable) {
			return null;
		}
	}

	/**
	 * Post a message. $clientUuid is the idempotency key — a retry with the
	 * same uuid returns the existing row (201, same id, never a duplicate).
	 *
	 * @return array{message:Message,created:bool}
	 */
	public function post(int $orgId, string $actor, string $authorKind, string $body, ?string $clientUuid, ?int $uploadId = null, ?int $replyToId = null, ?int $fileId = null, bool $reminder = false): array
	{
		$body = trim($body);
		if ($body === '' && $uploadId === null && $fileId === null) {
			throw new ValidationException('VALIDATION_FAILED', ['body' => 'required']);
		}
		if (mb_strlen($body) > self::MAX_BODY) {
			throw new ValidationException('VALIDATION_FAILED', ['body' => 'too_long']);
		}
		if ($clientUuid !== null && $clientUuid !== '' && !preg_match('/^[0-9a-fA-F-]{36}$/', $clientUuid)) {
			throw new ValidationException('VALIDATION_FAILED', ['clientUuid' => 'invalid']);
		}
		$conv = $this->convForOrg($orgId);
		if ($conv === null) {
			throw new NotFoundException();
		}
		if ($conv->getState() !== 'open') {
			throw new ApiException(409, 'ORG_ARCHIVED', 'conversation archived');
		}
		if ($authorKind === 'client') {
			$since = (new \DateTimeImmutable())->modify('-1 minute');
			if ($this->messages->countRecentByAuthor((int)$conv->getId(), $actor, $since) >= self::RATE_LIMIT) {
				throw new ApiException(429, 'RATE_LIMITED', 'too many messages', [], 30);
			}
		}
		$convId = (int)$conv->getId();
		if ($clientUuid !== null && $clientUuid !== '') {
			$existing = $this->messages->findByDedupe($convId, $actor, $clientUuid);
			if ($existing !== null) {
				return ['message' => $existing, 'created' => false];
			}
		}
		$this->db->beginTransaction();
		try {
			$m = new Message();
			$m->setConvId($convId);
			$m->setAuthor($actor);
			$m->setAuthorKind(in_array($authorKind, ['client', 'staff', 'system'], true) ? $authorKind : 'client');
			$m->setClientUuid($clientUuid !== '' ? $clientUuid : null);
			if ($replyToId !== null) {
				$target = $this->messages->find($replyToId);
				// cross-conversation rejects — a reply references its own
				// thread only (TW-07); uniform rejection, no oracle leak.
				if ($target === null || (int)$target->getConvId() !== $convId) {
					// AC-TW07-2: cross-conv ≡ nonexistent — uniform 'foreign', no oracle
					throw new ValidationException('VALIDATION_FAILED', ['replyToId' => 'foreign']);
				}
				$m->setReplyToId($replyToId);
			}
			if ($uploadId !== null) {
				// foreign uploadId rejected — the attachment slot only takes
				// uploads that belong to THIS org (TW-08 test-map).
				$up = \OCP\Server::get(\OCA\KanzleiCheck\Db\UploadMapper::class)->find($uploadId);
				if ($up === null || (int)$up->getOrgId() !== $orgId) {
					// TW-08: foreign uploadId — uniform 'foreign' rejection
					throw new ValidationException('VALIDATION_FAILED', ['uploadId' => 'foreign']);
				}
			}
			$m->setBody($body !== '' ? $body : null);
			$m->setUploadId($uploadId);
			$m->setFileId($fileId);
			$m->setReminder($reminder);
			$m->setCreatedAt(new \DateTimeImmutable());
			$m = $this->messages->insert($m);
			$qb = $this->db->getQueryBuilder();
			$qb->update('kzc_conv')->set('last_message_at', $qb->createNamedParameter(new \DateTime(), 'datetime'))
				->where($qb->expr()->eq('id', $qb->createNamedParameter($convId)));
			$qb->executeStatement();
			$this->db->commit();
			return ['message' => $m, 'created' => true];
		} catch (\Throwable $e) {
			$this->db->rollBack();
			// dedupe race: second insert of same client_uuid → return the
			// winner row (its transaction already committed — replay is safe)
			if ($e instanceof DbException
				&& $e->getReason() === DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION
				&& $clientUuid !== null && $clientUuid !== '') {
				$existing = $this->messages->findByDedupe($convId, $actor, $clientUuid);
				if ($existing !== null) {
					return ['message' => $existing, 'created' => false];
				}
			}
			throw $e;
		}
	}

	public function markRead(int $convId, string $actor, int $lastReadId): void
	{
		if ($lastReadId <= 0) {
			return;
		}
		// Clamp to the latest existing message: a cursor ahead of every real
		// id would stay in front of all future messages and hide them forever.
		$latest = $this->messages->listPage($convId, 1);
		if ($latest === []) {
			return;
		}
		$this->reads->advance($convId, $actor, min($lastReadId, $latest[0]->getId()));
	}

	public function unreadCount(int $convId, string $actor): int
	{
		return $this->messages->countAfter($convId, $this->reads->get($convId, $actor), $actor);
	}

	/** Staff inbox: conversations with last activity + unread for this actor. */
	public function inboxForStaff(string $actor, array $orgIds): array
	{
		if ($orgIds === []) {
			return [];
		}
		// NC rejects >1000-expression IN lists for Oracle portability.
		// Chunk and merge, then sort once unread counts are known.
		$rows = [];
		foreach (array_chunk(array_map('intval', $orgIds), 1000) as $chunk) {
			$qb = $this->db->getQueryBuilder();
			$qb->select('c.id', 'c.org_id', 'c.state', 'c.last_message_at')
				->from('kzc_conv', 'c')
				->where($qb->expr()->in('c.org_id', $qb->createNamedParameter($chunk, \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_INT_ARRAY)))
				->orderBy('c.last_message_at', 'DESC');
			$rows = array_merge($rows, $qb->executeQuery()->fetchAll() ?: []);
		}
		$out = [];
		foreach ($rows as $r) {
			$convId = (int)$r['id'];
			$last = $this->messages->listPage($convId, 1);
			$out[] = [
				'convId' => $convId,
				'orgId' => (int)$r['org_id'],
				'state' => $r['state'],
				'lastMessageAt' => $r['last_message_at'],
				'lastPreview' => $last !== [] ? mb_substr((string)($last[0]->getBody() ?? ''), 0, 120) : null,
				'lastAuthor' => $last !== [] ? $last[0]->getAuthor() : null,
				'unread' => $this->unreadCount($convId, $actor),
			];
		}
		// Unread stays above read. Inside each group, newest activity first.
		// A staff reply that clears the badge must not bury a still-unread chat.
		usort($out, static function (array $a, array $b): int {
			$byUnread = ((int)$b['unread'] > 0) <=> ((int)$a['unread'] > 0);
			if ($byUnread !== 0) {
				return $byUnread;
			}
			$byActivity = strcmp((string)($b['lastMessageAt'] ?? ''), (string)($a['lastMessageAt'] ?? ''));
			if ($byActivity !== 0) {
				return $byActivity;
			}
			return ((int)$b['convId']) <=> ((int)$a['convId']);
		});
		return $out;
	}

	public function archiveForOrg(int $orgId): void
	{
		$qb = $this->db->getQueryBuilder();
		$qb->update('kzc_conv')->set('state', $qb->createNamedParameter('archived'))
			->where($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)));
		$qb->executeStatement();
	}
}
