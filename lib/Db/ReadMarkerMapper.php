<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCP\IDBConnection;

/** `kzc_read` — per-actor last-read message id per conversation. */
class ReadMarkerMapper
{
	public const TABLE = 'kzc_read';

	public function __construct(private readonly IDBConnection $db)
	{
	}

	/**
	 * Highest cursor on the other side of the thread.
	 * $office true: staff accounts (no ':' in the actor). False: portal identities.
	 * An empty set is 0. Never returns a negative id.
	 */
	public function maxRead(int $convId, bool $office): int
	{
		$qb = $this->db->getQueryBuilder();
		$col = $qb->getColumnName('last_read_id');
		$qb->select($qb->createFunction('MAX(' . $col . ')'))
			->from(self::TABLE)
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId, \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_INT)));
		if ($office) {
			$qb->andWhere($qb->expr()->notLike('actor', $qb->createNamedParameter('%:%')));
		} else {
			$qb->andWhere($qb->expr()->like('actor', $qb->createNamedParameter('portal:%')));
		}
		$v = $qb->executeQuery()->fetchOne();
		if (!is_numeric($v)) {
			return 0;
		}
		$n = (int)$v;
		return $n > 0 ? $n : 0;
	}

	public function get(int $convId, string $actor): int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('last_read_id')->from(self::TABLE)
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId)))
			->andWhere($qb->expr()->eq('actor', $qb->createNamedParameter($actor)));
		$v = $qb->executeQuery()->fetchOne();
		return $v === false ? 0 : (int)$v;
	}

	/** Monotonic advance — a rewind write is ignored (last_read_id only grows). */
	public function advance(int $convId, string $actor, int $lastReadId): void
	{
		$qb = $this->db->getQueryBuilder();
		$qb->update(self::TABLE)
			->set('last_read_id', $qb->createNamedParameter($lastReadId))
			->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId)))
			->andWhere($qb->expr()->eq('actor', $qb->createNamedParameter($actor)))
			->andWhere($qb->expr()->lt('last_read_id', $qb->createNamedParameter($lastReadId)));
		if ($qb->executeStatement() === 0) {
			$ins = $this->db->getQueryBuilder();
			$ins->insert(self::TABLE)->values([
				'conv_id' => $ins->createNamedParameter($convId),
				'actor' => $ins->createNamedParameter($actor),
				'last_read_id' => $ins->createNamedParameter($lastReadId),
			]);
			try {
				$ins->executeStatement();
			} catch (\Throwable) {
				// raced insert — retry monotonic update
				$qb->executeStatement();
			}
		}
	}
}
