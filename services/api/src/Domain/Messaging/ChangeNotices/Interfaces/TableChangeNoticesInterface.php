<?php

declare(strict_types=1);

namespace App\Domain\Messaging\ChangeNotices\Interfaces;

use App\Entity\Event;
use App\Entity\Guest;

interface TableChangeNoticesInterface
{
    public function tableShared(Guest $guest, string $table): void;

    public function tablesUnshared(Event $event): void;
}
