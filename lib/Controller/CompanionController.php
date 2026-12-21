<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Controller;

use OCA\KanzleiCheck\Db\ApprovalMapper;
use OCA\KanzleiCheck\Db\ContactMapper;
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
use OCA\KanzleiCheck\Service\ChunkUploadService;
use OCA\KanzleiCheck\Service\DeviceService;
use OCA\KanzleiCheck\Service\DocumentService;
use OCA\KanzleiCheck\Service\FormService;
use OCA\KanzleiCheck\Service\IdentityService;
use OCA\KanzleiCheck\Service\IntakeService;
use OCA\KanzleiCheck\Service\IntegrationService;
use OCA\KanzleiCheck\Service\LicenseService;
use OCA\KanzleiCheck\Service\MailOutboxService;
use OCA\KanzleiCheck\Service\NotifyService;
use OCA\KanzleiCheck\Service\OtpService;
use OCA\KanzleiCheck\Service\PresetCatalog;
use OCA\KanzleiCheck\Service\RequestService;
use OCA\KanzleiCheck\Service\SafeFilenameService;
use OCA\KanzleiCheck\Service\SettingsService;
use OCA\KanzleiCheck\Service\UploadService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IURLGenerator;
use OCP\IUserManager;

/**
 * Companion API (/api/companion/v1/*). Pair is open (email+code); every
 * other route needs X-KanzleiCheck-Device → identity via middleware.
 * Mirrors the web portal client surface one-to-one (§9.5): every org-
 * scoped read/write verifies membership and misses uniformly.
 */
class CompanionController extends Controller implements \OCA\KanzleiCheck\Contracts\CompanionContextAware
{
	use ApiTrait;

	public $companionIdentity;
	public $companionDevice;

	public function setCompanionContext(\OCA\KanzleiCheck\Db\Identity $identity, \OCA\KanzleiCheck\Db\Device $device): void
	{
		$this->companionIdentity = $identity;
		$this->companionDevice = $device;
	}

	public function __construct(
		string $appName,
		IRequest $request,
		private readonly IdentityService $identities,
		private readonly OtpService $otp,
		private readonly DeviceService $devices,
		private readonly DeviceMapper $deviceMapper,
		private readonly LicenseService $license,
		private readonly MailOutboxService $outbox,
		private readonly SettingsService $settings,
		private readonly IURLGenerator $urls,
		private readonly OrgMapper $orgs,
		private readonly ChatService $chat,
		private readonly ActorResolver $actors,
		private readonly ConversationMapper $convs,
		private readonly MessageMapper $messages,
		private readonly TaskMapper $taskMapper,
		private readonly DocRequestMapper $requestMapper,
		private readonly ReqItemMapper $items,
		private readonly ApprovalService $approvals,
		private readonly ApprovalMapper $approvalMapper,
		private readonly RequestService $requests,
		private readonly DocumentService $docs,
		private readonly UploadService $uploadService,
		private readonly UploadMapper $uploads,
		private readonly IntakeService $intake,
		private readonly \OCA\KanzleiCheck\Db\NotifyMapper $notify,
		private readonly PortalFormMapper $forms,
		private readonly FormService $formService,
		private readonly IntegrationService $integrations,
		private readonly NotifyService $notifyService,
		private readonly ContactMapper $contacts,
		private readonly IUserManager $userManager,
		private readonly PresetCatalog $presets,
		private readonly \OCP\ICacheFactory $cacheFactory,
		private readonly \OCP\App\IAppManager $appManager,
		private readonly \OCP\IUserSession $userSession,
		private readonly \OCA\KanzleiCheck\Service\AccessDoorService $door,
	) {
		parent::__construct($appName, $request);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function pair(): JSONResponse
	{
		$email = IdentityService::normalizeEmail($this->strParam('email', ''));
		$code = trim($this->strParam('code', ''));
		$name = mb_substr(trim(str_replace(["\r", "\n", "\0"], '', $this->strParam('deviceName', 'device'))), 0, 100);
		$platform = $this->strParam('platform', '');
		$otpId = preg_match('/^\d{6}$/', $code) ? $this->otp->verify($email, OtpService::PURPOSE_LOGIN, $code) : null;
		$identity = $otpId !== null ? $this->identities->activeByEmail($email) : null;
		if ($otpId === null || $identity === null) {
			throw new ApiException(400, 'INVALID_CODE', 'invalid or expired code');
		}
		[$token, $device] = $this->devices->pair((int)$identity->getId(), $name, $platform);
		$this->outbox->enqueue($identity->getEmail(), 'device', 'device:' . $device->getId(),
			['deviceName' => $name, 'platform' => $platform, 'time' => (new \DateTimeImmutable())->format('Y-m-d H:i'),
			 'portalUrl' => $this->urls->linkToRouteAbsolute('kanzleicheck.portal.index'), 'provider' => $this->settings->get('provider_label')], 'de');
		return $this->ok(['deviceToken' => $token, 'identity' => ['id' => (int)$identity->getId(), 'displayName' => $identity->getDisplayName()]]);
	}

	// ── client-role data endpoints (device-token gated) ──────────────

	private function identity(): \OCA\KanzleiCheck\Db\Identity
	{
		if ($this->companionIdentity === null) {
			throw new \OCA\KanzleiCheck\Exception\UnauthorizedException();
		}
		return $this->companionIdentity;
	}

	private function companionOrg(int $orgId): \OCA\KanzleiCheck\Db\Org
	{
		$identityId = (int)$this->identity()->getId();
		if ($orgId <= 0 || !$this->identities->isMember($identityId, $orgId)) {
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
		return ActorResolver::portal((int)$this->identity()->getId());
	}

	private function presetLang(): string
	{
		return $this->presets->resolveLabelLang(
			$this->request->getHeader('Accept-Language'),
			$this->identity()->getLocale()
		);
	}

	private function orgFolder(int $orgId): \OCP\Files\Folder
	{
		$org = $this->companionOrg($orgId);
		if (!$this->docs->rootHealthy()) {
			throw new ApiException(503, 'NO_DOCS_ROOT', 'document area unavailable');
		}
		$f = $this->docs->orgFolder((int)$org->getId(), (string)$org->getName(), $org->getFolderId(), $org->getFolderPath());
		if ($f === null) {
			throw new ApiException(503, 'NO_DOCS_ROOT', 'document area unavailable');
		}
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


	/** Bootstrap always answers — role/capabilities/licence envelope (never gated). */
	#[PublicPage] #[NoCSRFRequired]
	public function bootstrap(): JSONResponse
	{
		$orgs = [];
		$role = 'unknown';
		$seat = null;
		if ($this->companionIdentity !== null) {
			$role = 'client';
			foreach ($this->identities->orgIdsFor((int)$this->companionIdentity->getId()) as $oid) {
				$org = $this->orgs->find($oid);
				if ($org === null || $org->getState() !== 'active') {
					continue;
				}
				$orgs[] = ['id' => $oid, 'name' => $org->getName(), 'appEnabled' => (bool)$org->getAppOn()];
			}
		} else {
			// Staff role (D-05): an NC session/user (app-password companion auth
			// or browser session) admitted by the door. The seat state is
			// reported, never enforced here — enforcement lives in
			// CompanionSeatMiddleware so bootstrap can paint the gate screen.
			$uid = $this->userSession->getUser()?->getUID();
			if ($uid !== null && $uid !== '' && $this->door->isStaff($uid)) {
				$role = 'staff';
				$g = $this->license->gateState($uid);
				$seat = ['assigned' => $g['seatAssigned'], 'withinLimit' => $g['seatWithinLimit'], 'mobileSeats' => $g['mobileSeats']];
			}
		}
		$status = $this->license->status();
		return $this->ok([
			'role' => $role,
			'capabilities' => ['portal' => true, 'kanzleicheck.companion.min' => 1],
			'pushAvailable' => false,
			'portal' => ['enabled' => $status !== 'expired', 'licenseStatus' => $status, 'orgs' => $orgs],
			'licensing' => ['status' => $status, 'product' => 'kanzleicheck', 'seat' => $seat],
			'server' => ['appVersion' => $this->appManager->getAppVersion(\OCA\KanzleiCheck\AppInfo\Application::APP_ID), 'companionMin' => 1],
		]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function orgs(): JSONResponse
	{
		$this->identity();
		$out = [];
		foreach ($this->identities->orgIdsFor((int)$this->companionIdentity->getId()) as $oid) {
			$org = $this->orgs->find($oid);
			if ($org === null || $org->getState() !== 'active') {
				continue;
			}
			$conv = $this->convs->findByOrg($oid);
			$out[] = ['id' => $oid, 'name' => $org->getName(), 'appEnabled' => (bool)$org->getAppOn(),
				'bookingUrl' => $this->integrations->bookingUrlFor($org),
				'unread' => $conv !== null ? $this->chat->unreadCount((int)$conv->getId(), $this->actor()) : 0];
		}
		return $this->ok(['orgs' => $out]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function messages(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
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
		// UX-06 in-chat search parity: min 2 chars, LIKE-escaped, ≤50 hits.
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
		// TW-07/TW-08: shared ChatService DTO — mobile renders reply_to
		// previews, attachment chips (uploadId/fileId) and reminders.
		$msgs = array_map($dto, $this->messages->listAfter($convId, $after));
		$poll = max(5000, $this->settings->getInt('poll_ms', 15000));
		$p = $this->chat->pinnedForConv($convId);
		return $this->ok(['messages' => $msgs, 'pollAfterMs' => (int)($poll * (0.7 + (lcg_value() * 0.6))),
			'pinnedCount' => $p['count'], 'latestPinned' => $p['latest'] !== null ? $dto($p['latest']) : null,
			'lastRead' => $this->chat->lastReadFor($convId, $this->actor()),
			'counterpartRead' => $this->chat->counterpartRead($convId, $this->actor())]);
	}

	/** UX-01 companion pin parity — same endpoint semantics, device-auth. */
	#[PublicPage] #[NoCSRFRequired]
	public function pinMessage(int $orgId, int $msgId): JSONResponse
	{
		$this->companionOrg($orgId);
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
		$this->companionOrg($orgId);
		// TW-08 client fileRef law (same as portal): published-subtree
		// nodes only, one uniform rejection for every miss.
		$fileId = null;
		if (($fileRef = $this->strictId($this->request->getParam('fileRef'))) !== null) {
			try {
				$org = $this->orgs->find($orgId);
				$orgFolder = $org !== null ? $this->docs->orgFolder($orgId, (string)$org->getName(), $org->getFolderId(), $org->getFolderPath()) : null;
				$node = $this->docs->documentNodeForOrg($orgId, $fileRef);
				$pub = $orgFolder !== null ? $this->docs->publishedFolder($orgFolder, false) : null;
				if ($pub === null || !$this->docs->insideOrEqual($pub, $node)) {
					throw new \RuntimeException('unpublished');
				}
				$fileId = $fileRef;
			} catch (\Throwable) {
				throw new \OCA\KanzleiCheck\Exception\ValidationException('VALIDATION_FAILED', ['fileRef' => 'invalid']);
			}
		}
		$res = $this->chat->post($orgId, $this->actor(), 'client',
			$this->strParam('body', ''),
			$this->strParam('clientUuid', '') ?: null,
			$this->strictId($this->request->getParam('uploadId')),
			$this->strictId($this->request->getParam('replyToId')),
			$fileId);
		$m = $res['message'];
		if ($res['created']) {
			foreach ($this->notifyService->staffRecipients($orgId) as $uid) {
				$this->notifyService->staffNotify($uid, 'portal_message', $orgId, $this->urls->linkToRouteAbsolute('kanzleicheck.page.index') . '?view=inbox&org=' . $orgId);
			}
		}
		return $this->ok(['message' => $this->chat->messageDto($m)], 201);
	}

	/** TW-08 companion face of the msg-ACL chat download (membership =
	 *  companionOrg; both uploadId and fileId attachments serve). */
	#[PublicPage] #[NoCSRFRequired]
	public function chatFileDownload(int $orgId, int $msgId): \OCP\AppFramework\Http\Response
	{
		$this->companionOrg($orgId);
		$msg = $this->messages->find($msgId);
		if ($msg === null) {
			throw new NotFoundException();
		}
		$conv = $this->convs->findByOrg($orgId);
		if ($conv === null || (int)$msg->getConvId() !== (int)$conv->getId()) {
			throw new NotFoundException();
		}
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
		$r->addHeader('Content-Disposition', SafeFilenameService::contentDispositionAttachment($node->getName()));
		return $r;
	}

	#[PublicPage] #[NoCSRFRequired]
	public function markRead(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
		$conv = $this->convs->findByOrg($orgId);
		$last = $this->strictId($this->request->getParam('lastReadId', 0)) ?? 0;
		if ($conv !== null && $last > 0) {
			$this->chat->markRead((int)$conv->getId(), $this->actor(), $last);
		}
		return new JSONResponse(null, 204);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function unread(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
		$conv = $this->convs->findByOrg($orgId);
		return $this->ok([
			'messages' => $conv !== null ? $this->chat->unreadCount((int)$conv->getId(), $this->actor()) : 0,
			'documents' => $this->uploads->countUnreadByOrg($orgId),
			'tasks' => count($this->taskMapper->findVisibleForOrg($orgId)),
		]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function todo(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
		$todo = [];
		foreach ($this->requestMapper->findByOrg($orgId, 'open') as $r) {
			foreach ($this->items->findByReq((int)$r->getId()) as $i) {
				if ($i->getState() !== 'accepted') {
					$todo[] = ClientTodoRow::requestItem($r, $i, $this->requests->overdue($r));
				}
			}
		}
		foreach ($this->approvalMapper->findByOrg($orgId, 'pending') as $a) {
			$this->approvals->checkVoid($a);
			if ($a->getState() === 'pending') {
				$todo[] = ['kind' => 'approval', 'id' => (int)$a->getId(), 'title' => $a->getFileName(),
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
	public function tasks(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
		$p = $this->presets->get($this->settings->get('preset'), $this->presetLang());
		$out = array_map(fn($t) => ['id' => (int)$t->getId(), 'title' => $t->getTitle(),
			'status' => $t->getStatus(), 'statusLabel' => $p['board'][$t->getStatus()] ?? $t->getStatus(),
			'dueDate' => $t->getDueDate()?->format('Y-m-d'),
			'done' => $t->getDoneAt() !== null],
			$this->taskMapper->findVisibleForOrg($orgId));
		return $this->ok(['tasks' => $out]);
	}

	// ── requests ─────────────────────────────────────────────────────

	#[PublicPage] #[NoCSRFRequired]
	public function requestsList(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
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
	public function deliverItem(int $id, int $itemId): JSONResponse
	{
		$this->orgOfRequest($id);
		$uploadId = $this->strictId($this->request->getParam('uploadId')) ?? 0;
		$i = $this->requests->deliverItem($this->actor(), $id, $itemId, $uploadId);
		return $this->ok(['itemState' => $i->getState()]);
	}

	/** Multipart file directly against a request item (spec §9.5 files endpoint). */
	#[PublicPage] #[NoCSRFRequired]
	public function deliverItemFile(int $id, int $itemId): JSONResponse
	{
		$orgId = $this->orgOfRequest($id);
		$res = $this->storeUpload($orgId, 'app');
		$i = $this->requests->deliverItem($this->actor(), $id, $itemId, (int)$res['upload']->getId());
		return $this->ok(['uploadId' => (int)$res['upload']->getId(), 'itemState' => $i->getState(), 'duplicate' => $res['duplicate'] !== null], 201);
	}

	// ── uploads ──────────────────────────────────────────────────────

	private function storeUpload(int $orgId, string $source): array
	{
		$eingang = $this->docs->inboxFolder($this->orgFolder($orgId), true);
		if ($eingang === null) {
			throw new ApiException(503, 'NO_DOCS_ROOT', 'document area unavailable');
		}
		$file = $_FILES['file'] ?? null;
		if ($file === null || !is_uploaded_file($file['tmp_name'] ?? '')) {
			throw new ApiException(400, 'VALIDATION_FAILED', 'no file');
		}
		$this->uploadService->validateFile($file['tmp_name'], (string)$file['name'], $this->uploadService->maxBytes());
		$note = $this->request->getParam('note') !== null ? $this->strParam('note') : null;
		return $this->uploadService->store($eingang, $orgId, $this->actor(), $file['tmp_name'], (string)$file['name'], $source, $note);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function upload(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
		$res = $this->storeUpload($orgId, 'app');
		$reqItemId = $this->strictId($this->request->getParam('reqItemId'));
		$reqId = $this->strictId($this->request->getParam('reqId'));
		if ($reqItemId !== null && $reqId !== null) {
			$this->requests->mustGetInOrg($reqId, $orgId);
			$this->requests->deliverItem($this->actor(), $reqId, $reqItemId, (int)$res['upload']->getId());
		}
		$this->notifyService->clientMail($orgId, 'document');
		return $this->ok(['id' => (int)$res['upload']->getId(), 'duplicate' => $res['duplicate'] !== null], 201);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function chunkStart(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
		$uploadId = $this->strParam('uploadId', '');
		if (!preg_match('/^[a-zA-Z0-9-]{1,64}$/', $uploadId)) {
			$uploadId = bin2hex(random_bytes(18));
		}
		$this->chunkSvc()->start($uploadId, $orgId, $this->actor(),
			$this->strParam('fileName', 'upload'),
			$this->intParam('totalBytes', 0));
		return $this->ok(['uploadId' => $uploadId], 201);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function chunkPut(string $uploadKey, int $index): JSONResponse
	{
		$row = $this->chunkSvc()->find($uploadKey);
		if ($row === null) {
			throw new NotFoundException();
		}
		$this->companionOrg((int)$row['org_id']);
		// raw request body → temp file (mobile sends bytes, not multipart)
		$content = fopen('php://input', 'rb');
		$tmp = tempnam(sys_get_temp_dir(), 'kzc_chk_');
		$out = fopen($tmp, 'wb');
		if (is_resource($content) && $out !== false) {
			stream_copy_to_stream($content, $out);
		}
		if (is_resource($content)) {
			fclose($content);
		}
		if (is_resource($out)) {
			fclose($out);
		}
		try {
			$this->chunkSvc()->putChunk($uploadKey, (int)$row['org_id'], $this->actor(), $index, $tmp);
		} finally {
			@unlink($tmp);
		}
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
		$eingang = $this->docs->inboxFolder($this->orgFolder($orgId), true);
		if ($eingang === null) {
			throw new ApiException(503, 'NO_DOCS_ROOT', 'document area unavailable');
		}
		$res = $this->chunkSvc()->finish($uploadKey, $orgId, $this->actor());
		try {
			$this->uploadService->validateFile($res['tmp'], (string)$row['file_name'], $this->uploadService->maxBytes());
			$stored = $this->uploadService->store($eingang, $orgId, $this->actor(), $res['tmp'], (string)$row['file_name'], 'app', null);
		} finally {
			@unlink($res['tmp']);
		}
		$this->chunkSvc()->complete($uploadKey);
		$this->notifyService->clientMail($orgId, 'document');
		return $this->ok(['id' => (int)$stored['upload']->getId(), 'duplicate' => $stored['duplicate'] !== null], 201);
	}

	private function chunkSvc(): ChunkUploadService
	{
		return \OCP\Server::get(ChunkUploadService::class);
	}

	// ── documents ────────────────────────────────────────────────────

	#[PublicPage] #[NoCSRFRequired]
	public function documents(int $orgId): JSONResponse
	{
		$folder = $this->orgFolder($orgId);
		$level = $this->docs->listing($folder, $this->strParam('path', ''));
		$folders = array_map(static fn (array $f): array => ['name' => $f['name'], 'path' => $f['path']], $level['folders']);
		return $this->ok(['folders' => $folders, 'files' => $level['files'], 'path' => $level['path']]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function download(int $orgId, int $fileId): Response
	{
		$this->companionOrg($orgId);
		$node = $this->docs->documentNodeForOrg($orgId, $fileId);
		$stream = $node->fopen('r');
		if (!is_resource($stream)) {
			throw new ApiException(500, 'READ_FAILED', 'cannot read file');
		}
		$resp = new \OCP\AppFramework\Http\StreamResponse($stream);
		$resp->addHeader('Content-Disposition', 'attachment; filename="' . SafeFilenameService::sanitizeForContentDisposition($node->getName()) . '"');
		$resp->addHeader('X-Content-Type-Options', 'nosniff');
		$resp->addHeader('Content-Type', 'application/octet-stream');
		return $resp;
	}

	// ── approvals ────────────────────────────────────────────────────

	#[PublicPage] #[NoCSRFRequired]
	public function approvals(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
		$out = array_map(function ($a) {
			$this->approvals->checkVoid($a);
			return ['id' => (int)$a->getId(), 'fileId' => (int)$a->getFileId(), 'fileName' => $a->getFileName(),
				'state' => $a->getState(), 'deadline' => $a->getDeadline()?->format('Y-m-d'), 'note' => $a->getNote()];
		}, $this->approvalMapper->findByOrg($orgId));
		return $this->ok(['approvals' => $out]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function approvalStart(int $id): JSONResponse
	{
		$orgId = $this->orgOfApproval($id);
		$this->approvals->mustGetInOrg($id, $orgId);
		$res = $this->approvals->start($id, $this->identity()->getEmail(), $this->request->getRemoteAddress() ?: '');
		if ($res !== null) {
			try {
				$this->outbox->enqueue($this->identity()->getEmail(), 'approve',
					'approve:' . $id . ':' . hash('sha256', $res['code']),
					['code' => $res['code'], 'provider' => $this->settings->get('provider_label')], 'de');
				$this->outbox->drain(3);
			} catch (\Throwable $e) {
				\OCP\Server::get(\Psr\Log\LoggerInterface::class)->warning('kanzleicheck companion approval OTP mail enqueue failed', ['approval' => $id, 'e' => $e->getMessage()]);
			}
		}
		return $this->ok(['sent' => true], 202);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function approvalDecide(int $id): JSONResponse
	{
		$orgId = $this->orgOfApproval($id);
		$a = $this->approvals->decide($this->actor(), $this->identity()->getEmail(), $id, $orgId,
			$this->strParam('decision', ''),
			$this->request->getParam('code') !== null ? $this->strParam('code') : null,
			$this->request->getParam('reason') !== null ? $this->strParam('reason') : null,
			$this->request->getParam('confirmName') !== null ? $this->strParam('confirmName') : null);
		return $this->ok(['state' => $a->getState()]);
	}

	// ── devices / notify / intake / integrations ─────────────────────

	#[PublicPage] #[NoCSRFRequired]
	public function devices(): JSONResponse
	{
		$this->identity();
		$out = array_map(fn($d) => ['id' => (int)$d->getId(), 'name' => $d->getDeviceName(), 'platform' => $d->getPlatform(),
			'pairedAt' => $d->getCreatedAt()->format('c'), 'lastUsedAt' => $d->getLastUsedAt()->format('c'),
			'current' => (int)$d->getId() === (int)$this->companionDevice->getId()],
			$this->deviceMapper->findByIdentity((int)$this->companionIdentity->getId()));
		return $this->ok(['devices' => $out]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function revokeDevice(int $id): JSONResponse
	{
		$this->identity();
		if (!$this->devices->revoke($id, (int)$this->companionIdentity->getId())) {
			throw new NotFoundException();
		}
		return new JSONResponse(null, 204);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function revokeAllDevices(): JSONResponse
	{
		$this->identity();
		$this->deviceMapper->revokeForIdentity((int)$this->companionIdentity->getId());
		return new JSONResponse(null, 204);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function notifyPut(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
		$enabled = $this->request->getParam('mailsEnabled');
		$this->notify->setMailsEnabled((int)$this->companionIdentity->getId(), $orgId, $enabled === true || $enabled === '1' || $enabled === 'true');
		return new JSONResponse(null, 204);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function notifyGet(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
		$row = $this->notify->find((int)$this->companionIdentity->getId(), $orgId);
		return $this->ok(['mailsEnabled' => $row === null || (int)$row['mails_enabled'] === 1]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function intake(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
		$address = $this->intake->addressFor($orgId);
		return $this->ok(['enabled' => $address !== null, 'address' => $address]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function invoices(int $orgId): JSONResponse
	{
		$org = $this->companionOrg($orgId);
		if (!$this->integrations->invoiceAvailable() || $org->getPcCustId() === null) {
			throw new NotFoundException();
		}
		return $this->ok(['invoices' => $this->integrations->invoicesForOrg((int)$org->getPcCustId())]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function contact(int $orgId): JSONResponse
	{
		$this->companionOrg($orgId);
		$out = [];
		foreach ($this->contacts->findForOrg($orgId) as $c) {
			$user = $this->userManager->get((string)$c['user_id']);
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

	// ── forms ────────────────────────────────────────────────────────

	private function formOrg(int $formId): int
	{
		$form = $this->forms->find($formId);
		if ($form === null) {
			throw new NotFoundException();
		}
		$this->companionOrg((int)$form->getOrgId());
		return (int)$form->getOrgId();
	}

	#[PublicPage] #[NoCSRFRequired]
	public function form(int $formId): JSONResponse
	{
		$this->formOrg($formId);
		$form = $this->forms->find($formId);
		if ($form === null) {
			throw new NotFoundException();
		}
		$tplMapper = \OCP\Server::get(\OCA\KanzleiCheck\Db\FormTemplateMapper::class);
		$tpl = $tplMapper->find((int)$form->getTplId());
		$answers = \OCP\Server::get(\OCA\KanzleiCheck\Db\FormAnswerMapper::class)->allForForm($formId);
		return $this->ok(['form' => [
			'id' => $formId, 'state' => $form->getState(),
			'name' => $tpl?->getName() ?? '',
			'fields' => json_decode((string)($tpl?->getFieldsJson() ?? '[]'), true) ?: [],
			'answers' => array_map(fn($k, $v) => ['key' => $k, 'value' => $v['value'], 'revision' => $v['revision'], 'author' => $v['updated_by']], array_keys($answers), $answers),
		]]);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function formAnswer(int $formId): JSONResponse
	{
		$orgId = $this->formOrg($formId);
		$r = $this->formService->saveAnswer($this->actor(), $formId, $orgId,
			$this->strParam('field', ''),
			$this->strParam('value', ''),
			$this->intParam('revision', 0));
		return $this->ok($r);
	}

	#[PublicPage] #[NoCSRFRequired]
	public function formSubmit(int $formId): JSONResponse
	{
		$orgId = $this->formOrg($formId);
		$this->formService->submit($this->actor(), $formId, $orgId);
		$form = $this->forms->find($formId);
		if ($form !== null && $form->getReqItemId() !== null) {
			try {
				$item = $this->items->find((int)$form->getReqItemId());
				if ($item !== null) {
					$this->requests->deliverItem($this->actor(), (int)$item->getReqId(), (int)$item->getId());
				}
			} catch (\Throwable $e) {
				\OCP\Server::get(\Psr\Log\LoggerInterface::class)->warning('kanzleicheck companion form submit auto-deliver failed', ['form' => $formId, 'e' => $e->getMessage()]);
			}
		}
		return new JSONResponse(null, 204);
	}

	// ── me ───────────────────────────────────────────────────────────

	#[PublicPage] #[NoCSRFRequired]
	public function me(): JSONResponse
	{
		$i = $this->identity();
		$devices = array_map(fn($d) => ['id' => (int)$d->getId(), 'name' => $d->getDeviceName(), 'platform' => $d->getPlatform(), 'current' => (int)$d->getId() === (int)$this->companionDevice->getId()], $this->deviceMapper->findByIdentity((int)$i->getId()));
		return $this->ok(['identity' => ['id' => (int)$i->getId(), 'displayName' => $i->getDisplayName()], 'devices' => $devices]);
	}

	private function orgOfRequest(int $reqId): int
	{
		$r = $this->requestMapper->find($reqId);
		if ($r === null) {
			throw new NotFoundException();
		}
		$this->companionOrg((int)$r->getOrgId());
		return (int)$r->getOrgId();
	}

	private function orgOfApproval(int $id): int
	{
		$a = $this->approvalMapper->find($id);
		if ($a === null) {
			throw new NotFoundException();
		}
		$this->companionOrg((int)$a->getOrgId());
		return (int)$a->getOrgId();
	}
	/** Compact widget snapshot (NH-P2): one doc per sync + serverNow (MH-P18), 60 s/identity+org cache. */
	#[PublicPage] #[NoCSRFRequired]
	public function widgetSnapshot(int $orgId): JSONResponse
	{
		$identity = $this->identity();
		$cache = $this->cacheFactory->createDistributed('kanzleicheck_wsnap');
		// Identity + org both scope the cache — a per-user key without the
		// orgId served one org's data to a multi-org member for 60 s.
		$key = $identity->getId() . ':' . $orgId . ':approvals';
		if (($hit = $cache->get($key)) !== null) return new JSONResponse($hit);
		$resp = $this->approvals($orgId)->getData();
		$status = is_array($resp) ? ($resp['data'] ?? []) : [];
		$payload = ['status' => $status,
			'serverNow' => (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format(\DateTimeInterface::ATOM)];
		$cache->set($key, ['success' => true, 'data' => $payload], 60);
		return $this->ok($payload);
	}

}
