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

/** @template-extends QBMapper<PortalForm> */
class PortalFormMapper extends QBMapper
{
	public function __construct(IDBConnection $db)
	{
		parent::__construct($db, 'kzc_form', PortalForm::class);
	}

	public function find(int $id): ?PortalForm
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

	public function findForUpdate(int $id): ?PortalForm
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

	/** @return list<PortalForm> */
	/**
	 * @param 'ASC'|'DESC' $dir
	 * @return list<PortalForm>
	 */
	public function findAllOrdered(string $orderCol = 'id', string $dir = 'ASC'): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())->orderBy($orderCol, $dir);
		return $this->findEntities($qb);
	}

	/** The one open questionnaire for this org+template — the dedupe key for
	 *  sendForm idempotency. Call under the org row lock so the check cannot
	 *  race a concurrent send. */
	public function findOpen(int $orgId, int $tplId): ?PortalForm
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)))
			->andWhere($qb->expr()->eq('tpl_id', $qb->createNamedParameter($tplId)))
			->andWhere($qb->expr()->eq('state', $qb->createNamedParameter('open')))
			->setMaxResults(1);
		try {
			return $this->findEntity($qb);
		} catch (DoesNotExistException) {
			return null;
		}
	}

	/** @return list<PortalForm> */
	/** Sortable columns for the staff Sent table — whitelist keys are the
	 *  API contract (?sort=), values the expression ordered on. 'client' and
	 *  'form' need a join on the org/template name; the join is added lazily
	 *  by applySort() only when that key is requested. */
	private const SORT_MAP = [
		'sent' => 'f.id', 'client' => 'o.name', 'form' => 'tp.name',
		'state' => 'f.state', 'submitted' => 'f.submitted_at',
	];

	private function applySort(\OCP\DB\QueryBuilder\IQueryBuilder $qb, ?string $sort, string $dir): void
	{
		if ($sort === 'client') {
			$qb->leftJoin('f', 'kzc_org', 'o', $qb->expr()->eq('o.id', 'f.org_id'));
		} elseif ($sort === 'form') {
			$qb->leftJoin('f', 'kzc_form_tpl', 'tp', $qb->expr()->eq('tp.id', 'f.tpl_id'));
		}
		$dirExpr = strtoupper($dir) === 'ASC' ? 'ASC' : 'DESC';
		$nullCol = match ($sort) {
			// open forms have no submitted_at; orphan rows have no joined
			// name — keep NULLs trailing in either direction
			'submitted' => 'submitted_at', 'client' => 'o.name', 'form' => 'tp.name',
			default => null,
		};
		if ($nullCol !== null) {
			$qb->orderBy($qb->createFunction("CASE WHEN {$nullCol} IS NULL THEN 1 ELSE 0 END"), 'ASC');
		}
		$qb->addOrderBy(self::SORT_MAP[$sort], $dirExpr)->addOrderBy('f.id', 'ASC');
	}

	public function findByOrg(int $orgId, string $state = '', int $limit = 200, int $offset = 0, ?string $sort = null, string $dir = 'desc'): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('f.*')->from($this->getTableName(), 'f')
			->where($qb->expr()->eq('f.org_id', $qb->createNamedParameter($orgId)))
			->setMaxResults(max(1, $limit))
			->setFirstResult(max(0, $offset));
		if ($sort !== null && isset(self::SORT_MAP[$sort])) {
			$this->applySort($qb, $sort, $dir);
		} else {
			$qb->orderBy('f.id', 'DESC');
		}
		if ($state !== '') {
			$qb->andWhere($qb->expr()->eq('f.state', $qb->createNamedParameter($state)));
		}
		return $this->findEntities($qb);
	}

	/** Cross-org page of sent questionnaires, newest first — the staff list.
	 *  One direct query; callers fetch limit+1 rows for a cheap hasMore flag.
	 *  @return list<PortalForm> */
	public function findAll(string $state = '', int $limit = 200, int $offset = 0, ?string $sort = null, string $dir = 'desc'): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('f.*')->from($this->getTableName(), 'f')
			->setMaxResults(max(1, $limit))
			->setFirstResult(max(0, $offset));
		if ($sort !== null && isset(self::SORT_MAP[$sort])) {
			$this->applySort($qb, $sort, $dir);
		} else {
			$qb->orderBy('f.id', 'DESC');
		}
		if ($state !== '') {
			$qb->andWhere($qb->expr()->eq('f.state', $qb->createNamedParameter($state)));
		}
		return $this->findEntities($qb);
	}

	/** Total row count behind a findByOrg/findAll page — feeds the §3.11
	 *  pager's "Total n" + page count. */
	public function count(?int $orgId = null, string $state = ''): int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('id'))->from($this->getTableName());
		if ($orgId !== null) {
			$qb->where($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)));
		}
		if ($state !== '') {
			$qb->andWhere($qb->expr()->eq('state', $qb->createNamedParameter($state)));
		}
		return (int)$qb->executeQuery()->fetchOne();
	}

	/** Sent-form count per template — one grouped query for the template
	 *  list's sentCount badge (edit-fields/delete guards need it).
	 *  @return array<int,int> tplId => sent forms */
	public function countsByTpl(): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('tpl_id', $qb->func()->count('id', 'n'))->from($this->getTableName())
			->groupBy('tpl_id');
		$out = [];
		foreach ($qb->executeQuery()->fetchAll() as $row) {
			$out[(int)$row['tpl_id']] = (int)$row['n'];
		}
		return $out;
	}

	/** Whether a template was ever sent — once true, its field schema is
	 *  immutable (answers + CSV exports reference the original keys). */
	public function countByTplId(int $tplId): int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('id'))->from($this->getTableName())
			->where($qb->expr()->eq('tpl_id', $qb->createNamedParameter($tplId)));
		return (int)$qb->executeQuery()->fetchOne();
	}
}
