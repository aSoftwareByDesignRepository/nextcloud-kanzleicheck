<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Controller;

use OCA\KanzleiCheck\AppInfo\Application;
use OCA\KanzleiCheck\ConfigTransfer\TransferReceiptStore;
use OCA\KanzleiCheck\Settings\SettingsSectionCatalog;
use OCA\KanzleiCheck\Support\AssetRegistrar;
use OCA\KanzleiCheck\Support\SupportUsLinks;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\RedirectResponse;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\IConfig;
use OCP\IGroupManager;
use OCP\IL10N;
use OCP\IRequest;
use OCP\IURLGenerator;
use OCP\IUserSession;
use OCP\Util;

/** Staff app shell — access door enforced by StaffAccessMiddleware. */
class PageController extends Controller implements \OCA\KanzleiCheck\Contracts\StaffContextAware
{
	use ApiTrait;

	public string $staffUid = '';
	public bool $staffIsAdmin = false;

	/** SPA views rendered inside the shell — id => IconCatalog name.
	 *  UX-11: requests + holds + forms merged into one Intake surface; the
	 *  old ids stay routable (LEGACY_VIEWS) so stored bookmarks and mailed
	 *  deep links land on the right tab instead of 404ing. */
	private const VIEWS = [
		'overview' => 'home',
		'inbox' => 'inbox',
		'board' => 'clipboard-list',
		'intake' => 'file-check',
		'orgs' => 'users',
	];

	/** Retired view ids → intake tab (SPA resolves ?tab=). */
	private const LEGACY_VIEWS = ['requests', 'holds', 'forms'];

	/** Live settings pages. Catalog: SettingsSectionCatalog.
	 * 'transfer' and 'about' are server-rendered; the rest mount the SPA.
	 * access, documents and diagnostics are retired URLs that redirect to general. */

	public function setStaffContext(string $uid, bool $isAppAdmin): void
	{
		$this->staffUid = $uid;
		$this->staffIsAdmin = $isAppAdmin;
	}

	public function __construct(
		string $appName,
		IRequest $request,
		private readonly TransferReceiptStore $transferReceipts,
		private readonly IGroupManager $groupManager,
		private readonly IUserSession $userSession,
		private readonly IURLGenerator $urlGenerator,
		private readonly IL10N $l,
		private readonly IConfig $config,
	) {
		parent::__construct($appName, $request);
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function index(): TemplateResponse|RedirectResponse
	{
		$view = $this->strParam('view', 'overview');
		// Personen used to be its own sidebar item. Admins land on the
		// Mandanten pill; everyone else never sees that list.
		if ($view === 'people') {
			if ($this->staffIsAdmin) {
				return new RedirectResponse(
					$this->urlGenerator->linkToRoute('kanzleicheck.page.index') . '?view=orgs&tab=people'
				);
			}
			$view = 'overview';
		}
		// Einreichungen used to be its own sidebar item. The file queue is
		// the first pill on Eingang.
		if ($view === 'uploads') {
			return new RedirectResponse(
				$this->urlGenerator->linkToRoute('kanzleicheck.page.index') . '?view=intake&tab=files'
			);
		}
		if (in_array($view, self::LEGACY_VIEWS, true)) {
			$view = 'intake';
		}
		if (!isset(self::VIEWS[$view])) {
			$view = 'overview';
		}
		return $this->page($view, $this->viewLabel($view), self::VIEWS[$view]);
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function settings(string $section = ''): TemplateResponse|RedirectResponse
	{
		$generalUrl = $this->urlGenerator->linkToRoute(
			'kanzleicheck.page.settings',
			['section' => SettingsSectionCatalog::DEFAULT_SECTION]
		);
		$retired = SettingsSectionCatalog::retiredLocation($generalUrl, $section);
		if ($retired !== null) {
			return new RedirectResponse($retired);
		}
		if ($section === '' || !SettingsSectionCatalog::isLive($section)) {
			return new RedirectResponse($generalUrl);
		}
		$isAdmin = $this->staffIsAdmin;
		if ($section === 'transfer' && $isAdmin) {
			$uid = $this->staffUid !== ''
				? $this->staffUid
				: (string)($this->userSession->getUser()?->getUID() ?? '');
			return $this->page('settings', $this->sectionLabel($section), 'download', [
				'pageTemplate' => 'parts/settings/transfer.php',
				'settingsSection' => $section,
				'pageScript' => '',
				'styles' => ['common/transfer'],
				'scripts' => ['transfer-bridge', 'transfer'],
				'params' => [
					'isSystemAdmin' => $uid !== '' && $this->groupManager->isAdmin($uid),
					'transferLastReceipt' => $this->transferReceipts->lastReceipt(),
					'pageHelp' => $this->l->t('Download all settings, catalogues and business data as one encrypted file — then import it on your production instance.'),
				],
			]);
		}
		if ($section === 'about') {
			return $this->page('settings', $this->sectionLabel($section), 'info', [
				'pageTemplate' => 'parts/settings/about.php',
				'settingsSection' => $section,
				'pageScript' => '',
				'params' => [
					'pageHelp' => $this->l->t('The people who made this app possible.'),
					'supportUsLinks' => new SupportUsLinks(
						'KanzleiCheck',
						true,
						$this->urlGenerator->linkToRoute('kanzleicheck.page.settings', ['section' => 'license'])
					),
				],
			]);
		}
		// SPA-rendered settings sections — the SPA boots into this section and
		// shows its no-access card for non-admins (requireAdmin stays on the API).
		return $this->page('settings', $this->sectionLabel($section), SettingsSectionCatalog::SECTIONS[$section], [
			'settingsSection' => $section,
			'spaView' => 'settings',
		]);
	}

	/** Print-proof page (US-P23): hash-bound decision record, printable. */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function approvalProof(int $id): TemplateResponse
	{
		$a = \OCP\Server::get(\OCA\KanzleiCheck\Db\ApprovalMapper::class)->find($id);
		if ($a === null) {
			throw new \OCA\KanzleiCheck\Exception\NotFoundException();
		}
		$actors = \OCP\Server::get(\OCA\KanzleiCheck\Service\ActorResolver::class);
		return new TemplateResponse(Application::APP_ID, 'staff/approval-proof', [
			'id' => (int)$a->getId(), 'fileName' => $a->getFileName(), 'sha' => $a->getFileSha256(),
			'state' => $a->getState(), 'requestedBy' => $actors->displayName($a->getRequestedBy()),
			'requestedAt' => $a->getRequestedAt()->format('d.m.Y H:i'),
			'decidedBy' => $a->getDecidedBy() !== null ? $actors->displayName($a->getDecidedBy()) : null,
			'decidedAt' => $a->getDecidedAt()?->format('d.m.Y H:i'),
			'method' => $a->getConfirmMethod(), 'reason' => $a->getReason(),
		]);
	}

	private function viewLabel(string $view): string
	{
		return match ($view) {
			'inbox' => $this->l->t('Messages'),
			'board' => $this->l->t('Tasks'),
			'intake' => $this->l->t('Intake'),
			'orgs' => $this->l->t('Clients'),
			default => $this->l->t('Overview'),
		};
	}

	private function sectionLabel(string $section): string
	{
		return match ($section) {
			'access' => $this->l->t('Access'),
			'general' => $this->l->t('General'),
			'documents' => $this->l->t('Documents'),
			'mail' => $this->l->t('Inbound e-mail'),
			'license' => $this->l->t('License'),
			'diagnostics' => $this->l->t('Diagnostics'),
			'transfer' => $this->l->t('Transfer'),
			'about' => $this->l->t('About this project'),
			default => $section,
		};
	}

	/**
	 * Shared page builder — every staff page funnels through here so the
	 * check-shell chrome (sidebar nav groups, settings nav, help footer,
	 * role strip, assets) never diverges between pages.
	 *
	 * @param array{pageTemplate?:string,pageScript?:string,spaView?:string,
	 *   settingsSection?:string,styles?:list<string>,scripts?:list<string>,
	 *   params?:array<string,mixed>} $opt
	 */
	private function page(string $pageId, string $title, string $icon, array $opt = []): TemplateResponse
	{
		// Draft-formatting paint mirror for the chat composer — app-owned,
		// must precede pages/staff-app (registrar itself is a synced pack).
		if (is_file(__DIR__ . '/../../js/chat-paint.js')) {
			Util::addScript(Application::APP_ID, 'chat-paint');
		}
		// Grouping, tail, and “can this send?” — same module the guest portal uses.
		if (is_file(__DIR__ . '/../../js/chat-transcript.js')) {
			Util::addScript(Application::APP_ID, 'chat-transcript');
		}
		if (is_file(__DIR__ . '/../../js/staff-directory.js')) {
			Util::addScript(Application::APP_ID, 'staff-directory');
		}
		if (is_file(__DIR__ . '/../../js/staff-intake.js')) {
			Util::addScript(Application::APP_ID, 'staff-intake');
		}
		AssetRegistrar::register($opt['pageScript'] ?? 'staff-app');
		Util::addHeader('link', [
			'rel' => 'icon',
			'type' => 'image/png',
			'sizes' => '64x64',
			'href' => $this->urlGenerator->imagePath(Application::APP_ID, 'favicon.png'),
		]);
		Util::addHeader('link', [
			'rel' => 'icon',
			'type' => 'image/svg+xml',
			'sizes' => 'any',
			'href' => $this->urlGenerator->imagePath(Application::APP_ID, 'favicon.svg'),
		]);
		foreach ($opt['styles'] ?? [] as $s) {
			Util::addStyle(Application::APP_ID, $s);
		}
		foreach ($opt['scripts'] ?? [] as $s) {
			Util::addScript(Application::APP_ID, $s);
		}

		$indexUrl = $this->urlGenerator->linkToRoute('kanzleicheck.page.index');
		$items = [];
		foreach (self::VIEWS as $id => $itemIcon) {
			$items[] = [
				'id' => $id,
				'label' => $this->viewLabel($id),
				'href' => $indexUrl . '?view=' . $id,
				'icon' => $itemIcon,
				'active' => $pageId === $id,
			];
		}
		$navGroups = [[
			'label' => $this->l->t('Workspace'),
			'items' => $items,
		]];

		$activeSection = (string)($opt['settingsSection'] ?? '');
		$settingsNav = [];
		$settingsSectionLabels = [];
		$settingsSectionUrls = [];
		foreach (SettingsSectionCatalog::SECTIONS as $sec => $secIcon) {
			if (!$this->staffIsAdmin && $sec !== 'about') {
				continue;
			}
			$href = $this->urlGenerator->linkToRoute('kanzleicheck.page.settings', ['section' => $sec]);
			$settingsNav[] = [
				'id' => 'settings-' . $sec,
				'label' => $this->sectionLabel($sec),
				'href' => $href,
				'icon' => $secIcon,
				'active' => $activeSection === $sec,
			];
			$settingsSectionLabels[$sec] = $this->sectionLabel($sec);
			$settingsSectionUrls[$sec] = $href;
		}

		$lang = method_exists($this->l, 'getLanguageCode') ? (string)$this->l->getLanguageCode() : 'en';
		$uid = $this->staffUid !== ''
			? $this->staffUid
			: (string)($this->userSession->getUser()?->getUID() ?? '');
		$timezone = $uid !== ''
			? (string)$this->config->getUserValue($uid, 'core', 'timezone', 'UTC')
			: 'UTC';

		return new TemplateResponse(Application::APP_ID, 'staff/main', array_merge([
			'appId' => Application::APP_ID,
			'pageId' => (string)($opt['spaView'] ?? $pageId),
			'hideScopeStrip' => (string)($opt['spaView'] ?? $pageId) !== 'overview',
			'pageTitle' => $title,
			'pageHelp' => '',
			'pageIcon' => $icon,
			'pageTemplate' => $opt['pageTemplate'] ?? '',
			'settingsSection' => $activeSection,
			'roleLabel' => $this->staffIsAdmin ? $this->l->t('App admin') : $this->l->t('Staff'),
			'brandIcon' => 'shield',
			'brandTitle' => $this->l->t('KanzleiCheck'),
			'brandSubtitle' => $this->l->t('Client portal'),
			'navGroups' => $navGroups,
			'settingsNav' => $settingsNav,
			'settingsSectionLabels' => $settingsSectionLabels,
			'kzcRequestedSection' => $activeSection,
			'footerPartial' => \dirname(__DIR__, 2) . '/templates/parts/feedback-nav-footer.php',
			'appFeedbackCssPrefix' => 'kzc',
			'urls' => ['home' => $indexUrl, 'settingsSections' => $settingsSectionUrls],
			'clientHints' => [
				'locale' => $lang,
				'htmlLang' => $lang,
				'timezone' => $timezone,
			],
		], $opt['params'] ?? []));
	}
}
