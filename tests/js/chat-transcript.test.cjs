#!/usr/bin/env node
/**
 * Behaviour of js/chat-transcript.js. Run: node tests/js/chat-transcript.test.cjs
 * CHAT_TRANSCRIPT_SRC overrides the file (mutation runner).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const srcPath = process.env.CHAT_TRANSCRIPT_SRC || path.join(__dirname, '..', '..', 'js', 'chat-transcript.js');
const sandbox = { window: {}, globalThis: {}, URL: URL };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(srcPath, 'utf8'), sandbox);
const T = sandbox.KzcChatTranscript;

let failures = 0;
function assert(cond, msg) {
	if (!cond) {
		failures += 1;
		process.stderr.write('FAIL: ' + msg + '\n');
	}
}
function eq(actual, expected, msg) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	assert(ok, msg + ' — got ' + JSON.stringify(actual) + ' expected ' + JSON.stringify(expected));
}

const mine = (id, body) => ({ id: id, mine: true, kind: 'client', authorName: 'Jonas', body: body, createdAt: '2020-06-15T12:00:00Z' });
const staff = (id, name, body) => ({ id: id, mine: false, kind: 'staff', authorName: name, author: 'uid-' + name, body: body, createdAt: '2020-06-15T12:00:00Z' });

eq(T.displayName(mine(1, 'hi')), '', 'own bubbles have no name');
eq(T.displayName({ kind: 'system', authorName: 'Bot', body: 'x' }), '', 'system lines have no name');
eq(T.displayName(staff(1, 'Ada', 'hi')), 'Ada', 'staff display name is kept');
eq(T.displayName({ mine: false, kind: 'staff', authorName: '  ', author: 'uid-ada' }), '', 'blank staff name is not the uid');
eq(T.displayName({ mine: false, kind: 'client', authorName: '', author: '  Kim  ' }), 'Kim', 'other people fall back to author');
eq(T.displayName(null), '', 'null message has no name');
eq(T.displayName({ mine: 'yes', kind: 'staff', authorName: 'Ada' }), 'Ada', 'only boolean true is own');
eq(T.displayName({ mine: false, kind: 'staff', authorName: 'uid-ada', author: 'uid-ada' }), '', 'a staff uid is not a name');
eq(T.displayName({ mine: false, kind: 'staff', authorName: 'Ada Berger', author: 'uid-ada' }), 'Ada Berger', 'a real staff name is kept');

eq(T.runKey(mine(1)), 'mine', 'own run ignores the name');
eq(T.runKey(staff(1, 'Ada')), 'other:staff:Ada', 'staff run is kind plus name');
eq(T.runKey({ kind: 'system' }), 'system', 'system is its own run');
eq(T.runKey(staff(1, 'Ada')) === T.runKey(staff(2, 'Bea')), false, 'two staff names do not share a run');

eq(T.dayKey('not-a-date'), '', 'bad timestamps do not invent a day');
eq(T.dayKey('2020-06-15T12:00:00Z') === T.dayKey('2020-06-15T18:00:00Z'), true, 'same civil day stays together');
eq(T.dayKey('2020-01-01T12:00:00Z') === T.dayKey('2020-01-03T12:00:00Z'), false, 'different civil days split');

const first = T.step(null, mine(1, 'a'), {});
eq(first, { grouped: false, showName: false, showTime: true, clearPrevTime: false }, 'first own message stands alone with a clock');

const cont = T.step(mine(1, 'a'), mine(2, 'b'), {});
eq(cont.grouped, true, 'second own message continues the run');
eq(cont.showName, false, 'continuation has no name');
eq(cont.showTime, true, 'the new tail carries the clock');
eq(cont.clearPrevTime, true, 'a continuation still marks the run');

const reply = T.step(mine(1, 'a'), staff(2, 'Ada', 'b'), {});
eq(reply.grouped, false, 'a side change starts a run');
eq(reply.showName, true, 'the first staff bubble shows the name');
eq(reply.clearPrevTime, false, 'a side change does not continue the run');

const nameless = T.step(null, { id: 1, mine: false, kind: 'staff', authorName: '', author: 'uid' }, {});
eq(nameless.showName, true, 'staff with no name still opens a named run');

const other = T.step(null, { id: 1, mine: false, kind: 'client', authorName: '', author: '' }, {});
eq(other.showName, false, 'a nameless other person does not get an empty label');

const day = T.step(mine(1, 'a'), Object.assign(mine(2, 'b'), { createdAt: '2020-06-16T12:00:00Z' }), { dayBreak: true });
eq(day.grouped, false, 'a new day starts a run');
eq(day.clearPrevTime, false, 'a day break does not continue the run');

const unread = T.step(staff(1, 'Ada', 'a'), staff(2, 'Ada', 'b'), { unreadBreak: true });
eq(unread.grouped, false, 'the unread divider starts a run');
eq(unread.showName, true, 'the first bubble after the divider shows the name again');

const sys = T.step(mine(1, 'a'), { id: 9, kind: 'system', body: 'pinned' }, {});
eq(sys, { grouped: false, showName: false, showTime: false, clearPrevTime: false }, 'a system line is not a bubble');
const afterSys = T.step({ id: 9, kind: 'system' }, mine(3, 'c'), {});
eq(afterSys.grouped, false, 'a message after a system line starts a run');

eq(T.step(mine(1), null, {}), { grouped: false, showName: false, showTime: false, clearPrevTime: false }, 'a missing message does not throw');
eq(T.step(mine(1), mine(2), null).grouped, true, 'missing break flags do not split a run');
eq(T.step(mine(1), mine(2), { dayBreak: 'yes' }).grouped, true, 'only a real day break splits');

const thread = T.planThread([
	mine(1, 'a'),
	mine(2, 'b'),
	staff(3, 'Ada', 'c'),
	staff(4, 'Ada', 'd'),
	{ id: 5, kind: 'system', body: 'note', createdAt: '2020-06-15T12:00:00Z' },
	mine(6, 'e'),
], 0);
eq(thread.map((p) => p.showTime), [true, true, true, true, false, true], 'every real bubble keeps its clock');
eq(thread.map((p) => p.grouped), [false, true, false, true, false, false], 'only continuations are grouped');
eq(thread.map((p) => p.showName), [false, false, true, false, false, false], 'the staff name shows once per run');
eq(thread[4].showTime, false, 'system plan has no clock');

const split = T.planThread([
	Object.assign(mine(1, 'a'), { createdAt: '2020-01-01T12:00:00Z' }),
	Object.assign(mine(2, 'b'), { createdAt: '2020-01-03T12:00:00Z' }),
], 0);
eq(split[1].dayBreak, true, 'plan marks the day change');
eq(split[1].grouped, false, 'the new day is not grouped');
eq(split[0].showTime, true, 'the bubble before the day change keeps its clock');

const fresh = T.planThread([
	staff(1, 'Ada', 'old'),
	staff(2, 'Ada', 'new'),
], 1);
eq(fresh[1].unreadBreak, true, 'the first message past lastRead is the unread line');
eq(fresh[1].grouped, false, 'the unread line breaks the run');
eq(fresh[0].showTime, true, 'the bubble before the unread line keeps its clock');
eq(T.planThread([mine(1), staff(2, 'Ada', 'x')], 0)[1].unreadBreak, false, 'lastRead 0 paints no unread line');
eq(T.planThread([staff(1, 'Ada', 'x')], 1)[0].unreadBreak, false, 'a message at the read cursor is not new');
eq(T.planThread('nope', 1), [], 'a bad list is an empty plan');
eq(T.planThread([staff(2, 'Ada', 'x')], Number.NaN)[0].unreadBreak, false, 'a bad read cursor paints no unread line');

assert(T.stickToTail(0, false) === true, 'already at the bottom follows the tail');
assert(T.stickToTail(79, false) === true, '79px from the bottom still follows');
assert(T.stickToTail(80, false) === false, '80px is reading history');
assert(T.stickToTail(-4, false) === true, 'rubber-band overscroll still counts as the bottom');
assert(T.stickToTail(0, true) === false, 'a history window never follows the tail');
assert(T.stickToTail(Number.NaN, false) === false, 'a bad distance does not yank');
assert(T.stickToTail(Number.POSITIVE_INFINITY, false) === false, 'infinity does not yank');
assert(T.stickToTail(0, 1) === true, 'only a real window flag blocks following');

eq(T.awayCount(0, 2, false), 2, 'new messages add up while reading history');
eq(T.awayCount(2, 1, true), 0, 'returning to the tail clears the count');
eq(T.awayCount(98, 2, false), 99, 'the count caps at 99');
eq(T.awayCount(-3, -1, false), 0, 'negative counts are dropped');
eq(T.awayCount('nope', 'x', false), 0, 'non-numeric counts are dropped');
eq(T.awayCount(1.9, 1.2, false), 2, 'fractional counts floor before they add');

assert(T.composerCanSend('  hi ', false) === true, 'text can send');
assert(T.composerCanSend('   ', false) === false, 'whitespace cannot send');
assert(T.composerCanSend('', true) === true, 'a file alone can send');
assert(T.composerCanSend('', false) === false, 'an empty field cannot send');
assert(T.composerCanSend(null, false) === false, 'a missing field cannot send');
assert(T.composerCanSend('', 1) === false, 'only a real attachment flag counts');

assert(T.receipt(4, 4, false) === 'read', 'the message the office stopped on is read');
assert(T.receipt(5, 4, false) === '', 'a later message is not read yet');
assert(T.receipt(4, 0, false) === '', 'no office cursor means nothing is read');
assert(T.receipt(0, 4, false) === '', 'a bubble without a server id is not read');
assert(T.receipt(4, 4, true) === 'sending', 'a pending bubble says sending, not read');
assert(T.receipt(4, Number.NaN, false) === '', 'a bad cursor does not claim read');
assert(T.receipt('4', 9, false) === 'read', 'a numeric id string still compares');

eq(T.composerHeight(0, 120), 0, 'an unlaid-out field keeps the CSS height');
eq(T.composerHeight(-5, 120), 0, 'a negative height keeps the CSS height');
eq(T.composerHeight(40.2, 120), 41, 'height rounds up to a whole pixel');
eq(T.composerHeight(200, 120), 120, 'height stops at six lines');
eq(T.composerHeight(40, 0), 40, 'a missing cap does not collapse the field');
eq(T.composerHeight(Number.NaN, 120), 0, 'a bad measurement keeps the CSS height');

eq(T.safeAvatar('https://cloud.example/avatar/ada/128'), 'https://cloud.example/avatar/ada/128', 'https avatars pass');
eq(T.safeAvatar('http://cloud.example/a.png'), 'http://cloud.example/a.png', 'http avatars pass on a dev host');
eq(T.safeAvatar('javascript:alert(1)'), '', 'javascript avatars are dropped');
eq(T.safeAvatar('data:image/png;base64,aaaa'), '', 'data avatars are dropped');
eq(T.safeAvatar('//evil.example/a.png'), '', 'protocol-relative avatars are dropped');
eq(T.safeAvatar('https://user:secret@cloud.example/a.png'), '', 'credentials in an avatar URL are dropped');
eq(T.safeAvatar('  https://cloud.example/a.png  '), 'https://cloud.example/a.png', 'avatar URLs are trimmed');
eq(T.safeAvatar('https://cloud.example/' + 'a'.repeat(2000)), '', 'over-long avatar URLs are dropped');
eq(T.safeAvatar(null), '', 'a missing avatar is dropped');
eq(T.safeAvatar('https://'), '', 'an unparsable avatar is dropped');

eq(T.chatHeader('Bäckerei', [
	{ name: '  ', role: 'skip' },
	null,
	{ name: 'Ada Berger', role: ' Steuerberatung ', avatarUrl: 'https://cloud.example/ada' },
	{ name: 'Bea', role: 'second' },
]), { title: 'Ada Berger', role: 'Steuerberatung', avatarUrl: 'https://cloud.example/ada', person: true }, 'the first named contact is the header');
eq(T.chatHeader('Bäckerei', [{ name: '<script>', role: '', avatarUrl: 'javascript:alert(1)' }]), {
	title: '<script>', role: '', avatarUrl: '', person: true,
}, 'the name stays raw text and the bad avatar is dropped');
eq(T.chatHeader('  Bäckerei  ', []), { title: 'Bäckerei', role: '', avatarUrl: '', person: false }, 'no contact uses the org name');
eq(T.chatHeader('', null), { title: '', role: '', avatarUrl: '', person: false }, 'nothing named stays empty for the painter');
eq(T.chatHeader('Org', [{ role: 'no name field' }, { name: 12 }]), { title: 'Org', role: '', avatarUrl: '', person: false }, 'contacts without a string name are skipped');
const exactAvatar = 'https://cloud.example/' + 'a'.repeat(2000 - 'https://cloud.example/'.length);
eq(T.safeAvatar(exactAvatar), exactAvatar, 'a 2000-character avatar still passes');

const portal = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'portal-app.js'), 'utf8');
const tpl = fs.readFileSync(path.join(__dirname, '..', '..', 'templates', 'portal', 'app.php'), 'utf8');
assert(portal.includes('KzcChatTranscript.stickToTail'), 'the live tail uses the shared follow decision');
assert(portal.includes('KzcChatTranscript.step'), 'bubbles group through the shared step');
assert(portal.includes('nameEl.textContent'), 'the contact name is set as text');
assert(portal.includes("markBtn('bold'") && portal.includes("markBtn('italic'"), 'the guest composer can mark bold and italic');
assert(portal.includes('kzc-fieldpill'), 'bold and italic sit inside the typing field');
assert(portal.includes('kzc-chathead__label'), 'the search icon has a visible label');
assert(portal.includes('kzc-pinbar') && !portal.includes('openPinnedList'), 'pinning shows the message on the thread');
assert(!portal.includes("markBtn('link'"), 'the guest composer does not grow a link button');
assert(!portal.includes(".kzc-msg__reply'"), 'reply is not a permanent button on the bubble');
assert(tpl.includes("script($appId, 'chat-transcript');"), 'the transcript module is loaded');
const mod = tpl.indexOf("script($appId, 'chat-transcript');");
const app = tpl.indexOf("script($appId, 'portal-app');");
assert(mod !== -1 && app !== -1 && mod < app, 'chat-transcript.js loads before portal-app.js');

if (failures > 0) {
	process.stderr.write(failures + ' assertion(s) failed\n');
	process.exit(1);
}
process.stdout.write('chat-transcript: ok\n');
