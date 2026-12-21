#!/usr/bin/env node
/**
 * Settings layout: the first section's sentence is the page lead and its
 * fields are not wrapped in a card. Later sections stay cards.
 *
 * Run: node tests/js/settings-layout.contract.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'js', 'pages', 'staff-app.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'app.css'), 'utf8');
const about = fs.readFileSync(path.join(root, 'templates', 'parts', 'settings', 'about.php'), 'utf8');
const page = fs.readFileSync(path.join(root, 'lib', 'Controller', 'PageController.php'), 'utf8');

let failures = 0;
function assert(cond, msg) {
	if (!cond) {
		failures += 1;
		process.stderr.write('FAIL: ' + msg + '\n');
	}
}

const start = src.indexOf('async function vSettings(');
const end = src.indexOf('async function vHolds(', start);
assert(start > 0 && end > start, 'vSettings() is present');
const fn = src.slice(start, end);

assert(fn.includes('SETTINGS_LEADS[sec]()'), 'the first section sentence is passed to chrome() as the page lead');
assert(fn.includes("sectionCard(t('Appearance & preset')"), 'appearance is a card on general');
assert(fn.includes("'kzc-settings-appearance'"), 'general renders the appearance section');
const atlas = fs.readFileSync(path.join(root, 'tests', 'e2e', 'atlas-rendered-surface.contract.spec.js'), 'utf8');
assert(atlas.includes('#kzc-settings-appearance'), 'the rendered-surface contract waits for the section general actually renders');
assert(!atlas.includes('.kzc-settings-block'), 'that contract does not wait for a block general no longer renders');
assert(fn.includes("sectionCard(t('Access')"), 'the door is the first grey-header section on general');
assert(fn.includes("'kzc-settings-access'"), 'the retired access address lands on that section');
assert(fn.includes("sectionCard(t('Documents')"), 'documents is a section on general');
assert(fn.includes('docsFolderTemplateSuggestion') && fn.includes('docsWritablePathsSuggestion'), 'the preset starter layout reaches the tree editor');
assert(fn.includes('id="s-fsuggest"') && fn.includes("t('Insert suggested layout')"), 'the suggested-layout button renders');
assert(fn.includes('linesToTree(cur.t.concat(suggT),cur.w.concat(suggW))'), 'inserting the suggestion merges without dropping existing folders');
assert(fn.includes('kzc-ftree__twist') && fn.includes('kzc-ftree__label') && fn.includes('aria-expanded'), 'the tree renders explorer rows with disclosure triangles');
assert(fn.includes('kzc-form-actions') && fn.includes('id="s-fadd"'), 'Add/Insert buttons sit in the canonical actions row');
assert(!fn.includes('kzc-btn--sm" id="s-fadd"'), 'bare kzc-btn variant-less buttons are gone from the tree toolbar');
assert(fn.includes("sectionCard(t('Diagnostics')"), 'diagnostics is a section on general');
assert(!fn.includes("sec==='documents'") && !fn.includes("sec==='diagnostics'"), 'retired sections are not their own pages');
assert(fn.includes('diag.data.cron&&diag.data.outbox&&diag.data.docsRoot&&diag.data.license'), 'a partial health payload does not throw');
assert(src.includes('SETTINGS_LANDING[location.hash]'), 'bookmark landing uses the hash allowlist');
assert(!src.includes('querySelector(location.hash)'), 'the hash is never a selector');
assert(fn.includes('landSettingsHash()'), 'general scrolls to a retired bookmark after the sections exist');
assert(!fn.includes("card(t('Inbound e-mail')"), 'mail is not a card');
assert(!fn.includes("card(t('License')"), 'the license summary is not a card');
assert(!fn.includes("card(t('Runtime')"), 'the poll interval is not a card');
assert(fn.includes("sectionCard(t('Sign-in')"), 'sign-in is a grey-header section under access');
const generalFn = fn.slice(fn.indexOf("if(sec==='general')"), fn.indexOf("}else if(sec==='mail')"));
assert(generalFn.includes('id="kzc-settings-save"'), 'general has one floating save');
assert(generalFn.includes('id="kzc-settings-dirty"') && generalFn.includes("t('Unsaved changes!')"), 'the save bar can say the page is dirty');
assert(css.includes('.kzc-savebar{') && css.includes('background:var(--color-main-background)'), 'the save bar uses the page background');
assert(css.includes('.kzc-savebar__hint{') && css.includes('background:var(--color-warning)'), 'the unsaved hint is a warning banner');
assert(!generalFn.includes('saveBtn('), 'general sections do not keep their own save buttons');
assert(generalFn.includes("t('Preview template')") && generalFn.includes("t('Apply template to all clients')"), 'template preview and apply stay on the documents card');
assert(fn.includes("card(t('Mobile seats')"), 'mobile seats stays a card');
assert((fn.match(/settingsBlock\(\)/g) || []).length === 2, 'mail and license keep an unwrapped first section');
assert((fn.match(/kzc-settings-grid/g) || []).length === 7, 'every settings form with fields uses the two-column grid');
assert(
	src.includes("const PRESET_LABEL={generic:()=>t('Generic'),tax_office:()=>t('Tax advisory'),agency:()=>t('Agency'),property:()=>t('Property management'),it_service:()=>t('IT service')};"),
	'industry options are localized labels'
);
assert(fn.includes('new Option(presetLabel(p),p)'), 'the saved preset value stays the id');
const de = JSON.parse(fs.readFileSync(path.join(root, 'l10n', 'de.json'), 'utf8')).translations;
const deJs = fs.readFileSync(path.join(root, 'l10n', 'de.js'), 'utf8');
assert(de['Tax advisory'] === 'Steuerberatung' && de.Agency === 'Agentur' && de['Property management'] === 'Hausverwaltung' && de['IT service'] === 'IT-Service' && de['Industry (preset)'] === 'Branche', 'German preset names');
assert(deJs.includes('"Tax advisory" : "Steuerberatung"') && deJs.includes('"Industry (preset)" : "Branche"'), 'the served German catalog has the preset names');
assert(css.includes('.kzc-settings-grid'), 'the access grid is styled');
assert(css.includes('#kzc-settings-access,#kzc-settings-signin,#kzc-settings-documents,#kzc-settings-diagnostics{scroll-margin-top'), 'a bookmarked section clears the top of the scrollport');
const catalog = fs.readFileSync(path.join(root, 'lib', 'Settings', 'SettingsSectionCatalog.php'), 'utf8');
assert(catalog.includes("'access' => 'kzc-settings-access'") && catalog.includes("'documents' => 'kzc-settings-documents'") && catalog.includes("'diagnostics' => 'kzc-settings-diagnostics'"), 'retired slugs map to fixed fragments');
const live = catalog.slice(catalog.indexOf('const SECTIONS'), catalog.indexOf('const RETIRED'));
assert(live.includes("'general'") && !live.includes("'access'") && !live.includes('documents') && !live.includes('diagnostics'), 'access, documents and diagnostics are not live pages');
assert(page.includes('SettingsSectionCatalog::retiredLocation'), 'the controller redirects retired settings urls');
assert(page.includes("=> $this->l->t('General')"), 'the combined page is named General');
assert(css.includes('.kzc-form.kzc-settings-form > .kzc-actions') && css.includes('(var(--kzc-space-3, 12px) - var(--kzc-space-6, 32px)) / 2'), 'the gap above Save is half the settings form gap plus actions margin');
const surfaces = fs.readFileSync(path.join(root, 'css', 'common', 'surfaces.css'), 'utf8');
assert(/\.kzc-check \{[^}]*border:\s*1px solid var\(--kzc-control-border\)/.test(surfaces), 'checkbox chips keep the canonical resting border');
assert(!/\.kzc-check \{[^}]*border:\s*0/.test(surfaces), 'the chip class is not forked into plain row styling');
assert(src.includes('class="kzc-checkbox-row"'), 'ordinary boolean rows use the separate checkbox-row contract');

const sponsorOpen = about.match(/<section[^>]*id="kzc-about-sponsor-card"[^>]*>/);
assert(sponsorOpen && sponsorOpen[0].includes('kzc-settings-block'), 'the sponsor block is not a card');
assert(sponsorOpen && !sponsorOpen[0].includes('kzc-card '), 'the sponsor wrapper has no card class');
assert(!about.slice(0, about.indexOf('id="kzc-about-oss-h"')).includes('The people who made this app possible.'), 'the sponsor sentence is not repeated in the block');
assert(page.includes("pageHelp' => $this->l->t('The people who made this app possible.')"), 'about puts that sentence under the page title');
assert(
	page.includes("pageHelp' => $this->l->t('Download all settings, catalogues and business data as one encrypted file — then import it on your production instance.')"),
	'transfer puts the export sentence under the page title'
);
assert(css.includes('#kzc-transfer-export-card.kzc-card'), 'the synced export card is unboxed in app CSS');
assert(css.includes('#kzc-transfer-export-card > .kzc-section__header .kzc-section__sub{display:none;}'), 'the export subtitle is not shown twice');

if (failures) {
	process.stderr.write(failures + ' failed\n');
	process.exit(1);
}
process.stdout.write('settings-layout contract ok\n');
