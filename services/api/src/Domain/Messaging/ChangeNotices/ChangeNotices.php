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
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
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
    public const array CHANNELS = [GuestChannel::Email, GuestChannel::Texts, GuestChannel::WhatsApp];

    public function __construct(
        private Connection $connection,
        private EntityManagerInterface $entityManager,
        private UntoldChanges $untoldChanges,
        private GuestTold $guestTold,
        private PendingNotices $pendingNotices,
        private GuestMessageSender $guestMessageSender,
        private ChangeNoticeWording $changeNoticeWording,
        private ClockInterface $clock,
    ) {
    }

    /** @return array{items: list<array{kind: string, guests: int, line: string, name?: string}>, guests: int, name: ?string} */
    public function untold(Event $event, string $locale, ?string $kind = null, ?string $guestId = null, ?string $noticeId = null): array
    {
        return $this->preview($event, $locale, $this->untoldChanges->byGuest($event, $kind, $guestId, $noticeId));
    }

    /**
     * @param array<string, list<ChangeLine>> $byGuest
     *
     * @return array{items: list<array{kind: string, guests: int, line: string, name?: string}>, guests: int, name: ?string}
     */
    private function preview(Event $event, string $locale, array $byGuest): array
    {
        $first = [];

        foreach ($byGuest as $lines) {
            foreach ($lines as $line) {
                $first[$line->kind] ??= $line;
            }
        }

        return [
            'items' => Vec\map($this->untoldChanges->itemsWithNames($byGuest), fn (array $item): array => [...$item, 'line' => $this->changeNoticeWording->line($event, $first[$item['kind']], $locale)]),
            'guests' => Iter\count($byGuest),
            'name' => 1 === Iter\count($byGuest) ? Type\nullable(Type\string())->coerce($this->connection->fetchOne('SELECT full_name FROM guests WHERE id = :id', ['id' => Vec\keys($byGuest)[0]])) : null,
        ];
    }

    /** @return ?array{plan: GuestMessagePlan, preview: array{items: list<array{kind: string, guests: int, line: string, name?: string}>, guests: int, name: ?string}, emailAddsAddress: bool} */
    public function check(Event $event, string $locale, ?string $kind = null, ?string $guestId = null, ?string $noticeId = null): ?array
    {
        $byGuest = $this->untoldChanges->byGuest($event, $kind, $guestId, $noticeId);

        if ([] === $byGuest) {
            return null;
        }

        $plan = $this->guestMessageSender->check($event, GuestMessage::CHOSEN, Vec\keys($byGuest), channels: self::CHANNELS, kind: GuestMessageKind::Change, atOnce: ChangeLine::atOnce($byGuest, $event, $this->clock->now()), changeLines: $byGuest);
        $emailAddsAddress = false;

        foreach ($plan->emails() as $email) {
            if ($email->isQueued() && null !== $this->changeNoticeWording->newAddress($byGuest[$email->recipientId->toRfc4122()] ?? [])) {
                $emailAddsAddress = true;
                break;
            }
        }

        return [
            'plan' => $plan,
            'preview' => $this->preview($event, $locale, $byGuest),
            'emailAddsAddress' => $emailAddsAddress,
        ];
    }

    /**
     * @param array<string, int> $rates the check's, so its texts go at the figures the hosts saw
     *
     * @return ?GuestMessageSent null when every change had already been told, so nothing went
     */
    public function send(Event $event, User $by, string $note, string $idempotencyKey, array $rates, ?string $kind = null, ?string $guestId = null, ?string $noticeId = null): ?GuestMessageSent
    {
        return $this->connection->transactional(function () use ($event, $by, $note, $idempotencyKey, $rates, $kind, $guestId, $noticeId): ?GuestMessageSent {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);

            if ($this->alreadySent($event, $by, $idempotencyKey)) {
                return null;
            }

            $byGuest = $this->untoldChanges->byGuest($event, $kind, $guestId, $noticeId);

            if ([] === $byGuest) {
                return null;
            }

            $details = Dict\map($byGuest, static fn (array $lines): array => Vec\map($lines, static fn (ChangeLine $line): array => $line->toArray()));
            $sent = $this->guestMessageSender->send($event, $by, GuestMessage::CHOSEN, Vec\keys($byGuest), null, $note, channels: self::CHANNELS, idempotencyKey: $idempotencyKey, kind: GuestMessageKind::Change, rates: $rates, changeDetails: $details);

            $toldByKind = [];
            foreach ($byGuest as $recipient => $lines) {
                foreach ($lines as $line) {
                    if (Iter\contains(ChangeLine::ACTIONS, $line->kind)) {
                        $this->pendingNotices->remove($event, $line->kind, $recipient);
                    } else {
                        $toldByKind[$line->positionKind()][] = $recipient;
                    }
                }
            }

            foreach ($toldByKind as $toldKind => $recipients) {
                $this->guestTold->toldKind($event, $recipients, $toldKind);
            }

            return $sent;
        });
    }

    private function alreadySent(Event $event, User $by, string $idempotencyKey): bool
    {
        return false !== $this->connection->fetchOne(
            'SELECT 1 FROM guest_messages WHERE event_id = :event AND created_by_id = :by AND idempotency_key = :key AND kind = :kind',
            ['event' => $event->getId()->toRfc4122(), 'by' => $by->getId()->toRfc4122(), 'key' => $idempotencyKey, 'kind' => GuestMessageKind::Change->value],
        );
    }

    /** Dismiss: the banner's changes stay untold, and only a later change brings it back. */
    public function dismiss(Event $event): void
    {
        $this->connection->transactional(function () use ($event): void {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $this->guestTold->dismiss($event->getId()->toRfc4122(), ToldDetails::of($event));
            $this->pendingNotices->remove($event);
        });
    }
}
