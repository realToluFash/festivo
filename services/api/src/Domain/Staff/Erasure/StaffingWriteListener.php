<?php

declare(strict_types=1);

namespace App\Domain\Staff\Erasure;

use App\Entity\Event;
use App\Enum\ErrorCode;
use App\Http\Access\AccessListener;
use App\Http\Exception\ApiException;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpKernel\Event\ControllerEvent;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Component\Uid\Uuid;

/** After the route's access has passed and before its people are loaded, who are gone and would read as not found. */
#[AsEventListener(event: KernelEvents::CONTROLLER, priority: -16)]
final readonly class StaffingWriteListener
{
    public function __construct(
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function __invoke(ControllerEvent $event): void
    {
        $eventId = $event->getRequest()->attributes->get(AccessListener::EVENT);

        if ([] === $event->getAttributes(StaffingWrite::class) || !$eventId instanceof Uuid) {
            return;
        }

        self::refuse($this->entityManager->find(Event::class, $eventId));
    }

    /** Refused `staffing_erased` once the event's staffing is gone. */
    public static function refuse(?Event $event): void
    {
        if (true === $event?->isStaffingErased()) {
            throw new ApiException(ErrorCode::StaffingErased, 'staff.erased');
        }
    }
}
