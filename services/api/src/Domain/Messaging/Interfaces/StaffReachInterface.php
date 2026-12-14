<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Entity\Event;
use App\Entity\StaffMember;
use App\Enum\ShiftNoticeRoute;
use Symfony\Component\Uid\Uuid;

/** How the staff scope reaches a person on an event's staff (sc-96965): push, else a text, never both. */
interface StaffReachInterface
{
    public function route(StaffMember $entry): ShiftNoticeRoute;

    /** One taken off the roster, by what was kept of them. */
    public function routeOfRemoved(Event $event, ?Uuid $account, ?string $mobile): ShiftNoticeRoute;
}
