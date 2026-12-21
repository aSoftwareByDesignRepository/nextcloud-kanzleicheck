#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'js', 'pages', 'staff-app.js'), 'utf8');
const de = fs.readFileSync(path.join(root, 'l10n', 'de.js'), 'utf8');
const en = fs.readFileSync(path.join(root, 'l10n', 'en.js'), 'utf8');

function assert(cond, msg) {
	if (!cond) {
		console.error('FAIL: ' + msg);
		process.exit(1);
	}
}

const leads = [
	"t('Check unread messages, files waiting for review, and overdue requests.')",
	"t('Everything still to do, in the office and with the client.')",
	"t('The conversation with this client. They read it in the portal.')",
	"t('Contacts, documents, requests and tasks for this client.')",
	"t('How the office and its clients use the app: access, sign-in and where documents are kept.')",
	"t('Read the answers. A submitted form can be sent back to the client.')",
];
for (const lead of leads) {
	const msgid = lead.slice(3, -2);
	assert(src.includes(lead), 'missing lead ' + lead);
	assert(de.includes(msgid), 'missing German ' + msgid);
	assert(en.includes(msgid), 'missing English ' + msgid);
}
assert(!src.includes(",null,null,quiet"), 'a quiet page still drops its subtitle');
assert(src.includes("general:()=>t('How the office and its clients use the app"), 'General settings has a subtitle');
for (const key of ['general', 'mail', 'license']) {
	assert(src.includes(key + ':()=>t('), 'settings section ' + key + ' has a subtitle');
}

console.log('page-leads contract ok');
