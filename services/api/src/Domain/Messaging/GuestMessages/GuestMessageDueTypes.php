<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Interfaces\NotificationTypeFamilyInterface;

final readonly class GuestMessageDueTypes implements NotificationTypeFamilyInterface
{
    public function types(): iterable
    {
        return [new GuestMessageDue(GuestMessageDue::COUNTDOWN), new GuestMessageDue(GuestMessageDue::LATER)];
    }
}
