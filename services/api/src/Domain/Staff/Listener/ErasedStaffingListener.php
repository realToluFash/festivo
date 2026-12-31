<?php

declare(strict_types=1);

namespace App\Domain\Staff\Listener;

use App\Entity\DoorCodeRedemption;
use App\Entity\Event;
use App\Entity\ShiftAttendance;
use App\Entity\StaffMember;
use App\Entity\StaffRate;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use Doctrine\Bundle\DoctrineBundle\Attribute\AsDoctrineListener;
use Doctrine\ORM\Event\PostPersistEventArgs;
use Doctrine\ORM\Events;

/** Rolls back a person, an hour or a rate written while their event's staffing was being erased (sc-206777). Read under a lock the eraser's own waits for, since the event in memory may be from before it. */
#[AsDoctrineListener(event: Events::postPersist)]
final readonly class ErasedStaffingListener
{
    public function postPersist(PostPersistEventArgs $args): void
    {
        $event = self::eventOf($args->getObject());

        if (null === $event) {
            return;
        }

        $erased = $args->getObjectManager()->getConnection()->fetchOne('SELECT staffing_erased_at FROM events WHERE id = :id FOR KEY SHARE', ['id' => $event->getId()->toRfc4122()]);

        if (null !== $erased && false !== $erased) {
            throw new ApiException(ErrorCode::StaffingErased, 'staff.erased');
        }
    }

    private static function eventOf(object $written): ?Event
    {
        return match (true) {
            $written instanceof StaffMember, $written instanceof StaffRate => $written->getEvent(),
            $written instanceof ShiftAttendance => $written->getShift()->getJob()->getEvent(),
            $written instanceof DoorCodeRedemption => $written->getDoorCode()->getEvent(),
            default => null,
        };
    }
}
