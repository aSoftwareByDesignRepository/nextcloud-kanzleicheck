<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Controller;

use OCA\KanzleiCheck\AppInfo\Application;
use OCA\KanzleiCheck\Db\ApprovalMapper;
use OCA\KanzleiCheck\Db\ConversationMapper;
use OCA\KanzleiCheck\Db\DeviceMapper;
use OCA\KanzleiCheck\Db\IdentityMapper;
use OCA\KanzleiCheck\Db\IntakeHoldMapper;
use OCA\KanzleiCheck\Db\MemberMapper;
use OCA\KanzleiCheck\Db\MessageMapper;
use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Db\PortalFormMapper;
use OCA\KanzleiCheck\Db\ReqTemplateMapper;
use OCA\KanzleiCheck\Db\TaskMapper;
use OCA\KanzleiCheck\Db\UploadLinkMapper;
use OCA\KanzleiCheck\Db\UploadMapper;
use OCA\KanzleiCheck\Exception\ApiException;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Exception\ValidationException;
use OCA\KanzleiCheck\Service\AccessDoorService;
use OCA\KanzleiCheck\Service\ActorResolver;
use OCA\KanzleiCheck\Service\ApprovalService;
use OCA\KanzleiCheck\Service\AuditService;
use OCA\KanzleiCheck\Service\ChatService;
use OCA\KanzleiCheck\Service\DiagnosticsService;
use OCA\KanzleiCheck\Service\FormService;
use OCA\KanzleiCheck\Service\GdprService;
use OCA\KanzleiCheck\Service\IdentityListQuery;
use OCA\KanzleiCheck\Service\IdentityService;
use OCA\KanzleiCheck\Service\ImportService;
use OCA\KanzleiCheck\Service\IntegrationService;
use OCA\KanzleiCheck\Service\IntakeHoldService;
use OCA\KanzleiCheck\Service\IntakeService;
use OCA\KanzleiCheck\Service\LicenseService;
use OCA\KanzleiCheck\Service\NotifyService;
use OCA\KanzleiCheck\Service\OrgService;
use OCA\KanzleiCheck\Service\PresetCatalog;
use OCA\KanzleiCheck\Service\RequestService;
use OCA\KanzleiCheck\Service\SettingsService;
use OCA\KanzleiCheck\Service\TaskService;
use OCA\KanzleiCheck\Service\UploadLinkService;
use OCA\KanzleiCheck\Service\UploadService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\DataDownloadResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\StreamResponse;
use OCP\IGroupManager;
use OCP\IRequest;
use OCP\IURLGenerator;
use OCP\IUserManager;

/** Staff API (/api/portal/**) — door enforced by StaffAccessMiddleware (->staffUid). */
class StaffApiController extends Controller implements \OCA\KanzleiCheck\Contracts\StaffContextAware
{
	use ApiTrait;

	public string $staffUid = '';
	public bool $staffIsAdmin = false;

	public function setStaffContext(string $uid, bool $isAppAdmin): void
	{
		$this->staffUid = $uid;
		$this->staffIsAdmin = $isAppAdmin;
	}

	/** Preset presentation labels are chrome, not fixture data: resolve them
	 * in the staff member's own core language. The catalog currently ships
	 * de/en; every other active locale falls back to English rather than
	 * leaking German beside non-German chrome. Enum keys stay server-stable. */
	private function presetLang(): string
	{
		$user = $this->staffUid !== '' ? $this->userManager->get($this->staffUid) : null;
		$lang = strtolower($this->l10nFactory->getUserLanguage($user));
		return str_starts_with($lang, 'de') ? 'de' : 'en';
	}

	public function __construct(
		string $appName,
		IRequest $request,
		private readonly OrgMapper $orgs,
		private readonly OrgService $orgService,
		private readonly IdentityService $identities,
		private readonly IdentityMapper $identityMapper,
		private readonly MemberMapper $members,
		private readonly ChatService $chat,
		private readonly ConversationMapper $convs,
		private readonly MessageMapper $messages,
		private readonly TaskService $tasks,
		private readonly TaskMapper $taskMapper,
		private readonly RequestService $requests,
		private readonly ReqTemplateMapper $tplMapper,
		private readonly ApprovalService $approvals,
		private readonly ApprovalMapper $approvalMapper,
		private readonly UploadService $uploadService,
		private readonly UploadMapper $uploads,
		private readonly UploadLinkService $ulinks,
		private readonly UploadLinkMapper $ulinkMapper,
		private readonly IntakeService $intake,
		private readonly IntakeHoldMapper $intakeHolds,
		private readonly IntakeHoldService $intakeHoldService,
		private readonly FormService $formService,
		private readonly PortalFormMapper $forms,
		private readonly AccessDoorService $door,
		private readonly LicenseService $license,
		private readonly ImportService $import,
		private readonly IntegrationService $integrations,
		private readonly GdprService $gdpr,
		private readonly DiagnosticsService $diagnostics,
		private readonly NotifyService $notify,
		private readonly PresetCatalog $presets,
		private readonly SettingsService $settings,
		private readonly ActorResolver $actors,
		private readonly IURLGenerator $urls,
		private readonly IUserManager $userManager,
		private readonly IGroupManager $groupManager,
		private readonly \OCP\L10N\IFactory $l10nFactory,
		private readonly AuditService $audit,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function overview(): JSONResponse
	{
		$orgIds = array_map(fn($o) => (int)$o->getId(), $this->orgs->findAllOrdered());
		$unread = 0;
		$inbox = $this->chat->inboxForStaff($this->staffUid, $orgIds);
		foreach ($inbox as $c) {
			$unread += $c['unread'];
		}
		$newUploads = count($this->uploads->findByStates(['neu', 'eingesehen'], 500));
		$overdue = 0;
		$reqMapper = new \OCA\KanzleiCheck\Db\DocRequestMapper($this->db());
		foreach ($orgIds as $oid) {
			foreach ($reqMapper->findByOrg($oid, 'open') as $r) {
				if ($this->requests->overdue($r)) {
					$overdue++;
				}
			}
		}
		$openApprovals = 0;
		foreach ($orgIds as $oid) {
			$openApprovals += count($this->approvalMapper->findByOrg($oid, 'pending', 200));
		}
		return $this->ok(['stats' => ['unread' => $unread, 'newUploads' => $newUploads, 'overdueRequests' => $overdue, 'openApprovals' => $openApprovals], 'queue' => array_slice($this->withOrgNames($inbox), 0, 10)]);
	}

	private function db(): \OCP\IDBConnection
	{
		return \OCP\Server::get(\OCP\IDBConnection::class);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function inbox(): JSONResponse
	{
		$orgIds = array_map(fn($o) => (int)$o->getId(), $this->orgs->findAllOrdered());
		if ($this->request->getParam('mine') === '1') {
			$orgIds = array_values(array_intersect($orgIds, $this->contactMapper()->orgsForUser($this->staffUid)));
		}
		$inbox = $this->withOrgNames($this->chat->inboxForStaff($this->staffUid, $orgIds));
		// TW-01: free-text q over org name+ref, min 2 chars; LIKE metachars
		// are escaped so a literal %/_ searches as itself (spec §5).
		$q = trim($this->strParam('q', ''));
		if ($q !== '' && mb_strlen($q) >= 2) {
			$needle = mb_strtolower(str_replace(['%', '_'], '', $q));
			$inbox = array_values(array_filter($inbox, static fn (array $c): bool =>
				mb_strpos(mb_strtolower((string)($c['orgName'] ?? '')), $needle) !== false
				|| mb_strpos(mb_strtolower((string)($c['orgRef'] ?? '')), $needle) !== false));
		}
		return $this->ok(['conversations' => $inbox]);
	}

	private function withOrgNames(array $conversations): array
	{
		$names = [];
		foreach ($this->orgs->findAllOrdered() as $o) {
			$names[(int)$o->getId()] = $o->getName();
		}
		foreach ($conversations as &$c) {
			$c['orgName'] = $names[$c['orgId']] ?? '';
			$c['lastAuthorName'] = $c['lastAuthor'] !== null ? $this->actors->displayName($c['lastAuthor']) : null;
		}
		return $conversations;
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function messages(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$conv = $this->chat->convForOrg($orgId);
		if ($conv === null) {
			return $this->ok(['messages' => []]);
		}
		$convId = (int)$conv->getId();
		$dto = function ($m) {
			$d = $this->chat->messageDto($m);
			$d['kind'] = $d['authorKind'];
			$d['authorName'] = $this->actors->displayName($m->getAuthor());
			return $d;
		};
		// UX-06 in-chat search: min 2 chars, LIKE-escaped, ≤50 hits.
		$q = trim($this->strParam('q', ''));
		if ($q !== '') {
			if (mb_strlen($q) < 2) {
				throw \OCA\KanzleiCheck\Exception\ValidationException::field('q', 'too_short');
			}
			$hits = array_map(static fn($m) => [
				'id' => (int)$m->getId(), 'author' => $m->getAuthor(), 'authorKind' => $m->getAuthorKind(),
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
				'windowStart' => $win['before'], 'windowEnd' => $win['after'], 'state' => $conv->getState()]);
		}
		// UX-01 pinned list for the banner dialog.
		if ($this->request->getParam('pinned') === '1') {
			$p = $this->chat->pinnedForConv($convId);
			return $this->ok(['messages' => array_map($dto, $p['list']), 'pinnedCount' => $p['count'], 'state' => $conv->getState()]);
		}
		$after = $this->strictId($this->request->getParam('after', 0)) ?? 0;
		// TW-07/TW-08: shared ChatService DTO (fileId, reply_to, bodyHtml,
		// reminder) — staff face adds authorName + kind alias.
		$msgs = array_map($dto, $this->messages->listAfter($convId, $after));
		$p = $this->chat->pinnedForConv($convId);
		return $this->ok(['messages' => $msgs, 'state' => $conv->getState(),
			'pinnedCount' => $p['count'], 'latestPinned' => $p['latest'] !== null ? $dto($p['latest']) : null,
			'pinned' => array_map(static fn ($m): array => [
				'id' => (int)$m->getId(),
				'body' => \OCA\KanzleiCheck\Service\ChatRender::preview((string)$m->getBody()),
			], $p['list']),
			'lastRead' => $this->chat->lastReadFor($convId, $this->staffUid),
			'counterpartRead' => $this->chat->counterpartRead($convId, $this->staffUid)]);
	}

	/** Whole conversation as plain text. Staff session, same formatter as the guest export. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function transcript(int $orgId): DataDownloadResponse {
		$this->org($orgId);
		$org = $this->orgs->find($orgId);
		if ($org === null) {
			throw new NotFoundException();
		}
		$conv = $this->chat->convForOrg($orgId);
		if ($conv === null) {
			throw new NotFoundException();
		}
		$l = \OCP\Server::get(\OCP\L10N\IFactory::class)->get('kanzleicheck');
		$you = $l->t('You');
		$office = $l->t('The office');
		$guest = $l->t('Client');
		$viewer = $this->staffUid;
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
						$this->actors->displayName($m->getAuthor()),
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

	/** UX-01 pin/unpin — idempotent flag set, audit chat.pin/chat.unpin. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function pinMessage(int $orgId, int $msgId): JSONResponse
	{
		$this->org($orgId);
		$pinned = $this->request->getParam('pinned');
		if ($pinned === null) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('pinned', 'required');
		}
		$pin = $pinned === true || $pinned === '1' || $pinned === 1;
		$msg = $this->chat->setPinned($orgId, $msgId, $pin, $this->staffUid);
		$this->audit->log($this->staffUid, $pin ? 'chat.pin' : 'chat.unpin', 'message', $msgId, ['orgId' => $orgId]);
		return $this->ok(['message' => $this->chat->messageDto($msg)]);
	}

	/** UX-06 staff-only global search — grouped hits over orgs the staff
	 *  door already admits. q ≥ 2 chars, per-group cap 10, LIKE-escaped. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function globalSearch(): JSONResponse
	{
		$q = trim($this->strParam('q', ''));
		if (mb_strlen($q) < 2) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('q', 'too_short');
		}
		$esc = '%' . $this->db()->escapeLikeParameter(mb_strtolower($q)) . '%';
		$out = ['orgs' => [], 'tasks' => [], 'messages' => [], 'documents' => []];
		// Mandate — name/ref match (PHP-side keeps it portable across DBs).
		$needle = mb_strtolower($q);
		foreach ($this->orgs->findAllOrdered() as $o) {
			if (count($out['orgs']) >= 10) {
				break;
			}
			if (mb_strpos(mb_strtolower((string)$o->getName()), $needle) !== false
				|| mb_strpos(mb_strtolower((string)$o->getRef()), $needle) !== false) {
				$out['orgs'][] = ['id' => (int)$o->getId(), 'name' => $o->getName(), 'ref' => $o->getRef()];
			}
		}
		// Vorgänge — task title/note match, newest first, cap 10.
		$qb = $this->db()->getQueryBuilder();
		$qb->select('id', 'org_id', 'title', 'status')->from('kzc_task')
			->where($qb->expr()->orX(
				$qb->expr()->iLike('title', $qb->createNamedParameter($esc)),
				$qb->expr()->iLike('note', $qb->createNamedParameter($esc))))
			->orderBy('id', 'DESC')->setMaxResults(10);
		foreach ($qb->executeQuery()->fetchAll() ?: [] as $r) {
			$out['tasks'][] = ['id' => (int)$r['id'], 'orgId' => (int)$r['org_id'], 'title' => $r['title'], 'status' => $r['status']];
		}
		// Nachrichten — conv bodies, org-scoped via join, cap 10.
		foreach ($this->messages->searchAcrossOrgs(array_map(fn($o) => (int)$o->getId(), $this->orgs->findAllOrdered()), $q, 10) as $r) {
			$out['messages'][] = ['id' => (int)$r['id'], 'orgId' => (int)$r['org_id'], 'preview' => \OCA\KanzleiCheck\Service\ChatRender::preview((string)($r['body'] ?? '')), 'author' => $r['author'], 'createdAt' => $r['created_at']];
		}
		// Dokumente — upload ledger file names, newest first, cap 10.
		$qb = $this->db()->getQueryBuilder();
		$qb->select('id', 'org_id', 'file_name', 'created_at')->from('kzc_upload')
			->where($qb->expr()->iLike('file_name', $qb->createNamedParameter($esc)))
			->orderBy('id', 'DESC')->setMaxResults(10);
		foreach ($qb->executeQuery()->fetchAll() ?: [] as $r) {
			$out['documents'][] = ['id' => (int)$r['id'], 'orgId' => (int)$r['org_id'], 'fileName' => $r['file_name'], 'createdAt' => $r['created_at']];
		}
		return $this->ok(['q' => $q, 'hits' => $out]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function sendMessage(int $orgId): JSONResponse
	{
		$this->org($orgId);
		// TW-08 staff doc-share: fileRef must resolve inside THIS org's
		// folder tree (published or inbox — staff see everything); the
		// client render decides visibility per reader, never here.
		$fileId = null;
		if (($fileRef = $this->strictId($this->request->getParam('fileRef'))) !== null) {
			try {
				\OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class)->orgNodeForOrg($orgId, $fileRef, null);
				$fileId = $fileRef;
			} catch (\Throwable) {
				throw new \OCA\KanzleiCheck\Exception\ValidationException('VALIDATION_FAILED', ['fileRef' => 'invalid']);
			}
		}
		$res = $this->chat->post($orgId, $this->staffUid, 'staff', $this->strParam('body', ''), $this->strParam('clientUuid', '') ?: null, $this->strictId($this->request->getParam('uploadId')), $this->strictId($this->request->getParam('replyToId')), $fileId);
		$m = $res['message'];
		if ($res['created'] && ($fileId !== null || $m->getUploadId() !== null)) {
			$this->audit->log($this->staffUid, 'chat.attach', 'message', (int)$m->getId(), ['placement' => 'chat']);
		}
		if ($res['created']) {
			$this->notify->clientMail($orgId, 'message');
		}
		return $this->ok(['message' => $this->chat->messageDto($m)], 201);
	}

	/** Staff-side of the chat attachment upload: same chat-only placement
	 *  as the portal door (hidden .kzc-chat area, never an inbox delivery),
	 *  same file validation, actor = the staff uid. No client document
	 *  mail — the chat message itself carries the notification. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function chatUpload(int $id): JSONResponse
	{
		$this->org($id);
		$docs = \OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class);
		$orgFolder = $docs->boundOrgFolder($id);
		$chat = $orgFolder !== null ? $docs->chatFolder($orgFolder, true) : null;
		if ($chat === null) {
			throw new \OCA\KanzleiCheck\Exception\ApiException(503, 'NO_DOCS_ROOT', 'document area unavailable');
		}
		$file = $_FILES['file'] ?? null;
		if ($file === null || !is_uploaded_file($file['tmp_name'] ?? '')) {
			throw new \OCA\KanzleiCheck\Exception\ApiException(400, 'VALIDATION_FAILED', 'no file');
		}
		$this->uploadService->validateFile($file['tmp_name'], (string)$file['name'], $this->uploadService->maxBytes());
		$res = $this->uploadService->store($chat, $id, $this->staffUid, $file['tmp_name'], (string)$file['name'], 'chat', null);
		return $this->ok(['id' => (int)$res['upload']->getId()], 201);
	}

	/** TW-08 staff face of the msg-ACL chat download (same membership
	 *  law as the portal door: conversation membership, org-folder
	 *  confinement — both uploadId and fileId attachments serve). */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function chatFileDownload(int $orgId, int $msgId): \OCP\AppFramework\Http\Response
	{
		$this->org($orgId);
		$msg = $this->messages->find($msgId);
		if ($msg === null) {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
		}
		$conv = $this->convs->findByOrg($orgId);
		if ($conv === null || (int)$msg->getConvId() !== (int)$conv->getId()) {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
		}
		$fileId = null;
		if ($msg->getUploadId() !== null) {
			$up = $this->uploads->find((int)$msg->getUploadId());
			if ($up === null || (int)$up->getOrgId() !== $orgId || $up->getFileId() === null) {
				throw new \OCA\KanzleiCheck\Exception\NotFoundException();
			}
			$fileId = (int)$up->getFileId();
		} elseif ($msg->getFileId() !== null) {
			$fileId = (int)$msg->getFileId();
		} else {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
		}
		$node = \OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class)->nodeForChatAttachment($orgId, $fileId);
		if ($node === null) {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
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

	/** Mirror of portalApi#markRead / companion#markRead — staff unread
	 *  badges only clear when the read marker advances (monotonic, per uid). */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function markRead(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$conv = $this->convs->findByOrg($orgId);
		$last = $this->strictId($this->request->getParam('lastReadId', 0)) ?? 0;
		if ($conv !== null && $last > 0) {
			$this->chat->markRead((int)$conv->getId(), $this->staffUid, $last);
		}
		return new JSONResponse(null, 204);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function orgs(): JSONResponse
	{
		$q = $this->strParam('q', '');
		$out = array_map(fn($o) => ['id' => (int)$o->getId(), 'name' => $o->getName(), 'ref' => $o->getRef(), 'kind' => $o->getKind(), 'state' => $o->getState(), 'appOn' => (bool)$o->getAppOn()], $this->orgs->search($q));
		// the list is page-capped — clients need the true total to know the
		// view is truncated and a search narrows it (silent 200-of-220 drop)
		return $this->ok(['orgs' => $out, 'total' => $this->orgs->countSearch($q)]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function createOrg(): JSONResponse
	{
		$o = $this->orgService->create($this->staffUid, $this->strParam('name', ''), $this->request->getParam('ref') !== null ? $this->strParam('ref') : null, $this->strParam('kind', 'company'));
		return $this->ok(['org' => ['id' => (int)$o->getId()]], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function updateOrg(int $id): JSONResponse
	{
		$o = $this->orgService->update($this->staffUid, $id, $this->request->getParams());
		if (isset($this->request->getParams()['appOn'])) {
			$o = $this->orgService->setAppEnabled($this->staffUid, $id, $this->request->getParams()['appOn'] === true || $this->request->getParams()['appOn'] === '1');
		}
		return $this->ok(['org' => ['id' => (int)$o->getId(), 'appOn' => (bool)$o->getAppOn()]]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function board(): JSONResponse
	{
		// TW-01 contract: ?filter[field]=v&sort=col&dir=asc|desc — unknown
		// sort column or unknown filter key is a field error, never silent.
		$allowed = ['status', 'priority', 'assignee', 'due', 'orgId', 'series'];
		$filter = $this->request->getParam('filter');
		if (is_array($filter)) {
			foreach ($filter as $k => $v) {
				if (!in_array($k, $allowed, true)) {
					throw \OCA\KanzleiCheck\Exception\ValidationException::field('filter', (string)$k);
				}
			}
		} else {
			$filter = [];
		}
		$sort = $this->strParam('sort', '');
		if ($sort !== '' && !isset(\OCA\KanzleiCheck\Db\TaskMapper::SORT_MAP[$sort])) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('sort', $sort);
		}
		$dir = strtolower($this->strParam('dir', 'asc')) === 'desc' ? 'desc' : 'asc';
		// legacy flat params keep working (board pre-TW-01 callers)
		$assignee = $filter['assignee'] ?? ($this->request->getParam('mine') === '1' ? $this->staffUid : ($this->request->getParam('assignee') ?: null));
		if ($assignee === 'mine') {
			// 'mine' is the UI alias for the calling staff member — the mapper
			// compares literally, so the alias must resolve to a uid here.
			$assignee = $this->staffUid;
		}
		$filters = ['orgId' => $this->strictId($filter['orgId'] ?? $this->request->getParam('orgId')), 'status' => $filter['status'] ?? null, 'priority' => $filter['priority'] ?? ($this->request->getParam('priority') ?: null), 'due' => $filter['due'] ?? ($this->request->getParam('due') ?: null), 'series' => $filter['series'] ?? null, 'assignee' => $assignee];
		$tasks = $this->taskMapper->boardQuery(array_filter($filters, static fn($v) => $v !== null && $v !== ''), 500, $sort !== '' ? $sort : null, $dir);
		$p = $this->presets->get($this->settings->get('preset'), $this->presetLang());
		$cols = [];
		foreach (TaskService::STATUSES as $s) {
			$cols[$s] = ['label' => $p['board'][$s] ?? $s, 'cards' => []];
		}
		$orgNames = [];
		foreach ($this->orgs->findAllOrdered() as $o) {
			$orgNames[(int)$o->getId()] = $o->getName();
		}
		$today = new \DateTimeImmutable('today');
		$checklistSvc = \OCP\Server::get(\OCA\KanzleiCheck\Service\TaskChecklistService::class);
		$linkMapper = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskLinkMapper::class);
		foreach ($tasks as $t) {
			[$cdone, $ctotal] = $checklistSvc->progress((int)$t->getId());
			$cols[$t->getStatus()]['cards'][] = ['id' => (int)$t->getId(), 'title' => $t->getTitle(), 'orgId' => (int)$t->getOrgId(), 'orgName' => $orgNames[(int)$t->getOrgId()] ?? '', 'priority' => $t->getPriority(), 'dueDate' => $t->getDueDate()?->format('Y-m-d'), 'overdue' => $t->getDueDate() !== null && $t->getStatus() !== 'done' && $t->getDueDate() < $today, 'revision' => (int)$t->getRevision(), 'visibility' => $t->getPortalVisibility(),
				'checklist' => $ctotal > 0 ? [$cdone, $ctotal] : null,
				'linkedDocs' => count($linkMapper->findByTask((int)$t->getId())),
				'series' => $t->getSeriesId() !== null];
		}
		return $this->ok(['columns' => $cols, 'counts' => array_map(fn($c) => count($c['cards']), $cols)]);
	}

	/** Task detail for the board card dialog — the board payload stays lean
	 * (500 cards, no note/assignee), the dialog fetches the full row and a
	 * fresh CAS revision on open. Uniform 404 on unknown ids. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function task(int $id): JSONResponse
	{
		$task = $this->taskMapper->find($id);
		if ($task === null) {
			throw new NotFoundException();
		}
		$p = $this->presets->get($this->settings->get('preset'), $this->presetLang());
		$org = $this->orgs->find((int)$task->getOrgId());
		$today = new \DateTimeImmutable('today');
		return $this->ok(['task' => [
			'id' => (int)$task->getId(),
			'title' => $task->getTitle(),
			'note' => $task->getNote(),
			'status' => $task->getStatus(),
			'statusLabel' => $p['board'][$task->getStatus()] ?? $task->getStatus(),
			'priority' => $task->getPriority(),
			'dueDate' => $task->getDueDate()?->format('Y-m-d'),
			'overdue' => $task->getDueDate() !== null && $task->getStatus() !== 'done' && $task->getDueDate() < $today,
			'assignee' => $task->getAssignee(),
			'visibility' => $task->getPortalVisibility(),
			'revision' => (int)$task->getRevision(),
			'orgId' => (int)$task->getOrgId(),
			'orgName' => $org?->getName() ?? '',
			'createdBy' => $task->getCreatedBy(),
			'createdAt' => $task->getCreatedAt()->format(\DateTimeInterface::ATOM),
			'updatedAt' => $task->getUpdatedAt()->format(\DateTimeInterface::ATOM),
			'doneAt' => $task->getDoneAt()?->format(\DateTimeInterface::ATOM),
			'seriesId' => $task->getSeriesId(),
			'checklist' => array_map(static fn($c) => ['id' => (int)$c->getId(), 'pos' => (int)$c->getPos(), 'text' => $c->getText(), 'done' => (bool)$c->getDone(), 'doneBy' => $c->getDoneBy()], \OCP\Server::get(\OCA\KanzleiCheck\Service\TaskChecklistService::class)->itemsFor($id)),
			'linkedDocs' => array_map(static fn($l) => ['id' => (int)$l->getId(), 'nodeId' => (int)$l->getNodeId()], \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskLinkMapper::class)->findByTask($id)),
			'doneNotifiesByRule' => \OCP\Server::get(\OCA\KanzleiCheck\Service\TaskRuleEngine::class)->doneNotifiesByRule((int)$task->getOrgId()),
		]]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function createTask(): JSONResponse
	{
		$t = $this->tasks->create($this->staffUid, $this->strictId($this->request->getParam('orgId')) ?? 0, $this->request->getParams());
		return $this->ok(['task' => ['id' => (int)$t->getId()]], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function updateTask(int $id): JSONResponse
	{
		$t = $this->tasks->update($this->staffUid, $id, $this->request->getParams(), $this->intParam('revision', 0));
		return $this->ok(['task' => ['id' => (int)$t->getId(), 'revision' => (int)$t->getRevision()]]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function moveTask(int $id): JSONResponse
	{
		$t = $this->tasks->move($this->staffUid, $id, $this->strParam('status', ''), $this->intParam('revision', 0));
		$out = ['task' => ['id' => (int)$t->getId(), 'revision' => (int)$t->getRevision()]];
		// TW-05: options ride the same write — notify suppressed when an
		// enabled status_enter→done rule already covers chat/remind; the
		// follow-up task links back via src_task_id (spec §5 TW-05).
		if ($t->getStatus() === 'done') {
			$engine = \OCP\Server::get(\OCA\KanzleiCheck\Service\TaskRuleEngine::class);
			$out['doneNotifiesByRule'] = $engine->doneNotifiesByRule((int)$t->getOrgId());
			$notifyBody = trim($this->strParam('notifyBody', ''));
			if ($this->request->getParam('notifyClient') === true && $notifyBody !== '' && !$out['doneNotifiesByRule']) {
				$this->chat->post((int)$t->getOrgId(), $this->staffUid, 'staff', $notifyBody, null);
			}
			$fu = $this->request->getParam('followUp');
			if (is_array($fu) && trim((string)($fu['title'] ?? '')) !== '') {
				$days = max(0, min(365, (int)($fu['dueOffsetDays'] ?? 0)));
				$follow = $this->tasks->create($this->staffUid, (int)$t->getOrgId(), [
					'title' => (string)$fu['title'],
					'dueDate' => (new \DateTimeImmutable('today'))->modify('+' . $days . ' days')->format('Y-m-d'),
					'portalVisibility' => $t->getPortalVisibility(),
				]);
				$follow->setSrcTaskId((int)$t->getId());
				$this->taskMapper->update($follow);
				$out['followUpTaskId'] = (int)$follow->getId();
			}
		}
		return $this->ok($out);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function requestsList(): JSONResponse
	{
		$names = [];
		foreach ($this->orgs->findAllOrdered() as $o) {
			$names[(int)$o->getId()] = $o->getName();
		}
		$orgId = $this->strictId($this->request->getParam('orgId'));
		$orgs = $orgId !== null ? [$orgId] : array_keys($names);
		if ($this->request->getParam('mine') === '1') {
			$orgs = array_values(array_intersect($orgs, $this->contactMapper()->orgsForUser($this->staffUid)));
		}
		$reqMapper = new \OCA\KanzleiCheck\Db\DocRequestMapper($this->db());
		$reqs = [];
		$state = $this->strParam('state', '');
		foreach ($orgs as $oid) {
			foreach ($reqMapper->findByOrg($oid, $state) as $r) {
				$reqs[] = $r;
			}
		}
		$out = $this->requests->listRows($reqs);
		foreach ($out as &$row) {
			$row['orgName'] = $names[$row['orgId']] ?? '';
		}
		unset($row);
		return $this->ok(['requests' => $out]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function createRequest(): JSONResponse
	{
		$orgId = $this->strictId($this->request->getParam('orgId')) ?? 0;
		$this->org($orgId);
		$r = $this->requests->create($this->staffUid, $orgId, $this->request->getParams());
		return $this->ok(['request' => ['id' => (int)$r->getId()]], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function diagnostics(): JSONResponse
	{
		$this->requireAdmin();
		return $this->ok($this->diagnostics->snapshot());
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function applyLicense(): JSONResponse
	{
		$this->requireAdmin();
		$s = $this->license->apply($this->strParam('key', ''), $this->staffUid);
		return $this->ok(['applied' => true, 'portalClients' => (int)$s->getPortalClients(), 'mobileSeats' => (int)$s->getMobileSeats()]);
	}

	// ── mobile seats (companion staff role, P6-08) ───────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function seats(): JSONResponse
	{
		$this->requireAdmin();
		return $this->ok([
			'seats' => $this->license->seatsList(),
			'mobileSeats' => (int)($this->license->state()?->getMobileSeats() ?? 0),
			'licenseStatus' => $this->license->status(),
		]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function assignSeat(): JSONResponse
	{
		$this->requireAdmin();
		$seat = $this->license->assignSeat($this->strParam('uid', ''), $this->staffUid);
		return $this->ok(['seat' => ['id' => (int)$seat->getId(), 'uid' => $seat->getUserId()]], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function revokeSeat(int $id): JSONResponse
	{
		$this->requireAdmin();
		$this->license->revokeSeat($id, $this->staffUid);
		return new JSONResponse(null, 204);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function importCsv(): JSONResponse
	{
		$this->requireAdmin();
		$csv = $this->strParam('csv', '');
		$dry = $this->request->getParam('dryRun', '1') !== '0';
		$rows = ImportService::parse($csv);
		$sync = $this->syncBindings();
		if ($dry) {
			return $this->ok(['rows' => $this->import->plan($rows, $this->orgService, $this->identities, fn(string $u, string $e): string => $sync->classifyNcUid($u, $e)), 'dryRun' => true]);
		}
		$sendInvites = $this->request->getParam('sendInvitations');
		$sendInvites = $sendInvites === true || $sendInvites === '1' || $sendInvites === 'true';
		$outbox = \OCP\Server::get(\OCA\KanzleiCheck\Service\MailOutboxService::class);
		$applied = 0;
		$syncRows = [];
		$line = 1;
		foreach ($rows as $r) {
			$line++;
			$orgName = trim((string)($r['org_name'] ?? ''));
			$email = IdentityService::normalizeEmail((string)$r['email'] ?? '');
			if ($orgName === '' || !IdentityService::isValidEmail($email)) {
				continue;
			}
			$ref = trim((string)($r['org_ref'] ?? ''));
			$org = $ref !== '' ? $this->orgs->findByRef($ref) : null;
			if ($org === null) {
				$kind = trim((string)($r['kind'] ?? '')) ?: 'company';
				$org = $this->orgService->create($this->staffUid, $orgName, $ref !== '' ? $ref : null, $kind);
			}
			$identity = $this->identities->upsert($email, (string)($r['display_name'] ?? $email));
			$this->identities->addMembership((int)$identity->getId(), (int)$org->getId(), $this->staffUid);
			$ncUid = trim((string)($r['nc_uid'] ?? ''));
			if ($ncUid !== '') {
				// AF-06: re-classify at write time — door/user state may have
				// changed since the dry run; blocked rows are reported, never
				// silently skipped.
				$bucket = $sync->classifyNcUid($ncUid, $email);
				if ($bucket !== 'ok') {
					$syncRows[] = ['line' => $line, 'email' => $email, 'sync' => $bucket];
				} else {
					try {
						$sync->attach($this->staffUid, (int)$identity->getId(), $ncUid);
						$sync->enable($this->staffUid, (int)$org->getId(), (int)$identity->getId());
						$syncRows[] = ['line' => $line, 'email' => $email, 'sync' => 'ok'];
					} catch (\Throwable $e) {
						$syncRows[] = ['line' => $line, 'email' => $email, 'sync' => $e instanceof ApiException ? $e->getErrorCode() : 'sync_failed'];
					}
				}
			}
			if ($sendInvites) {
				$outbox->enqueue($email, 'invite',
					'invite:' . $email . ':' . $org->getId(),
					['provider' => $this->settings->get('provider_label'), 'portalUrl' => $this->urls->linkToRouteAbsolute('kanzleicheck.portal.index')],
					'de');
			}
			$applied++;
		}
		if ($sendInvites) {
			$outbox->drain(20);
		}
		return $this->ok(['applied' => $applied, 'sync' => $syncRows]);
	}

	// ── settings & door ──────────────────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function getSettings(): JSONResponse
	{
		$this->requireAdmin();
		return $this->ok([
			'settings' => [
				'preset' => $this->settings->get('preset'),
				'providerLabel' => $this->settings->get('provider_label'),
				'uploadMaxMb' => $this->settings->getInt('upload_max_mb', 100),
				'pollMs' => $this->settings->getInt('poll_ms', 15000),
				'otpTtlMin' => $this->settings->getInt('otp_ttl_min', 10),
				'sessDays' => $this->settings->getInt('sess_days', 30),
				'auditKeepDays' => $this->settings->getInt('audit_keep_days', 1095),
				'docsRootId' => $this->settings->get('docs_root_id'),
				'docsRootPath' => (static function () {
					$root = \OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class)->rootFolder();
					return $root !== null ? (string)preg_replace('#^/[^/]+/files/?#', '', $root->getPath()) : null;
				})(),
				'docsPublishedFolder' => $this->settings->getNullable('docs_published_folder') ?? \OCA\KanzleiCheck\Service\DocumentService::DIR_DOCS,
				'docsInboxFolder' => $this->settings->getNullable('docs_inbox_folder') ?? \OCA\KanzleiCheck\Service\DocumentService::DIR_INBOX,
				'docsFolderTemplate' => $this->settings->getList('docs_folder_template'),
				'docsWritablePaths' => $this->settings->getList('docs_writable_paths'),
				// Preset starter layout for the "Insert suggested layout"
				// button — read-only hint; stored only via a real save.
				'docsFolderTemplateSuggestion' => $this->presets->folderTemplate($this->settings->get('preset')),
				'docsWritablePathsSuggestion' => $this->presets->writableTemplate($this->settings->get('preset')),
				'orgKinds' => \OCA\KanzleiCheck\Service\OrgService::KINDS,
				'docsFolderTemplateByKind' => array_combine(\OCA\KanzleiCheck\Service\OrgService::KINDS, array_map(
					fn($k) => $this->settings->getList('docs_folder_template_' . $k), \OCA\KanzleiCheck\Service\OrgService::KINDS)),
				'docsWritablePathsByKind' => array_combine(\OCA\KanzleiCheck\Service\OrgService::KINDS, array_map(
					fn($k) => $this->settings->getList('docs_writable_paths_' . $k), \OCA\KanzleiCheck\Service\OrgService::KINDS)),
				'docsSkeletonOnBind' => $this->settings->getBool('docs_skeleton_on_bind'),
				'portalLanding' => in_array($this->settings->get('portal_landing'), ['start', 'chat', 'tasks'], true) ? $this->settings->get('portal_landing') : 'start',
				'docsSkeletonRollover' => $this->settings->getBool('docs_skeleton_rollover'),
				'docsSkeletonScope' => $this->settings->get('docs_skeleton_scope') !== '' ? $this->settings->get('docs_skeleton_scope') : 'bound',
				'docsSkeletonLastRun' => $this->settings->getInt('docs_skeleton_last_run', 0),
				'inbound' => [
					'enabled' => $this->settings->getBool('inbound_enabled'),
					'host' => $this->settings->get('inbound_host'),
					'port' => $this->settings->getInt('inbound_port', 993),
					'user' => $this->settings->get('inbound_user'),
					'local' => $this->settings->get('inbound_local'),
					'domain' => $this->settings->get('inbound_domain'),
				],
			],
			'door' => [
				'restricted' => $this->settings->getBool('door_restricted'),
				'platformGroups' => $this->door->platformRestrictedGroups(),
				'allowedGroups' => $this->settings->getList('allowed_groups'),
				'allowedUsers' => $this->settings->getList('allowed_users'),
				'appAdmins' => $this->settings->getList('app_admins'),
			],
			'presets' => PresetCatalog::IDS,
		]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function saveSettings(): JSONResponse
	{
		$this->requireAdmin();
		$p = $this->request->getParams();
		if (isset($p['preset'])) {
			if (!in_array($p['preset'], PresetCatalog::IDS, true)) {
				throw new ValidationException('VALIDATION_FAILED', ['preset' => 'invalid']);
			}
			$this->settings->set('preset', (string)$p['preset']);
		}
		if (isset($p['providerLabel'])) {
			$this->settings->set('provider_label', mb_substr(trim(str_replace(["\r", "\n", "\0"], '', (string)$p['providerLabel'])), 0, 120));
		}
		foreach (['uploadMaxMb' => 'upload_max_mb', 'pollMs' => 'poll_ms', 'otpTtlMin' => 'otp_ttl_min', 'sessDays' => 'sess_days', 'auditKeepDays' => 'audit_keep_days'] as $in => $key) {
			if (isset($p[$in])) {
				$this->settings->set($key, (string)(int)$p[$in]);
			}
		}
		if (isset($p['docsRootId'])) {
			$this->settings->set('docs_root_id', (string)(int)$p['docsRootId']);
		}
		// ── folder contract (folder-tree spec FM-01/06/08/10) ─────────
		// Validate everything first — a partially stored settings write is a
		// config footgun (MH-FT07): errors collect per named field, nothing
		// is stored when any folder key is invalid.
		$folderErrors = [];
		if (array_key_exists('docsPublishedFolder', $p)) {
			$v = is_string($p['docsPublishedFolder']) ? $p['docsPublishedFolder'] : ' ';
			if (($err = \OCA\KanzleiCheck\Service\DocsFolderRules::publishedError($v)) !== null) {
				$folderErrors['docsPublishedFolder'] = $err;
			}
		}
		if (array_key_exists('docsInboxFolder', $p)) {
			$v = is_string($p['docsInboxFolder']) ? $p['docsInboxFolder'] : ' ';
			if (($err = \OCA\KanzleiCheck\Service\DocsFolderRules::inboxError($v)) !== null) {
				$folderErrors['docsInboxFolder'] = $err;
			}
		}
		foreach (['docsFolderTemplate' => [\OCA\KanzleiCheck\Service\DocsFolderRules::TEMPLATE_MAX_ENTRIES, 'docsFolderTemplate'],
				'docsWritablePaths' => [\OCA\KanzleiCheck\Service\DocsFolderRules::WRITABLE_MAX_ENTRIES, 'docsWritablePaths']] as $param => [$cap, $field]) {
			if (array_key_exists($param, $p)) {
				$lines = is_array($p[$param]) ? $p[$param] : (is_string($p[$param]) ? explode("\n", (string)$p[$param]) : null);
				if ($lines === null) {
					$folderErrors[$field] = 'invalid';
					continue;
				}
				$lines = \OCA\KanzleiCheck\Service\DocsFolderRules::normalizeLines($lines);
				if (count($lines) > $cap || strlen((string)json_encode($lines)) > \OCA\KanzleiCheck\Service\DocsFolderRules::TEMPLATE_MAX_CHARS) {
					$folderErrors[$field] = 'cap';
					continue;
				}
				foreach ($lines as $line) {
					if (($err = \OCA\KanzleiCheck\Service\DocsFolderRules::templateLineError($line)) !== null) {
						$folderErrors[$field] = $err === 'empty' ? 'invalid' : $err;
						break;
					}
				}
			}
		}
		// per-kind overrides share the exact same line rules (NN-FT02);
		// errors key as <param>.<kind> so the tab's editor can pin them
		foreach (['docsFolderTemplateByKind' => [\OCA\KanzleiCheck\Service\DocsFolderRules::TEMPLATE_MAX_ENTRIES, 'docsFolderTemplateByKind'],
				'docsWritablePathsByKind' => [\OCA\KanzleiCheck\Service\DocsFolderRules::WRITABLE_MAX_ENTRIES, 'docsWritablePathsByKind']] as $param => [$cap, $field]) {
			if (array_key_exists($param, $p)) {
				if (!is_array($p[$param])) {
					$folderErrors[$field] = 'invalid';
					continue;
				}
				foreach ($p[$param] as $kind => $lines) {
					if (!in_array($kind, \OCA\KanzleiCheck\Service\OrgService::KINDS, true) || !is_array($lines)) {
						$folderErrors[$field . '.' . (is_string($kind) ? $kind : '?')] = 'invalid';
						continue;
					}
					$lines = \OCA\KanzleiCheck\Service\DocsFolderRules::normalizeLines(array_values(array_filter($lines, 'is_string')));
					if (count($lines) > $cap || strlen((string)json_encode($lines)) > \OCA\KanzleiCheck\Service\DocsFolderRules::TEMPLATE_MAX_CHARS) {
						$folderErrors[$field . '.' . $kind] = 'cap';
						continue;
					}
					foreach ($lines as $line) {
						if (($err = \OCA\KanzleiCheck\Service\DocsFolderRules::templateLineError($line)) !== null) {
							$folderErrors[$field . '.' . $kind] = $err === 'empty' ? 'invalid' : $err;
							break;
						}
					}
				}
			}
		}
		foreach (['docsSkeletonOnBind' => 'docsSkeletonOnBind', 'docsSkeletonRollover' => 'docsSkeletonRollover'] as $param => $field) {
			if (array_key_exists($param, $p) && !$this->isBoolParam($p[$param])) {
				$folderErrors[$field] = 'invalid';
			}
		}
		if (array_key_exists('docsSkeletonScope', $p) && !in_array($p['docsSkeletonScope'], ['bound', 'active'], true)) {
			$folderErrors['docsSkeletonScope'] = 'invalid';
		}
		// Conflict rule on the EFFECTIVE pair (submitted value or stored).
		if (!isset($folderErrors['docsPublishedFolder']) && !isset($folderErrors['docsInboxFolder'])
			&& (array_key_exists('docsPublishedFolder', $p) || array_key_exists('docsInboxFolder', $p))) {
			$effP = array_key_exists('docsPublishedFolder', $p)
				? \OCA\KanzleiCheck\Service\DocsFolderRules::segments((string)$p['docsPublishedFolder']) ?? []
				: \OCA\KanzleiCheck\Service\DocsFolderRules::segments($this->settings->getNullable('docs_published_folder') ?? \OCA\KanzleiCheck\Service\DocumentService::DIR_DOCS) ?? [];
			$effI = array_key_exists('docsInboxFolder', $p)
				? trim((string)$p['docsInboxFolder'])
				: ($this->settings->getNullable('docs_inbox_folder') ?? \OCA\KanzleiCheck\Service\DocumentService::DIR_INBOX);
			if (\OCA\KanzleiCheck\Service\DocsFolderRules::conflictError($effP, $effI) !== null) {
				$folderErrors['docsPublishedFolder'] = 'conflict';
				$folderErrors['docsInboxFolder'] = 'conflict';
			}
		}
		if ($folderErrors !== []) {
			throw new ValidationException('VALIDATION_FAILED', $folderErrors);
		}
		$changedKeys = [];
		if (array_key_exists('docsPublishedFolder', $p)) {
			$this->settings->set('docs_published_folder', trim((string)$p['docsPublishedFolder']));
			$changedKeys[] = 'docs_published_folder';
		}
		if (array_key_exists('docsInboxFolder', $p)) {
			$this->settings->set('docs_inbox_folder', trim((string)$p['docsInboxFolder']));
			$changedKeys[] = 'docs_inbox_folder';
		}
		if (array_key_exists('docsFolderTemplate', $p)) {
			$lines = is_array($p['docsFolderTemplate']) ? $p['docsFolderTemplate'] : explode("\n", (string)$p['docsFolderTemplate']);
			$this->settings->setList('docs_folder_template', \OCA\KanzleiCheck\Service\DocsFolderRules::normalizeLines($lines));
			$changedKeys[] = 'docs_folder_template';
		}
		if (array_key_exists('docsWritablePaths', $p)) {
			$lines = is_array($p['docsWritablePaths']) ? $p['docsWritablePaths'] : explode("\n", (string)$p['docsWritablePaths']);
			$this->settings->setList('docs_writable_paths', \OCA\KanzleiCheck\Service\DocsFolderRules::normalizeLines($lines));
			$changedKeys[] = 'docs_writable_paths';
		}
		foreach (['docsFolderTemplateByKind' => 'docs_folder_template_', 'docsWritablePathsByKind' => 'docs_writable_paths_'] as $param => $prefix) {
			if (array_key_exists($param, $p) && is_array($p[$param])) {
				foreach ($p[$param] as $kind => $lines) {
					if (!in_array($kind, \OCA\KanzleiCheck\Service\OrgService::KINDS, true) || !is_array($lines)) {
						continue; // already collected as a field error above
					}
					$this->settings->setList($prefix . $kind, \OCA\KanzleiCheck\Service\DocsFolderRules::normalizeLines(array_values(array_filter($lines, 'is_string'))));
					$changedKeys[] = $prefix . $kind;
				}
			}
		}
		if (array_key_exists('portalLanding', $p)) {
			if (!in_array($p['portalLanding'], ['start', 'chat', 'tasks'], true)) {
				throw \OCA\KanzleiCheck\Exception\ValidationException::field('portalLanding', 'invalid');
			}
			$this->settings->set('portal_landing', (string)$p['portalLanding']);
			$changedKeys[] = 'portal_landing';
		}
		foreach (['docsSkeletonOnBind' => 'docs_skeleton_on_bind', 'docsSkeletonRollover' => 'docs_skeleton_rollover'] as $param => $key) {
			if (array_key_exists($param, $p)) {
				$this->settings->setBool($key, $p[$param] === true || $p[$param] === 1 || $p[$param] === '1');
				$changedKeys[] = $key;
			}
		}
		if (array_key_exists('docsSkeletonScope', $p)) {
			$this->settings->set('docs_skeleton_scope', (string)$p['docsSkeletonScope']);
			$changedKeys[] = 'docs_skeleton_scope';
		}
		if ($changedKeys !== []) {
			// audit names keys only — never values (folder names are client data, NN-P04)
			\OCP\Server::get(\OCA\KanzleiCheck\Service\AuditService::class)
				->log($this->staffUid, 'settings.docs_folders', 'settings', 0, ['keys' => $changedKeys]);
		}
		if (isset($p['inbound']) && is_array($p['inbound'])) {
			$in = $p['inbound'];
			$this->settings->setBool('inbound_enabled', !empty($in['enabled']) && $in['enabled'] !== '0' && $in['enabled'] !== 'false');
			foreach (['host' => 'inbound_host', 'user' => 'inbound_user', 'local' => 'inbound_local', 'domain' => 'inbound_domain'] as $k => $key) {
				if (isset($in[$k])) {
					$this->settings->set($key, mb_substr(trim((string)$in[$k]), 0, 190));
				}
			}
			if (isset($in['port'])) {
				$this->settings->set('inbound_port', (string)max(1, min(65535, (int)$in['port'])));
			}
			if (isset($in['pass']) && $in['pass'] !== '') {
				$this->settings->setSecret('inbound_pass_enc', (string)$in['pass']);
			}
		}
		return $this->ok(['saved' => true]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function saveDoor(): JSONResponse
	{
		$this->requireAdmin();
		$p = $this->request->getParams();
		$restricted = !empty($p['restricted']) && $p['restricted'] !== '0' && $p['restricted'] !== 'false';
		$res = $this->door->saveDoor(
			$restricted,
			is_array($p['groups'] ?? null) ? $p['groups'] : [],
			is_array($p['users'] ?? null) ? $p['users'] : [],
			is_array($p['appAdmins'] ?? null) ? $p['appAdmins'] : [],
		);
		if (!$res['ok']) {
			if ($res['error'] === 'SYNC_DOOR_BINDINGS_LIVE') {
				// D-B12: opening the door while bindings exist is refused —
				// actionable error naming the fix, never a bare 400.
				throw new ApiException(409, 'SYNC_DOOR_BINDINGS_LIVE', 'active sync bindings exist — revoke them before opening the door');
			}
			throw new ValidationException('VALIDATION_FAILED', [$res['error'] => 'unknown']);
		}
		return $this->ok(['saved' => true]);
	}

	// ── identities & memberships ─────────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function identities(): JSONResponse
	{
		$this->requireAdmin();
		$q = $this->strParam('q', '');
		$scope = IdentityListQuery::scope($this->strParam('scope', ''));
		$offset = IdentityListQuery::offset($this->intParam('offset', 0));
		$counts = $this->identityMapper->countByScope($q);
		$rows = $this->identityMapper->searchScoped($q, $scope, IdentityListQuery::LIMIT, $offset);
		$orgs = $this->members->orgsForIdentities(array_map(static fn ($i): int => (int)$i->getId(), $rows));
		$out = array_map(static function ($i) use ($orgs): array {
			$id = (int)$i->getId();
			return [
				'id' => $id,
				'email' => $i->getEmail(),
				'displayName' => $i->getDisplayName(),
				'status' => $i->getStatus(),
				'orgs' => $orgs[$id] ?? [],
			];
		}, $rows);
		return $this->ok([
			'identities' => $out,
			'total' => $counts[$scope],
			'limit' => IdentityListQuery::LIMIT,
			'offset' => $offset,
			'scope' => $scope,
			'counts' => $counts,
		]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function orgDetail(int $id): JSONResponse
	{
		$o = $this->orgService->mustGet($id);
		$members = array_map(function ($m) {
			$i = $this->identityMapper->find((int)$m->getIdentityId());
			return ['identityId' => (int)$m->getIdentityId(), 'role' => $m->getRole(), 'email' => $i?->getEmail(), 'displayName' => $i?->getDisplayName(), 'status' => $i?->getStatus(), 'ncUid' => $i?->getNcUid(), 'ncUidMismatch' => (bool)($i?->getNcUidMismatch())];
		}, $this->members->findByOrg($id));
		return $this->ok(['org' => [
			'id' => $id, 'name' => $o->getName(), 'ref' => $o->getRef(), 'kind' => $o->getKind(),
			'state' => $o->getState(), 'appOn' => (bool)$o->getAppOn(), 'bookUrl' => $o->getBookUrl(),
		], 'members' => $members, 'intake' => ['enabled' => $this->intake->isEnabled($id), 'address' => $this->intake->addressFor($id), 'configured' => $this->intake->configured()],
		'ulinks' => array_values(array_filter(array_map(fn($l) => (int)$l->getOrgId() === $id ? ['id' => (int)$l->getId(), 'label' => $l->getLabel(), 'expiresAt' => $l->getExpiresAt()->format('c'), 'createdAt' => $l->getCreatedAt()->format('c'), 'usedFiles' => (int)$l->getUsedFiles(), 'maxFiles' => (int)$l->getMaxFiles(), 'maxBytes' => (int)$l->getMaxBytes(), 'showOrg' => (bool)$l->getShowOrg(), 'revoked' => $l->getRevokedAt() !== null] : null, $this->ulinkMapper->findAllOrdered('id', 'DESC')))),
		'invoices' => $o->getPcCustId() !== null ? $this->integrations->invoicesForOrg((int)$o->getPcCustId()) : [],
		'invoiceAvailable' => $this->integrations->invoiceAvailable() && $o->getPcCustId() !== null,
		'pcCustId' => $o->getPcCustId(),
		'contacts' => $this->contactMapper()->findForOrg($id),
		'sync' => $this->syncBindings()->listForOrg($id),
		'doorRestricted' => $this->door->isRestricted()]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function addMember(int $id): JSONResponse
	{
		$this->org($id);
		$email = $this->strParam('email', '');
		$name = $this->strParam('displayName', '');
		$identity = $this->identities->upsert($email, $name !== '' ? $name : $email);
		$this->identities->addMembership((int)$identity->getId(), $id, $this->staffUid);
		return $this->ok(['member' => ['identityId' => (int)$identity->getId()]], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function removeMember(int $id, int $identityId): JSONResponse
	{
		$this->org($id);
		// MH-15: the member's sync binding is revoked BEFORE the membership
		// row drops — the share must die before the binding loses its context.
		$this->syncBindings()->cascadeMemberRemove($this->staffUid, $identityId, $id);
		if (!$this->members->deleteByIdentityAndOrg($identityId, $id)) {
			throw new NotFoundException();
		}
		return new JSONResponse(null, 204);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function updateMember(int $id, int $identityId): JSONResponse
	{
		$this->org($id);
		// org-scoped on purpose: staff may only touch identities that are
		// members of THIS client — a bare /identities/{id} route would allow
		// cross-org edits of people the caller cannot even list
		if (!$this->identities->isMember($identityId, $id)) {
			throw new NotFoundException();
		}
		$identity = $this->identityMapper->find($identityId);
		if ($identity === null || $identity->getStatus() === 'erased') {
			throw new NotFoundException();
		}
		$email = \OCA\KanzleiCheck\Service\IdentityService::normalizeEmail($this->strParam('email', ''));
		if (!\OCA\KanzleiCheck\Service\IdentityService::isValidEmail($email)) {
			throw new ValidationException('VALIDATION_FAILED', ['email' => 'invalid']);
		}
		$clash = $this->identityMapper->findByEmail($email);
		if ($clash !== null && (int)$clash->getId() !== $identityId) {
			throw new ValidationException('VALIDATION_FAILED', ['email' => 'taken']);
		}
		$name = trim($this->strParam('displayName', ''));
		$identity->setEmail($email);
		$identity->setDisplayName(mb_substr($name !== '' ? $name : $email, 0, 190));
		$this->identityMapper->update($identity);
		$this->audit->log($this->staffUid, 'identity.edit', 'identity', $identityId);
		return $this->ok(['member' => ['identityId' => $identityId, 'email' => $email, 'displayName' => $identity->getDisplayName()]]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function offboardOrg(int $id): JSONResponse
	{
		$this->org($id);
		// US-S06/ZF-03: sweep once before the state flip and once after —
		// a binding enabled mid-cascade is still caught. Failures surface as
		// a partial-offboard warning, never silently.
		$first = $this->syncBindings()->cascadeOffboard($this->staffUid, $id);
		$this->orgService->offboard($this->staffUid, $id);
		$this->chat->archiveForOrg($id);
		$second = $this->syncBindings()->cascadeOffboard($this->staffUid, $id);
		$failed = $first['failed'] + $second['failed'];
		if ($failed > 0) {
			return $this->ok(['offboarded' => true, 'partialWarning' => 'sync_revoke_failed', 'failed' => $failed]);
		}
		return new JSONResponse(null, 204);
	}

	// ── Desktop-Sync (nc-user-binding, staff surface) ────────────────

	/** Bindings of an org with live (rate-capped) verify — door-admitted read. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function syncList(int $id): JSONResponse
	{
		$this->org($id);
		return $this->ok(['bindings' => $this->syncBindings()->listForOrg($id), 'doorRestricted' => $this->door->isRestricted()]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function syncEnable(int $id): JSONResponse
	{
		$this->requireAdmin();
		$identityId = $this->strictId($this->request->getParam('identityId'));
		if ($identityId === null) {
			throw new ValidationException('VALIDATION_FAILED', ['identityId' => 'required']);
		}
		$b = $this->syncBindings()->enable($this->staffUid, $id, $identityId, $this->strParam('perms', 'rw'));
		return $this->ok(['binding' => $this->bindingJson($b)], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function ncBind(int $id): JSONResponse
	{
		$this->requireAdmin();
		$i = $this->syncBindings()->attach(
			$this->staffUid, $id,
			$this->strParam('ncUid', ''),
			$this->boolParam('acceptMismatch'),
			$this->boolParam('acceptShared'),
		);
		return $this->ok(['identity' => ['id' => $id, 'ncUid' => $i->getNcUid(), 'ncUidMismatch' => (bool)$i->getNcUidMismatch()]]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function ncUnbind(int $id): JSONResponse
	{
		$this->requireAdmin();
		$this->syncBindings()->unbind($this->staffUid, $id);
		return new JSONResponse(null, 204);
	}

	/** Email-match suggestion + current binding for the setup dialog (D-B21). */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function ncSuggest(int $id): JSONResponse
	{
		$identity = $this->identityMapper->find($id);
		if ($identity === null) {
			throw new NotFoundException();
		}
		return $this->ok([
			'suggest' => $this->syncBindings()->suggestFor($identity),
			'ncUid' => $identity->getNcUid(),
			'ncUidMismatch' => (bool)$identity->getNcUidMismatch(),
			'doorRestricted' => $this->door->isRestricted(),
		]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function syncPerms(int $bid): JSONResponse
	{
		$this->requireAdmin();
		$b = $this->syncBindings()->setPerms($this->staffUid, $bid, $this->strParam('perms', ''));
		return $this->ok(['binding' => $this->bindingJson($b)]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function syncRepair(int $bid): JSONResponse
	{
		$this->requireAdmin();
		$b = $this->syncBindings()->repair($this->staffUid, $bid);
		return $this->ok(['binding' => $this->bindingJson($b)]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function syncRevoke(int $bid): JSONResponse
	{
		$this->requireAdmin();
		$this->syncBindings()->revoke($this->staffUid, $bid);
		return new JSONResponse(null, 204);
	}

	/** People-search picker for the bind dialog — directory pick only, no raw uid typing. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function searchUsers(): JSONResponse
	{
		$q = trim($this->strParam('q', ''));
		$out = [];
		if ($q !== '') {
			// search() only matches the user id on some backends — merge with the
			// display-name search so staff are found by name either way.
			$byName = [];
			try {
				$byName = (array)$this->userManager->searchDisplayName($q, 40, 0);
			} catch (\Throwable) {
				$byName = [];
			}
			$seen = [];
			foreach ([(array)$this->userManager->search($q, 40, 0), $byName] as $batch) {
				foreach ($batch as $u) {
					// Staff pickers never offer deactivated accounts — they cannot sign in.
					if (!$u->isEnabled()) {
						continue;
					}
					$uid = (string)$u->getUID();
					if ($uid === '' || isset($seen[$uid])) {
						continue;
					}
					$seen[$uid] = true;
					$out[] = ['uid' => $uid, 'displayName' => $u->getDisplayName(), 'email' => $u->getEMailAddress(), 'staff' => $this->door->isStaff($uid)];
					if (count($out) >= 20) {
						break 2;
					}
				}
			}
		}
		return $this->ok(['users' => $out]);
	}

	/** Group picker for the access door — directory pick only, no raw gid typing. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function searchGroups(): JSONResponse
	{
		$q = trim($this->strParam('q', ''));
		$out = [];
		if ($q !== '') {
			foreach ((array)$this->groupManager->search($q, 20, 0) as $g) {
				$gid = (string)$g->getGID();
				if ($gid === '' || $gid === 'admin') {
					continue;
				}
				$out[] = ['gid' => $gid, 'displayName' => $g->getDisplayName()];
				if (count($out) >= 20) {
					break;
				}
			}
		}
		return $this->ok(['groups' => $out]);
	}

	private function syncBindings(): \OCA\KanzleiCheck\Service\SyncBindingService
	{
		return \OCP\Server::get(\OCA\KanzleiCheck\Service\SyncBindingService::class);
	}

	private function bindingJson(\OCA\KanzleiCheck\Db\SyncBinding $b): array
	{
		return ['bindingId' => (int)$b->getId(), 'identityId' => (int)$b->getIdentityId(), 'orgId' => (int)$b->getOrgId(), 'perms' => $b->getPerms(), 'state' => $b->getState()];
	}

	// boolParam() comes from ApiTrait — rejects non-scalars with a field pin.

	// ── uploads queue ────────────────────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function uploads(): JSONResponse
	{
		$state = $this->strParam('state', 'neu');
		$orgId = $this->strictId($this->request->getParam('orgId'));
		$rows = $state === 'open'
			? $this->uploads->findByStates(['neu', 'eingesehen'], 500, $orgId)
			: $this->uploads->findByState($state, 500, $orgId);
		$orgNames = [];
		foreach ($this->orgs->findAllOrdered() as $o) {
			$orgNames[(int)$o->getId()] = $o->getName();
		}
		// uploads whose org is gone (offboard/delete bypassed the ledger)
		// can't be reviewed or downloaded — never list them as dead rows
		$rows = array_values(array_filter($rows, fn($u) => isset($orgNames[(int)$u->getOrgId()])));
		$out = array_map(fn($u) => [
			'id' => (int)$u->getId(), 'orgId' => (int)$u->getOrgId(), 'orgName' => $orgNames[(int)$u->getOrgId()] ?? '',
			'fileName' => $u->getFileName(), 'size' => (int)$u->getSizeBytes(), 'source' => $u->getSource(),
			'uploader' => $this->actors->displayName($u->getUploader()), 'state' => $u->getState(),
			'reviewedBy' => $u->getReviewedBy() ? $this->actors->displayName($u->getReviewedBy()) : null,
			'reviewedAt' => $u->getReviewedAt() ? $u->getReviewedAt()->format('c') : null,
			'duplicate' => (bool)$u->getIsDuplicate(), 'integrity' => $u->getIntegrity(), 'createdAt' => $u->getCreatedAt()->format('c'), 'note' => $u->getNote(),
		], $rows);
		return $this->ok(['uploads' => $out]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function reviewUpload(int $id): JSONResponse
	{
		$u = $this->uploadService->review($id, $this->staffUid, $this->strParam('state', ''), $this->boolParam('reack'));
		return $this->ok(['upload' => ['id' => (int)$u->getId(), 'state' => $u->getState(), 'integrity' => $u->getIntegrity()]]);
	}

	// ── upload links ─────────────────────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function createUlink(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$res = $this->ulinks->create(
			$this->staffUid, $orgId,
			$this->strParam('label', ''),
			$this->intParam('expiryDays', 7),
			$this->intParam('maxFiles', 20),
			$this->intParam('maxBytes', 100 * 1024 * 1024),
			$this->boolParam('showOrg'),
		);
		return $this->ok(['link' => ['id' => (int)$res['link']->getId(), 'url' => $this->urls->linkToRouteAbsolute('kanzleicheck.ulink.page', ['token' => $res['token']])]], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function revokeUlink(int $id): JSONResponse
	{
		$l = $this->ulinkMapper->find($id);
		if ($l === null) {
			throw new NotFoundException();
		}
		$this->ulinks->revoke($id, (int)$l->getOrgId());
		return new JSONResponse(null, 204);
	}

	// ── intake holds ─────────────────────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function intakeHolds(): JSONResponse
	{
		$orgId = $this->strictId($this->request->getParam('orgId')) ?? 0;
		$out = array_map(function ($h) {
			$org = $this->orgs->find((int)$h->getOrgId());
			return [
				'id' => (int)$h->getId(),
				'orgId' => (int)$h->getOrgId(),
				'orgName' => $org !== null ? (string)$org->getName() : null,
				'sender' => $h->getSender(),
				'subject' => $h->getSubject(),
				'body' => $h->getBody(),
				'receivedAt' => $h->getReceivedAt()->format('c'),
				'state' => $h->getState(),
				'files' => $this->intakeHoldService->bufferedFiles((int)$h->getId()),
			];
		}, $this->intakeHolds->findHeld($orgId));
		return $this->ok(['holds' => $out]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function decideHold(int $id): JSONResponse
	{
		$h = $this->intakeHolds->find($id);
		if ($h === null || $h->getState() !== 'held') {
			throw new NotFoundException();
		}
		$action = $this->strParam('action', '');
		if ($action === 'accept') {
			$res = $this->intakeHoldService->accept($this->staffUid, $id);
			return $this->ok(['state' => $res['state'] ?? 'accepted', 'stored' => $res['stored'], 'failed' => $res['failed'], 'errors' => $res['errors'] ?? [], 'bodyPosted' => $res['bodyPosted'] ?? false]);
		}
		if ($action === 'discard' || $action === 'reject') {
			$this->intakeHoldService->discard($this->staffUid, $id);
			return $this->ok(['state' => 'discarded']);
		}
		throw new ValidationException('VALIDATION_FAILED', ['action' => 'invalid']);
	}

	// ── approvals (staff side) ───────────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function approvals(int $orgId): JSONResponse
	{
		$this->org($orgId);
		// approvals are confined to files inside the org's Dokumente folder —
		// reuse the orgDocuments reachability check so the UI can link a row's
		// file only when it resolves in the caller's own mount view
		$docs = \OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class);
		$out = array_map(function ($a) use ($docs) {
			$this->approvals->checkVoid($a);
			$fid = (int)$a->getFileId();
			return ['id' => (int)$a->getId(), 'fileId' => $fid, 'fileName' => $a->getFileName(), 'state' => $a->getState(),
				'deadline' => $a->getDeadline()?->format('Y-m-d'), 'requestedAt' => $a->getRequestedAt()->format('c'),
				'decidedBy' => $a->getDecidedBy() !== null ? $this->actors->displayName($a->getDecidedBy()) : null,
				'decidedAt' => $a->getDecidedAt()?->format('c'), 'sha' => $a->getFileSha256(),
				'accessible' => $docs->userReadableFile($fid, $this->staffUid)];
		}, $this->approvalMapper->findByOrg($orgId));
		return $this->ok(['approvals' => $out]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function requestApproval(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$a = $this->approvals->request($this->staffUid, $orgId,
			$this->strictId($this->request->getParam('fileId')) ?? 0,
			$this->request->getParam('deadline') !== null ? $this->strParam('deadline') : null,
			$this->request->getParam('note') !== null ? $this->strParam('note') : null,
			$this->strictId($this->request->getParam('requiredIdentityId')));
		return $this->ok(['approval' => ['id' => (int)$a->getId()]], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function withdrawApproval(int $id): JSONResponse
	{
		$a = $this->approvals->withdraw($this->staffUid, $id);
		return $this->ok(['state' => $a->getState()]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function approvalProof(int $id): JSONResponse
	{
		$a = $this->approvalMapper->find($id);
		if ($a === null) {
			throw new NotFoundException();
		}
		return $this->ok(['proof' => [
			'id' => (int)$a->getId(), 'fileName' => $a->getFileName(), 'sha256' => $a->getFileSha256(),
			'state' => $a->getState(), 'requestedBy' => $a->getRequestedBy(), 'requestedAt' => $a->getRequestedAt()->format('c'),
			'decidedBy' => $a->getDecidedBy(), 'decidedAt' => $a->getDecidedAt()?->format('c'),
			'method' => $a->getConfirmMethod(), 'reason' => $a->getReason(),
		]]);
	}

	// ── request item review / close ──────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function reviewReqItem(int $id, int $itemId): JSONResponse
	{
		$i = $this->requests->reviewItem($this->staffUid, $id, $itemId,
			$this->boolParam('accept'),
			$this->request->getParam('reason') !== null ? $this->strParam('reason') : null);
		return $this->ok(['itemState' => $i->getState()]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function closeRequest(int $id): JSONResponse
	{
		$this->requests->closeRequest($id, 'closed', $this->staffUid);
		return new JSONResponse(null, 204);
	}

	// ── GDPR ─────────────────────────────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function exportIdentity(int $id): JSONResponse
	{
		$this->requireAdmin();
		return $this->ok($this->gdpr->exportIdentity($id));
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function eraseIdentity(int $id): JSONResponse
	{
		$this->requireAdmin();
		$this->gdpr->erase($this->staffUid, $id, $this->boolParam('deleteMessages'));
		return new JSONResponse(null, 204);
	}

	// ── license state + intake toggles ───────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function licenseState(): JSONResponse
	{
		$this->requireAdmin();
		$s = $this->license->state();
		return $this->ok(['license' => [
			'status' => $this->license->status(),
			'customerId' => $s?->getCustomerId(), 'validUntil' => $s?->getValidUntil(),
			'mobileSeats' => $s?->getMobileSeats(), 'portalClients' => $s?->getPortalClients(),
			'usedPortalClients' => $this->orgs->countAppEnabled(),
		]]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function setIntake(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$this->intake->setEnabled($this->staffUid, $orgId, $this->boolParam('enabled'));
		return $this->ok(['enabled' => $this->intake->isEnabled($orgId), 'address' => $this->intake->addressFor($orgId), 'configured' => $this->intake->configured()]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function rotateIntake(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$this->intake->rotate($this->staffUid, $orgId);
		return $this->ok(['enabled' => $this->intake->isEnabled($orgId), 'address' => $this->intake->addressFor($orgId), 'configured' => $this->intake->configured()]);
	}

	// ── request templates ────────────────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function templates(): JSONResponse
	{
		$out = array_map(fn($t) => [
			'id' => (int)$t->getId(), 'name' => $t->getName(), 'preset' => $t->getPreset(),
			'items' => json_decode((string)$t->getItemsJson(), true) ?: [],
			'deadlineOffsetDays' => $t->getDeadlineOffsetDays(), 'recurrence' => $t->getRecurrence(),
			'recurrenceDay' => $t->getRecurrenceDay(), 'recurrenceMonth' => $t->getRecurrenceMonth(),
			'reminderPolicy' => $t->getReminderPolicy(), 'active' => (bool)$t->getActive(),
			'orgIds' => $this->tplOrgMapper()->orgIdsFor((int)$t->getId()),
		], $this->tplMapper->findActive());
		return $this->ok(['templates' => $out]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function createTemplate(): JSONResponse
	{
		$this->requireAdmin();
		$p = $this->request->getParams();
		$name = trim((string)($p['name'] ?? ''));
		if ($name === '' || mb_strlen($name) > 190) {
			throw new ValidationException('VALIDATION_FAILED', ['name' => 'required']);
		}
		$items = $p['items'] ?? [];
		if (!is_array($items) || count($items) < 1 || count($items) > \OCA\KanzleiCheck\Service\RequestService::MAX_ITEMS) {
			throw new ValidationException('VALIDATION_FAILED', ['items' => 'count']);
		}
		$norm = [];
		foreach ($items as $i => $it) {
			$label = trim((string)($it['label'] ?? ''));
			if ($label === '' || mb_strlen($label) > 190) {
				throw new ValidationException('VALIDATION_FAILED', ['items' => 'label:' . $i]);
			}
			$kind = in_array($it['kind'] ?? '', \OCA\KanzleiCheck\Service\RequestService::ITEM_KINDS, true) ? $it['kind'] : 'upload';
			$norm[] = ['label' => $label, 'hint' => isset($it['hint']) ? mb_substr((string)$it['hint'], 0, 500) : null, 'kind' => $kind, 'formId' => $it['formId'] ?? null];
		}
		$rec = in_array($p['recurrence'] ?? '', ['none', 'monthly', 'quarterly', 'yearly'], true) ? $p['recurrence'] : 'none';
		$tpl = new \OCA\KanzleiCheck\Db\ReqTemplate();
		$tpl->setName($name);
		$tpl->setPreset($p['preset'] ?? null);
		$tpl->setItemsJson(json_encode($norm, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '[]');
		$tpl->setDeadlineOffsetDays(isset($p['deadlineOffsetDays']) ? max(0, min(365, (int)$p['deadlineOffsetDays'])) : null);
		$tpl->setRecurrence($rec);
		$tpl->setRecurrenceDay(isset($p['recurrenceDay']) ? max(1, min(31, (int)$p['recurrenceDay'])) : null);
		$tpl->setRecurrenceMonth(isset($p['recurrenceMonth']) ? max(1, min(12, (int)$p['recurrenceMonth'])) : null);
		$tpl->setReminderPolicy(mb_substr((string)($p['reminderPolicy'] ?? '-3,0,+3x5'), 0, 64));
		$tpl->setActive(true);
		$tpl->setCreatedBy($this->staffUid);
		$tpl->setCreatedAt(new \DateTimeImmutable());
		$tpl = $this->tplMapper->insert($tpl);
		if (isset($p['orgIds']) && is_array($p['orgIds'])) {
			$this->tplOrgMapper()->setOrgs((int)$tpl->getId(), array_values(array_map('intval', $p['orgIds'])));
		}
		return $this->ok(['template' => ['id' => (int)$tpl->getId()]], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function applyPresetTemplates(): JSONResponse
	{
		$this->requireAdmin();
		$preset = $this->settings->get('preset');
		$created = 0;
		foreach ($this->presets->templateSet($preset) as $def) {
			$tpl = new \OCA\KanzleiCheck\Db\ReqTemplate();
			$tpl->setName($def['name']);
			$tpl->setPreset($preset);
			$tpl->setItemsJson(json_encode($def['items'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '[]');
			$tpl->setDeadlineOffsetDays($def['offsetDays']);
			$tpl->setRecurrence($def['recurrence']);
			$tpl->setRecurrenceDay($def['recurrenceDay']);
			$tpl->setReminderPolicy($this->presets->defaultReminderPolicy());
			$tpl->setActive(true);
			$tpl->setCreatedBy($this->staffUid);
			$tpl->setCreatedAt(new \DateTimeImmutable());
			$this->tplMapper->insert($tpl);
			$created++;
		}
		return $this->ok(['created' => $created]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function setTemplateOrgs(int $id): JSONResponse
	{
		if ($this->tplMapper->find($id) === null) {
			throw new NotFoundException();
		}
		$orgIds = $this->request->getParam('orgIds') ?? [];
		if (!is_array($orgIds)) {
			throw new ValidationException('VALIDATION_FAILED', ['orgIds' => 'invalid']);
		}
		$this->tplOrgMapper()->setOrgs($id, array_values(array_filter(array_map(
			fn ($v) => $this->strictId($v), $orgIds))));
		return new JSONResponse(null, 204);
	}

	// ── responsible staff contacts ───────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function setContacts(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$uids = $this->request->getParam('userIds') ?? [];
		if (!is_array($uids)) {
			throw new ValidationException('VALIDATION_FAILED', ['userIds' => 'invalid']);
		}
		foreach ($uids as $uid) {
			if (!is_string($uid)
				|| !$this->userManager->userExists($uid)
				|| !$this->door->isStaff($uid)) {
				throw new ValidationException('VALIDATION_FAILED', ['userIds' => 'not_staff:' . (is_string($uid) ? $uid : 'invalid')]);
			}
		}
		$contacts = array_values(array_map(static fn(string $uid) => ['userId' => $uid, 'roleLabel' => null, 'showPhone' => false, 'showEmail' => true], array_slice($uids, 0, 50)));
		$this->contactMapper()->setForOrg($orgId, $contacts);
		return new JSONResponse(null, 204);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function contacts(int $orgId): JSONResponse
	{
		$this->org($orgId);
		return $this->ok(['contacts' => $this->contactMapper()->findForOrg($orgId)]);
	}

	private function tplOrgMapper(): \OCA\KanzleiCheck\Db\ReqTplOrgMapper
	{
		return \OCP\Server::get(\OCA\KanzleiCheck\Db\ReqTplOrgMapper::class);
	}

	// ── request detail (items + delivered files for staff review) ────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function requestDetail(int $id): JSONResponse
	{
		$r = $this->requests->mustGet($id);
		$this->org((int)$r->getOrgId());
		$itemMapper = new \OCA\KanzleiCheck\Db\ReqItemMapper($this->db());
		$fileMapper = new \OCA\KanzleiCheck\Db\ReqFileMapper($this->db());
		$items = array_map(function ($i) use ($fileMapper) {
			return ['id' => (int)$i->getId(), 'label' => $i->getLabel(), 'hint' => $i->getHint(),
				'kind' => $i->getKind(), 'formId' => $i->getFormId(), 'state' => $i->getState(),
				'rejectReason' => $i->getRejectReason(), 'deliveredAt' => $i->getDeliveredAt()?->format('c'),
				'files' => $fileMapper->uploadIdsForItem((int)$i->getId())];
		}, $itemMapper->findByReq($id));
		return $this->ok(['request' => [
			'id' => $id, 'orgId' => (int)$r->getOrgId(), 'title' => $r->getTitle(), 'note' => $r->getNote(),
			'state' => $r->getState(), 'deadline' => $r->getDeadline()?->format('Y-m-d'),
			'overdue' => $this->requests->overdue($r), 'items' => $items]]);
	}

	// ── questionnaires (staff side, US-P28) ──────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function formTemplates(): JSONResponse
	{
		// sentCount drives the edit-fields/delete guards — one grouped COUNT,
		// not one query per template.
		$sent = \OCP\Server::get(\OCA\KanzleiCheck\Db\PortalFormMapper::class)->countsByTpl();
		$out = array_map(fn($t) => [
			'id' => (int)$t->getId(), 'name' => $t->getName(),
			'fields' => json_decode((string)$t->getFieldsJson(), true) ?: [],
			'sentCount' => $sent[(int)$t->getId()] ?? 0,
		], \OCP\Server::get(\OCA\KanzleiCheck\Db\FormTemplateMapper::class)->findAllOrdered('name', 'ASC'));
		return $this->ok(['templates' => $out]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function createFormTemplate(): JSONResponse
	{
		$this->requireAdmin();
		$t = $this->formService->createTemplate($this->staffUid,
			$this->strParam('name', ''),
			is_array($this->request->getParam('fields')) ? $this->request->getParam('fields') : []);
		return $this->ok(['template' => ['id' => (int)$t->getId()]], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function updateFormTemplate(int $id): JSONResponse
	{
		$this->requireAdmin();
		$fields = $this->request->getParam('fields');
		$t = $this->formService->updateTemplate($id,
			$this->strParam('name', ''),
			is_array($fields) ? array_values($fields) : null);
		return $this->ok(['template' => ['id' => (int)$t->getId()]]);
	}


	#[NoAdminRequired] #[NoCSRFRequired]
	public function forms(): JSONResponse
	{
		$orgId = $this->strictId($this->request->getParam('orgId'));
		$state = $this->strParam('state', '');
		// §3.11 page sizes: whitelist {10,25,50,100}, anything else floors to
		// the 25 default (same contract the client perPage() applies).
		$limit = $this->strictId($this->request->getParam('limit')) ?? 25;
		$limit = in_array($limit, [10, 25, 50, 100], true) ? $limit : 25;
		$offset = max(0, $this->strictId($this->request->getParam('offset')) ?? 0);
		// TW-01-style contract: ?sort=key&dir=asc|desc — an unknown sort key is
		// a field error, never a silent default (same rule board() enforces).
		$sort = $this->strParam('sort', '');
		$sortKey = ['client', 'form', 'state', 'submitted', 'sent'];
		if ($sort !== '' && !in_array($sort, $sortKey, true)) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('sort', $sort);
		}
		$dir = strtolower($this->strParam('dir', 'desc')) === 'asc' ? 'asc' : 'desc';
		if ($orgId !== null) {
			$this->org($orgId);
			$rows = $this->forms->findByOrg($orgId, $state, $limit, $offset, $sort !== '' ? $sort : null, $dir);
			$total = $this->forms->count($orgId, $state);
		} else {
			$rows = $this->forms->findAll($state, $limit, $offset, $sort !== '' ? $sort : null, $dir);
			$total = $this->forms->count(null, $state);
		}
		$hasMore = $offset + count($rows) < $total;
		$out = array_map(fn($f) => ['id' => (int)$f->getId(), 'orgId' => (int)$f->getOrgId(),
			'tplId' => (int)$f->getTplId(), 'reqItemId' => $f->getReqItemId() !== null ? (int)$f->getReqItemId() : null,
			'state' => $f->getState(), 'submittedAt' => $f->getSubmittedAt()?->format('c')],
			$rows);
		return $this->ok(['forms' => $out, 'hasMore' => $hasMore, 'total' => $total, 'perPage' => $limit]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function sendForm(): JSONResponse
	{
		$orgId = $this->strictId($this->request->getParam('orgId')) ?? 0;
		$this->org($orgId);
		$res = $this->formService->instantiate($orgId,
			$this->strictId($this->request->getParam('tplId')) ?? 0,
			$this->strictId($this->request->getParam('reqItemId')));
		// notify only a genuinely new send — a deduped resend must not re-mail
		if ($res['created']) {
			$this->notify->clientMail($orgId, 'form');
		}
		return $this->ok(['form' => ['id' => (int)$res['form']->getId()], 'existing' => !$res['created']],
			$res['created'] ? 201 : 200);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function remindForm(int $id): JSONResponse
	{
		$f = $this->forms->find($id);
		if ($f === null) {
			throw new NotFoundException();
		}
		$this->org((int)$f->getOrgId());
		if ($f->getState() !== 'open') {
			throw new ApiException(409, 'FORM_NOT_OPEN', 'form is not open');
		}
		$this->notify->clientMail((int)$f->getOrgId(), 'form');
		return $this->ok(['reminded' => true]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function formDetail(int $id): JSONResponse
	{
		$f = $this->forms->find($id);
		if ($f === null) {
			throw new NotFoundException();
		}
		$this->org((int)$f->getOrgId());
		$tpl = \OCP\Server::get(\OCA\KanzleiCheck\Db\FormTemplateMapper::class)->find((int)$f->getTplId());
		$answers = \OCP\Server::get(\OCA\KanzleiCheck\Db\FormAnswerMapper::class)->allForForm($id);
		return $this->ok(['form' => [
			'id' => $id, 'orgId' => (int)$f->getOrgId(), 'name' => $tpl?->getName() ?? '', 'state' => $f->getState(),
			'fields' => json_decode((string)($tpl?->getFieldsJson() ?? '[]'), true) ?: [],
			'answers' => array_map(fn($k, $v) => ['key' => $k, 'value' => $v['value'], 'author' => $v['updated_by'], 'updatedAt' => $v['updated_at']], array_keys($answers), $answers),
		]]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function reopenForm(int $id): JSONResponse
	{
		$f = $this->forms->find($id);
		if ($f === null) {
			throw new NotFoundException();
		}
		$this->org((int)$f->getOrgId());
		$this->formService->reopen($id, $this->staffUid);
		return $this->ok(['state' => 'open']);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function exportFormCsv(int $id): \OCP\AppFramework\Http\Response
	{
		$f = $this->forms->find($id);
		if ($f === null) {
			throw new NotFoundException();
		}
		$this->org((int)$f->getOrgId());
		$tpl = \OCP\Server::get(\OCA\KanzleiCheck\Db\FormTemplateMapper::class)->find((int)$f->getTplId());
		$fields = json_decode((string)($tpl?->getFieldsJson() ?? '[]'), true) ?: [];
		$answers = \OCP\Server::get(\OCA\KanzleiCheck\Db\FormAnswerMapper::class)->allForForm($id);
		$rows = [['field', 'label', 'answer', 'author', 'updated_at']];
		foreach ($fields as $field) {
			$a = $answers[$field['key']] ?? null;
			$rows[] = [$field['key'], $field['label'], (string)($a['value'] ?? ''), (string)($a['updated_by'] ?? ''), (string)($a['updated_at'] ?? '')];
		}
		$csv = implode("\n", array_map(static fn(array $row): string =>
			implode(',', array_map(static fn(string $c): string =>
				'"' . str_replace('"', '""', \OCA\KanzleiCheck\Service\CsvFormulaGuard::escape($c)) . '"', $row)), $rows)) . "\n";
		$resp = new \OCP\AppFramework\Http\DataDownloadResponse($csv, 'form-' . $id . '.csv', 'text/csv; charset=utf-8');
		$resp->addHeader('X-Content-Type-Options', 'nosniff');
		return $resp;
	}

	// ── identity status (US-P07 AC-4 / US-P03 AC-3) ──────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function setIdentityStatus(int $id): JSONResponse
	{
		$this->requireAdmin();
		$status = $this->strParam('status', '');
		if (!in_array($status, ['active', 'disabled'], true)) {
			throw new ValidationException('VALIDATION_FAILED', ['status' => 'invalid']);
		}
		$identity = $this->identityMapper->find($id);
		if ($identity === null || $identity->getStatus() === 'erased') {
			throw new NotFoundException();
		}
		$identity->setStatus($status);
		$this->identityMapper->update($identity);
		if ($status === 'disabled') {
			// disable ⇒ every web session + device token dies now (AC-4)
			\OCP\Server::get(\OCA\KanzleiCheck\Service\PortalSessionService::class)->revokeAllForIdentity($id);
			\OCP\Server::get(\OCA\KanzleiCheck\Db\DeviceMapper::class)->revokeForIdentity($id);
		}
		\OCP\Server::get(\OCA\KanzleiCheck\Service\AuditService::class)
			->log($this->staffUid, 'identity.' . $status, 'identity', $id);
		return $this->ok(['identity' => ['id' => $id, 'status' => $status]]);
	}

	// ── staff file access + publish (US-P12) ─────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function uploadFile(int $id): \OCP\AppFramework\Http\Response
	{
		$u = $this->uploads->find($id);
		if ($u === null) {
			throw new NotFoundException();
		}
		$this->org((int)$u->getOrgId());
		// US-S14: on rw-bound orgs the ingest sha256 is re-verified at staff
		// open — a sync-share tamper flags, never silently passes.
		$u = $this->uploadService->verifyIntegrity($u);
		if ($u->getIntegrity() === 'deleted_after_upload') {
			throw new ApiException(409, 'UPLOAD_DELETED', 'file was deleted after upload');
		}
		if ($u->getIntegrity() === 'modified_after_upload' && !$this->boolParam('reack')) {
			throw new ApiException(409, 'UPLOAD_MODIFIED', 'file was modified after upload — re-acknowledge to open anyway');
		}
		$node = \OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class)
			->orgNodeForOrg((int)$u->getOrgId(), (int)$u->getFileId(), null);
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

	#[NoAdminRequired] #[NoCSRFRequired]
	public function orgDocuments(int $orgId): JSONResponse
	{
		$this->org($orgId);
		$docs = \OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class);
		$org = $this->orgs->find($orgId);
		$folder = $org !== null ? $docs->orgFolder($orgId, (string)$org->getName(), $org->getFolderId(), $org->getFolderPath()) : null;
		if ($folder === null) {
			return $this->ok(['folders' => [], 'files' => [], 'path' => '']);
		}
		$level = $docs->listing($folder, $this->request->getParam('path'));
		// user-scoped reachability per level: the UI only links ids proven
		// reachable in the caller's own mount view (share ACLs differ).
		$published = $docs->publishedFolder($folder, false);
		$readable = $published !== null ? $docs->userReadableFileIdsAt($published, $level['path'], $this->staffUid) : [];
		$files = array_map(static function (array $f) use ($readable): array {
			$f['accessible'] = isset($readable[$f['id']]);
			return $f;
		}, $level['files']);
		$flagged = \OCP\Server::get(\OCA\KanzleiCheck\Service\FolderWriteFlagService::class)->flaggedNodeIds($orgId);
		$year = (int)(new \DateTimeImmutable('today'))->format('Y');
		$listedWritable = array_map(static fn (string $l): string => \OCA\KanzleiCheck\Service\DocsFolderRules::expandTokens($l, $year),
			\OCA\KanzleiCheck\Service\DocsFolderRules::normalizeLines($this->settings->getList('docs_writable_paths')));
		$folders = array_map(static function (array $f) use ($flagged, $listedWritable): array {
			$f['writable'] = isset($flagged[(int)$f['nodeId']]);
			$f['listedWritable'] = in_array($f['path'], $listedWritable, true);
			return $f;
		}, $level['folders']);
		return $this->ok(['folders' => $folders, 'files' => $files, 'path' => $level['path']]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function publishUpload(int $id): JSONResponse
	{
		$u = $this->uploads->find($id);
		if ($u === null) {
			throw new NotFoundException();
		}
		$orgId = (int)$u->getOrgId();
		$this->org($orgId);
		$docs = \OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class);
		$node = $docs->orgNodeForOrg($orgId, (int)$u->getFileId(), \OCA\KanzleiCheck\Service\DocumentService::DIR_INBOX);
		$org = $this->orgs->find($orgId);
		if ($org === null) {
			throw new NotFoundException();
		}
		$folder = $docs->orgFolder($orgId, (string)$org->getName(), $org->getFolderId(), $org->getFolderPath());
		if (!$folder instanceof \OCP\Files\Folder) {
			throw new ApiException(500, 'NO_DOCS_ROOT', 'org folder unavailable');
		}
		$dokumente = $docs->publishedFolder($folder, true);
		if ($dokumente === null) {
			throw new ApiException(500, 'NO_DOCS_ROOT', 'published folder unavailable');
		}
		$target = $docs->uniqueName($dokumente, $node->getName());
		$node->move(rtrim($dokumente->getPath(), '/') . '/' . $target);
		$u->setFileId((int)$node->getId());
		$u->setState('abgelegt');
		$u->setReviewedBy($this->staffUid);
		$u->setReviewedAt(new \DateTimeImmutable());
		$this->uploads->update($u);
		return $this->ok(['upload' => ['id' => $id, 'state' => 'abgelegt']]);
	}

	// ── setup coach status (US-P05) ──────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function setup(): JSONResponse
	{
		$this->requireAdmin();
		$docs = \OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class);
		return $this->ok(['setup' => [
			'preset' => $this->settings->get('preset'),
			'docsRoot' => $docs->rootHealthy(),
			'orgs' => count($this->orgs->findAllOrdered()),
			'identities' => count($this->identityMapper->search('')),
			'mailConfigured' => $this->settings->get('provider_label') !== '',
			'done' => $this->settings->get('preset') !== '' && $docs->rootHealthy() && count($this->orgs->findAllOrdered()) > 0,
		]]);
	}

	private function contactMapper(): \OCA\KanzleiCheck\Db\ContactMapper
	{
		return \OCP\Server::get(\OCA\KanzleiCheck\Db\ContactMapper::class);
	}

	// ── docs template apply / writable flags (FM-06/08/09) ──────────

	/** Admin bulk preview — get-only counts, zero writes, zero audit (FM-06). */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function docsTemplatePreview(): JSONResponse
	{
		$this->requireAdmin();
		return $this->ok(['results' => $this->skeletonRun('preview'), 'paths' => count(\OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class)->expandedTemplatePaths())]);
	}

	/** Admin bulk apply — aggregates counts-only audit (FM-06). */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function docsTemplateApply(): JSONResponse
	{
		$this->requireAdmin();
		$results = $this->skeletonRun('apply');
		$tot = ['created' => 0, 'skipped' => 0, 'failed' => 0, 'flagged' => 0, 'flagSkipped' => 0, 'orgs' => count($results)];
		foreach ($results as $r) {
			foreach (['created', 'skipped', 'failed', 'flagged', 'flagSkipped'] as $k) {
				$tot[$k] += $r[$k] ?? 0;
			}
		}
		$this->audit->log($this->staffUid, 'docs.template_apply', 'settings', 0, $tot);
		return $this->ok(['results' => $results]);
	}

	private function skeletonRun(string $mode): array
	{
		$allOrgs = $this->isBoolParam($this->request->getParam('allOrgs')) && $this->boolParam('allOrgs');
		$orgId = $this->strictId($this->request->getParam('orgId'));
		// FM-06 XOR law: {orgId} XOR {allOrgs:true} — both or neither is
		// VALIDATION_FAILED{orgId:'invalid'} (bulk is never a guess).
		if (($allOrgs && $orgId !== null) || (!$allOrgs && $orgId === null)) {
			throw new ValidationException('VALIDATION_FAILED', ['orgId' => 'invalid']);
		}
		$docs = \OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class);
		$targets = $allOrgs
			? array_map(static fn ($o) => (int)$o->getId(), $this->orgs->findAllOrdered())
			: [$orgId];
		$out = [];
		foreach ($targets as $oid) {
			// Per-org isolation: one org's failure never aborts the batch.
			try {
				$out[] = ['orgId' => $oid] + $docs->skeletonEnsure($oid, $mode);
			} catch (\Throwable) {
				$out[] = ['orgId' => $oid] + ($mode === 'apply'
					? ['created' => 0, 'skipped' => 0, 'failed' => 1, 'flagged' => 0, 'flagSkipped' => 0]
					: ['wouldCreate' => 0, 'alreadyPresent' => 0, 'conflicts' => 0]);
			}
		}
		return $out;
	}

	/** Staff single-org apply — same uniform-404 door as every org route. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function orgDocsApply(int $id): JSONResponse
	{
		$this->org($id);
		$docs = \OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class);
		$r = $docs->skeletonEnsure($id, 'apply');
		$this->audit->log($this->staffUid, 'docs.template_apply', 'org', $id, ['created' => $r['created'], 'skipped' => $r['skipped'], 'failed' => $r['failed'], 'flagged' => $r['flagged'], 'flagSkipped' => $r['flagSkipped']]);
		return $this->ok($r);
	}

	/** FM-09 flag set/unset — FolderWriteFlagService is the single write path. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function orgFolderWritable(int $id): JSONResponse
	{
		$this->org($id);
		$nodeId = $this->strictId($this->request->getParam('nodeId')) ?? 0;
		if ($nodeId <= 0) {
			throw new ValidationException('VALIDATION_FAILED', ['nodeId' => 'required']);
		}
		if (!$this->isBoolParam($this->request->getParam('on'))) {
			throw new ValidationException('VALIDATION_FAILED', ['on' => 'required']);
		}
		$flags = \OCP\Server::get(\OCA\KanzleiCheck\Service\FolderWriteFlagService::class);
		$flags->setWritable($this->staffUid, $id, $nodeId, $this->boolParam('on'), 'manual');
		return $this->ok(['ok' => true]);
	}

	private function org(int $id): void
	{
		if ($this->orgs->find($id) === null) {
			throw new NotFoundException();
		}
	}

	private function requireAdmin(): void
	{
		if (!$this->staffIsAdmin) {
			throw new \OCA\KanzleiCheck\Exception\ForbiddenException();
		}
	}

	// ── TW-02 task series ────────────────────────────────────────────

	private function seriesDto(\OCA\KanzleiCheck\Db\TaskSeries $s): array
	{
		return ['id' => (int)$s->getId(), 'orgId' => (int)$s->getOrgId(), 'title' => $s->getTitle(), 'note' => $s->getNote(),
			'priority' => $s->getPriority(), 'assignee' => $s->getAssignee(), 'portalVisibility' => $s->getPortalVisibility(),
			'rule' => json_decode((string)$s->getRule(), true), 'dueOffsetDays' => $s->getDueOffsetDays(),
			'nextRun' => $s->getNextRun()?->format('Y-m-d'), 'endKind' => $s->getEndKind(), 'endValue' => $s->getEndValue(),
			'spawnedCount' => (int)$s->getSpawnedCount(), 'enabled' => (bool)$s->getEnabled(),
			'checklist' => json_decode((string)$s->getChecklist(), true) ?: [],
			'revision' => (int)$s->getRevision()];
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function orgSeries(int $id): JSONResponse
	{
		$this->org($id);
		$m = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskSeriesMapper::class);
		return $this->ok(['series' => array_map(fn($x) => $this->seriesDto($x), $m->findByOrg($id)),
			'templates' => array_map(fn($t) => $this->tplDto($t), \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskTemplateMapper::class)->findForOrg($id))]);
	}

	private function tplDto(\OCA\KanzleiCheck\Db\TaskTemplate $t): array
	{
		return ['id' => (int)$t->getId(), 'orgId' => $t->getOrgId(), 'kind' => $t->getKind(), 'title' => $t->getTitle(),
			'fields' => json_decode((string)$t->getFields(), true) ?: [], 'checklist' => json_decode((string)$t->getChecklist(), true) ?: [],
			'builtin' => (bool)$t->getBuiltin(), 'enabled' => (bool)$t->getEnabled(), 'revision' => (int)$t->getRevision()];
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function createSeries(int $id): JSONResponse
	{
		$this->org($id);
		$m = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskSeriesMapper::class);
		$title = trim($this->strParam('title', ''));
		if ($title === '' || mb_strlen($title) > 190) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('title', 'required');
		}
		if ($m->findByOrgTitle($id, $title) !== null) {
			throw new \OCA\KanzleiCheck\Exception\ApiException(409, 'CONFLICT', 'series title already exists');
		}
		$rule = $this->request->getParam('rule');
		if (!is_array($rule)) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('rule', 'required');
		}
		$parsed = \OCA\KanzleiCheck\Service\TaskSeriesService::parseRule((string)json_encode($rule));
		$start = $this->strParam('startDate', '');
		$startDay = \DateTimeImmutable::createFromFormat('!Y-m-d', $start !== '' ? $start : (new \DateTimeImmutable('today'))->format('Y-m-d'));
		if ($startDay === false) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('startDate', 'invalid');
		}
		$endKind = in_array($this->strParam('endKind', 'never'), ['never', 'until', 'count'], true) ? $this->strParam('endKind', 'never') : 'never';
		$endValue = $this->strParam('endValue', '') ?: null;
		if ($endKind === 'until' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$endValue)) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('endValue', 'invalid');
		}
		if ($endKind === 'count' && ((int)$endValue < 1 || (int)$endValue > 500)) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('endValue', 'invalid');
		}
		// Both anchors: the FIRST occurrence is the first rule date on
		// or after the start date (spec TW-02 dialog: Startdatum =
		// first next_run; UI label "First occurrence");
		// anchor=done only re-bases SUBSEQUENT occurrences on done_at
		// (spawnForDone hook), never the first spawn.
		$next = \OCA\KanzleiCheck\Service\TaskSeriesService::firstOnOrAfter($parsed, $startDay, $endKind, $endValue, 0);
		$now = new \DateTimeImmutable();
		$s = new \OCA\KanzleiCheck\Db\TaskSeries();
		$s->setOrgId($id);
		$s->setTitle($title);
		$s->setNote($this->strParam('note', '') !== '' ? mb_substr($this->strParam('note'), 0, 5000) : null);
		$s->setPriority(in_array($this->strParam('priority', 'normal'), \OCA\KanzleiCheck\Service\TaskService::PRIORITIES, true) ? $this->strParam('priority') : 'normal');
		$s->setAssignee($this->strParam('assignee', '') !== '' ? mb_substr($this->strParam('assignee'), 0, 64) : null);
		$s->setPortalVisibility(in_array($this->strParam('portalVisibility', 'status'), \OCA\KanzleiCheck\Service\TaskService::VISIBILITIES, true) ? $this->strParam('portalVisibility') : 'status');
		$s->setRule((string)json_encode($parsed));
		$doff = $this->request->getParam('dueOffsetDays');
		$s->setDueOffsetDays($doff === null || $doff === '' ? null : max(0, min(365, (int)$doff)));
		$s->setNextRun($next);
		$s->setEndKind($endKind);
		$s->setEndValue($endKind === 'never' ? null : $endValue);
		$s->setSpawnedCount(0);
		$cl = $this->request->getParam('checklist');
		$s->setChecklist(is_array($cl) ? (string)json_encode(array_slice($cl, 0, 50)) : null);
		$s->setEnabled($this->request->getParam('enabled') !== '0');
		$s->setCreatedBy($this->staffUid);
		$s->setRevision(1);
		$s->setCreatedAt($now);
		$s->setUpdatedAt($now);
		try {
			$s = $m->insert($s);
		} catch (\OCP\DB\Exception $e) {
			if ($e->getReason() === \OCP\DB\Exception::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
				throw new \OCA\KanzleiCheck\Exception\ApiException(409, 'CONFLICT', 'series title already exists');
			}
			throw $e;
		}
		$this->audit->log($this->staffUid, 'task.series.create', 'org', $id, ['seriesId' => (int)$s->getId()]);
		return $this->ok(['series' => $this->seriesDto($s)], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function updateSeries(int $id): JSONResponse
	{
		$m = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskSeriesMapper::class);
		$s = $m->find($id);
		if ($s === null) {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
		}
		$this->org((int)$s->getOrgId());
		// fail-closed CAS (api-security §3): revision must match
		if ((int)$s->getRevision() !== $this->intParam('revision', -1)) {
			throw new \OCA\KanzleiCheck\Exception\ConflictException('CONFLICT');
		}
		if ($this->request->getParam('title') !== null) {
			$title = trim($this->strParam('title'));
			if ($title === '' || mb_strlen($title) > 190) {
				throw \OCA\KanzleiCheck\Exception\ValidationException::field('title', 'required');
			}
			$s->setTitle($title);
		}
		// UX-08: rule AND schedule fields re-plan in the same single UPDATE —
		// no "rule updated, next_run stale" window.
		$replan = false;
		if ($this->request->getParam('rule') !== null) {
			$rule = $this->request->getParam('rule');
			$parsed = \OCA\KanzleiCheck\Service\TaskSeriesService::parseRule((string)json_encode(is_array($rule) ? $rule : json_decode((string)$rule, true)));
			$s->setRule((string)json_encode($parsed));
			$replan = true;
		}
		if ($this->request->getParam('endKind') !== null) {
			$ek = $this->strParam('endKind');
			if (!in_array($ek, ['never', 'until', 'count'], true)) {
				throw \OCA\KanzleiCheck\Exception\ValidationException::field('endKind', 'invalid');
			}
			$endValue = $this->request->getParam('endValue');
			$endValue = $endValue !== null && $endValue !== '' ? $this->strParam('endValue') : null;
			if ($ek === 'until' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$endValue)) {
				throw \OCA\KanzleiCheck\Exception\ValidationException::field('endValue', 'invalid');
			}
			if ($ek === 'count' && ((int)$endValue < 1 || (int)$endValue > 500)) {
				throw \OCA\KanzleiCheck\Exception\ValidationException::field('endValue', 'invalid');
			}
			$s->setEndKind($ek);
			$s->setEndValue($ek === 'never' ? null : $endValue);
			$replan = true;
		}
		if ($this->request->getParam('dueOffsetDays') !== null) {
			$doff = $this->request->getParam('dueOffsetDays');
			$s->setDueOffsetDays($doff === '' ? null : max(0, min(365, (int)$doff)));
		}
		if ($this->request->getParam('startDate') !== null) {
			$sd = \DateTimeImmutable::createFromFormat('!Y-m-d', $this->strParam('startDate'));
			if ($sd === false) {
				throw \OCA\KanzleiCheck\Exception\ValidationException::field('startDate', 'invalid');
			}
			$replan = true;
		}
		if ($replan) {
			// rule edits re-plan the calendar — history stays untouched.
			// anchor=done mid-series: next_run is informational only
			// (materializeDue skips spawnedCount>0; spawnForDone owns
			// the value) — but a not-yet-spawned anchor=done series
			// still needs its first next_run replanned here.
			$parsed = \OCA\KanzleiCheck\Service\TaskSeriesService::parseRule((string)$s->getRule());
			$anchorDay = isset($sd) && $sd !== false ? $sd : new \DateTimeImmutable('today');
			$cur = \OCA\KanzleiCheck\Service\TaskSeriesService::firstOnOrAfter($parsed, $anchorDay, (string)$s->getEndKind(), $s->getEndValue(), (int)$s->getSpawnedCount());
			$s->setNextRun($cur);
		}
		if ($this->request->getParam('enabled') !== null) {
			$s->setEnabled($this->request->getParam('enabled') !== '0' && $this->request->getParam('enabled') !== false);
		}
		foreach (['note' => 5000, 'assignee' => 64] as $f => $max) {
			if ($this->request->getParam($f) !== null) {
				$v = $this->strParam($f);
				$s->{'set' . ucfirst($f)}($v === '' ? null : mb_substr($v, 0, $max));
			}
		}
		if ($this->request->getParam('checklist') !== null) {
			$cl = $this->request->getParam('checklist');
			$s->setChecklist(is_array($cl) ? (string)json_encode(array_slice($cl, 0, 50)) : null);
		}
		$s->setRevision((int)$s->getRevision() + 1);
		$s->setUpdatedAt(new \DateTimeImmutable());
		$m->update($s);
		$this->audit->log($this->staffUid, 'task.series.update', 'series', $id, ['orgId' => (int)$s->getOrgId()]);
		return $this->ok(['series' => $this->seriesDto($s)]);
	}

	/** UX-08 delete series — spawned tasks keep their series_id history
	 *  (the row is never rewritten); only the schedule row goes. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function deleteSeries(int $id): JSONResponse
	{
		$m = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskSeriesMapper::class);
		$s = $m->find($id);
		if ($s === null) {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
		}
		$this->org((int)$s->getOrgId());
		$m->delete($s);
		$this->audit->log($this->staffUid, 'task.series.delete', 'series', $id, ['orgId' => (int)$s->getOrgId()]);
		return new JSONResponse(null, 204);
	}

	// ── TW-03 checklist toggle + template apply ─────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function taskCheckToggle(int $id, int $itemId): JSONResponse
	{
		$t = $this->tasks->mustGet($id);
		$this->org((int)$t->getOrgId());
		$done = $this->request->getParam('done') === true || $this->request->getParam('done') === '1';
		$r = \OCP\Server::get(\OCA\KanzleiCheck\Service\TaskChecklistService::class)->toggle($this->staffUid, $id, $itemId, $done);
		// checklist_done hysteresis + re-arm (TW-04)
		\OCP\Server::get(\OCA\KanzleiCheck\Service\TaskRuleEngine::class)->checklistTransition($id, $r['becameComplete'], $r['reopened'], $this->staffUid);
		return $this->ok(['item' => ['id' => (int)$r['item']->getId(), 'done' => (bool)$r['item']->getDone()]]);
	}

	/** UX-09 ad-hoc checklist add — caps 50 items / 500 chars, audited. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function taskCheckAdd(int $id): JSONResponse
	{
		$t = $this->tasks->mustGet($id);
		$this->org((int)$t->getOrgId());
		$item = \OCP\Server::get(\OCA\KanzleiCheck\Service\TaskChecklistService::class)->addItem($this->staffUid, $id, $this->strParam('text', ''));
		return $this->ok(['item' => ['id' => (int)$item->getId(), 'pos' => (int)$item->getPos(), 'text' => $item->getText(), 'done' => (bool)$item->getDone()]], 201);
	}

	/** UX-09 ad-hoc checklist remove — audited; uniform 404 on wrong task. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function taskCheckRemove(int $id, int $itemId): JSONResponse
	{
		$t = $this->tasks->mustGet($id);
		$this->org((int)$t->getOrgId());
		\OCP\Server::get(\OCA\KanzleiCheck\Service\TaskChecklistService::class)->removeItem($this->staffUid, $id, $itemId);
		return new JSONResponse(null, 204);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function createTaskFromTemplate(int $id): JSONResponse
	{
		$this->org($id);
		$tplId = $this->strictId($this->request->getParam('templateId'));
		$tpl = $tplId !== null ? \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskTemplateMapper::class)->find($tplId) : null;
		if ($tplId !== null && ($tpl === null || ($tpl->getOrgId() !== null && (int)$tpl->getOrgId() !== $id) || !$tpl->getEnabled())) {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
		}
		$fields = $tpl !== null ? (json_decode((string)$tpl->getFields(), true) ?: []) : [];
		$fields['title'] = $this->request->getParam('title') !== null ? $this->strParam('title') : ($fields['title'] ?? ($tpl?->getTitle() ?? ''));
		// template is a starting point — request fields override it
		$fields = array_merge($fields, array_filter($this->request->getParams(), static fn($k) => in_array($k, ['note', 'priority', 'assignee', 'dueDate', 'portalVisibility'], true), ARRAY_FILTER_USE_KEY));
		$t = $this->tasks->create($this->staffUid, $id, $fields);
		if ($tpl !== null) {
			$t->setProvenance('template');
			$this->taskMapper->update($t);
			\OCP\Server::get(\OCA\KanzleiCheck\Service\TaskChecklistService::class)->applyItems((int)$t->getId(), json_decode((string)$tpl->getChecklist(), true) ?: [], $this->staffUid);
		}
		// UX-09: ad-hoc checklist lines may ride the create request too.
		$extra = $this->request->getParam('checklist');
		if (is_array($extra) && $extra !== []) {
			\OCP\Server::get(\OCA\KanzleiCheck\Service\TaskChecklistService::class)->applyItems((int)$t->getId(), array_values(array_filter($extra, 'is_string')), $this->staffUid);
		}
		return $this->ok(['task' => ['id' => (int)$t->getId()]], 201);
	}

	// ── TW-04 rules CRUD + dry-run ───────────────────────────────────

	private function ruleDto(\OCA\KanzleiCheck\Db\TaskRule $r): array
	{
		return ['id' => (int)$r->getId(), 'orgId' => $r->getOrgId(), 'enabled' => (bool)$r->getEnabled(), 'trigger' => $r->getTrigger(),
			'tparams' => json_decode((string)$r->getTparams(), true) ?: [], 'actions' => json_decode((string)$r->getActions(), true) ?: [],
			'global' => $r->getOrgId() === null, 'revision' => (int)$r->getRevision()];
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function orgRules(int $id): JSONResponse
	{
		$this->org($id);
		return $this->ok(['rules' => array_map(fn($r) => $this->ruleDto($r), \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskRuleMapper::class)->findForOrg($id)),
			'vocabulary' => ['triggers' => \OCA\KanzleiCheck\Service\TaskRuleEngine::TRIGGERS, 'actions' => \OCA\KanzleiCheck\Service\TaskRuleEngine::ACTIONS]]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function createRule(int $id): JSONResponse
	{
		$this->org($id);
		// Global rules (org_id NULL) are App-Admin only (TW-04 write
		// door). A non-admin ASKING for global gets a uniform
		// rejection — never a silent org-scoped downgrade the caller
		// cannot distinguish from the rule they meant to create.
		$global = $this->request->getParam('global') === true || $this->request->getParam('global') === '1';
		if ($global && !$this->staffIsAdmin) {
			throw new \OCA\KanzleiCheck\Exception\ForbiddenException();
		}
		$orgId = $global ? null : $id;
		$actions = $this->request->getParam('actions');
		$tparams = $this->request->getParam('tparams');
		if (!is_array($actions)) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('actions', 'required');
		}
		\OCA\KanzleiCheck\Service\TaskRuleEngine::validateRule($orgId, $this->strParam('trigger', ''), is_array($tparams) ? $tparams : [], $actions);
		$r = new \OCA\KanzleiCheck\Db\TaskRule();
		$r->setOrgId($orgId);
		$r->setEnabled(true);
		$r->setTrigger($this->strParam('trigger'));
		$r->setTparams(is_array($tparams) ? (string)json_encode($tparams) : null);
		$r->setActions((string)json_encode($actions));
		$r->setCreatedBy($this->staffUid);
		$r->setRevision(1);
		$r->setCreatedAt(new \DateTimeImmutable());
		$r = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskRuleMapper::class)->insert($r);
		$this->audit->log($this->staffUid, 'rule.create', 'org', $id, ['ruleId' => (int)$r->getId()]);
		return $this->ok(['rule' => $this->ruleDto($r)], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function updateRule(int $id): JSONResponse
	{
		$m = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskRuleMapper::class);
		$r = $m->find($id);
		if ($r === null) {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
		}
		// write door: org rules → staff on that org; global → App-Admin only
		if ($r->getOrgId() === null) {
			if (!$this->staffIsAdmin) {
				throw new \OCA\KanzleiCheck\Exception\NotFoundException(); // uniform — no global-rule oracle
			}
		} else {
			$this->org((int)$r->getOrgId());
		}
		// Rules CRUD with CAS (TW-04 §5.5): stale revision → CONFLICT,
		// never silent last-writer-wins.
		if ((int)$r->getRevision() !== $this->intParam('revision', -1)) {
			throw new \OCA\KanzleiCheck\Exception\ConflictException('CONFLICT');
		}
		if ($this->request->getParam('enabled') !== null) {
			$r->setEnabled($this->request->getParam('enabled') !== '0' && $this->request->getParam('enabled') !== false);
		}
		$trigger = $this->request->getParam('trigger') !== null ? $this->strParam('trigger') : $r->getTrigger();
		$tparams = $this->request->getParam('tparams');
		$tp = is_array($tparams) ? $tparams : (json_decode((string)$r->getTparams(), true) ?: []);
		$actions = $this->request->getParam('actions');
		$ac = is_array($actions) ? $actions : (json_decode((string)$r->getActions(), true) ?: []);
		if ($this->request->getParam('trigger') !== null || $actions !== null || $tparams !== null) {
			\OCA\KanzleiCheck\Service\TaskRuleEngine::validateRule($r->getOrgId(), $trigger, $tp, $ac);
			$r->setTrigger($trigger);
			$r->setTparams((string)json_encode($tp));
			$r->setActions((string)json_encode($ac));
		}
		$r->setRevision((int)$r->getRevision() + 1);
		$m->update($r);
		return $this->ok(['rule' => $this->ruleDto($r)]);
	}

	/** TW-04 dry-run: evaluates a rule against a task without executing —
	 * returns trigger-match + would-run actions. */
	#[NoAdminRequired] #[NoCSRFRequired]
	public function testRule(int $id): JSONResponse
	{
		$m = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskRuleMapper::class);
		$r = $m->find($id);
		if ($r === null || ($r->getOrgId() === null && !$this->staffIsAdmin)) {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
		}
		if ($r->getOrgId() !== null) {
			$this->org((int)$r->getOrgId());
		}
		$taskId = $this->strictId($this->request->getParam('taskId'));
		$t = $taskId !== null ? $this->taskMapper->find($taskId) : null;
		if ($taskId !== null && ($t === null || ($r->getOrgId() !== null && (int)$t->getOrgId() !== (int)$r->getOrgId()))) {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
		}
		$match = true;
		if ($r->getTrigger() === 'status_enter' && $t !== null) {
			$tp = json_decode((string)$r->getTparams(), true);
			$match = ($tp['status'] ?? '') === $t->getStatus();
		}
		$actions = json_decode((string)$r->getActions(), true) ?: [];
		// TW-04 dry-run RETURNS THE RENDERED RESULT: template vars are
		// substituted against the given task, nothing executes.
		$engine = \OCP\Server::get(\OCA\KanzleiCheck\Service\TaskRuleEngine::class);
		$uid = $this->staffUid;
		$rendered = array_map(static fn (array $a) => $engine->renderActionPreview($a, $t, $uid), $actions);
		return $this->ok(['match' => $match, 'actions' => $actions, 'rendered' => $rendered]);
	}

	// ── TW-10 org export bundle ───────────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function exportOrg(int $id): \OCP\AppFramework\Http\Response
	{
		$this->org($id); // uniform 404 on foreign/absent orgs
		$include = $this->request->getParam('include');
		$include = is_string($include) ? explode(',', $include) : (is_array($include) ? $include : \OCA\KanzleiCheck\Service\OrgExportService::INCLUDES);
		$r = \OCP\Server::get(\OCA\KanzleiCheck\Service\OrgExportService::class)->build($this->staffUid, $id, $include);
		$fh = fopen($r['path'], 'r');
		if ($fh === false) {
			throw new \OCA\KanzleiCheck\Exception\ApiException(500, 'EXPORT_FAILED', 'cannot read export');
		}
		$resp = new \OCP\AppFramework\Http\StreamResponse($fh);
		$resp->addHeader('Content-Type', 'application/zip');
		$resp->addHeader('Content-Disposition', 'attachment; filename="' . $r['name'] . '"');
		register_shutdown_function(static fn() => @unlink($r['path']));
		return $resp;
	}

	// ── TW-06 task↔doc links ─────────────────────────────────────────

	#[NoAdminRequired] #[NoCSRFRequired]
	public function taskLinks(int $id): JSONResponse
	{
		$t = $this->tasks->mustGet($id);
		$this->org((int)$t->getOrgId());
		$lm = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskLinkMapper::class);
		$out = [];
		foreach ($lm->findByTask($id) as $l) {
			$out[] = ['id' => (int)$l->getId(), 'nodeId' => (int)$l->getNodeId(), 'addedBy' => $l->getAddedBy(), 'createdAt' => $l->getCreatedAt()->format('c')];
		}
		return $this->ok(['links' => $out]);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function addTaskLink(int $id): JSONResponse
	{
		$t = $this->tasks->mustGet($id);
		$this->org((int)$t->getOrgId());
		$nodeId = $this->strictId($this->request->getParam('nodeId')) ?? 0;
		$lm = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskLinkMapper::class);
		if (count($lm->findByTask($id)) >= 20) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('cap', 'links');
		}
		// node must resolve inside the org's doc tree — foreign nodes are
		// a uniform reject, never a cross-org link (NN-FT08 inherited).
		\OCP\Server::get(\OCA\KanzleiCheck\Service\DocumentService::class)->documentNodeForOrg((int)$t->getOrgId(), $nodeId);
		$lm = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskLinkMapper::class);
		$l = $lm->findByTaskAndNode($id, $nodeId);
		if ($l === null) {
			$l = new \OCA\KanzleiCheck\Db\TaskLink();
			$l->setTaskId($id);
			$l->setNodeId($nodeId);
			$l->setAddedBy($this->staffUid);
			$l->setCreatedAt(new \DateTimeImmutable());
			try {
				$l = $lm->insert($l);
			} catch (\OCP\DB\Exception $e) {
				if ($e->getReason() !== \OCP\DB\Exception::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
					throw $e;
				}
				$l = $lm->findByTaskAndNode($id, $nodeId);
			}
		}
		$this->audit->log($this->staffUid, 'tlink.add', 'task', $id, ['taskId' => $id, 'nodeId' => $nodeId, 'actor' => $this->staffUid]);
		return $this->ok(['link' => ['id' => $l !== null ? (int)$l->getId() : 0, 'nodeId' => $nodeId]], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function removeTaskLink(int $id, int $nodeId): JSONResponse
	{
		$t = $this->tasks->mustGet($id);
		$this->org((int)$t->getOrgId());
		$lm = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskLinkMapper::class);
		$l = $lm->findByTaskAndNode($id, $nodeId);
		if ($l === null) {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
		}
		$lm->delete($l);
		$this->audit->log($this->staffUid, 'tlink.remove', 'task', $id, ['taskId' => $id, 'nodeId' => $nodeId, 'actor' => $this->staffUid]);
		return new JSONResponse(null, 204);
	}

	// ── TW-03 template CRUD ──────────────────────────────────────────

	private function tplFromParams(\OCA\KanzleiCheck\Db\TaskTemplate $t, array $p, ?int $orgId): void
	{
		$kind = in_array($p['kind'] ?? 'task', ['task', 'checklist'], true) ? $p['kind'] : 'task';
		$title = trim((string)($p['title'] ?? ''));
		if ($title === '' || mb_strlen($title) > 190) {
			throw \OCA\KanzleiCheck\Exception\ValidationException::field('title', 'required');
		}
		$t->setOrgId($orgId);
		$t->setKind($kind);
		$t->setTitle($title);
		$fields = $p['fields'] ?? null;
		$t->setFields(is_array($fields) ? (string)json_encode(array_intersect_key($fields, array_flip(['note', 'priority', 'assignee', 'portalVisibility', 'dueOffsetDays']))) : null);
		$cl = $p['checklist'] ?? null;
		$t->setChecklist(is_array($cl) ? (string)json_encode(array_slice($cl, 0, \OCA\KanzleiCheck\Service\TaskChecklistService::MAX_ITEMS)) : null);
		if (isset($p['enabled'])) {
			$t->setEnabled($p['enabled'] !== '0' && $p['enabled'] !== false);
		}
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function createTaskTemplate(int $id): JSONResponse
	{
		$this->org($id);
		$m = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskTemplateMapper::class);
		$t = new \OCA\KanzleiCheck\Db\TaskTemplate();
		$this->tplFromParams($t, $this->request->getParams(), $id);
		$t->setBuiltin(false);
		// a freshly created preset is usable right away — enabled unless
		// the caller explicitly disabled it.
		if (!isset($this->request->getParams()['enabled'])) {
			$t->setEnabled(true);
		}
		$t->setRevision(1);
		$t->setCreatedAt(new \DateTimeImmutable());
		$t = $m->insert($t);
		$this->audit->log($this->staffUid, 'task.template.create', 'org', $id, ['templateId' => (int)$t->getId()]);
		return $this->ok(['template' => $this->tplDto($t)], 201);
	}

	#[NoAdminRequired] #[NoCSRFRequired]
	public function updateTaskTemplate(int $id): JSONResponse
	{
		$m = \OCP\Server::get(\OCA\KanzleiCheck\Db\TaskTemplateMapper::class);
		$t = $m->find($id);
		// org rows → staff door on that org; global/builtin → App-Admin
		// (same write-door law as rules, spec §5 TW-04/TW-03).
		if ($t === null) {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
		}
		$forOrg = $this->strictId($this->request->getParam('forOrg'));
		if ($t->getOrgId() === null && $forOrg !== null) {
			// AC-TW03-3: DISABLE a global preset for ONE org — an org-scoped
			// shadow row, never an edit of the shared preset. Works for
			// admins too: forOrg means "org-scoped intent".
			$orgId = $forOrg;
			$this->org($orgId);
			if (($this->request->getParam('enabled') ?? '1') !== '0') {
				throw new \OCA\KanzleiCheck\Exception\NotFoundException(); // only disable crosses the door
			}
			$shadow = new \OCA\KanzleiCheck\Db\TaskTemplate();
			$shadow->setOrgId($orgId);
			$shadow->setShadowOf((int)$t->getId());
			$shadow->setKind($t->getKind());
			$shadow->setTitle($t->getTitle());
			$shadow->setEnabled(false);
			$shadow->setBuiltin(false);
			$shadow->setRevision(1);
			$shadow->setCreatedAt(new \DateTimeImmutable());
			$shadow = $m->insert($shadow);
			$this->audit->log($this->staffUid, 'task.template.disable', 'org', $orgId, ['templateId' => (int)$t->getId()]);
			return $this->ok(['template' => $this->tplDto($shadow)]);
		}
		if ($t->getOrgId() === null) {
			if (!$this->staffIsAdmin) {
				throw new \OCA\KanzleiCheck\Exception\NotFoundException(); // uniform — no global-template oracle
			}
		} else {
			$this->org((int)$t->getOrgId());
		}
		// fail-closed CAS on revision
		if ((int)$t->getRevision() !== $this->intParam('revision', -1)) {
			throw new \OCA\KanzleiCheck\Exception\ConflictException('CONFLICT');
		}
		$this->tplFromParams($t, $this->request->getParams(), $t->getOrgId());
		$t->setRevision((int)$t->getRevision() + 1);
		$m->update($t);
		return $this->ok(['template' => $this->tplDto($t)]);
	}
}
