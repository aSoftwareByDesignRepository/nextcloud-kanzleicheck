<?php

declare(strict_types=1);

/**
 * Mutation gauntlet for the people-list scope.
 *
 * Usage (host, from the app directory, or anywhere):
 *   php tests/Mutation/run-people-list-mutations.php
 *
 * @copyright Copyright (c) 2026, Software by Design GbR
 * @license AGPL-3.0-or-later
 */

$appRoot = dirname(__DIR__, 2);
$appId = basename($appRoot);
$workspaceRoot = dirname($appRoot, 2);

function run_unit_tests(string $appRoot, string $workspaceRoot, string $appId): int
{
	$filter = 'IdentityListQueryTest|IdentityMapperListTest';
	$inside = is_file('/var/www/html/lib/base.php');
	if ($inside) {
		$phpunit = is_file($appRoot . '/vendor/bin/phpunit')
			? $appRoot . '/vendor/bin/phpunit'
			: 'phpunit';
		$cmd = 'php -d opcache.enable_cli=0 -d opcache.enable=0 '
			. escapeshellarg($phpunit)
			. ' -c ' . escapeshellarg($appRoot . '/phpunit.xml')
			. ' --do-not-cache-result'
			. ' --filter ' . escapeshellarg($filter);
	} else {
		$cmd = 'docker compose -f ' . escapeshellarg($workspaceRoot . '/docker-compose.yml')
			. ' exec -u www-data -T nextcloud php -d opcache.enable_cli=0 -d opcache.enable=0 '
			. '/var/www/html/custom_apps/' . $appId . '/vendor/bin/phpunit '
			. '-c /var/www/html/custom_apps/' . $appId . '/phpunit.xml '
			. '--do-not-cache-result '
			. '--filter ' . escapeshellarg($filter);
	}
	passthru($cmd, $code);

	return (int)$code;
}

/**
 * @param array{name:string,file:string,from:string,to:string} $mutation
 */
function apply_mutation(array $mutation, string $orig): bool
{
	$src = file_get_contents($mutation['file']);
	if ($src === false || !str_contains($src, $mutation['from'])) {
		fwrite(STDERR, "mutation needle missing: {$mutation['name']}\n");
		return false;
	}
	if (file_put_contents($mutation['file'], str_replace($mutation['from'], $mutation['to'], $src)) === false) {
		fwrite(STDERR, "MUTANT WRITE FAILED: {$mutation['name']}\n");
		return false;
	}
	return true;
}

function restore_file(string $file, string $orig): bool
{
	if (file_put_contents($file, $orig) === false) {
		fwrite(STDERR, "RESTORE FAILED: $file\n");
		return false;
	}
	return true;
}

$query = $appRoot . '/lib/Service/IdentityListQuery.php';
$mapper = $appRoot . '/lib/Db/IdentityMapper.php';
$originals = [
	$query => (string)file_get_contents($query),
	$mapper => (string)file_get_contents($mapper),
];

echo "== baseline IdentityListQueryTest|IdentityMapperListTest ==\n";
$run = static fn (): int => run_unit_tests($appRoot, $workspaceRoot, $appId);
if ($run() !== 0) {
	fwrite(STDERR, "baseline people-list tests failed\n");
	exit(1);
}

$mutations = [
	[
		'name' => 'erased token is no longer a scope',
		'file' => $query,
		'from' => 'if ($raw === self::ERASED) {',
		'to' => 'if ($raw !== self::ERASED) {',
	],
	[
		'name' => 'negative offset is accepted',
		'file' => $query,
		'from' => 'if ($offset < 0 || $offset > self::MAX_OFFSET) {',
		'to' => 'if ($offset > 0 || $offset > self::MAX_OFFSET) {',
	],
	[
		'name' => 'max offset is exclusive',
		'file' => $query,
		'from' => 'if ($offset < 0 || $offset > self::MAX_OFFSET) {',
		'to' => 'if ($offset < 0 || $offset >= self::MAX_OFFSET) {',
	],
	[
		'name' => 'erased scope uses inequality',
		'file' => $mapper,
		'from' => "? \$qb->expr()->eq('status', \$erased)",
		'to' => "? \$qb->expr()->neq('status', \$erased)",
	],
	[
		'name' => 'null status drops off the working list',
		'file' => $mapper,
		'from' => "\$qb->expr()->isNull('status'),",
		'to' => "\$qb->expr()->neq('status', \$erased),",
	],
	[
		'name' => 'search term replaces the scope instead of combining',
		'file' => $mapper,
		'from' => '$qb->andWhere($clause);',
		'to' => '$qb->where($clause);',
	],
];

$failed = 0;
try {
	foreach ($mutations as $mutation) {
		echo "== mutate: {$mutation['name']} ==\n";
		if (!apply_mutation($mutation, $originals[$mutation['file']])) {
			$failed++;
			restore_file($mutation['file'], $originals[$mutation['file']]);
			continue;
		}
		$code = $run();
		if (!restore_file($mutation['file'], $originals[$mutation['file']])) {
			$failed++;
			fwrite(STDERR, "source left mutated, STOP\n");
			break;
		}
		if ($code === 0) {
			fwrite(STDERR, "SURVIVED: {$mutation['name']}\n");
			$failed++;
		} else {
			echo "killed: {$mutation['name']}\n";
		}
	}
} finally {
	foreach ($originals as $file => $orig) {
		restore_file($file, $orig);
	}
}

if ($failed !== 0) {
	fwrite(STDERR, "$failed mutation(s) survived or could not run\n");
	exit(1);
}

echo "people-list mutations killed\n";
