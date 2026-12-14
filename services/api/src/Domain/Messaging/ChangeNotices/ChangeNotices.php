<?php

declare(strict_types=1);

namespace App\Domain\Messaging\ChangeNotices;

use App\Domain\Messaging\GuestMessages\GuestMessagePlan;
use App\Domain\Messaging\GuestMessages\GuestMessageSender;
use App\Domain\Messaging\GuestMessages\GuestMessageSent;
use App\Entity\Event;
use App\Entity\GuestMessage;
use App\Entity\User;
use App\Enum\GuestChannel;
use App\Enum\GuestMessageKind;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/**
 * Telling guests what changed (sc-4330): offered, never sent by itself. Each guest gets only what they have not been told, so a Send repeated, or pressed by a second host from their own banner, tells nobody twice.
 */
final readonly class ChangeNotices
{
    /** Every channel the guest's invitation could reach them on; their opt-outs leave them out. */
    public const array CHANNELS = [GuestChannel::Email, GuestChannel::Texts];

    public function __construct(
        private Connection $connection,
        private UntoldChanges $untoldChanges,
        private GuestTold $guestTold,
        private GuestMessageSender $guestMessageSender,
        private ChangeNoticeWording $changeNoticeWording,
        private ClockInterface $clock,
    ) {
    }

    /** @return array{items: list<array{kind: string, guests: int, line: string}>, guests: int, name: ?string} the banner, each item with its line as its first guest reads it in the reader's language; `name` when it goes to one guest */
    public function untold(Event $event, string $locale): array
    {
        $byGuest = $this->untoldChanges->byGuest($event);
        $first = [];

        foreach ($byGuest as $lines) {
            foreach ($lines as $line) {
                $first[$line->kind] ??= $line;
            }
        }

        return [
            'items' => Vec\map(UntoldChanges::items($byGuest), fn (array $item): array => [...$item, 'line' => $this->changeNoticeWording->line($event, $first[$item['kind']], $locale)]),
            'guests' => Iter\count($byGuest),
            'name' => 1 === Iter\count($byGuest) ? Type\nullable(Type\string())->coerce($this->connection->fetchOne('SELECT full_name FROM guests WHERE id = :id', ['id' => Vec\keys($byGuest)[0]])) : null,
        ];
    }

    /** @return ?GuestMessagePlan null when every change has been told */
    public function check(Event $event): ?GuestMessagePlan
    {
        $byGuest = $this->untoldChanges->byGuest($event);

        return [] === $byGuest ? null : $this->guestMessageSender->check($event, GuestMessage::CHOSEN, Vec\keys($byGuest), channels: self::CHANNELS, kind: GuestMessageKind::Change, atOnce: ChangeLine::atOnce($byGuest, $event, $this->clock->now()));
    }

    /**
     * @param array<string, int> $rates the check's, so its texts go at the figures the hosts saw
     *
     * @return ?GuestMessageSent null when every change had already been told, so nothing went
     */
    public function send(Event $event, User $by, string $note, ?string $idempotencyKey, array $rates): ?GuestMessageSent
    {
        return $this->connection->transactional(function () use ($event, $by, $note, $idempotencyKey, $rates): ?GuestMessageSent {
            $this->connection->fetchOne('SELECT id FROM events WHERE id = :id FOR UPDATE', ['id' => $event->getId()->toRfc4122()]);
            $byGuest = $this->untoldChanges->byGuest($event);

            if ([] === $byGuest) {
                return null;
            }

            $details = Dict\map($byGuest, static fn (array $lines): array => Vec\map($lines, static fn (ChangeLine $line): array => $line->toArray()));
            $sent = $this->guestMessageSender->send($event, $by, GuestMessage::CHOSEN, Vec\keys($byGuest), null, $note, channels: self::CHANNELS, idempotencyKey: $idempotencyKey, kind: GuestMessageKind::Change, rates: $rates, changeDetails: $details);
            $this->guestTold->told($event->getId()->toRfc4122(), Vec\keys($byGuest));

            return $sent;
        });
    }

    /** Dismiss: the banner's changes stay untold, and only a later change brings it back. */
    public function dismiss(Event $event): void
    {
        $this->guestTold->dismiss($event->getId()->toRfc4122(), ToldDetails::of($event));
    }
}
