#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(process.env.STAFF_INTAKE_SRC || path.join(__dirname, '..', '..', 'js', 'staff-intake.js'), 'utf8');
const sandbox = { window: {}, globalThis: {} };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.runInNewContext(src, sandbox, { filename: 'staff-intake.js' });
const tab = sandbox.KzcStaffIntake.tab;

assert.strictEqual(tab('intake', null), 'files');
assert.strictEqual(tab('intake', ''), 'files');
assert.strictEqual(tab('intake', 'nope'), 'files');
assert.strictEqual(tab('intake', ' FILES '), 'files');
assert.strictEqual(tab('intake', 'Requests'), 'requests');
assert.strictEqual(tab('intake', 'holds'), 'holds');
assert.strictEqual(tab('intake', 'forms'), 'forms');
assert.strictEqual(tab('uploads', null), 'files');
assert.strictEqual(tab('uploads', 'requests'), 'files', 'an old Einreichungen address ignores a smuggled tab');
assert.strictEqual(tab('UPLOADS', 'holds'), 'files');
assert.strictEqual(tab('requests', null), 'requests');
assert.strictEqual(tab('holds', ''), 'holds');
assert.strictEqual(tab('forms', 'nope'), 'forms');
assert.strictEqual(tab('holds', 'forms'), 'forms', 'an explicit pill wins over the retired view id');
assert.strictEqual(tab('holds', ' FILES '), 'files');
assert.strictEqual(tab(null, null), 'files');
assert.strictEqual(tab('intake', 1), 'files');
assert.strictEqual(tab('people', 'requests'), 'requests');

const app = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'pages', 'staff-app.js'), 'utf8');
assert.ok(app.includes("[['files',t('Files')],['requests',t('Requests')],['holds',t('Mail review')],['forms',t('Questionnaires')]]"));
assert.ok(app.includes("embedBody('files')"));
assert.ok(app.includes("history.pushState({},'',INDEX_PATH+'?'+intakeQuery(v))"));
assert.ok(!app.includes("chrome('uploads'"));

console.log('staff-intake ok');
