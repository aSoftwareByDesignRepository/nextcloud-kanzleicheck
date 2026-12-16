<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\QBMapper;
use OCP\IDBConnection;

/** @template-extends QBMapper<Message> */
class MessageMapper extends QBMapper
{
	public function __construct(IDBConnection $db)
	{
		parent::__construct($db, 'kzc_message', Message::class);
	}

	public function find(int $id): ?Message
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id)));
		try {
			return $this->findEntity($qb);
		} catch (DoesNotExistException) {
			return null;
		}
	}

	public function findForUpdate(int $id): ?Message
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id)))
			->forUpdate();
		try {
			return $this->findEntity($qb);
		} catch (DoesNotExistException) {
			return null;
		}
	}

	/** @return list<Message> */
	/**
	 * @param 'ASC'|'DESC' $dir
	 * @return list<Message>
	 */
	public function findAllOrdered(string $orderCol = 'id', string $dir = 'ASC'): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())->orderBy($orderCol, $dir);
		return $this->findEntities($qb);
	}

	public function findByDedupe(int $convId, string $author, string $clientUuid): ?Message
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId)))
			->andWhere($qb->expr()->eq('author', $qb->createNamedParameter($author)))
			->andWhere($qb->expr()->eq('client_uuid', $qb->createNamedParameter($clientUuid)));
		try {
			return $this->findEntity($qb);
		} catch (\OCP\AppFramework\Db\DoesNotExistException) {
			return null;
		}
	}

	/** @return list<Message> ascending from (afterId, limit≤100] */
	public function listAfter(int $convId, int $afterId, int $limit = 100): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId)))
			->andWhere($qb->expr()->gt('id', $qb->createNamedParameter($afterId)))
			->orderBy('id', 'ASC')
			->setMaxResults(max(1, min(100, $limit)));
		return $this->findEntities($qb);
	}

	/** @return list<Message> newest-first page */
	public function listPage(int $convId, int $limit = 50, int $beforeId = 0): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId)))
			->orderBy('id', 'DESC')
			->setMaxResults(max(1, min(100, $limit)));
		if ($beforeId > 0) {
			$qb->andWhere($qb->expr()->lt('id', $qb->createNamedParameter($beforeId)));
		}
		return $this->findEntities($qb);
	}

	public function countAfter(int $convId, int $afterId, string $excludeAuthor = ''): int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*'))->from($this->getTableName())
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId)))
			->andWhere($qb->expr()->gt('id', $qb->createNamedParameter($afterId)));
		if ($excludeAuthor !== '') {
			$qb->andWhere($qb->expr()->neq('author', $qb->createNamedParameter($excludeAuthor)));
		}
		return (int)$qb->executeQuery()->fetchOne();
	}

	/** Recent sends by one actor — 30 msg/min client rate limit. */
	public function countRecentByAuthor(int $convId, string $author, \DateTimeImmutable $since): int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*'))->from($this->getTableName())
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId)))
			->andWhere($qb->expr()->eq('author', $qb->createNamedParameter($author)))
			->andWhere($qb->expr()->gte('created_at', $qb->createNamedParameter($since, 'datetime')));
		return (int)$qb->executeQuery()->fetchOne();
	}

	/** UX-01 idempotent flag set — no CAS: set-to-value on a boolean has no
	 * lost-update risk. Returns affected rows (0 on a no-op repeat). */
	public function setPinned(int $id, bool $pinned, ?string $actor): int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->update($this->getTableName())
			->set('pinned_at', $qb->createNamedParameter($pinned ? new \DateTimeImmutable() : null, 'datetime'))
			->set('pinned_by', $qb->createNamedParameter($pinned ? $actor : null))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id)));
		return $qb->executeStatement();
	}

	/** @return list<Message> pinned messages, latest pin first */
	public function listPinned(int $convId, int $limit = 20): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId)))
			->andWhere($qb->expr()->isNotNull('pinned_at'))
			->orderBy('pinned_at', 'DESC')
			->setMaxResults(max(1, min(50, $limit)));
		return $this->findEntities($qb);
	}

	public function countPinned(int $convId): int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*'))->from($this->getTableName())
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId)))
			->andWhere($qb->expr()->isNotNull('pinned_at'));
		return (int)$qb->executeQuery()->fetchOne();
	}

	/**
	 * UX-05 ?around={msgId} window: ≤$radius messages before the anchor plus
	 * the anchor plus ≤$radius after it, ordered ASC by id.
	 * @return array{before:int,after:int,messages:list<Message>}
	 */
	public function listAround(int $convId, int $msgId, int $radius = 25): array
	{
		$radius = max(1, min(50, $radius));
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId)))
			->andWhere($qb->expr()->lt('id', $qb->createNamedParameter($msgId)))
			->orderBy('id', 'DESC')
			->setMaxResults($radius);
		$before = array_reverse($this->findEntities($qb));
		$anchor = $this->find($msgId);
		if ($anchor === null || (int)$anchor->getConvId() !== $convId) {
			return ['before' => 0, 'after' => 0, 'messages' => []];
		}
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId)))
			->andWhere($qb->expr()->gt('id', $qb->createNamedParameter($msgId)))
			->orderBy('id', 'ASC')
			->setMaxResults($radius);
		$after = $this->findEntities($qb);
		return [
			'before' => $before === [] ? 0 : (int)$before[0]->getId(),
			'after' => $after === [] ? 0 : (int)$after[count($after) - 1]->getId(),
			'messages' => array_merge($before, [$anchor], $after),
		];
	}

	/**
	 * UX-06 conv-scoped body search. LIKE metachars (% _) are escaped so a
	 * literal "50%" matches "50%", never "500%". Caller enforces min-length.
	 * @return list<Message> newest first, ≤$limit rows
	 */
	public function searchConv(int $convId, string $q, int $limit = 50): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId)))
			->andWhere($qb->expr()->iLike('body', $qb->createNamedParameter('%' . $this->db->escapeLikeParameter($q) . '%')))
			->orderBy('id', 'DESC')
			->setMaxResults(max(1, min(50, $limit)));
		return $this->findEntities($qb);
	}

	/**
	 * Staff global search (UX-06): message bodies across a bounded org set.
	 * @param list<int> $orgIds
	 * @return list<array<string, mixed>>
	 */
	public function searchAcrossOrgs(array $orgIds, string $q, int $limit = 10): array
	{
		if ($orgIds === []) {
			return [];
		}
		$qb = $this->db->getQueryBuilder();
		$qb->select('m.id', 'm.conv_id', 'm.body', 'm.author', 'm.author_kind', 'm.created_at')
			->selectAlias('c.org_id', 'org_id')
			->from($this->getTableName(), 'm')
			->innerJoin('m', 'kzc_conv', 'c', $qb->expr()->eq('m.conv_id', 'c.id'))
			->where($qb->expr()->in('c.org_id', $qb->createNamedParameter(array_map('intval', $orgIds), \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($qb->expr()->iLike('m.body', $qb->createNamedParameter('%' . $this->db->escapeLikeParameter($q) . '%')))
			->orderBy('m.id', 'DESC')
			->setMaxResults(max(1, min(50, $limit)));
		return $qb->executeQuery()->fetchAll() ?: [];
	}

	// unique-conflict:ok author IS part of kzc_msg_dedupe_uq — but client_uuid
	// is nulled on the same write, so merged-author rows carry (conv, author,
	// NULL) keys that MySQL treats as distinct; no collision is reachable.
	public function anonymizeAuthor(string $actor, string $replacement): int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->update($this->getTableName())
			->set('author', $qb->createNamedParameter($replacement))
			->set('client_uuid', $qb->createNamedParameter(null))
			->where($qb->expr()->eq('author', $qb->createNamedParameter($actor)));
		return $qb->executeStatement();
	}
}
