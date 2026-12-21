/**
 * The staff page crumb is hidden. The heading is the page name.
 * Below 1024px the top strip stays, because that is where Menu lives.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const css = fs.readFileSync(path.join(root, 'css', 'app.css'), 'utf8');
const js = fs.readFileSync(path.join(root, 'js', 'pages', 'staff-app.js'), 'utf8');

let failures = 0;
function assert(cond, msg) {
	if (!cond) {
		failures += 1;
		process.stderr.write('FAIL: ' + msg + '\n');
	}
}

assert(css.includes('#app-content.kzc-app .kzc-breadcrumb{display:none;}'), 'breadcrumb is hidden');
assert(css.includes('@media (min-width: 1024px){\n\t#app-content.kzc-app .kzc-page-header__top{display:none;}'), 'desktop top strip collapses');
assert(!js.includes('kzc-breadcrumb__current'), 'staff chrome no longer writes the crumb');
assert(!css.includes('.kzc-crumbs{display:none'), 'folder crumbs stay');

if (failures) {
	process.stderr.write(failures + ' failed\n');
	process.exit(1);
}
process.stdout.write('page-header: ok\n');
