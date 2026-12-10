<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCA\KanzleiCheck\Service\IdentityListQuery;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\QBMapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** @template-extends QBMapper<Identity> */
class IdentityMapper extends QBMapper
{
	public function __construct(IDBConnection $db)
	{
		parent::__construct($db, 'kzc_identity', Identity::class);
	}

	public function find(int $id): ?Identity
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

	public function findForUpdate(int $id): ?Identity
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

	/** @return list<Identity> */
	/**
	 * @param 'ASC'|'DESC' $dir
	 * @return list<Identity>
	 */
	public function findAllOrdered(string $orderCol = 'id', string $dir = 'ASC'): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())->orderBy($orderCol, $dir);
		return $this->findEntities($qb);
	}

	/** Case-folded e-mail is the natural key — UNIQUE in the schema. */
	public function findByEmail(string $email): ?Identity
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('email', $qb->createNamedParameter(strtolower(trim($email)))));
		try {
			return $this->findEntity($qb);
		} catch (\OCP\AppFramework\Db\DoesNotExistException) {
			return null;
		}
	}

	/**
	 * Identities bound to a given NC uid. acceptShared binds make duplicate
	 * nc_uid rows a legitimate state — findEntity would throw >1-row.
	 * @return list<Identity>
	 */
	public function findAllByNcUid(string $ncUid): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('nc_uid', $qb->createNamedParameter($ncUid)));
		return $this->findEntities($qb);
	}

	/** Identity bound to a given NC uid (attach binding), or null. */
	public function findByNcUid(string $ncUid): ?Identity
	{
		$rows = $this->findAllByNcUid($ncUid);
		return $rows[0] ?? null;
	}

	/** @return list<Identity> */
	public function search(string $term, int $limit = 50, int $offset = 0): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->orderBy('display_name', 'ASC')
			->addOrderBy('id', 'ASC')
			->setMaxResults($limit)->setFirstResult($offset);
		if ($term !== '') {
			$like = '%' . $this->db->escapeLikeParameter($term) . '%';
			$qb->where($qb->expr()->orX(
				$qb->expr()->iLike('email', $qb->createNamedParameter($like)),
				$qb->expr()->iLike('display_name', $qb->createNamedParameter($like)),
			));
		}
		return $this->findEntities($qb);
	}

	/**
	 * People list for one scope. `live` is everyone who is not erased
	 * (active, disabled, and any unexpected status — those must stay
	 * visible). `erased` is the tombstone scope only.
	 *
	 * @param 'live'|'erased' $scope
	 * @return list<Identity>
	 */
	public function searchScoped(string $term, string $scope, int $limit, int $offset): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName());
		$this->applyListFilter($qb, $term, $scope);
		$qb->orderBy('display_name', 'ASC')
			->addOrderBy('id', 'ASC')
			->setMaxResults($limit)
			->setFirstResult($offset);
		return $this->findEntities($qb);
	}

	/**
	 * Counts for both filters under the same search term, so the pills
	 * can show how many people each side holds without a second round trip
	 * from the browser.
	 *
	 * @return array{live:int,erased:int}
	 */
	public function countByScope(string $term): array
	{
		return [
			IdentityListQuery::LIVE => $this->countScope($term, IdentityListQuery::LIVE),
			IdentityListQuery::ERASED => $this->countScope($term, IdentityListQuery::ERASED),
		];
	}

	/**
	 * @param 'live'|'erased' $scope
	 */
	private function countScope(string $term, string $scope): int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*'))->from($this->getTableName());
		$this->applyListFilter($qb, $term, $scope);
		return (int)$qb->executeQuery()->fetchOne();
	}

	/**
	 * @param 'live'|'erased' $scope
	 */
	private function applyListFilter(IQueryBuilder $qb, string $term, string $scope): void
	{
		if ($term !== '') {
			$like = '%' . $this->db->escapeLikeParameter($term) . '%';
			$qb->where($qb->expr()->orX(
				$qb->expr()->iLike('email', $qb->createNamedParameter($like)),
				$qb->expr()->iLike('display_name', $qb->createNamedParameter($like)),
			));
		}
		$erased = $qb->createNamedParameter('erased');
		// NULL is not <> 'erased' in SQL, so a missing status would vanish
		// from both filters. Live keeps it visible; erased matches the token only.
		$clause = $scope === IdentityListQuery::ERASED
			? $qb->expr()->eq('status', $erased)
			: $qb->expr()->orX(
				$qb->expr()->neq('status', $erased),
				$qb->expr()->isNull('status'),
			);
		if ($term !== '') {
			$qb->andWhere($clause);
		} else {
			$qb->where($clause);
		}
	}
}
