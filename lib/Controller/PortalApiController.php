<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Controller;

use OCA\KanzleiCheck\AppInfo\Application;
use OCA\KanzleiCheck\Db\ApprovalMapper;
use OCA\KanzleiCheck\Db\ConversationMapper;
use OCA\KanzleiCheck\Db\DeviceMapper;
use OCA\KanzleiCheck\Db\DocRequestMapper;
use OCA\KanzleiCheck\Db\MessageMapper;
use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Db\PortalFormMapper;
use OCA\KanzleiCheck\Db\ReqItemMapper;
use OCA\KanzleiCheck\Db\TaskMapper;
use OCA\KanzleiCheck\Db\UploadMapper;
use OCA\KanzleiCheck\Exception\ApiException;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Portal\ClientTodoRow;
use OCA\KanzleiCheck\Service\ActorResolver;
use OCA\KanzleiCheck\Service\ApprovalService;
use OCA\KanzleiCheck\Service\ChatService;
use OCA\KanzleiCheck\Service\DocumentService;
use OCA\KanzleiCheck\Service\IdentityService;
use OCA\KanzleiCheck\Service\IntakeService;
use OCA\KanzleiCheck\Db\NotifyMapper;
use OCA\KanzleiCheck\Service\MailOutboxService;
use OCA\KanzleiCheck\Service\NotifyService;
use OCA\KanzleiCheck\Service\OtpService;
use OCA\KanzleiCheck\Service\OrgService;
use OCA\KanzleiCheck\Service\PresetCatalog;
use OCA\KanzleiCheck\Service\RequestService;
use OCA\KanzleiCheck\Service\SettingsService;
use OCA\KanzleiCheck\Service\TaskService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\DataDownloadResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\IURLGenerator;

/**
 * Client portal API (/portal/api/**) — session-gated via
 * PortalSessionMiddleware which sets ->portalIdentity. Every org-scoped
 * route checks membership before touching data; every miss is uniform.
 */
class PortalApiController extends Controller implements \OCA\KanzleiCheck\Contracts\PortalSessionAware
{
	use ApiTrait;

	private const PORTAL_UPLOADS_LIMIT = 10;

	/** @var \OCA\KanzleiCheck\Db\Identity */
	public $portalIdentity;
	public ?string $portalSessionToken = null;

	public function setPortalIdentity(\OCA\KanzleiCheck\Db\Identity $identity, string $sessionToken): void
	{
		$this->portalIdentity = $identity;
		$this->portalSessionToken = $sessionToken;
	}

	public function __construct(
		string $appName,
		IRequest $request,
		private readonly IdentityService $identities,
		private readonly OrgMapper $orgs,
		private readonly OrgService $orgService,
		private readonly ChatService $chat,
		private readonly ConversationMapper $convs,
		private readonly MessageMapper $messages,
		private readonly TaskService $tasks,
		private readonly TaskMapper $taskMapper,
		private readonly RequestService $requests,
		private readonly DocRequestMapper $requestMapper,
		private readonly ReqItemMapper $items,
		private readonly ApprovalService $approvals,
		private readonly ApprovalMapper $approvalMapper,
		private readonly PortalFormMapper $forms,
		private readonly DeviceMapper $devices,
		private readonly UploadMapper $uploads,
		private readonly NotifyMapper $notify,
		private readonly IntakeService $intake,
		private readonly DocumentService $docs,
		private readonly PresetCatalog $presets,
		private readonly SettingsService $settings,
		private readonly NotifyService $notifyService,
		private readonly \OCA\KanzleiCheck\Service\FormService $formService,
		private readonly MailOutboxService $mailOutbox,
		private readonly IURLGenerator $urls,
		private readonly ActorResolver $actors,
	) {
		parent::__construct($appName, $request);
	}

	private function org(int $orgId): \OCA\KanzleiCheck\Db\Org
	{
		if ($orgId <= 0 || !$this->identities->isMember((int)$this->portalIdentity->getId(), $orgId)) {
			throw new NotFoundException();
		}
		$org = $this->orgs->find($orgId);
		if ($org === null || $org->getState() !== 'active') {
			throw new NotFoundException();
		}
		return $org;
	}

	private function actor(): string
	{
		return ActorResolver::portal((int)$this->portalIdentity->getId());
	}

	private function presetLang(): string
	{
		return $this->presets->resolveLabelLang(
			$this->request->getHeader('Accept-Language'),
			$this->portalIdentity->getLocale()
		);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function orgs(): JSONResponse
	{
		$out = [];
		foreach ($this->identities->orgIdsFor((int)$this->portalIdentity->getId()) as $oid) {
			$org = $this->orgs->find($oid);
			if ($org === null || $org->getState() !== 'active') {
				continue;
			}
			$conv = $this->convs->findByOrg($oid);
			$unread = $conv !== null ? $this->chat->unreadCount((int)$conv->getId(), $this->actor()) : 0;
			$out[] = ['id' => $oid, 'name' => $org->getName(), 'unread' => $unread,
				'bookingUrl' => \OCP\Server::get(\OCA\KanzleiCheck\Service\IntegrationService::class)->bookingUrlFor($org)];
		}
		return $this->ok(['orgs' => $out, 'me' => ['id' => (int)$this->portalIdentity->getId(), 'displayName' => $this->portalIdentity->getDisplayName()]]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function messages(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$conv = $this->chat->convForOrg($orgId);
		if ($conv === null || $conv->getState() !== 'open') {
			throw new NotFoundException();
		}
		$convId = (int)$conv->getId();
		$dto = function ($m) {
			$d = $this->chat->messageDto($m);
			$d['kind'] = $d['authorKind'];
			$d['authorName'] = $this->actors->publicName($m->getAuthor(), (string)$m->getAuthorKind());
			$d['mine'] = $m->getAuthor() === $this->actor();
			if (($d['authorKind'] ?? '') === 'staff') {
				$d['author'] = '';
			}
			return $d;
		};
		// UX-06 in-chat search: min 2 chars, LIKE-escaped, ≤50 hits.
		$q = trim($this->strParam('q', ''));
		if ($q !== '') {
			if (mb_strlen($q) < 2) {
				throw \OCA\KanzleiCheck\Exception\ValidationException::field('q', 'too_short');
			}
			$hits = array_map(fn($m) => [
				'id' => (int)$m->getId(),
				'authorName' => $this->actors->publicName($m->getAuthor(), (string)$m->getAuthorKind()),
				'authorKind' => $m->getAuthorKind(),
				'preview' => \OCA\KanzleiCheck\Service\ChatRender::preview((string)$m->getBody()),
				'createdAt' => $m->getCreatedAt()->format('c'), 'pinned' => $m->getPinnedAt() !== null,
			], $this->chat->searchInConv($convId, $q));
			return $this->ok(['hits' => $hits, 'q' => $q]);
		}
		// UX-05 ?around={msgId} — ±window for pin/search jumps.
		$around = $this->strictId($this->request->getParam('around'));
		if ($around !== null) {
			$win = $this->chat->listAround($orgId, $around);
			return $this->ok(['messages' => array_map($dto, $win['messages']), 'around' => $around,
				'windowStart' => $win['before'], 'windowEnd' => $win['after']]);
		}
		// UX-01 pinned list for the banner dialog.
		if ($this->request->getParam('pinned') === '1') {
			$p = $this->chat->pinnedForConv($convId);
			return $this->ok(['messages' => array_map($dto, $p['list']), 'pinnedCount' => $p['count']]);
		}
		$after = $this->strictId($this->request->getParam('after', 0)) ?? 0;
		// TW-07/TW-08: the shared ChatService DTO (fileId, reply_to,
		// bodyHtml, reminder) — face-specific keys layered on top.
		$msgs = array_map($dto, $this->messages->listAfter($convId, $after));
		$poll = max(5000, $this->settings->getInt('poll_ms', 15000));
		$p = $this->chat->pinnedForConv($convId);
		return $this->ok(['messages' => $msgs, 'pollAfterMs' => (int)($poll * (0.7 + (lcg_value() * 0.6))),
			'pinnedCount' => $p['count'], 'latestPinned' => $p['latest'] !== null ? $dto($p['latest']) : null,
			'pinned' => array_map(static fn ($m): array => [
				'id' => (int)$m->getId(),
				'body' => \OCA\KanzleiCheck\Service\ChatRender::preview((string)$m->getBody()),
			], $p['list']),
			'lastRead' => $this->chat->lastReadFor($convId, $this->actor()),
			'counterpartRead' => $this->chat->counterpartRead($convId, $this->actor())]);
	}

	/** Whole conversation as plain text, with times. Guest labels only. */
	#[PublicPage] #[NoCSRFRequired]
	public function transcript(int $orgId): DataDownloadResponse {
		$org = $this->org($orgId);
		$conv = $this->chat->convForOrg($orgId);
		if ($conv === null || $conv->getState() !== 'open') {
			throw new NotFoundException();
		}
		$l = \OCP\Server::get(\OCP\L10N\IFactory::class)->get('kanzleicheck');
		$you = $l->t('You');
		$office = $l->t('The office');
		$guest = $l->t('Guest');
		$viewer = $this->actor();
		$rows = [];
		$after = 0;
		$cap = 2000;
		while (count($rows) < $cap) {
			$batch = $this->messages->listAfter((int)$conv->getId(), $after, 100);
			if ($batch === []) {
				break;
			}
			foreach ($batch as $m) {
				$after = (int)$m->getId();
				$dto = $this->chat->messageDto($m);
				$name = isset($dto['attach']['name']) ? str_replace('%', '%%', (string)$dto['attach']['name']) : null;
				$file = $name !== null && $name !== '' ? (string)$l->t('Attachment: %s', [$name]) : null;
				$rows[] = [
					'at' => $m->getCreatedAt()->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i') . ' UTC',
					'who' => \OCA\KanzleiCheck\Service\ChatTranscript::who(
						(string)$m->getAuthor(),
						(string)$m->getAuthorKind(),
						$viewer,
						$this->actors->publicName($m->getAuthor(), (string)$m->getAuthorKind()),
						$you,
						$office,
						$guest,
					),
					'body' => (string)$m->getBody(),
					'file' => $file,
				];
				if (count($rows) >= $cap) {
					break;
				}
			}
			if (count($batch) < 100) {
				break;
			}
		}
		$tail = null;
		if (count($rows) >= $cap && $this->messages->listAfter((int)$conv->getId(), $after, 1) !== []) {
			$tail = (string)$l->t('This file stops after 2000 messages.');
		}
		$text = \OCA\KanzleiCheck\Service\ChatTranscript::text(
			(string)$l->t('Conversation'),
			(string)$l->t('Exported: %s', [(new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format('Y-m-d H:i') . ' UTC']),
			$rows,
			$tail,
		);
		$name = \OCA\KanzleiCheck\Service\SafeFilenameService::sanitizeForContentDisposition($org->getName() . '-conversation.txt');
		if (!str_ends_with(strtolower($name), '.txt')) {
			$name = 'conversation.txt';
		}
		return new DataDownloadResponse($text, $name, 'text/plain');
	}

	/** UX-01 pin/unpin — idempotent flag set, audit chat.pin/chat.unpin.
	 *  pinned_by is stored for audit but never returned (D-1 hardening). */
	#[PublicPage] #[NoCSRFRequired]
	public function pinMessage(int $orgId, int $msgId): JSONResponse
	{
		$this->org($orgId);
		$pinned = $this->request->getParam('pinned');
		if ($pinned === null) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('pinned', 'required');
		}
		$pin = $pinned === true || $pinned === '1' || $pinned === 1;
		$msg = $this->chat->setPinned($orgId, $msgId, $pin, $this->actor());
		\OCP\Server::get(\OCA\KanzleiCheck\Service\AuditService::class)->log($this->actor(), $pin ? 'chat.pin' : 'chat.unpin', 'message', $msgId, ['orgId' => $orgId]);
		return $this->ok(['message' => $this->chat->messageDto($msg)]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function sendMessage(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$uploadId = $this->strictId($this->request->getParam('uploadId'));
		$fileId = null;
		// TW-08: client fileRef = node id in the published subtree;
		// unpublished ≡ nonexistent — one uniform rejection, no oracle.
		if (($fileRef = $this->strictId($this->request->getParam('fileRef'))) !== null) {
			try {
				$org = $this->org($orgId);
				$orgFolder = $this->docs->orgFolder($orgId, (string)$org->getName(), $org->getFolderId(), $org->getFolderPath());
				$node = $this->docs->documentNodeForOrg($orgId, $fileRef);
				$pub = $orgFolder !== null ? $this->docs->publishedFolder($orgFolder, false) : null;
				if ($pub === null || !$this->docs->insideOrEqual($pub, $node)) {
					throw new \RuntimeException('unpublished');
				}
				$fileId = $fileRef; // file_id slot: org-doc share (spec §9)
			} catch (\Throwable) {
				throw new \OCA\KanzleiCheck\Exception\ValidationException('VALIDATION_FAILED', ['fileRef' => 'invalid']);
			}
		}
		$res = $this->chat->post($orgId, $this->actor(), 'client',
			$this->strParam('body', ''),
			$this->strParam('clientUuid', '') ?: null,
			$uploadId,
			$this->strictId($this->request->getParam('replyToId')),
			$fileId);
		if ($fileId !== null || $uploadId !== null) {
			\OCP\Server::get(\OCA\KanzleiCheck\Service\AuditService::class)->log($this->actor(), 'chat.attach', 'message', (int)($res['message'])->getId(), ['placement' => 'chat']);
		}
		$m = $res['message'];
		if ($res['created']) {
			$this->notifyStaffNewMessage($orgId);
		}
		return $this->ok(['message' => $this->chat->messageDto($m)], 201);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function markRead(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$conv = $this->convs->findByOrg($orgId);
		$last = $this->strictId($this->request->getParam('lastReadId', 0)) ?? 0;
		if ($conv !== null && $last > 0) {
			$this->chat->markRead((int)$conv->getId(), $this->actor(), $last);
		}
		return new JSONResponse(null, 204);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function tasks(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$p = $this->presets->get($this->settings->get('preset'), $this->presetLang());
		$names = [];
		$out = array_map(function ($t) use ($p, &$names) {
			$assignee = $t->getAssignee();
			if ($assignee !== null && !array_key_exists($assignee, $names)) {
				$names[$assignee] = $this->actors->displayName($assignee);
			}
			return [
				'id' => (int)$t->getId(), 'title' => $t->getTitle(),
				'note' => $t->getNote(),
				'statusKey' => $t->getStatus(), 'statusLabel' => $p['board'][$t->getStatus()] ?? $t->getStatus(),
				'priority' => $t->getPriority(),
				'dueDate' => $t->getDueDate()?->format('Y-m-d'), 'doneAt' => $t->getDoneAt()?->format('Y-m-d'),
				'assigneeName' => $assignee !== null ? $names[$assignee] : null,
			];
		}, $this->taskMapper->findVisibleForOrg($orgId));
		return $this->ok(['tasks' => $out, 'boardOrder' => array_keys($p['board'])]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function requests(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$out = [];
		foreach ($this->requestMapper->findByOrg($orgId, 'open') as $r) {
			$items = array_map(fn($i) => [
				'id' => (int)$i->getId(), 'label' => $i->getLabel(), 'hint' => $i->getHint(),
				'kind' => $i->getKind(), 'formId' => $i->getFormId(), 'state' => $i->getState(),
				'rejectReason' => $i->getRejectReason(),
			], $this->items->findByReq((int)$r->getId()));
			$out[] = ['id' => (int)$r->getId(), 'title' => $r->getTitle(), 'note' => $r->getNote(),
				'deadline' => $r->getDeadline()?->format('Y-m-d'), 'overdue' => $this->requests->overdue($r),
				'items' => $items];
		}
		return $this->ok(['requests' => $out]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function confirmItem(int $id, int $itemId): JSONResponse
	{
		$this->orgOfRequest($id);
		$i = $this->requests->confirmItem($this->actor(), $id, $itemId);
		return $this->ok(['itemState' => $i->getState()]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function approvals(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$out = array_map(function ($a) {
			$this->approvals->checkVoid($a);
			return ['id' => (int)$a->getId(), 'fileName' => $a->getFileName(), 'state' => $a->getState(),
				'deadline' => $a->getDeadline()?->format('Y-m-d'), 'note' => $a->getNote()];
		}, $this->approvalMapper->findByOrg($orgId));
		return $this->ok(['approvals' => $out]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function approvalStart(int $id): JSONResponse
	{
		$orgId = $this->orgOfApproval($id);
		$this->approvals->mustGetInOrg($id, $orgId);
		$res = $this->approvals->start($id, $this->portalIdentity->getEmail(), $this->request->getRemoteAddress() ?: '');
		if ($res !== null) {
			$this->notifyOtp($res['code'], $id);
		}
		return $this->ok(['sent' => true], 202);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function approvalDecide(int $id): JSONResponse
	{
		$orgId = $this->orgOfApproval($id);
		$a = $this->approvals->decide($this->actor(), $this->portalIdentity->getEmail(), $id, $orgId,
			$this->strParam('decision', ''),
			$this->request->getParam('code') !== null ? $this->strParam('code') : null,
			$this->request->getParam('reason') !== null ? $this->strParam('reason') : null,
			$this->request->getParam('confirmName') !== null ? $this->strParam('confirmName') : null);
		return $this->ok(['state' => $a->getState()]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function unread(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$conv = $this->convs->findByOrg($orgId);
		return $this->ok([
			'messages' => $conv !== null ? $this->chat->unreadCount((int)$conv->getId(), $this->actor()) : 0,
			'documents' => $this->uploads->countUnreadByOrg($orgId),
			'tasks' => count($this->taskMapper->findVisibleForOrg($orgId)),
		]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function devices(): JSONResponse
	{
		$out = array_map(fn($d) => ['id' => (int)$d->getId(), 'name' => $d->getDeviceName(), 'platform' => $d->getPlatform(),
			'pairedAt' => $d->getCreatedAt()->format('c'), 'lastUsedAt' => $d->getLastUsedAt()->format('c')],
			$this->devices->findByIdentity((int)$this->portalIdentity->getId()));
		return $this->ok(['devices' => $out]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function intake(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$address = $this->intake->addressFor($orgId);
		return $this->ok(['enabled' => $address !== null, 'address' => $address]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function invoices(int $orgId): JSONResponse
	{
		$org = $this->org($orgId);
		$integrations = \OCP\Server::get(\OCA\KanzleiCheck\Service\IntegrationService::class);
		if (!$integrations->invoiceAvailable() || $org->getPcCustId() === null) {
			throw new NotFoundException();
		}
		return $this->ok(['invoices' => $integrations->invoicesForOrg((int)$org->getPcCustId())]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function notifyGet(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$row = $this->notify->find((int)$this->portalIdentity->getId(), $orgId);
		return $this->ok(['mailsEnabled' => $row === null || (int)$row['mails_enabled'] === 1]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function contact(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$out = [];
		foreach (\OCP\Server::get(\OCA\KanzleiCheck\Db\ContactMapper::class)->findForOrg($orgId) as $c) {
			$user = \OCP\Server::get(\OCP\IUserManager::class)->get((string)$c['user_id']);
			if ($user === null || !$user->isEnabled()) {
				continue;
			}
			$out[] = [
				'name' => $user->getDisplayName(),
				'role' => $c['role_label'],
				'email' => !empty($c['show_email']) ? $user->getEMailAddress() : null,
				'avatarUrl' => $this->urls->linkToRouteAbsolute('core.avatar.getAvatar', ['userId' => $user->getUID(), 'size' => 128]),
			];
		}
		return $this->ok(['contacts' => $out]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function notifyPut(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$enabled = $this->request->getParam('mailsEnabled');
		$this->notify->setMailsEnabled((int)$this->portalIdentity->getId(), $orgId, $enabled === true || $enabled === '1' || $enabled === 'true');
		return new JSONResponse(null, 204);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function todo(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$todo = [];
		$itemIds = [];
		foreach ($this->requestMapper->findByOrg($orgId, 'open') as $r) {
			$open = array_filter($this->items->findByReq((int)$r->getId()), fn($i) => $i->getState() !== 'accepted');
			foreach ($open as $i) {
				$todo[] = ClientTodoRow::requestItem($r, $i, $this->requests->overdue($r));
				$itemIds[] = (int)$i->getId();
			}
		}
		// Delivered file names — the "what did I already send" answer. Bound to
		// this org's uploads; a foreign id can never leak a name.
		$uploadIdsByItem = \OCP\Server::get(\OCA\KanzleiCheck\Db\ReqFileMapper::class)->uploadIdsForItems($itemIds);
		$names = [];
		foreach ($todo as &$row) {
			$files = [];
			foreach ($uploadIdsByItem[$row['itemId']] ?? [] as $uid) {
				if (!array_key_exists($uid, $names)) {
					$u = $this->uploads->find($uid);
					$names[$uid] = $u !== null && (int)$u->getOrgId() === $orgId ? $u->getFileName() : null;
				}
				if ($names[$uid] !== null) {
					$files[] = $names[$uid];
				}
			}
			$row['deliveredFiles'] = $files;
		}
		unset($row);
		foreach ($this->approvalMapper->findByOrg($orgId, 'pending') as $a) {
			$this->approvals->checkVoid($a);
			if ($a->getState() === 'pending') {
				$todo[] = ['kind' => 'approval', 'id' => (int)$a->getId(), 'title' => $a->getFileName(),
					'state' => $a->getState(), 'note' => $a->getNote(),
					'deadline' => $a->getDeadline()?->format('Y-m-d')];
			}
		}
		$openForms = $this->forms->findByOrg($orgId, 'open');
		$doneForms = $this->forms->findByOrg($orgId, 'submitted');
		$tplNames = $this->formService->templateNames(
			array_map(fn($f) => (int)$f->getTplId(), [...$openForms, ...$doneForms]));
		foreach ($openForms as $f) {
			$todo[] = ['kind' => 'form', 'id' => (int)$f->getId(),
				'title' => $tplNames[(int)$f->getTplId()] ?? '', 'state' => 'open', 'deadline' => null];
		}
		foreach ($doneForms as $f) {
			$todo[] = ['kind' => 'form', 'id' => (int)$f->getId(),
				'title' => $tplNames[(int)$f->getTplId()] ?? '', 'state' => 'submitted', 'deadline' => null];
		}
		usort($todo, fn($a, $b) => (($a['overdue'] ?? false) ? 0 : 1) <=> (($b['overdue'] ?? false) ? 0 : 1) ?: strcmp($a['deadline'] ?? '9999', $b['deadline'] ?? '9999'));
		return $this->ok(['todo' => $todo]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function session(): JSONResponse
	{
		$raw = (string)$this->request->getCookie(\OCA\KanzleiCheck\Middleware\PortalSessionMiddleware::SESSION_COOKIE);
		return $this->ok([
			'csrf' => (new \OCA\KanzleiCheck\Service\CsrfService())->tokenFor($raw),
			'identity' => ['id' => (int)$this->portalIdentity->getId(), 'displayName' => $this->portalIdentity->getDisplayName()],
		]);
	}

	// ── uploads (direct + chunked) ──────────────────────────────────

	private function orgFolder(int $orgId): \OCP\Files\Folder
	{
		$org = $this->org($orgId);
		if (!$this->docs->rootHealthy()) {
			throw new \OCA\KanzleiCheck\Exception\ApiException(503, 'NO_DOCS_ROOT', 'document area unavailable');
		}
		$f = $this->docs->orgFolder((int)$org->getId(), (string)$org->getName(), $org->getFolderId(), $org->getFolderPath());
		if ($f === null) {
			throw new \OCA\KanzleiCheck\Exception\ApiException(503, 'NO_DOCS_ROOT', 'document area unavailable');
		}
		// persist the binding once (folder created or rebound)
		if ($f->getId() !== $org->getFolderId()) {
			$org->setFolderId((int)$f->getId());
			// unique-conflict:ok folder_id rebind only — the unique ref column
			// is never SET on this write path.
			$this->orgs->update($org);
			// FM-08: skeleton apply on first bind — never breaks the bind
			try {
				$this->docs->applySkeletonOnBind((int)$org->getId());
			} catch (\Throwable) {
			}
		}
		return $f;
	}

	#[PublicPage] #[NoCSRFRequired]
	public function upload(int $orgId): JSONResponse
	{
		// TW-08 placement choice: chatOnly → hidden .kzc-chat area (FM-03
		// forbids inbox access for downloads; the msg-ACL download serves it)
		$chatOnly = $this->request->getParam('chatOnly') === true || $this->request->getParam('chatOnly') === '1';
		$orgFolder = $this->orgFolder($orgId);
		$eingang = $chatOnly ? $this->docs->chatFolder($orgFolder, true) : $this->docs->inboxFolder($orgFolder, true);
		if ($eingang === null) {
			throw new \OCA\KanzleiCheck\Exception\ApiException(503, 'NO_DOCS_ROOT', 'document area unavailable');
		}
		$file = $_FILES['file'] ?? null;
		if ($file === null || !is_uploaded_file($file['tmp_name'] ?? '')) {
			throw new \OCA\KanzleiCheck\Exception\ApiException(400, 'VALIDATION_FAILED', 'no file');
		}
		$uploadSvc = new \OCA\KanzleiCheck\Service\UploadService($this->uploads, $this->settings, $this->docs);
		$uploadSvc->validateFile($file['tmp_name'], (string)$file['name'], $uploadSvc->maxBytes());
		$note = $this->request->getParam('note') !== null ? $this->strParam('note') : null;
		$reqItemId = $this->strictId($this->request->getParam('reqItemId'));
		$res = $uploadSvc->store($eingang, $orgId, $this->actor(), $file['tmp_name'], (string)$file['name'], $chatOnly ? 'chat' : 'portal', $note);
		if ($reqItemId !== null && $this->request->getParam('reqId') !== null) {
			$reqId = $this->strictId($this->request->getParam('reqId')) ?? 0;
			// request must belong to THIS org — a foreign-org request id can
			// never silently mark delivery against an unrelated checklist
			$this->requests->mustGetInOrg($reqId, $orgId);
			$this->requests->deliverItem($this->actor(), $reqId, $reqItemId, (int)$res['upload']->getId());
		}
		// chat-only attachments are not a document delivery — the chat
		// message itself carries the notification; never a 'document' mail
		if (!$chatOnly) {
			$this->notifyService->clientMail($orgId, 'document');
		}
		return $this->ok(['id' => (int)$res['upload']->getId(), 'duplicate' => $res['duplicate'] !== null], 201);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function chunkStart(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$uploadId = $this->strParam('uploadId', '');
		$chunks = $this->chunkSvc();
		$chunks->start($uploadId, $orgId, $this->actor(),
			$this->strParam('fileName', 'upload'),
			$this->intParam('totalBytes', 0),
			['chat_only' => ($this->request->getParam('chatOnly') === true || $this->request->getParam('chatOnly') === '1') ? '1' : '0']);
		return $this->ok(['uploadId' => $uploadId], 201);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function chunkPut(string $uploadKey, int $index): JSONResponse
	{
		$row = $this->chunkSvc()->find($uploadKey);
		if ($row === null) {
			throw new NotFoundException();
		}
		$this->org((int)$row['org_id']);
		$file = $_FILES['chunk'] ?? null;
		if ($file === null || !is_uploaded_file($file['tmp_name'] ?? '')) {
			throw new \OCA\KanzleiCheck\Exception\ApiException(400, 'VALIDATION_FAILED', 'no chunk');
		}
		$this->chunkSvc()->putChunk($uploadKey, (int)$row['org_id'], $this->actor(), $index, $file['tmp_name']);
		return $this->ok(['received' => true]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function chunkFinish(string $uploadKey): JSONResponse
	{
		$row = $this->chunkSvc()->find($uploadKey);
		if ($row === null) {
			throw new NotFoundException();
		}
		$orgId = (int)$row['org_id'];
		$orgFolder = $this->orgFolder($orgId);
		$eingang = (($row['chat_only'] ?? '0') === '1') ? $this->docs->chatFolder($orgFolder, true) : $this->docs->inboxFolder($orgFolder, true);
		if ($eingang === null) {
			throw new \OCA\KanzleiCheck\Exception\ApiException(503, 'NO_DOCS_ROOT', 'document area unavailable');
		}
		$chatOnly = ($row['chat_only'] ?? '0') === '1';
		$res = $this->chunkSvc()->finish($uploadKey, $orgId, $this->actor());
		$uploadSvc = new \OCA\KanzleiCheck\Service\UploadService($this->uploads, $this->settings, $this->docs);
		try {
			$uploadSvc->validateFile($res['tmp'], (string)$row['file_name'], $uploadSvc->maxBytes());
			$stored = $uploadSvc->store($eingang, $orgId, $this->actor(), $res['tmp'], (string)$row['file_name'], $chatOnly ? 'chat' : 'portal', null);
		} finally {
			@unlink($res['tmp']);
		}
		$this->chunkSvc()->complete($uploadKey);
		if (!$chatOnly) {
			$this->notifyService->clientMail($orgId, 'document');
		}
		return $this->ok(['id' => (int)$stored['upload']->getId(), 'duplicate' => $stored['duplicate'] !== null], 201);
	}

	private function chunkSvc(): \OCA\KanzleiCheck\Service\ChunkUploadService
	{
		return \OCP\Server::get(\OCA\KanzleiCheck\Service\ChunkUploadService::class);
	}

	/** TW-08: message-scoped chat-attachment download — authorization is
	 * conversation membership, NEVER the node path (.kzc-chat is not
	 * listable/guessable). */
	#[PublicPage] #[NoCSRFRequired]
	public function chatFileDownload(int $orgId, int $msgId): \OCP\AppFramework\Http\Response
	{
		$this->org($orgId);
		$msg = $this->messages->find($msgId);
		if ($msg === null) {
			throw new NotFoundException();
		}
		$conv = \OCP\Server::get(\OCA\KanzleiCheck\Db\ConversationMapper::class)->findByOrg($orgId);
		if ($conv === null || (int)$msg->getConvId() !== (int)$conv->getId()) {
			throw new NotFoundException();
		}
		// TW-C1: BOTH attachment forms serve here — uploadId (chat-only
		// .kzc-chat file or inbox upload) and fileId (org-doc share).
		// Authorization is the conversation membership just proven;
		// confinement is the bound org folder. documentNodeForOrg() is
		// WRONG here — it would reject .kzc-chat nodes by path law.
		$fileId = null;
		if ($msg->getUploadId() !== null) {
			$up = $this->uploads->find((int)$msg->getUploadId());
			if ($up === null || (int)$up->getOrgId() !== $orgId || $up->getFileId() === null) {
				throw new NotFoundException();
			}
			$fileId = (int)$up->getFileId();
		} elseif ($msg->getFileId() !== null) {
			$fileId = (int)$msg->getFileId();
		} else {
			throw new NotFoundException();
		}
		$node = $this->docs->nodeForChatAttachment($orgId, $fileId);
		if ($node === null) {
			throw new NotFoundException();
		}
		$stream = $node->fopen('r');
		if (!is_resource($stream)) {
			throw new \OCA\KanzleiCheck\Exception\ApiException(500, 'READ_FAILED', 'file unreadable');
		}
		$r = new \OCP\AppFramework\Http\StreamResponse($stream);
		$r->addHeader('Content-Type', $node->getMimeType() ?: 'application/octet-stream');
		$r->addHeader('Content-Disposition', \OCA\KanzleiCheck\Service\SafeFilenameService::contentDispositionAttachment($node->getName()));
		return $r;
	}

	/** TW-11: portal task detail — uniform 404 unless the task belongs to
	 * this org AND its portal_visibility permits the client (spec: staff
	 * defaults 'status'). */
	#[PublicPage] #[NoCSRFRequired]
	public function taskDetail(int $orgId, int $taskId): JSONResponse
	{
		$this->org($orgId);
		$t = $this->taskMapper->find($taskId);
		if ($t === null || (int)$t->getOrgId() !== $orgId || $t->getPortalVisibility() !== 'status') {
			throw new NotFoundException();
		}
		$checks = \OCP\Server::get(\OCA\KanzleiCheck\Service\TaskChecklistService::class)->itemsFor($taskId);
		// TW-06 portal side: linked docs shown ONLY when the node sits
		// under the published root — everything else unlinks silently
		// (uniform oracle: no existence leak for inbox/managed nodes).
		$linked = [];
		$orgFolder = $this->docs->boundOrgFolder($orgId);
		$published = $orgFolder !== null ? $this->docs->publishedFolder($orgFolder, false) : null;
		if ($published !== null) {
			$lm = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskLinkMapper::class);
			foreach ($lm->findByTask($taskId) as $l) {
				$node = $this->docs->findNodeById((int)$l->getNodeId());
				if ($node instanceof \OCP\Files\File && $this->docs->insideOrEqual($published, $node)) {
					$linked[] = ['id' => (int)$node->getId(), 'name' => $node->getName()];
				}
			}
		}
		return $this->ok(['task' => [
			'id' => (int)$t->getId(), 'title' => $t->getTitle(), 'note' => $t->getNote(),
			'status' => $t->getStatus(), 'priority' => $t->getPriority(),
			'dueDate' => $t->getDueDate()?->format('Y-m-d'),
			'checklist' => array_map(static fn($c) => ['id' => (int)$c->getId(), 'text' => $c->getText(), 'done' => (bool)$c->getDone()], $checks),
			'documents' => $linked,
			'series' => $t->getSeriesId() !== null,
			'createdAt' => $t->getCreatedAt()->format('c'),
		]]);
	}

	// ── devices (revoke own) ─────────────────────────────────────────

	#[PublicPage] #[NoCSRFRequired]
	public function revokeDevice(int $id): JSONResponse
	{
		$svc = \OCP\Server::get(\OCA\KanzleiCheck\Service\DeviceService::class);
		if (!$svc->revoke($id, (int)$this->portalIdentity->getId())) {
			throw new NotFoundException();
		}
		return new JSONResponse(null, 204);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function revokeAllDevices(): JSONResponse
	{
		$this->devices->revokeForIdentity((int)$this->portalIdentity->getId());
		return new JSONResponse(null, 204);
	}

	// ── documents (Dokumente read surface) ───────────────────────────

	#[PublicPage] #[NoCSRFRequired]
	public function documents(int $orgId): JSONResponse
	{
		$folder = $this->orgFolder($orgId);
		$level = $this->docs->listing($folder, $this->request->getParam('path'));
		// nodeId is server-internal — client payloads carry name+path only (NN-FT05)
		$folders = array_map(static fn (array $f): array => ['name' => $f['name'], 'path' => $f['path']], $level['folders']);
		return $this->ok(['folders' => $folders, 'files' => $level['files'], 'path' => $level['path'], 'total' => count($level['files'])]);
	}

	/**
	 * "Sent to the office" ledger for the Dokumente view: the org's own
	 * upload rows (portal, companion, mail intake, upload links), newest
	 * first. Never expose fileId/sha256/integrity — Eingang nodes are not
	 * portal-downloadable, and hash internals are staff evidence only.
	 */
	#[PublicPage] #[NoCSRFRequired]
	public function uploads(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$me = $this->actor();
		// ?before=<id> keyset cursor for the "Show more" pager; invalid or
		// missing values collapse to the newest page (strictId → 0), same
		// leniency as the chat `after` cursor.
		$before = $this->strictId($this->request->getParam('before', 0)) ?? 0;
		$names = [];
		$out = array_map(function ($u) use ($me, &$names) {
			$uploader = (string)$u->getUploader();
			if (!array_key_exists($uploader, $names)) {
				$names[$uploader] = $this->actors->displayName($uploader);
			}
			return [
				'id' => (int)$u->getId(),
				'fileName' => $u->getFileName(),
				'size' => (int)$u->getSizeBytes(),
				'createdAt' => $u->getCreatedAt() !== null ? $u->getCreatedAt()->format('c') : null,
				'state' => $u->getState(),
				'duplicate' => (bool)$u->getIsDuplicate(),
				'mine' => $uploader === $me,
				'by' => $names[$uploader],
			];
		}, $this->uploads->findByOrg($orgId, self::PORTAL_UPLOADS_LIMIT, '', $before));
		return $this->ok(['uploads' => $out, 'total' => $this->uploads->countByOrg($orgId)]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function download(int $orgId, int $fileId): \OCP\AppFramework\Http\Response
	{
		$this->org($orgId);
		$node = $this->docs->documentNodeForOrg($orgId, $fileId);
		$stream = $node->fopen('r');
		if (!is_resource($stream)) {
			throw new ApiException(500, 'READ_FAILED', 'cannot read file');
		}
		$resp = new \OCP\AppFramework\Http\StreamResponse($stream);
		$resp->addHeader('Content-Disposition', 'attachment; filename="' . \OCA\KanzleiCheck\Service\SafeFilenameService::sanitizeForContentDisposition($node->getName()) . '"');
		$resp->addHeader('X-Content-Type-Options', 'nosniff');
		$resp->addHeader('Content-Type', 'application/octet-stream');
		return $resp;
	}

	// ── request item delivery (non-upload kinds already covered) ─────

	#[PublicPage] #[NoCSRFRequired]
	public function deliverItem(int $id, int $itemId): JSONResponse
	{
		$this->orgOfRequest($id);
		$uploadId = $this->strictId($this->request->getParam('uploadId')) ?? 0;
		$i = $this->requests->deliverItem($this->actor(), $id, $itemId, $uploadId);
		return $this->ok(['itemState' => $i->getState()]);
	}

	// ── forms ────────────────────────────────────────────────────────

	#[PublicPage] #[NoCSRFRequired]
	public function form(int $formId): JSONResponse
	{
		$form = $this->forms->find($formId);
		if ($form === null) {
			throw new NotFoundException();
		}
		$this->org((int)$form->getOrgId());
		$tplMapper = \OCP\Server::get(\OCA\KanzleiCheck\Db\FormTemplateMapper::class);
		$tpl = $tplMapper->find((int)$form->getTplId());
		$answers = \OCP\Server::get(\OCA\KanzleiCheck\Db\FormAnswerMapper::class)->allForForm($formId);
		return $this->ok(['form' => [
			'id' => $formId, 'state' => $form->getState(),
			'fields' => json_decode((string)($tpl?->getFieldsJson() ?? '[]'), true) ?: [],
			'answers' => array_map(fn($k, $v) => ['key' => $k, 'value' => $v['value'], 'revision' => $v['revision'], 'author' => $v['updated_by']], array_keys($answers), $answers),
		]]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function formAnswer(int $formId): JSONResponse
	{
		$form = $this->forms->find($formId);
		if ($form === null) {
			throw new NotFoundException();
		}
		$this->org((int)$form->getOrgId());
		$svc = \OCP\Server::get(\OCA\KanzleiCheck\Service\FormService::class);
		$r = $svc->saveAnswer($this->actor(), $formId, (int)$form->getOrgId(),
			$this->strParam('field', ''),
			$this->strParam('value', ''),
			$this->intParam('revision', 0));
		return $this->ok($r);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function formSubmit(int $formId): JSONResponse
	{
		$form = $this->forms->find($formId);
		if ($form === null) {
			throw new NotFoundException();
		}
		$this->org((int)$form->getOrgId());
		$svc = \OCP\Server::get(\OCA\KanzleiCheck\Service\FormService::class);
		$svc->submit($this->actor(), $formId, (int)$form->getOrgId());
		if ($form->getReqItemId() !== null) {
			try {
				$item = \OCP\Server::get(\OCA\KanzleiCheck\Db\ReqItemMapper::class)->find((int)$form->getReqItemId());
				if ($item !== null) {
					$this->requests->deliverItem($this->actor(), (int)$item->getReqId(), (int)$item->getId());
				}
			} catch (\Throwable $e) {
				\OCP\Server::get(\Psr\Log\LoggerInterface::class)->warning('kanzleicheck form submit auto-deliver failed', ['form' => $formId, 'e' => $e->getMessage()]);
			}
		}
		return new JSONResponse(null, 204);
	}

	private function orgOfRequest(int $reqId): int
	{
		$r = $this->requestMapper->find($reqId);
		if ($r === null) {
			throw new NotFoundException();
		}
		$this->org((int)$r->getOrgId());
		return (int)$r->getOrgId();
	}

	private function orgOfApproval(int $id): int
	{
		$a = $this->approvalMapper->find($id);
		if ($a === null) {
			throw new NotFoundException();
		}
		$this->org((int)$a->getOrgId());
		return (int)$a->getOrgId();
	}

	private function notifyStaffNewMessage(int $orgId): void
	{
		foreach ($this->notifyService->staffRecipients($orgId) as $uid) {
			$this->notifyService->staffNotify($uid, 'portal_message', $orgId, $this->urls->linkToRouteAbsolute('kanzleicheck.page.index') . '?view=inbox&org=' . $orgId);
		}
		$this->notifyService->clientMail($orgId, 'message');
	}

	private function notifyOtp(string $code, int $approvalId): void
	{
		try {
			$this->mailOutbox->enqueue($this->portalIdentity->getEmail(), 'approve',
				'approve:' . $approvalId . ':' . hash('sha256', $code),
				['code' => $code, 'provider' => $this->settings->get('provider_label')], 'de');
			$this->mailOutbox->drain(3);
		} catch (\Throwable $e) {
			\OCP\Server::get(\Psr\Log\LoggerInterface::class)->warning('kanzleicheck approval OTP mail enqueue failed', ['approval' => $approvalId, 'e' => $e->getMessage()]);
		}
	}
}
