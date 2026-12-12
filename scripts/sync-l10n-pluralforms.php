#!/usr/bin/env php
<?php

declare(strict_types=1);

/**
 * Sync canonical gettext pluralForm metadata into every shipped JSON catalog.
 *
 * The metadata is consumed by PHP $l->n() and translation tooling. It is not
 * mirrored into l10n/*.js: regenerate-l10n-js.php intentionally emits the
 * CSP-safe two-argument OC.L10N.register() shape.
 *
 * Usage: php scripts/sync-l10n-pluralforms.php [--check]
 */

if (PHP_SAPI !== 'cli') {
	fwrite(STDERR, "CLI only\n");
	exit(1);
}

$check = in_array('--check', $argv ?? [], true);
$base = dirname(__DIR__) . '/l10n';

// Keep in sync with the farm gate check-l10n-plural-mirror.py. Only shipped
// locales need entries; unknown locales fail closed here so a new catalog can
// never silently inherit the wrong plural grammar.
$plurals = [
	'en' => 'nplurals=2; plural=(n != 1);',
	'de' => 'nplurals=2; plural=(n != 1);',
	'da' => 'nplurals=2; plural=(n != 1);',
	'nb' => 'nplurals=2; plural=(n != 1);',
	'es' => 'nplurals=2; plural=(n != 1);',
	'it' => 'nplurals=2; plural=(n != 1);',
	'nl' => 'nplurals=2; plural=(n != 1);',
	'sv' => 'nplurals=2; plural=(n != 1);',
	'fr' => 'nplurals=2; plural=(n > 1);',
	'pt_BR' => 'nplurals=2; plural=(n > 1);',
	'pt' => 'nplurals=2; plural=(n != 1);',
	'pl' => 'nplurals=3; plural=(n==1 ? 0 : n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20) ? 1 : 2);',
	'ru' => 'nplurals=3; plural=(n%10==1 && n%100!=11 ? 0 : n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20) ? 1 : 2);',
	'uk' => 'nplurals=3; plural=(n%10==1 && n%100!=11 ? 0 : n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20) ? 1 : 2);',
	'cs' => 'nplurals=3; plural=(n==1) ? 0 : (n>=2 && n<=4) ? 1 : 2;',
	'sk' => 'nplurals=3; plural=(n==1) ? 0 : (n>=2 && n<=4) ? 1 : 2;',
	'ja' => 'nplurals=1; plural=0;',
	'ko' => 'nplurals=1; plural=1;',
	'zh_CN' => 'nplurals=1; plural=0;',
	'zh_TW' => 'nplurals=1; plural=0;',
	'tr' => 'nplurals=1; plural=0;',
	'ar' => 'nplurals=6; plural=n==0 ? 0 : n==1 ? 1 : n==2 ? 2 : n%100>=3 && n%100<=10 ? 3 : n%100>=11 && n%100<=99 ? 4 : 5;',
];

$dirty = [];
$files = glob($base . '/*.json') ?: [];
sort($files);
foreach ($files as $path) {
	$lang = basename($path, '.json');
	if (!isset($plurals[$lang])) {
		fwrite(STDERR, "No canonical pluralForm mapping for {$lang}\n");
		exit(1);
	}
	$src = (string)file_get_contents($path);
	$data = json_decode($src, true, 512, JSON_THROW_ON_ERROR);
	$want = $plurals[$lang];
	if (($data['pluralForm'] ?? null) === $want) {
		continue;
	}
	$dirty[] = $lang;
	if ($check) {
		continue;
	}
	$encoded = json_encode($want, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
	$lines = explode("\n", $src);
	$pluralLine = null;
	foreach ($lines as $i => $line) {
		if (str_starts_with($line, "\t\"pluralForm\"")) {
			$pluralLine = $i;
		}
	}
	if ($pluralLine !== null) {
		$comma = str_ends_with(rtrim($lines[$pluralLine]), ',') ? ',' : '';
		$lines[$pluralLine] = "\t\"pluralForm\": " . $encoded . $comma;
		$out = implode("\n", $lines);
	} else {
		// KanzleiCheck catalogs use the family tab-indented writer. Preserve the
		// existing translation bytes exactly and append the metadata as the final
		// top-level property.
		$closing = strrpos($src, "\n}");
		if ($closing === false) {
			$out = null;
		} else {
			$out = substr($src, 0, $closing) . ",\n\t\"pluralForm\": " . $encoded . "\n}\n";
		}
	}
	if (!is_string($out) || $out === $src) {
		fwrite(STDERR, "Could not update pluralForm in {$path}\n");
		exit(1);
	}
	// Validate the exact bytes being written before touching the catalog.
	json_decode($out, true, 512, JSON_THROW_ON_ERROR);
	file_put_contents($path, $out);
}

if ($check) {
	if ($dirty !== []) {
		echo 'pluralForm drift: ' . implode(', ', $dirty) . "\n";
		exit(1);
	}
	echo "l10n pluralForm metadata sync OK.\n";
	exit(0);
}
echo $dirty === []
	? "l10n pluralForm metadata already canonical.\n"
	: 'Updated pluralForm metadata: ' . implode(', ', $dirty) . "\n";
