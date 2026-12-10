<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Portal;

use OCA\KanzleiCheck\Db\DocRequest;
use OCA\KanzleiCheck\Db\ReqItem;
use OCA\KanzleiCheck\Exception\ApiException;

/**
 * One client to-do row. The web portal and the companion app both use this
 * so a field such as itemKind cannot exist on one client and not the other.
 */
final class ClientTodoRow {
	public const NOT_A_CONFIRMATION = 'This item needs a file. Confirm only is for items that ask you to confirm, without uploading a file.';

	/**
	 * @return array{kind:string,id:int,itemId:int,title:string,requestTitle:string,requestNote:?string,itemKind:string,formId:?int,hint:?string,state:string,rejectReason:?string,deadline:?string,overdue:bool,deliveredAt:?string,reviewedAt:?string,deliveredFiles:list<string>}
	 */
	public static function requestItem(DocRequest $request, ReqItem $item, bool $overdue): array {
		$hint = $item->getHint();
		$note = $request->getNote();
		return [
			'kind' => 'request',
			'id' => (int)$request->getId(),
			'itemId' => (int)$item->getId(),
			'title' => $item->getLabel(),
			'requestTitle' => $request->getTitle(),
			'requestNote' => ($note === null || $note === '') ? null : $note,
			'itemKind' => $item->getKind(),
			'formId' => $item->getFormId(),
			'hint' => ($hint === null || $hint === '') ? null : $hint,
			'state' => $item->getState(),
			'rejectReason' => $item->getRejectReason(),
			'deadline' => $request->getDeadline()?->format('Y-m-d'),
			'overdue' => $overdue,
			'deliveredAt' => $item->getDeliveredAt()?->format('Y-m-d'),
			'reviewedAt' => $item->getReviewedAt()?->format('Y-m-d'),
			// filled by the caller — upload file names come from kzc_req_file,
			// not the item row itself
			'deliveredFiles' => [],
		];
	}

	/** A confirmation is only valid for a confirm item the caller already owns. */
	public static function assertConfirmable(ReqItem $item): void {
		if ($item->getKind() !== 'confirm') {
			throw new ApiException(409, 'NOT_A_CONFIRMATION', self::NOT_A_CONFIRMATION);
		}
	}
}
