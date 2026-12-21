#!/usr/bin/env node
/**
 * Kills mutants in js/chat-transcript.js. Each edit must make chat-transcript.test.cjs fail.
 * Run: node tests/js/chat-transcript.mutation.cjs
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..', '..');
const srcPath = path.join(root, 'js', 'chat-transcript.js');
const testPath = path.join(__dirname, 'chat-transcript.test.cjs');
const original = fs.readFileSync(srcPath, 'utf8');

const mutants = [
	['return !!(m && m.mine === true);', 'return !!(m && m.mine !== true);'],
	["var named = typeof m.authorName === 'string' ? m.authorName.trim() : '';", "var named = typeof m.authorName === 'string' ? m.authorName : '';"],
	["if (named !== '') {\n\t\t\treturn named;\n\t\t}", "if (named === '') {\n\t\t\treturn named;\n\t\t}"],
	["if (kindOf(m) === 'staff') {\n\t\t\treturn '';\n\t\t}", "if (kindOf(m) === 'staff') {\n\t\t\treturn typeof m.author === 'string' ? m.author : 'uid';\n\t\t}"],
	["return typeof m.author === 'string' ? m.author.trim() : '';", "return typeof m.author === 'string' ? m.author : '';"],
	["if (isMine(m)) {\n\t\t\treturn 'mine';\n\t\t}", "if (!isMine(m)) {\n\t\t\treturn 'mine';\n\t\t}"],
	["if (isNaN(d.getTime())) {\n\t\t\treturn '';\n\t\t}", "if (!isNaN(d.getTime())) {\n\t\t\treturn '';\n\t\t}"],
	['var dayBreak = flags.dayBreak === true;', 'var dayBreak = flags.dayBreak === false;'],
	['var unreadBreak = flags.unreadBreak === true;', 'var unreadBreak = flags.unreadBreak === false;'],
	['var prevOk = !!(prev && typeof prev === \'object\' && kindOf(prev) !== \'system\');', 'var prevOk = !!(prev && typeof prev === \'object\' && kindOf(prev) === \'system\');'],
	['var same = prevOk && !dayBreak && !unreadBreak && !nextSystem && runKey(prev) === runKey(next);', 'var same = prevOk && !dayBreak && !unreadBreak && !nextSystem && runKey(prev) !== runKey(next);'],
	["showName: !same && !nextSystem && !isMine(next) && (name !== '' || kindOf(next) === 'staff'),", "showName: !same && !nextSystem && !isMine(next) && (name !== '' && kindOf(next) === 'staff'),"],
	['showTime: !nextSystem,', 'showTime: nextSystem,'],
	['clearPrevTime: same,', 'clearPrevTime: !same,'],
	['if (!Array.isArray(messages)) {\n\t\t\treturn [];\n\t\t}', 'if (Array.isArray(messages)) {\n\t\t\treturn [];\n\t\t}'],
	['var unreadDone = !(read > 0);', 'var unreadDone = !(read >= 0);'],
	['m.mine !== true && typeof m.id === \'number\' && m.id > read', 'm.mine !== true && typeof m.id === \'number\' && m.id >= read'],
	['if (windowed === true) {\n\t\t\treturn false;\n\t\t}', 'if (windowed === false) {\n\t\t\treturn false;\n\t\t}'],
	['if (!isFinite(d)) {\n\t\t\treturn false;\n\t\t}\n\t\treturn d < TAIL_PX;', 'if (!isFinite(d)) {\n\t\t\treturn true;\n\t\t}\n\t\treturn d < TAIL_PX;'],
	['return d < TAIL_PX;', 'return d <= TAIL_PX;'],
	['var TAIL_PX = 80;', 'var TAIL_PX = 79;'],
	['if (stick === true) {\n\t\t\treturn 0;\n\t\t}', 'if (stick === false) {\n\t\t\treturn 0;\n\t\t}'],
	['if (!isFinite(base) || base < 0) {\n\t\t\tbase = 0;\n\t\t}', 'if (!isFinite(base) || base > 0) {\n\t\t\tbase = 0;\n\t\t}'],
	['if (!isFinite(n) || n < 0) {\n\t\t\tn = 0;\n\t\t}', 'if (!isFinite(n) || n > 0) {\n\t\t\tn = 0;\n\t\t}'],
	['var base = Math.floor(Number(prev));', 'var base = Math.ceil(Number(prev));'],
	['var AWAY_CAP = 99;', 'var AWAY_CAP = 98;'],
	['if (hasAttachment === true) {\n\t\t\treturn true;\n\t\t}', 'if (hasAttachment === false) {\n\t\t\treturn true;\n\t\t}'],
	["return text.trim() !== '';", "return text.trim() === '';"],
	['if (!isFinite(s) || s <= 0) {\n\t\t\treturn 0;\n\t\t}', 'if (!isFinite(s) || s > 0) {\n\t\t\treturn 0;\n\t\t}'],
	['var px = Math.ceil(s);', 'var px = Math.floor(s);'],
	['return Math.min(px, Math.ceil(m));', 'return px;'],
	['if (s.length === 0 || s.length > 2000) {\n\t\t\treturn \'\';\n\t\t}', 'if (s.length === 0 || s.length >= 2000) {\n\t\t\treturn \'\';\n\t\t}'],
	["if (!/^https?:\\/\\//i.test(s)) {\n\t\t\treturn '';\n\t\t}", "if (/^https?:\\/\\//i.test(s)) {\n\t\t\treturn '';\n\t\t}"],
	["if (parsed.username !== '' || parsed.password !== '') {\n\t\t\treturn '';\n\t\t}", "if (parsed.username === '' || parsed.password === '') {\n\t\t\treturn '';\n\t\t}"],
	["if (name === '') {\n\t\t\t\tcontinue;\n\t\t\t}", "if (name !== '') {\n\t\t\t\tcontinue;\n\t\t\t}"],
	["if (!c || typeof c !== 'object' || typeof c.name !== 'string') {\n\t\t\t\tcontinue;\n\t\t\t}", "if (!c || typeof c !== 'object' || typeof c.name === 'string') {\n\t\t\t\tcontinue;\n\t\t\t}"],
	['var list = Array.isArray(contacts) ? contacts : [];', 'var list = Array.isArray(contacts) ? [] : contacts;'],
	["if (named !== '' && kindOf(m) === 'staff' && named === author) {\n\t\t\treturn '';\n\t\t}", "if (named !== '' && kindOf(m) === 'staff' && named !== author) {\n\t\t\treturn '';\n\t\t}"],
	['if (pending === true) {\n\t\t\treturn \'sending\';\n\t\t}', 'if (pending === false) {\n\t\t\treturn \'sending\';\n\t\t}'],
	['if (!isFinite(n) || n <= 0) {\n\t\t\treturn \'\';\n\t\t}', 'if (!isFinite(n) || n < 0) {\n\t\t\treturn \'\';\n\t\t}'],
	['if (!isFinite(read) || read <= 0) {\n\t\t\treturn \'\';\n\t\t}', 'if (isFinite(read) && read <= 0) {\n\t\t\treturn \'\';\n\t\t}'],
	['if (n > read) {\n\t\t\treturn \'\';\n\t\t}', 'if (n >= read) {\n\t\t\treturn \'\';\n\t\t}'],
];

function run(file) {
	return spawnSync(process.execPath, [testPath], {
		env: Object.assign({}, process.env, { CHAT_TRANSCRIPT_SRC: file }),
		encoding: 'utf8',
	});
}

const baseline = run(srcPath);
if (baseline.status !== 0) {
	process.stderr.write(baseline.stdout + baseline.stderr);
	process.stderr.write('baseline test run failed — fix the test first\n');
	process.exit(1);
}

let survived = 0;
for (const [from, to] of mutants) {
	if (!original.includes(from)) {
		process.stderr.write('mutant source not found: ' + from + '\n');
		survived += 1;
		continue;
	}
	const tmp = path.join(os.tmpdir(), 'chat-transcript-mut-' + Math.random().toString(36).slice(2) + '.js');
	fs.writeFileSync(tmp, original.replace(from, to));
	const res = run(tmp);
	fs.unlinkSync(tmp);
	if (res.status === 0) {
		process.stderr.write('SURVIVED: ' + from + ' -> ' + to + '\n');
		survived += 1;
	}
}

if (survived > 0) {
	process.stderr.write(survived + ' mutant(s) survived\n');
	process.exit(1);
}
process.stdout.write('chat-transcript: ' + mutants.length + ' mutants killed\n');
