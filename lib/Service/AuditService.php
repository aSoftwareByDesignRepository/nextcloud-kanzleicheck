<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Service;

use OCA\KanzleiCheck\Db\AuditMapper;

/** Audit trail (§6 observability): actor, action, target, JSON detail without PII. */
class AuditService
{
	public function __construct(private readonly AuditMapper $audits)
	{
	}

	public function log(string $actor, string $action, string $targetType, string|int $targetId, ?array $detail = null): void
	{
		$this->audits->add($actor, $action, $targetType, (string)$targetId, $detail);
	}

	/** Insert and return the row — reservation pattern (throttle slot
	 *  claimed BEFORE the work, detail amended after). */
	public function record(string $actor, string $action, string $targetType, string|int $targetId, ?array $detail = null): \OCA\KanzleiCheck\Db\Audit
	{
		return $this->audits->add($actor, $action, $targetType, (string)$targetId, $detail);
	}

	/** Amend a previously recorded row's detail (same row — a reserved
	 *  throttle slot must not double-count as two exports). */
	public function amend(\OCA\KanzleiCheck\Db\Audit $row, ?array $detail): void
	{
		$row->setDetail($detail === null ? null : (json_encode($detail, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: null));
		$this->audits->update($row);
	}
}
