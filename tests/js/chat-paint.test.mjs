import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const code = readFileSync(join(root, 'js/chat-paint.js'), 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const paint = sandbox.window.KZCChatPaint;

test('italic draft keeps both underscores and does not inline a font style', () => {
	const html = paint.html('Bitte _dringend_ pruefen');
	assert.match(html, /<span class="kzc-cm-mark">_<\/span><em class="kzc-cm-i">dringend<\/em><span class="kzc-cm-mark">_<\/span>/);
	assert.equal(html.includes('font-style'), false);
	assert.equal(html.endsWith('\u200b'), true);
});

test('bold draft keeps markers and resets nothing into a style attribute', () => {
	const html = paint.html('Bitte *genau* pruefen');
	assert.match(html, /<span class="kzc-cm-mark">\*<\/span><strong class="kzc-cm-b">genau<\/strong><span class="kzc-cm-mark">\*<\/span>/);
});

test('clean render drops markers the way a sent message does', () => {
	assert.equal(paint.render('_dringend_'), '<em>dringend</em>');
	assert.equal(paint.render('*genau*'), '<strong>genau</strong>');
	assert.equal(paint.render('`roh`'), '<code>roh</code>');
	assert.equal(paint.render('see https://example.org/x'), 'see <a href="https://example.org/x" rel="noopener noreferrer nofollow">https://example.org/x</a>');
});

test('unclosed markers stay literal', () => {
	const html = paint.html('nur *halb');
	assert.equal(html.includes('kzc-cm-b'), false);
	assert.match(html, /\*halb/);
});

test('task chips cap at 10 in both renders', () => {
	const src = Array.from({ length: 12 }, (_, i) => 'task:' + (i + 1)).join(' ');
	assert.equal(paint.html(src).split('kzc-cm-chip').length - 1, 10);
	assert.match(paint.html(src), /task:12/);
	assert.equal(paint.render(src).split('kzc-task-chip').length - 1, 10);
});

test('markup in the draft is escaped before markers run', () => {
	const html = paint.html('<script>alert(1)</script> _<img>_');
	assert.equal(html.includes('<script'), false);
	assert.equal(html.includes('<img'), false);
	assert.match(html, /&lt;script&gt;/);
});
