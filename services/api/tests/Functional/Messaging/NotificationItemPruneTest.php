<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\NotificationItemPruner;
use App\Entity\User;
use App\Tests\FunctionalTestCase;
use App\Tests\Traits\WatchesDeletedBatches;
use Doctrine\DBAL\Connection;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\CommandTester;

final class NotificationItemPruneTest extends FunctionalTestCase
{
    use WatchesDeletedBatches;

    private User $member;

    protected function setUp(): void
    {
        parent::setUp();
        $this->member = new User('Folake');
        self::em()->persist($this->member);
        self::em()->flush();
    }

    /** @param list<int> $batches */
    #[Test]
    #[DataProvider('amountsDue')]
    public function oneRunDeletesEverythingDueAndKeepsTheRest(int $due, array $batches): void
    {
        $this->items($due, daysOld: 91);
        $this->items(1, daysOld: 89);
        self::watchDeletesFrom('notification_items');

        self::assertStringContainsString('Would delete ' . $due . ' bell items.', $this->prune(['--dry-run' => true]));
        self::assertStringContainsString('Deleted ' . $due . ' bell items, in batches of 1000.', $this->prune());
        self::assertSame($batches, self::deletedBatches());
        self::assertStringContainsString('Would delete 0 bell items.', $this->prune(['--dry-run' => true]));
        self::assertSame(1, $this->kept());
    }

    /** @return iterable<string, array{int, list<int>}> */
    public static function amountsDue(): iterable
    {
        yield 'none' => [0, [0]];
        yield 'exactly one batch' => [1000, [1000, 0]];
        yield 'more than one batch' => [2500, [1000, 1000, 500]];
    }

    #[Test]
    public function noBatchGoesPastItsLimitHoweverPostgresPlansIt(): void
    {
        $this->items(5, daysOld: 91);
        self::watchDeletesFrom('notification_items');
        self::planSubqueriesOncePerRow();

        self::assertSame(5, self::service(NotificationItemPruner::class)->prune(2));
        self::assertSame([2, 2, 1], self::deletedBatches());
    }

    private function items(int $count, int $daysOld): void
    {
        self::service(Connection::class)->executeStatement(
            <<<'SQL'
                INSERT INTO notification_items (id, user_id, category, title, lines, muted, created_at)
                SELECT gen_random_uuid(), :member, 'messages', 'Gala', '[]', false, NOW() - make_interval(days => :days)
                FROM generate_series(1, :count)
                SQL,
            ['member' => $this->member->getId()->toRfc4122(), 'days' => $daysOld, 'count' => $count],
        );
    }

    private function kept(): int
    {
        return (int) self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM notification_items');
    }

    /** @param array<string, mixed> $input */
    private function prune(array $input = []): string
    {
        $application = new Application(self::$kernel ?? throw new LogicException('No kernel.'));
        $tester = new CommandTester($application->find('app:prune-notification-items'));
        $tester->execute($input);
        $tester->assertCommandIsSuccessful();

        return $tester->getDisplay();
    }
}
