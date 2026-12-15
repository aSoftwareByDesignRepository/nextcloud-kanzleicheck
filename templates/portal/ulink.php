<?php
/** Third-party upload page (US-P29): label + dropzone + upload only. */
$appId = 'kanzleicheck';
style($appId, 'common/tokens');
style($appId, 'app');
style($appId, 'portal');
script($appId, 'portal-ulink');
$svg = static function (string $paths): string {
	return '<svg class="kzc-icon" aria-hidden="true" focusable="false" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' . $paths . '</svg>'; // guestcss:ok icon self-sizes via width/height + currentColor inside .kzc-drop
};
?>
<div class="kzc-stripe" aria-hidden="true"></div>
<div id="kzc-portal" class="kzc-portal">
	<main class="kzc-card" aria-labelledby="kzc-ulink-title">
		<h1 id="kzc-ulink-title" class="kzc-title"><?php p($l->t('Upload files')); ?></h1>
		<p class="kzc-muted"><?php p($_['label'] ?? ''); ?><?php if (!empty($_['orgName'])) { p(' — ' . $_['orgName']); } ?></p>
		<form id="kzc-ulink-form" class="kzc-form" novalidate>
			<span class="kzc-label" id="kzc-ulink-label"><?php p($l->t('Files')); ?></span>
			<div id="kzc-ulink-drop" class="kzc-drop" role="button" tabindex="0" aria-labelledby="kzc-ulink-label kzc-ulink-drop-text">
				<?php print_unescaped($svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>')); ?>
				<span id="kzc-ulink-drop-text"><?php p($l->t('Drag files here or click to choose')); ?></span>
				<input type="file" id="kzc-ulink-file" multiple hidden />
			</div>
			<span class="kzc-field-error" data-for="kzc-ulink-file" role="alert" hidden></span>
			<ul id="kzc-ulink-list" class="kzc-uplist" hidden></ul>
			<button type="submit" class="kzc-btn kzc-btn--primary" id="kzc-ulink-btn" disabled><?php p($l->t('Upload')); ?></button>
		</form>
		<div id="kzc-ulink-status" role="status" aria-live="polite" class="kzc-status"></div>
	</main>
</div>
