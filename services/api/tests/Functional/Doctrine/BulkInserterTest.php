<?php

declare(strict_types=1);

namespace App\Tests\Functional\Doctrine;

use App\Doctrine\BulkInserter;
use App\Entity\Event;
use App\Entity\ScheduleItem;
use App\Tests\FunctionalTestCase;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use PHPUnit\Framework\Attributes\Test;
use Psl\Type;
use ReflectionClass;

final class BulkInserterTest extends FunctionalTestCase
{
    #[Test]
    public function aVersionedClassIsRefusedByNameAndNothingIsWritten(): void
    {
        $entityManager = self::service(EntityManagerInterface::class);
        $event = new ReflectionClass(Event::class)->newInstanceWithoutConstructor();
        $item = new ScheduleItem($event, 'Speeches', new DateTimeImmutable('2030-11-14T18:00:00+00:00'), null);
        $entityManager->persist($item);

        try {
            self::service(BulkInserter::class)->insertHeld([ScheduleItem::class]);
            self::fail('A versioned class was written in bulk.');
        } catch (LogicException $refusal) {
            self::assertStringStartsWith(ScheduleItem::class . ' has a version', $refusal->getMessage());
        }

        self::assertTrue($entityManager->getUnitOfWork()->isScheduledForInsert($item), 'the refused insertion is still held');
        self::assertSame(0, Type\int()->coerce($entityManager->getConnection()->fetchOne('SELECT COUNT(*) FROM schedule_items')));
    }
}
