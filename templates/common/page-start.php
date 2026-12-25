<?php
/**
 * KanzleiCheck page chrome — design-system Check-family shell.
 * Shared component: apps/_shared/check-shell (synced — do not edit in-app).
 *
 * @var array $_
 * @var \OCP\IL10N $l
 *
 * Expected params:
 *   pageId, pageTitle, pageHelp, pageIcon (IconCatalog name),
 *   roleLabel (scope-strip badge), urls.home (breadcrumb root),
 *   navGroups (list of {label, items}), settingsNav (optional),
 *   clientHints {locale, htmlLang, timezone}, hideScopeStrip (optional)
 */

use OCA\KanzleiCheck\Service\IconCatalog;

$pageId = (string)($_['pageId'] ?? 'home');
$pageTitle = (string)($_['pageTitle'] ?? $l->t('KanzleiCheck'));
$pageHelp = (string)($_['pageHelp'] ?? '');
$pageIcon = (string)($_['pageIcon'] ?? 'home');
$roleLabel = (string)($_['roleLabel'] ?? $l->t('Member'));
$appTitle = (string)($_['brandTitle'] ?? $l->t('KanzleiCheck'));
$urls = $_['urls'] ?? [];
$clientHints = $_['clientHints'] ?? ['locale' => 'en-US', 'htmlLang' => 'en-US', 'timezone' => 'UTC'];
$htmlLang = (string)($clientHints['htmlLang'] ?? 'en-US');
$locale = (string)($clientHints['locale'] ?? $htmlLang);
$timezone = (string)($clientHints['timezone'] ?? 'UTC');
$settingsSection = (string)($_['settingsSection'] ?? '');
$urlsJson = htmlspecialchars(json_encode($urls, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), ENT_QUOTES, 'UTF-8');
$glossary = (array)($_['glossary'] ?? []);
$glossaryJson = htmlspecialchars(json_encode($glossary, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), ENT_QUOTES, 'UTF-8');
$homeUrl = (string)($urls['home'] ?? '#');

include __DIR__ . '/navigation.php';
?>
<div id="app-content" class="kzc-app kzc-app--<?php p($pageId); ?>"
	lang="<?php p($htmlLang); ?>"
	data-locale="<?php p($locale); ?>"
	data-kzc-page="<?php p($pageId); ?>"
	data-kzc-timezone="<?php p($timezone); ?>"
	data-kzc-settings-section="<?php p($settingsSection); ?>"
	data-kzc-urls="<?php print_unescaped($urlsJson); ?>"
	data-kzc-glossary="<?php print_unescaped($glossaryJson); ?>">
	<div id="kzc-live-region" class="kzc-sr-only" role="status" aria-live="polite" aria-atomic="true"></div>
	<div id="kzc-alert-region" class="kzc-sr-only" role="alert" aria-live="assertive" aria-atomic="true"></div>
	<div id="app-content-wrapper" class="kzc-shell">
		<main id="kzc-main-content" class="kzc-main" tabindex="-1" aria-labelledby="kzc-page-title">
			<!-- Page header lives INSIDE <main>: the page title and its actions are
			     main content, and a <header> here is not a banner landmark (no
			     duplicate banner with NC #header). Keeping it inside the main
			     landmark also keeps every node in a landmark (axe region/RGAA
			     9.2.1) without adding a second named landmark. The skip link is
			     the first focusable control of the page body (the nav skip link
			     lives inside #app-navigation). -->
			<div class="kzc-page-header" aria-labelledby="kzc-page-title">
				<a class="kzc-skip-link" href="#kzc-main-content"><?php p($l->t('Skip to main content')); ?></a>
				<div class="kzc-page-header__top">
					<?php require __DIR__ . '/nav-toggle.php'; ?>
					<nav class="kzc-breadcrumb" aria-label="<?php p($l->t('Breadcrumb')); ?>">
						<ol class="kzc-breadcrumb__list">
							<li class="kzc-breadcrumb__item">
								<a class="kzc-breadcrumb__link" href="<?php p($homeUrl); ?>"><?php p($appTitle); ?></a>
							</li>
							<li class="kzc-breadcrumb__item kzc-breadcrumb__item--current" aria-current="page">
								<span class="kzc-breadcrumb__current"><?php p($pageTitle); ?></span>
							</li>
						</ol>
					</nav>
				</div>
				<div class="kzc-page-header__main">
					<div class="kzc-page-header__icon" aria-hidden="true">
						<?php print_unescaped(IconCatalog::render($pageIcon, 'kzc-page-header__icon-svg')); ?>
					</div>
					<div class="kzc-page-header__text">
						<h1 id="kzc-page-title" class="kzc-page-title"><?php p($pageTitle); ?></h1>
						<?php if ($pageHelp !== ''): ?>
							<p class="kzc-page-header__lead"><?php p($pageHelp); ?></p>
						<?php endif; ?>
					</div>
					<div id="kzc-page-actions" class="kzc-page-header__actions">
						<?php foreach (($_['pageActions'] ?? []) as $action): ?>
							<?php
							$aClass = 'kzc-btn ' . (!empty($action['danger']) ? 'kzc-btn--danger' : (!empty($action['primary']) ? 'kzc-btn--primary' : 'kzc-btn--secondary'));
							?>
							<?php if (!empty($action['href'])): ?>
								<a class="<?php p($aClass); ?>" href="<?php p($action['href']); ?>"
									<?php if (!empty($action['id'])): ?>id="<?php p($action['id']); ?>"<?php endif; ?>>
									<?php if (!empty($action['icon'])): ?><?php print_unescaped(IconCatalog::render((string)$action['icon'])); ?><?php endif; ?>
									<?php p($action['label']); ?>
								</a>
							<?php else: ?>
								<button type="button" class="<?php p($aClass); ?>"
									<?php if (!empty($action['id'])): ?>id="<?php p($action['id']); ?>"<?php endif; ?>>
									<?php if (!empty($action['icon'])): ?><?php print_unescaped(IconCatalog::render((string)$action['icon'])); ?><?php endif; ?>
									<?php p($action['label']); ?>
								</button>
							<?php endif; ?>
						<?php endforeach; ?>
					</div>
				</div>
				<?php if (empty($_['hideScopeStrip'])): ?>
				<div class="kzc-scope-strip" aria-label="<?php p($l->t('Active session context')); ?>">
					<span class="kzc-scope-strip__label"><?php p($l->t('Role')); ?></span>
					<span class="kzc-badge kzc-badge--neutral kzc-scope-strip__badge"><?php p($roleLabel); ?></span>
					<span class="kzc-scope-strip__sep" aria-hidden="true">·</span>
					<span class="kzc-scope-strip__label"><?php p($l->t('Timezone')); ?></span>
					<span class="kzc-scope-strip__value"><?php p($timezone); ?></span>
				</div>
				<?php endif; ?>
			</div>
