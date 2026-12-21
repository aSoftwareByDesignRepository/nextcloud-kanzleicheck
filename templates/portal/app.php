<?php
/**
 * Logged-in client shell. Sidebar on wide screens, Menu drawer below 1024px.
 * Sections come from PortalSectionCatalog. The sign-in card is a different template.
 */
use OCA\KanzleiCheck\Portal\PortalSectionCatalog;
use OCA\KanzleiCheck\Service\IconCatalog;

$appId = 'kanzleicheck';
style($appId, 'common/tokens');
style($appId, 'common/notification-surfaces');
style($appId, 'common/view-components');
style($appId, 'app');
style($appId, 'portal');
script($appId, 'common/app-feedback');
script($appId, 'common/toasts');
script($appId, 'common/view-components');
script($appId, 'common/check-dates');
script($appId, 'common/dates');
script($appId, 'portal-nav');
script($appId, 'portal-docs');
script($appId, 'portal-tasks');
script($appId, 'chat-paint');
script($appId, 'chat-transcript');
script($appId, 'portal-app');

$sections = PortalSectionCatalog::sections();
$sectionIds = PortalSectionCatalog::ids();
$chatSvg = '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>';
?>
<div class="kzc-stripe" aria-hidden="true"></div>
<a class="kzc-skip-link" href="#kzc-view"><?php p($l->t('Skip to main content')); ?></a>
<div id="kzc-live-region" class="kzc-sr-only" role="status" aria-live="polite" aria-atomic="true"></div>
<div id="kzc-alert-region" class="kzc-sr-only" role="alert" aria-live="assertive" aria-atomic="true"></div>
<div id="kzc-app" class="kzc-portal kzc-portal--app"
	data-csrf-cookie="<?php p($_['csrfCookie'] ?? 'kzc_csrf'); ?>"
	data-kzc-landing="<?php p($_['landing'] ?? 'start'); ?>"
	data-kzc-sections="<?php p(json_encode($sectionIds, JSON_THROW_ON_ERROR)); ?>">
	<nav id="kzc-portal-nav" class="kzc-nav" aria-label="<?php p($l->t('Portal sections')); ?>">
		<div class="kzc-brand">
			<span class="kzc-brand__icon" aria-hidden="true"><?php print_unescaped(IconCatalog::render('shield', 'kzc-brand__icon-svg')); ?></span>
			<div class="kzc-brand__text">
				<h2 class="kzc-brand__title">KanzleiCheck</h2>
				<p class="kzc-brand__subtitle"><?php p($l->t('Client portal')); ?></p>
			</div>
		</div>
		<div class="kzc-nav__body">
			<ul class="kzc-nav__list">
				<?php foreach ($sections as $section): ?>
					<?php
					$sid = (string)$section['id'];
					$icon = (string)$section['icon'];
					if (!isset($section['label']) || $sid === '' || $icon === '') {
						throw new \RuntimeException('portal section is incomplete');
					}
					?>
					<li class="kzc-nav__item">
						<button type="button" class="kzc-nav__link" data-view="<?php p($sid); ?>">
							<span class="kzc-nav__icon" aria-hidden="true"><?php
								if ($icon === 'chat') {
									print_unescaped('<svg class="kzc-icon" aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' . $chatSvg . '</svg>'); // l10n-ok: inline SVG markup is icon chrome, not user-facing prose.
								} elseif (!IconCatalog::has($icon)) {
									throw new \RuntimeException('portal section icon is missing: ' . $icon);
								} else {
									print_unescaped(IconCatalog::render($icon));
								}
							?></span>
							<span class="kzc-nav__label">
								<span class="kzc-nav__name"><?php p($l->t((string)$section['label'])); ?></span>
								<?php if ($sid === 'chat'): ?><span class="kzc-tab-badge" hidden></span><?php endif; ?>
							</span>
						</button>
					</li>
				<?php endforeach; ?>
			</ul>
		</div>
	</nav>
	<div class="kzc-portal__stage">
		<div class="kzc-portal__top">
			<button type="button" class="kzc-nav-toggle" id="kzc-portal-nav-toggle"
				aria-expanded="false" aria-controls="kzc-portal-nav"
				data-aria-label-open="<?php p($l->t('Toggle navigation menu')); ?>"
				data-aria-label-close="<?php p($l->t('Close navigation menu')); ?>">
				<?php print_unescaped(IconCatalog::render('menu', 'kzc-nav-toggle__icon')); ?>
				<span class="kzc-nav-toggle__label"><?php p($l->t('Menu')); ?></span>
			</button>
		</div>
		<main id="kzc-view" class="kzc-view" tabindex="-1">
			<noscript><p><?php p($l->t('This portal needs JavaScript.')); ?></p></noscript>
		</main>
	</div>
</div>
