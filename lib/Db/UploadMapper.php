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

/** @template-extends QBMapper<Upload> */
class UploadMapper extends QBMapper
{
	public function __construct(IDBConnection $db)
	{
		parent::__construct($db, 'kzc_upload', Upload::class);
	}

	public function find(int $id): ?Upload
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

	public function findForUpdate(int $id): ?Upload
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

	/** @return list<Upload> */
	/**
	 * @param 'ASC'|'DESC' $dir
	 * @return list<Upload>
	 */
	public function findAllOrdered(string $orderCol = 'id', string $dir = 'ASC'): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())->orderBy($orderCol, $dir);
		return $this->findEntities($qb);
	}

	/**
	 * @param int $beforeId cursor for keyset paging: only rows with id < beforeId
	 *                      (0 = newest page). Stable under concurrent inserts —
	 *                      an OFFSET would drift every time a new upload lands.
	 * @return list<Upload>
	 */
	public function findByOrg(int $orgId, int $limit = 200, string $state = '', int $beforeId = 0): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)))
			// chat attachments live in .kzc-chat — they are not "sent to the
			// office" deliveries and never enter the review queue (TW-08)
			->andWhere($qb->expr()->neq('source', $qb->createNamedParameter('chat')))
			->orderBy('id', 'DESC')
			->setMaxResults(max(1, min(500, $limit)));
		if ($state !== '') {
			$qb->andWhere($qb->expr()->eq('state', $qb->createNamedParameter($state)));
		}
		if ($beforeId > 0) {
			$qb->andWhere($qb->expr()->lt('id', $qb->createNamedParameter($beforeId)));
		}
		return $this->findEntities($qb);
	}

	/** @return list<Upload> rows referencing a file id (ledger exclusion, FM-03) */
	public function findByFileId(int $fileId): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)));
		return $this->findEntities($qb);
	}

	public function countByOrg(int $orgId): int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*'))->from($this->getTableName())
			->where($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)))
			->andWhere($qb->expr()->neq('source', $qb->createNamedParameter('chat')));
		return (int)$qb->executeQuery()->fetchOne();
	}

	/** @return list<Upload> upload queue across orgs (staff inbox) */
	public function findByState(string $state, int $limit = 200, ?int $orgId = null): array
	{
		return $this->findByStates([$state], $limit, $orgId);
	}

	/**
	 * @param string[] $states
	 * @return list<Upload>
	 */
	public function findByStates(array $states, int $limit = 200, ?int $orgId = null): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->in('state', $qb->createNamedParameter($states, \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_STR_ARRAY)))
			// chat attachments are message-bound, never queue rows (TW-08)
			->andWhere($qb->expr()->neq('source', $qb->createNamedParameter('chat')))
			->orderBy('id', 'DESC')
			->setMaxResults(max(1, min(500, $limit)));
		if ($orgId !== null) {
			$qb->andWhere($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)));
		}
		return array_values($this->findEntities($qb));
	}

	/** Duplicate detection: same org + hash within the trailing window. */
	public function findDuplicate(int $orgId, string $sha256, \DateTimeImmutable $since): ?Upload
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)))
			->andWhere($qb->expr()->eq('sha256', $qb->createNamedParameter($sha256)))
			->andWhere($qb->expr()->gte('created_at', $qb->createNamedParameter($since, 'datetime')))
			->orderBy('id', 'DESC')
			->setMaxResults(1);
		try {
			return $this->findEntity($qb);
		} catch (\OCP\AppFramework\Db\DoesNotExistException) {
			return null;
		}
	}

	public function countUnreadByOrg(int $orgId): int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*'))->from($this->getTableName())
			->where($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)))
			->andWhere($qb->expr()->eq('state', $qb->createNamedParameter('neu')))
			->andWhere($qb->expr()->neq('source', $qb->createNamedParameter('chat')));
		return (int)$qb->executeQuery()->fetchOne();
	}
}
