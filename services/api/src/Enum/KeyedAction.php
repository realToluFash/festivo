<?php

declare(strict_types=1);

namespace App\Enum;

/** An action whose lost answer its host can ask about by the Idempotency-Key it went with. */
enum KeyedAction: string
{
    case GuestMessage = 'guest-message';
    case KitchenCopy = 'kitchen-copy';

    public function closedTable(): string
    {
        return match ($this) {
            self::GuestMessage => 'guest_message_closed_attempts',
            self::KitchenCopy => 'kitchen_copy_closed_attempts',
        };
    }

    public function byColumn(): string
    {
        return match ($this) {
            self::GuestMessage => 'created_by_id',
            self::KitchenCopy => 'recorded_by_id',
        };
    }

    public function closedRefusal(): string
    {
        return match ($this) {
            self::GuestMessage => 'guest_message.attempt_closed',
            self::KitchenCopy => 'kitchen_sheet.attempt_closed',
        };
    }
}
