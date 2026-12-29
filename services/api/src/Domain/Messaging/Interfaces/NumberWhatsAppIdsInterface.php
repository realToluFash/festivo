<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Domain\Messaging\WhatsApp\Identity\Model\WhatsAppUserId;
use DateTimeImmutable;
use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;

/** The WhatsApp IDs of numbers a scope messages outside the guest lists (sc-206843). They answer a STOP and nothing else. `WhatsAppIdentities` calls every write inside its own transaction, under its locks. */
#[AutoconfigureTag(self::TAG)]
interface NumberWhatsAppIdsInterface
{
    public const string TAG = 'app.number_whatsapp_ids';

    /** @return ?DateTimeImmutable null unless the message was the scope's own, to this number, for a sign-up still in force */
    public function sentAt(string $messageId, string $number): ?DateTimeImmutable;

    /** Whether a message sent as late or later says the ID or the number is someone else's. */
    public function contradicts(WhatsAppUserId $userId, string $number, DateTimeImmutable $sentAt): bool;

    /** @return bool false when the receipt is contradicted */
    public function link(WhatsAppUserId $userId, string $messageId, string $number, DateTimeImmutable $sentAt): bool;

    /** @return list<string> */
    public function numbersOf(WhatsAppUserId $userId): array;

    /** A message sent then proved the ID and the number are each other's, so no older link of either to anyone else stands. */
    public function retireOlder(WhatsAppUserId $userId, string $number, DateTimeImmutable $sentAt): void;

    /** Meta's notice that a person's ID changed: only a message sent after it links either ID or the number again. */
    public function changed(?WhatsAppUserId $previous, WhatsAppUserId $current, ?string $number, DateTimeImmutable $at): void;
}
