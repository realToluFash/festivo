<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\ConsultationHow;
use App\Enum\ConsultationTold;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use LogicException;
use Symfony\Component\Uid\Uuid;

/** A meeting with an enquiry's client, booked on the enquiry and seen only by whoever sees it or leads the meeting (sc-31228). Held from its start, when it can no longer change. Outlives a deleted enquiry only as a cancelled entry for the feed. */
#[ORM\Entity]
#[ORM\Table(name: 'consultations')]
#[ORM\Index(name: 'idx_consultation_enquiry_starts', columns: ['enquiry_id', 'starts_at'])]
#[ORM\Index(name: 'idx_consultation_led_by', columns: ['led_by_id'])]
class Consultation
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\ManyToOne(targetEntity: Enquiry::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Enquiry $enquiry;

    /** UTC; the start as the host chose it is this read in $timeZone. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $startsAt;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $timeZone;

    #[ORM\Column(type: Types::INTEGER)]
    private int $minutes;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: ConsultationHow::class)]
    private ConsultationHow $how;

    /** 200 visible characters (VisibleText), In person only. */
    #[ORM\Column(name: 'place', type: Types::STRING, length: 800, nullable: true)]
    private ?string $where = null;

    /** An https URL, Video call only. */
    #[ORM\Column(type: Types::STRING, length: 2048, nullable: true)]
    private ?string $link = null;

    /** Null once whoever led it has left the organisation: Nobody leading. */
    #[ORM\ManyToOne(targetEntity: Membership::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Membership $ledBy;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $bookedBy;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $createdAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $changedAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $cancelledAt = null;

    /** The feed's SEQUENCE: up by one at each change (RFC 5545 §3.8.7.4). */
    #[ORM\Column(type: Types::INTEGER)]
    private int $sequence = 0;

    /** What the client was first told (sc-37133): Tell {client} writes the changed message once any of these differs. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $bookedStartsAt;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $bookedTimeZone;

    #[ORM\Column(type: Types::INTEGER)]
    private int $bookedMinutes;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: ConsultationHow::class)]
    private ConsultationHow $bookedHow;

    #[ORM\Column(name: 'booked_place', type: Types::STRING, length: 800, nullable: true)]
    private ?string $bookedWhere = null;

    #[ORM\Column(type: Types::STRING, length: 2048, nullable: true)]
    private ?string $bookedLink = null;

    public function __construct(Enquiry $enquiry, DateTimeImmutable $startsAt, string $timeZone, int $minutes, ConsultationHow $how, ?Membership $ledBy, User $bookedBy, DateTimeImmutable $at)
    {
        $this->id = Uuid::v7();
        $this->organisation = $enquiry->getOrganisation();
        $this->enquiry = $enquiry;
        $this->startsAt = self::utc($startsAt);
        $this->timeZone = $timeZone;
        $this->minutes = $minutes;
        $this->how = $how;
        $this->ledBy = $ledBy;
        $this->bookedBy = $bookedBy;
        $this->createdAt = $at;
        $this->changedAt = $at;
        $this->bookedStartsAt = $this->startsAt;
        $this->bookedTimeZone = $timeZone;
        $this->bookedMinutes = $minutes;
        $this->bookedHow = $how;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getEnquiry(): Enquiry
    {
        return $this->enquiry ?? throw new LogicException('Its enquiry was deleted.');
    }

    public function hasEnquiry(): bool
    {
        return null !== $this->enquiry;
    }

    public function getStartsAt(): DateTimeImmutable
    {
        return $this->startsAt;
    }

    public function getEndsAt(): DateTimeImmutable
    {
        return $this->startsAt->modify('+' . $this->minutes . ' minutes');
    }

    public function getTimeZone(): string
    {
        return $this->timeZone;
    }

    public function moveTo(DateTimeImmutable $startsAt, string $timeZone, int $minutes): void
    {
        $this->startsAt = self::utc($startsAt);
        $this->timeZone = $timeZone;
        $this->minutes = $minutes;
    }

    public function getMinutes(): int
    {
        return $this->minutes;
    }

    public function getHow(): ConsultationHow
    {
        return $this->how;
    }

    public function getWhere(): ?string
    {
        return $this->where;
    }

    public function getLink(): ?string
    {
        return $this->link;
    }

    /** Only the one for How is kept. A place or a link given where the booking had none, while How is still the booked one, joins what the client was told: adding it is no change (pm, 18 Nov). */
    public function setHow(ConsultationHow $how, ?string $where, ?string $link): void
    {
        $this->how = $how;
        $this->where = ConsultationHow::InPerson === $how ? $where : null;
        $this->link = ConsultationHow::VideoCall === $how ? $link : null;
        if ($how === $this->bookedHow) {
            $this->bookedWhere ??= $this->where;
            $this->bookedLink ??= $this->link;
        }
    }

    /** Which message Tell {client} writes, or null once it has started, held or cancelled. Led by is no part of it. */
    public function toldAs(DateTimeImmutable $now): ?ConsultationTold
    {
        return match (true) {
            $this->startsAt <= $now => null,
            null !== $this->cancelledAt => ConsultationTold::Cancelled,
            $this->differsFromBooked() => ConsultationTold::Changed,
            default => ConsultationTold::Booked,
        };
    }

    private function differsFromBooked(): bool
    {
        return $this->startsAt->getTimestamp() !== $this->bookedStartsAt->getTimestamp()
            || $this->timeZone !== $this->bookedTimeZone
            || $this->minutes !== $this->bookedMinutes
            || $this->how !== $this->bookedHow
            || $this->where !== $this->bookedWhere
            || $this->link !== $this->bookedLink;
    }

    public function getLedBy(): ?Membership
    {
        return $this->ledBy;
    }

    public function setLedBy(?Membership $ledBy): void
    {
        $this->ledBy = $ledBy;
    }

    public function getBookedBy(): ?User
    {
        return $this->bookedBy;
    }

    public function getCreatedAt(): DateTimeImmutable
    {
        return $this->createdAt;
    }

    public function getChangedAt(): DateTimeImmutable
    {
        return $this->changedAt;
    }

    public function changed(DateTimeImmutable $at): void
    {
        $this->changedAt = $at;
        ++$this->sequence;
    }

    public function getCancelledAt(): ?DateTimeImmutable
    {
        return $this->cancelledAt;
    }

    public function isCancelled(): bool
    {
        return null !== $this->cancelledAt;
    }

    public function cancel(DateTimeImmutable $at): void
    {
        $this->cancelledAt = $at;
        $this->changed($at);
    }

    /** Its enquiry deleted: cancelled, with no place, no link and no enquiry, so the feed tells calendars to drop it. */
    public function leaveDeleted(DateTimeImmutable $at): void
    {
        $this->enquiry = null;
        $this->where = null;
        $this->link = null;
        $this->bookedWhere = null;
        $this->bookedLink = null;
        $this->cancel($at);
    }

    /** From its start, whether or not its length has run out; a cancelled one never is. */
    public function isHeld(DateTimeImmutable $now): bool
    {
        return null === $this->cancelledAt && $this->startsAt <= $now;
    }

    public function isAhead(DateTimeImmutable $now): bool
    {
        return null === $this->cancelledAt && $this->startsAt > $now;
    }

    /** The column holds no zone, and is read back as UTC. */
    private static function utc(DateTimeImmutable $at): DateTimeImmutable
    {
        return $at->setTimezone(new DateTimeZone('UTC'));
    }

    public function getSequence(): int
    {
        return $this->sequence;
    }
}
