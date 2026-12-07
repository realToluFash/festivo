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
use ReflectionClass;

final class BulkInserterTest extends FunctionalTestCase
{
    #[Test]
    public function aVersionedClassIsRefusedByNameAndNothingIsWritten(): void
    {
        $entityManager = self::service(EntityManagerInterface::class);
        $event = new ReflectionClass(Event::class)->newInstanceWithoutConstructor();
        $entityManager->persist(new ScheduleItem($event, 'Speeches', new DateTimeImmutable('2030-11-14T18:00:00+00:00'), null));

        $this->expectException(LogicException::class);
        $this->expectExceptionMessage(ScheduleItem::class . ' has a version');

        self::service(BulkInserter::class)->insertHeld([ScheduleItem::class]);
    }
}
