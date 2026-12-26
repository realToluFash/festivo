<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp\Identity;

use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\Interfaces\NumberWhatsAppIdsInterface;
use App\Domain\Messaging\WhatsApp\Identity\Model\WhatsAppUserId;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use LogicException;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\DependencyInjection\Attribute\AutowireIterator;
use Symfony\Component\Uid\Uuid;

/** Which number a WhatsApp ID stands for (sc-206510): learnt only from Meta's receipts, and until then the ID's STOP is kept for it. An ID known only from a scope's own messages, such as cue texts, stops them and speaks for no guest (sc-206843). */
final readonly class WhatsAppIdentities
{
    /** Longer than the 7 days Meta goes on sending a webhook that got no answer. */
    private const int HANDLED_DAYS = 30;

    public function __construct(
        private Connection $connection,
        private WhatsAppPortfolios $portfolios,
        private WhatsAppConsents $whatsAppConsents,
        private ClockInterface $clock,
        /** @var iterable<NumberWhatsAppIdsInterface> */
        #[AutowireIterator(NumberWhatsAppIdsInterface::TAG)]
        private iterable $numberWhatsAppIds,
        #[SensitiveParameter]
        #[Autowire('%env(GUEST_COMPLAINT_KEY)%')]
        private string $key,
    ) {
    }

    /** One sent, delivered or read receipt, on the message it names and the number that message went to. */
    public function learn(WhatsAppUserId $userId, string $messageId, string $number): void
    {
        if ('' === $messageId || !$this->portfolios->sends($userId)) {
            return;
        }

        $finished = $this->connection->fetchOne(
            'SELECT finished_at FROM notification_deliveries WHERE provider_message_id = :id AND channel = :whatsapp AND recipient_kind = :guest AND address = :number AND finished_at IS NOT NULL',
            ['id' => $messageId, 'whatsapp' => NotificationChannel::WhatsApp->value, 'guest' => NotificationAudienceKind::Guest->value, 'number' => $number],
        );

        if (false === $finished) {
            $this->learnOutsideGuests($userId, $messageId, $number);

            return;
        }

        $sentAt = new DateTimeImmutable(Type\string()->coerce($finished));

        if ($this->alreadyVerified($userId, $number, $sentAt)) {
            return;
        }

        $this->connection->transactional(function () use ($userId, $number, $sentAt): void {
            $this->lock([$this->hashOf($userId)]);
            $this->lock([$userId->portfolio . ':' . $number]);

            // The lock on the guest keeps an erasure from passing between this read and the insert.
            if (false === $this->connection->fetchOne('SELECT 1 FROM guests WHERE mobile = :number LIMIT 1 FOR SHARE', ['number' => $number])
                || $this->changedSince($userId, $number, $sentAt)
                || Iter\any($this->numberWhatsAppIds, static fn (NumberWhatsAppIdsInterface $ids): bool => $ids->contradicts($userId, $number, $sentAt))
                || !$this->replaceOlder($userId, $number, $sentAt)
            ) {
                return;
            }

            $this->connection->executeStatement(
                <<<'SQL'
                    INSERT INTO whatsapp_identities (portfolio, user_id, number, verified_sent_at)
                    VALUES (:portfolio, :user, :number, :sent)
                    ON CONFLICT (portfolio, user_id) DO UPDATE SET verified_sent_at = GREATEST(whatsapp_identities.verified_sent_at, EXCLUDED.verified_sent_at)
                    SQL,
                ['portfolio' => $userId->portfolio, 'user' => $userId->id, 'number' => $number, 'sent' => $sentAt],
                ['sent' => Types::DATETIME_IMMUTABLE],
            );

            foreach ($this->numberWhatsAppIds as $ids) {
                $ids->retireOlder($userId, $number, $sentAt);
            }

            $this->applyKept($userId, $number);
        });
    }

    /** Meta's notice that a person's ID changed. The new ID is linked by a later receipt, never by the notice. */
    public function changed(?WhatsAppUserId $previous, WhatsAppUserId $current, ?string $oldNumber, ?string $providerId, DateTimeImmutable $at): void
    {
        if ($previous?->id === $current->id) {
            return;
        }

        $this->connection->transactional(function () use ($previous, $current, $oldNumber, $providerId, $at): void {
            $previousHash = null === $previous ? null : $this->hashOf($previous);
            $this->lock(Vec\filter_nulls([$previousHash, $this->hashOf($current)]));
            $number = (null === $previous ? null : $this->numberOf($previous)) ?? $oldNumber;

            if (null !== $number) {
                $this->lock([$current->portfolio . ':' . $number]);
            }

            $held = null !== $number && false !== $this->connection->fetchOne('SELECT 1 FROM guests WHERE mobile = :number LIMIT 1 FOR SHARE', ['number' => $number]);

            if (!$this->recordChange($current->portfolio, $previousHash, $this->hashOf($current), $held ? $number : null, $at, $providerId)) {
                return;
            }

            $this->connection->executeStatement(
                <<<'SQL'
                    DELETE FROM whatsapp_identities
                    WHERE portfolio = :portfolio
                      AND (user_id = :previous OR ((user_id = :current OR number = :number) AND verified_sent_at <= :at))
                    SQL,
                ['portfolio' => $current->portfolio, 'previous' => $previous?->id, 'current' => $current->id, 'number' => $number, 'at' => $at],
                ['at' => Types::DATETIME_IMMUTABLE],
            );

            foreach ($this->numberWhatsAppIds as $ids) {
                $ids->changed($previous, $current, $number, $at);
            }
        });
    }

    /** The guests' number, which the ID may speak for: never one known only from a scope's own messages. */
    public function numberOf(WhatsAppUserId $userId): ?string
    {
        $number = $this->connection->fetchOne(
            'SELECT number FROM whatsapp_identities WHERE portfolio = :portfolio AND user_id = :user',
            ['portfolio' => $userId->portfolio, 'user' => $userId->id],
        );

        return false === $number ? null : Type\string()->coerce($number);
    }

    /** The number a tapped answer button went to, when this ID is who that very message reached. */
    public function numberOfTap(WhatsAppUserId $userId, string $reference, ?string $quotedId): ?string
    {
        $number = $this->portfolios->sends($userId) ? $this->numberOf($userId) : null;

        if (null === $number) {
            return null;
        }

        $delivery = $this->connection->fetchAssociative(
            <<<'SQL'
                SELECT finished_at, provider_message_id
                FROM notification_deliveries
                WHERE address = :number AND finished_at IS NOT NULL
                  AND (whatsapp_no_reference = :reference OR whatsapp_maybe_reference = :reference)
                SQL,
            ['number' => $number, 'reference' => $reference],
        );

        if (false === $delivery || (null !== $quotedId && $quotedId !== $delivery['provider_message_id'])) {
            return null;
        }

        return $this->changedSince($userId, $number, new DateTimeImmutable(Type\string()->coerce($delivery['finished_at']))) ? null : $number;
    }

    /** @return ?string the guests' number, as `numberOf`: the STOP may have been applied to others, or kept until a receipt names one */
    public function stop(WhatsAppUserId $userId, ?string $messageId, DateTimeImmutable $at): ?string
    {
        return $this->connection->transactional(function () use ($userId, $messageId, $at): ?string {
            $this->lock([$this->hashOf($userId)]);
            $number = $this->numberOf($userId);

            if (!$this->handlesFirst($userId, $messageId)) {
                return $number;
            }

            $numbers = Vec\filter_nulls([$number]);

            foreach ($this->numberWhatsAppIds as $ids) {
                $numbers = [...$numbers, ...$ids->numbersOf($userId)];
            }

            foreach (Dict\unique($numbers) as $stopped) {
                $this->whatsAppConsents->stopEverywhere($stopped, $at);
            }

            if ([] !== $numbers) {
                return $number;
            }

            $this->connection->executeStatement(
                <<<'SQL'
                    INSERT INTO whatsapp_pending_stops (portfolio, user_id_hash, stopped_at)
                    VALUES (:portfolio, :hash, :at)
                    ON CONFLICT (portfolio, user_id_hash) DO UPDATE SET stopped_at = GREATEST(whatsapp_pending_stops.stopped_at, EXCLUDED.stopped_at)
                    SQL,
                ['portfolio' => $userId->portfolio, 'hash' => $this->hashOf($userId), 'at' => $at],
                ['at' => Types::DATETIME_IMMUTABLE],
            );

            return null;
        });
    }

    /** True for the one caller that may answer this kept STOP. */
    public function claimAnswer(WhatsAppUserId $userId): bool
    {
        return 1 === $this->connection->executeStatement(
            'UPDATE whatsapp_pending_stops SET answered_at = :now WHERE portfolio = :portfolio AND user_id_hash = :hash AND answered_at IS NULL',
            ['now' => $this->clock->now(), 'portfolio' => $userId->portfolio, 'hash' => $this->hashOf($userId)],
            ['now' => Types::DATETIME_IMMUTABLE],
        );
    }

    public function returnAnswer(WhatsAppUserId $userId): void
    {
        $this->connection->executeStatement(
            'UPDATE whatsapp_pending_stops SET answered_at = NULL WHERE portfolio = :portfolio AND user_id_hash = :hash',
            ['portfolio' => $userId->portfolio, 'hash' => $this->hashOf($userId)],
        );
    }

    private function learnOutsideGuests(WhatsAppUserId $userId, string $messageId, string $number): void
    {
        foreach ($this->numberWhatsAppIds as $ids) {
            $sentAt = $ids->sentAt($messageId, $number);

            if (null === $sentAt) {
                continue;
            }

            $this->connection->transactional(function () use ($ids, $userId, $messageId, $number, $sentAt): void {
                $this->lock([$this->hashOf($userId)]);
                $this->lock([$userId->portfolio . ':' . $number]);

                if (!$this->changedSince($userId, $number, $sentAt)
                    && !Iter\any($this->conflicts($userId, $number), static fn (DateTimeImmutable $verified): bool => $verified >= $sentAt)
                    && $ids->link($userId, $messageId, $number, $sentAt)
                ) {
                    $this->applyKept($userId, $number);
                }
            });
        }
    }

    private function applyKept(WhatsAppUserId $userId, string $number): void
    {
        $stopped = $this->connection->fetchOne(
            'DELETE FROM whatsapp_pending_stops WHERE portfolio = :portfolio AND user_id_hash = :hash RETURNING stopped_at',
            ['portfolio' => $userId->portfolio, 'hash' => $this->hashOf($userId)],
        );

        if (false !== $stopped) {
            $this->whatsAppConsents->stopEverywhere($number, new DateTimeImmutable(Type\string()->coerce($stopped)));
        }
    }

    /** False for a STOP Meta sends again: the first may have erased the link that matched it. */
    private function handlesFirst(WhatsAppUserId $userId, ?string $messageId): bool
    {
        if (null === $messageId || '' === $messageId) {
            return true;
        }

        $now = $this->clock->now();
        $this->connection->executeStatement(
            'DELETE FROM whatsapp_handled_stops WHERE handled_at < :before',
            ['before' => $now->modify('-' . self::HANDLED_DAYS . ' days')],
            ['before' => Types::DATETIME_IMMUTABLE],
        );

        return 1 === $this->connection->executeStatement(
            'INSERT INTO whatsapp_handled_stops (message_hash, handled_at) VALUES (:hash, :now) ON CONFLICT (message_hash) DO NOTHING',
            ['hash' => $this->keyed(Str\format('whatsapp-stop:%s:%s', $userId->portfolio, $messageId)), 'now' => $now],
            ['now' => Types::DATETIME_IMMUTABLE],
        );
    }

    private function alreadyVerified(WhatsAppUserId $userId, string $number, DateTimeImmutable $sentAt): bool
    {
        return false !== $this->connection->fetchOne(
            'SELECT 1 FROM whatsapp_identities WHERE portfolio = :portfolio AND user_id = :user AND number = :number AND verified_sent_at >= :sent',
            ['portfolio' => $userId->portfolio, 'user' => $userId->id, 'number' => $number, 'sent' => $sentAt],
            ['sent' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** Whether the ID or the number changed hands at or after a message was sent, or the ID is one Meta has retired. */
    private function changedSince(WhatsAppUserId $userId, string $number, DateTimeImmutable $sentAt): bool
    {
        return false !== $this->connection->fetchOne(
            <<<'SQL'
                SELECT 1 FROM whatsapp_identity_changes
                WHERE portfolio = :portfolio
                  AND (previous_hash = :hash OR ((current_hash = :hash OR number = :number) AND changed_at >= :sent))
                LIMIT 1
                SQL,
            ['portfolio' => $userId->portfolio, 'hash' => $this->hashOf($userId), 'number' => $number, 'sent' => $sentAt],
            ['sent' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** @return bool false when the receipt conflicts with a link that a message sent as late or later verified */
    private function replaceOlder(WhatsAppUserId $userId, string $number, DateTimeImmutable $sentAt): bool
    {
        $conflicts = $this->conflicts($userId, $number);

        if ([] === $conflicts) {
            return true;
        }

        if (Iter\any($conflicts, static fn (DateTimeImmutable $verified): bool => $verified >= $sentAt)) {
            return false;
        }

        $this->connection->executeStatement(
            'DELETE FROM whatsapp_identities WHERE portfolio = :portfolio AND ((user_id = :user AND number <> :number) OR (user_id <> :user AND number = :number))',
            ['portfolio' => $userId->portfolio, 'user' => $userId->id, 'number' => $number],
        );
        $this->recordChange($userId->portfolio, null, $this->hashOf($userId), $number, $sentAt->modify('-1 second'), null);

        return true;
    }

    /** @return list<DateTimeImmutable> when the message that verified each guest link of the ID to another number, or of the number to another ID, was sent */
    private function conflicts(WhatsAppUserId $userId, string $number): array
    {
        return Vec\map(
            $this->connection->fetchFirstColumn(
                <<<'SQL'
                    SELECT verified_sent_at FROM whatsapp_identities
                    WHERE portfolio = :portfolio AND ((user_id = :user AND number <> :number) OR (user_id <> :user AND number = :number))
                    SQL,
                ['portfolio' => $userId->portfolio, 'user' => $userId->id, 'number' => $number],
            ),
            static fn (mixed $verified): DateTimeImmutable => new DateTimeImmutable(Type\string()->coerce($verified)),
        );
    }

    private function recordChange(string $portfolio, ?string $previousHash, string $currentHash, ?string $number, DateTimeImmutable $at, ?string $providerId): bool
    {
        return 1 === $this->connection->executeStatement(
            <<<'SQL'
                INSERT INTO whatsapp_identity_changes (id, portfolio, previous_hash, current_hash, number, changed_at, provider_id)
                VALUES (:id, :portfolio, :previous, :current, :number, :at, :provider)
                ON CONFLICT (provider_id) DO NOTHING
                SQL,
            ['id' => Uuid::v7()->toRfc4122(), 'portfolio' => $portfolio, 'previous' => $previousHash, 'current' => $currentHash, 'number' => $number, 'at' => $at, 'provider' => $providerId],
            ['at' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** @param list<string> $keys in one order everywhere, so two webhooks never wait on each other */
    private function lock(array $keys): void
    {
        foreach (Vec\sort($keys) as $key) {
            $this->connection->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))', ['key' => Str\format('whatsapp-identity:%s', $key)]);
        }
    }

    /** Case is kept, unlike an address's hash: Meta does not say that two IDs differing only by case are one. */
    private function hashOf(WhatsAppUserId $userId): string
    {
        return $this->keyed(Str\format('whatsapp:%s:%s', $userId->portfolio, $userId->id));
    }

    private function keyed(string $value): string
    {
        if ('' === $this->key) {
            throw new LogicException('GUEST_COMPLAINT_KEY is not set.');
        }

        return \hash_hmac('sha256', $value, $this->key);
    }
}
