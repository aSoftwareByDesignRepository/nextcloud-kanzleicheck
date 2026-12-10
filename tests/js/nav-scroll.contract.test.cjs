#!/usr/bin/env node
/**
 * Sidebar scroll survives a full page load.
 * The scrolling box is .kzc-nav__body, not #app-navigation.
 *
 * Run: node tests/js/nav-scroll.contract.test.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const php = fs.readFileSync(path.join(root, 'templates', 'common', 'navigation.php'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'common', 'navigation.css'), 'utf8');

let failures = 0;
function assert(cond, msg) {
	if (!cond) {
		failures += 1;
		process.stderr.write('FAIL: ' + msg + '\n');
	}
}

const bodyAt = php.indexOf('<div class="kzc-nav__body">');
const holdAt = php.indexOf('kzc-nav-scroll-pending');
const applyAt = php.lastIndexOf('kzc-nav-menu-scroll');
assert(bodyAt > 0, 'menu list is present');
assert(holdAt > 0 && holdAt < bodyAt, 'the menu is hidden before it is parsed when a scroll is saved');
assert(applyAt > bodyAt, 'the saved scroll is applied after the menu exists');
assert(php.includes('cspNonce'), 'inline scripts carry the CSP nonce');
assert(php.includes("menu.dataset.kzcNavScrollReady = '1'"), 'a later script can see the menu was already restored');
assert(
	css.includes('html.kzc-nav-scroll-pending #app-navigation.kzc-nav .kzc-nav__body'),
	'stylesheet hides the menu list while the scroll is pending',
);

const scripts = [...php.matchAll(/<script nonce="<\?php p\(\$_\['cspNonce'\] \?\? ''\); \?>">\s*([\s\S]*?)<\/script>/g)]
	.map((m) => m[1]);
assert(scripts.length === 2, 'hold script and restore script are both inline');

function classList() {
	const set = new Set();
	return {
		add(name) { set.add(name); },
		remove(name) { set.delete(name); },
		contains(name) { return set.has(name); },
	};
}

function match(node, sel) {
	if (sel === 'a') {
		return node.tag === 'a';
	}
	if (sel.startsWith('#')) {
		return node.id === sel.slice(1);
	}
	if (sel.startsWith('.')) {
		return node.className.split(/\s+/).includes(sel.slice(1));
	}
	const attr = sel.match(/^([a-z]+)\[([a-z-]+)="([^"]*)"\]$/);
	return Boolean(attr) && node.tag === attr[1] && node.attrs[attr[2]] === attr[3];
}

function makeNode(spec) {
	const node = {
		tag: spec.tag || 'div',
		id: spec.id || '',
		className: spec.className || '',
		attrs: spec.attrs || {},
		children: [],
		parent: null,
		dataset: {},
		listeners: [],
		rect: spec.rect || { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 },
		scrollTop: spec.scrollTop || 0,
		get clientHeight() {
			return node.rect.height || 0;
		},
		append(child) {
			child.parent = node;
			node.children.push(child);
			return child;
		},
		getBoundingClientRect() {
			return node.rect;
		},
		addEventListener(type, fn) {
			node.listeners.push({ type, fn });
		},
		matches(sel) {
			return match(node, sel);
		},
		closest(sel) {
			let cur = node;
			while (cur) {
				if (cur.matches && cur.matches(sel)) {
					return cur;
				}
				cur = cur.parent;
			}
			return null;
		},
		querySelector(sel) {
			for (const child of node.children) {
				if (child.matches(sel)) {
					return child;
				}
				const nested = child.querySelector(sel);
				if (nested) {
					return nested;
				}
			}
			return null;
		},
	};
	return node;
}

function boot(htmlReady, storage, scriptsToRun) {
	const documentElement = { classList: classList() };
	const byId = {};
	const docListeners = [];
	const document = {
		readyState: 'loading',
		documentElement,
		getElementById(id) {
			return byId[id] || null;
		},
		addEventListener(type, fn) {
			docListeners.push({ type, fn });
		},
	};
	const sessionStorage = {
		getItem(key) {
			if (storage.throwOnRead) {
				throw new Error('blocked');
			}
			return Object.prototype.hasOwnProperty.call(storage.data, key) ? storage.data[key] : null;
		},
		setItem(key, value) {
			if (storage.throwOnWrite) {
				throw new Error('blocked');
			}
			storage.data[key] = String(value);
		},
	};
	const ctx = vm.createContext({ document, sessionStorage, Number, String });
	if (htmlReady) {
		htmlReady(byId);
	}
	for (const src of scriptsToRun) {
		vm.runInContext(src, ctx);
	}
	return {
		documentElement,
		byId,
		reveal() {
			for (const listener of docListeners) {
				if (listener.type === 'DOMContentLoaded') {
					listener.fn();
				}
			}
		},
	};
}

const [hold, restore] = scripts;

{
	const storage = { data: { 'kzc-nav-menu-scroll': '420' } };
	const { documentElement } = boot(null, storage, [hold]);
	assert(documentElement.classList.contains('kzc-nav-scroll-pending'), 'a saved scroll hides the menu before paint');
}

{
	const storage = { data: {} };
	const { documentElement } = boot(null, storage, [hold]);
	assert(!documentElement.classList.contains('kzc-nav-scroll-pending'), 'a menu that starts at the top is never blanked');
}

function menuTree(byId, menuRect, itemRect) {
	const root = makeNode({ tag: 'nav', id: 'app-navigation', className: 'kzc-nav' });
	const menu = makeNode({
		tag: 'div',
		className: 'kzc-nav__body',
		rect: menuRect,
		scrollTop: 0,
	});
	const link = makeNode({
		tag: 'a',
		className: 'kzc-nav__link is-active',
		attrs: { 'aria-current': 'page' },
		rect: itemRect,
	});
	const outside = makeNode({ tag: 'a', className: 'kzc-nav-footer__menu-item' });
	menu.append(link);
	root.append(menu);
	root.append(outside);
	byId['app-navigation'] = root;
	return { root, menu, link, outside };
}

{
	const storage = { data: { 'kzc-nav-menu-scroll': '420' } };
	const booted = boot((ids) => {
		menuTree(ids, { top: 80, bottom: 380, height: 300, left: 0, right: 100, width: 100 }, { top: 120, bottom: 160, height: 40, left: 0, right: 100, width: 100 });
	}, storage, [restore]);
	const menu = booted.byId['app-navigation'].querySelector('.kzc-nav__body');
	assert(menu.scrollTop === 420, 'the saved scroll is applied before layout, got ' + menu.scrollTop);
	booted.reveal();
	const documentElement = booted.documentElement;
	assert(menu.scrollTop === 420, 'a selection already in view keeps the saved scroll, got ' + menu.scrollTop);
	assert(menu.dataset.kzcNavScrollReady === '1', 'restore marks the menu ready');
	assert(!documentElement.classList.contains('kzc-nav-scroll-pending'), 'the menu is shown again after restore');
}

{
	const storage = { data: {} };
	const booted = boot((ids) => {
		menuTree(ids, { top: 80, bottom: 280, height: 200, left: 0, right: 100, width: 100 }, { top: 400, bottom: 440, height: 40, left: 0, right: 100, width: 100 });
	}, storage, [restore]);
	booted.reveal();
	const menu = booted.byId['app-navigation'].querySelector('.kzc-nav__body');
	assert(menu.scrollTop === 160, 'a selection below the fold is scrolled into view, got ' + menu.scrollTop);
}

{
	const storage = { data: { 'kzc-nav-menu-scroll': '300' } };
	const booted = boot((ids) => {
		menuTree(ids, { top: 200, bottom: 400, height: 200, left: 0, right: 100, width: 100 }, { top: 80, bottom: 120, height: 40, left: 0, right: 100, width: 100 });
	}, storage, [restore]);
	booted.reveal();
	const menu = booted.byId['app-navigation'].querySelector('.kzc-nav__body');
	assert(menu.scrollTop === 180, 'a selection above the fold is scrolled into view, got ' + menu.scrollTop);
}

{
	const storage = { data: {} };
	const { byId } = boot((ids) => {
		menuTree(ids, { top: 0, bottom: 200, height: 200, left: 0, right: 100, width: 100 }, { top: 20, bottom: 60, height: 40, left: 0, right: 100, width: 100 });
	}, storage, [restore]);
	const menu = byId['app-navigation'].querySelector('.kzc-nav__body');
	const link = menu.querySelector('a[aria-current="page"]');
	menu.scrollTop = 420;
	menu.listeners = byId['app-navigation'].listeners;
	byId['app-navigation'].listeners[0].fn({ target: link });
	assert(storage.data['kzc-nav-menu-scroll'] === '420', 'clicking a menu entry remembers the list scroll');
	byId['app-navigation'].listeners[0].fn({ target: byId['app-navigation'].children[1] });
	assert(storage.data['kzc-nav-menu-scroll'] === '420', 'a footer link does not overwrite the menu scroll');
}

{
	const storage = { data: { 'kzc-nav-menu-scroll': '90' }, throwOnRead: true };
	const booted = boot((ids) => {
		menuTree(ids, { top: 0, bottom: 200, height: 200, left: 0, right: 100, width: 100 }, { top: 20, bottom: 60, height: 40, left: 0, right: 100, width: 100 });
	}, storage, [restore]);
	booted.reveal();
	const documentElement = booted.documentElement;
	const byId = booted.byId;
	const menu = byId['app-navigation'].querySelector('.kzc-nav__body');
	assert(menu.scrollTop === 0, 'a blocked sessionStorage leaves the menu at the top');
	assert(!documentElement.classList.contains('kzc-nav-scroll-pending'), 'a blocked read still reveals the menu');
}

{
	const storage = { data: {} };
	const { documentElement } = boot(null, storage, [restore]);
	assert(!documentElement.classList.contains('kzc-nav-scroll-pending'), 'a page without the menu does not stay hidden');
}

if (failures > 0) {
	process.stderr.write(failures + ' assertion(s) failed\n');
	process.exit(1);
}
process.stdout.write('nav-scroll contract ok\n');
