<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Db\IdentityMapper;
use OCA\KanzleiCheck\Service\IdentityListQuery;
use OCP\DB\IResult;
use OCP\DB\QueryBuilder\ICompositeExpression;
use OCP\DB\QueryBuilder\IExpressionBuilder;
use OCP\DB\QueryBuilder\IFunctionBuilder;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\DB\QueryBuilder\IQueryFunction;
use OCP\IDBConnection;
use PHPUnit\Framework\TestCase;

/**
 * The people list filter is SQL, not a trim of the 50-row page.
 * Live is "not erased", including a NULL status. Erased is the token only.
 * Tied display names (every tombstone is "Gelöschter Kontakt") sort by id
 * so offset pages do not skip or repeat a row.
 */
class IdentityMapperListTest extends TestCase
{
	/** @var list<array<int,mixed>> */
	private array $calls = [];

	/** @var list<mixed> */
	private array $params = [];

	private IdentityMapper $mapper;

	protected function setUp(): void
	{
		$this->calls = [];
		$this->params = [];
		$expr = $this->createMock(IExpressionBuilder::class);
		foreach (['eq', 'neq', 'iLike'] as $op) {
			$expr->method($op)->willReturnCallback(function ($field, $value) use ($op) {
				$this->calls[] = [$op, $field, $value];
				return $op . '(' . $field . ')';
			});
		}
		$expr->method('isNull')->willReturnCallback(function ($field) {
			$this->calls[] = ['isNull', $field];
			return 'isNull(' . $field . ')';
		});
		$composite = $this->createMock(ICompositeExpression::class);
		$expr->method('orX')->willReturnCallback(function (...$parts) use ($composite) {
			$this->calls[] = array_merge(['orX'], $parts);
			return $composite;
		});
		$queryFn = $this->createMock(IQueryFunction::class);
		$func = $this->createMock(IFunctionBuilder::class);
		$func->method('count')->willReturnCallback(function ($column) use ($queryFn) {
			$this->calls[] = ['count', $column];
			return $queryFn;
		});
		$result = $this->createMock(IResult::class);
		$result->method('fetchOne')->willReturn('4');
		$qb = $this->createMock(IQueryBuilder::class);
		$qb->method('expr')->willReturn($expr);
		$qb->method('func')->willReturn($func);
		$qb->method('createNamedParameter')->willReturnCallback(function ($value) {
			$this->params[] = $value;
			return ':p' . count($this->params);
		});
		foreach (['select', 'from', 'where', 'andWhere', 'orderBy', 'addOrderBy', 'setMaxResults', 'setFirstResult'] as $method) {
			$qb->method($method)->willReturnCallback(function (...$args) use ($qb, $method) {
				$this->calls[] = array_merge([$method], $args);
				return $qb;
			});
		}
		$qb->method('executeQuery')->willReturnCallback(function () use ($result) {
			$this->calls[] = ['executeQuery'];
			return $result;
		});
		$db = $this->createMock(IDBConnection::class);
		$db->method('getQueryBuilder')->willReturn($qb);
		$db->method('escapeLikeParameter')->willReturnCallback(static function (string $value): string {
			return str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $value);
		});
		$mapper = $this->getMockBuilder(IdentityMapper::class)
			->setConstructorArgs([$db])
			->onlyMethods(['findEntities'])
			->getMock();
		$mapper->method('findEntities')->willReturn([]);
		$this->mapper = $mapper;
	}

	public function testLiveScopeExcludesErasedAndKeepsNullStatus(): void
	{
		$this->mapper->searchScoped('', IdentityListQuery::LIVE, 50, 0);
		$this->assertContains(['neq', 'status', ':p1'], $this->calls);
		$this->assertContains(['isNull', 'status'], $this->calls);
		$this->assertNotContains(['eq', 'status', ':p1'], $this->calls);
		$this->assertSame(['erased'], $this->params);
		$this->assertContains(['orderBy', 'display_name', 'ASC'], $this->calls);
		$this->assertContains(['addOrderBy', 'id', 'ASC'], $this->calls);
		$this->assertContains(['setMaxResults', 50], $this->calls);
		$this->assertContains(['setFirstResult', 0], $this->calls);
		$this->assertSame(1, $this->countOp('where'));
		$this->assertSame(0, $this->countOp('andWhere'));
	}

	public function testErasedScopeIsAnEqualityAndHonoursOffset(): void
	{
		$this->mapper->searchScoped('', IdentityListQuery::ERASED, 50, 100);
		$this->assertContains(['eq', 'status', ':p1'], $this->calls);
		$this->assertNotContains(['neq', 'status', ':p1'], $this->calls);
		$this->assertSame(0, $this->countOp('isNull'));
		$this->assertSame(['erased'], $this->params);
		$this->assertContains(['setFirstResult', 100], $this->calls);
		$this->assertContains(['addOrderBy', 'id', 'ASC'], $this->calls);
	}

	public function testUnknownScopeStaysOnTheWorkingList(): void
	{
		$this->mapper->searchScoped('', 'disabled', 50, 0);
		$this->assertContains(['neq', 'status', ':p1'], $this->calls);
		$this->assertContains(['isNull', 'status'], $this->calls);
		$this->assertNotContains(['eq', 'status', ':p1'], $this->calls);
	}

	public function testSearchTermIsEscapedAndCombinedWithTheScope(): void
	{
		$this->mapper->searchScoped('a%_b', IdentityListQuery::LIVE, 50, 0);
		$this->assertContains(['iLike', 'email', ':p1'], $this->calls);
		$this->assertContains(['iLike', 'display_name', ':p2'], $this->calls);
		$this->assertSame(['%a\\%\\_b%', '%a\\%\\_b%', 'erased'], $this->params);
		$this->assertSame(1, $this->countOp('where'));
		$this->assertSame(1, $this->countOp('andWhere'));
		$this->assertContains(['neq', 'status', ':p3'], $this->calls);
		$this->assertContains(['isNull', 'status'], $this->calls);
	}

	public function testCountsUseBothPredicatesForTheSameTerm(): void
	{
		$counts = $this->mapper->countByScope('Ann');
		$this->assertSame(['live' => 4, 'erased' => 4], $counts);
		$this->assertSame(2, $this->countOp('executeQuery'));
		$this->assertSame(2, $this->countOp('count'));
		$this->assertContains(['neq', 'status', ':p3'], $this->calls);
		$this->assertContains(['eq', 'status', ':p6'], $this->calls);
		$this->assertSame(
			['%Ann%', '%Ann%', 'erased', '%Ann%', '%Ann%', 'erased'],
			$this->params,
		);
	}

	public function testUnscopedSearchDoesNotFilterStatus(): void
	{
		$this->mapper->search('', 50, 0);
		$this->assertSame(0, $this->countOp('neq'));
		$this->assertSame(0, $this->countOp('eq'));
		$this->assertSame(0, $this->countOp('isNull'));
		$this->assertContains(['addOrderBy', 'id', 'ASC'], $this->calls);
		$this->assertSame([], $this->params);
	}

	private function countOp(string $op): int
	{
		$n = 0;
		foreach ($this->calls as $call) {
			if ($call[0] === $op) {
				$n++;
			}
		}
		return $n;
	}
}
