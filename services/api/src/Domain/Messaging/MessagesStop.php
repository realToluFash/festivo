<?php

declare(strict_types=1);

namespace App\Domain\Messaging;

use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Interfaces\SpeaksForOrganisationInterface;
use App\Entity\Organisation;
use App\Enum\ErrorCode;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Http\Exception\ApiException;
use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Psl\Iter;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Soirely support stopped an organisation's messages under clause 7.4 of its Terms (sc-156159): nothing goes by email, text or WhatsApp on its behalf to anyone who is not one of its members. */
final readonly class MessagesStop
{
    public const string REFUSED = 'organisation.messages_stopped';

    /** Recorded on what the stop caught, and read by Who it reached. */
    public const string OUTCOME = 'messages stopped';

    private const array CHANNELS = [NotificationChannel::Email, NotificationChannel::Sms, NotificationChannel::WhatsApp];

    public function __construct(
        private Connection $connection,
        private TranslatorInterface $translator,
    ) {
    }

    /** Whether the stop holds back this type on this channel: a member's own mail and push go whatever it says. */
    public static function covers(NotificationTypeInterface $type, NotificationChannel $channel): bool
    {
        return Iter\contains(self::CHANNELS, $channel) && self::speaksFor($type);
    }

    public static function speaksFor(NotificationTypeInterface $type): bool
    {
        return ($type instanceof SpeaksForOrganisationInterface && $type->speaksForOrganisation())
            || NotificationAudienceKind::Guest === $type->audienceKind()
            || NotificationAudienceKind::Staff === $type->audienceKind();
    }

    public function stoppedAt(Uuid $organisationId): ?DateTimeImmutable
    {
        return $this->stoppedAtOn($organisationId->toRfc4122(), null);
    }

    /** For a queued row: its organisation's, or else its event's. */
    public function stoppedAtOn(mixed $organisationId, ?string $eventId): ?DateTimeImmutable
    {
        $organisationId = \is_string($organisationId) ? $organisationId : null;

        if (null === $organisationId && null === $eventId) {
            return null;
        }

        $at = $this->connection->fetchOne(
            <<<'SQL'
                SELECT o.messages_stopped_at
                FROM organisations o
                WHERE o.id = COALESCE(CAST(:organisation AS UUID), (SELECT e.organisation_id FROM events e WHERE e.id = CAST(:event AS UUID)))
                SQL,
            ['organisation' => $organisationId, 'event' => $eventId],
        );

        return \is_string($at) ? new DateTimeImmutable($at, new DateTimeZone('UTC')) : null;
    }

    /** Before anything is queued: a Send a stopped organisation's member presses is refused whole, and nothing is held or written. */
    public function require(Organisation $organisation): void
    {
        $at = $this->stoppedAt($organisation->getId());

        if (null !== $at) {
            throw new ApiException(
                ErrorCode::MessagesStopped,
                $this->translator->trans(self::REFUSED, ['organisation' => $organisation->getName()]),
                members: ['stoppedAt' => $at->format(DateTimeInterface::ATOM)],
            );
        }
    }
}
