<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Interfaces\SoftDeletableInterface;
use App\Doctrine\Traits\SoftDeletable;
use App\Doctrine\Traits\Timestampable;
use App\Enum\EventStatus;
use App\Enum\EventType;
use Closure;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** Its start and end are wall-clock times in its own zone, not instants: docs/architecture/database.md. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'events')]
#[ORM\Index(name: 'idx_event_organisation_starts', columns: ['organisation_id', 'starts_at_utc'])]
#[ORM\Index(name: 'idx_event_organisation_closes', columns: ['organisation_id', 'closes_at'])]
#[ORM\Index(name: 'idx_event_deleted', columns: ['deleted_at'])]
#[ORM\Index(name: 'idx_event_made_from_enquiry', columns: ['made_from_enquiry_id'])]
#[ORM\Index(name: 'idx_event_made_live_by', columns: ['made_live_by_id'])]
class Event implements SoftDeletableInterface
{
    use SoftDeletable;
    use Timestampable;

    public const int NAME_MAXIMUM = 120;

    public const int HOST_NAME_MAXIMUM = 60;

    public const int HOSTS_MAXIMUM = 6;

    public const int ARRIVAL_NOTE_MAXIMUM = 500;
    public const int THANK_YOU_MAXIMUM = 280;
    public const int STAFF_RULES_MAXIMUM = 2000;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\Column(type: Types::STRING, length: 480)]
    private string $name;

    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => true])]
    private bool $guestsCanWrite = true;

    #[ORM\Column(type: Types::STRING, length: 20, enumType: EventType::class)]
    private EventType $type;

    #[ORM\Column(type: Types::STRING, length: 20, enumType: EventStatus::class)]
    private EventStatus $status;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $startsAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $endsAt;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $timeZone;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $startsAtUtc;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $endsAtUtc;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $endedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $madeLiveAt = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $madeLiveBy = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $pausedAt = null;

    #[ORM\Column(
        type: Types::DATETIME_IMMUTABLE,
        nullable: true,
        insertable: false,
        updatable: false,
        columnDefinition: 'TIMESTAMP(0) WITHOUT TIME ZONE GENERATED ALWAYS AS (COALESCE(ended_at, ends_at_utc)) STORED',
        generated: 'ALWAYS',
    )]
    private ?DateTimeImmutable $closesAt = null;

    #[ORM\Column(type: Types::STRING, length: 3)]
    private string $currency;

    #[ORM\Column(type: Types::STRING, length: 480, nullable: true)]
    private ?string $venueName = null;

    #[ORM\Column(type: Types::STRING, length: 1200, nullable: true)]
    private ?string $venueAddress = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $venueLine1 = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $venueLine2 = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $venueCity = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $venueRegion = null;

    #[ORM\Column(type: Types::STRING, length: 32, nullable: true)]
    private ?string $venuePostalCode = null;

    #[ORM\Column(type: Types::STRING, length: 2, nullable: true)]
    private ?string $venueCountryCode = null;

    #[ORM\Column(type: Types::FLOAT, nullable: true)]
    private ?float $venueLatitude = null;

    #[ORM\Column(type: Types::FLOAT, nullable: true)]
    private ?float $venueLongitude = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $venuePlaceId = null;

    /** The host's, not the venue's: it stays when the venue has neither name nor address (sc-24385). */
    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $arrivalNote = null;

    /** A day in the event's own zone: replies close at its last second (sc-3780). */
    #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $replyBy = null;

    /** The day a save closed replies before the end of Reply by, in the event's zone; null when they close at the end of Reply by (sc-3780). */
    #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $repliesClosedOn = null;

    /** @var list<string> the hosts' names as guests read them, in order (sc-6713) */
    #[ORM\Column(type: Types::JSON, options: ['default' => '[]'])]
    private array $hosts = [];

    #[ORM\Column(type: Types::STRING, length: self::THANK_YOU_MAXIMUM, nullable: true)]
    private ?string $thankYou = null;

    /** The staff's house rules (sc-3917), shown as Before you start on everyone's shift page; plain text, at most STAFF_RULES_MAXIMUM code points. */
    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $staffRules = null;

    /** The staffing page's Reminder the day before (sc-4333): on by default. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => true])]
    private bool $staffReminder = true;

    /** The host's switch for Reminders to answer (sc-3974): it goes only once the event is published, whatever this says. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => true])]
    private bool $answerReminders = true;

    /** Reminders to answer by SMS as well (sc-163997): off until the host ticks it, beside what the texts would spend. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $answerReminderTexts = false;

    /** Reminders to answer by WhatsApp as well (sc-181859): off until the host ticks it, apart from its SMS. */
    #[ORM\Column(name: 'answer_reminder_whatsapp', type: Types::BOOLEAN, options: ['default' => false])]
    private bool $answerReminderWhatsApp = false;

    /** The host's switch for Before you come's email (sc-4329): it goes only once the event is published, whatever this says. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => true])]
    private bool $beforeYouCome = true;

    /** Before you come by SMS and WhatsApp as well (sc-4329): off until the host turns it on. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $beforeYouComeTexts = false;

    /** The enquiry it was made from (sc-31232), kept as a bare id so a restore can tell an enquiry since deleted from none at all (sc-161250). */
    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $madeFromEnquiryId = null;

    /** Set by the fixed retention run (sc-206777): its staff, their hours and pay, and who was named on its schedule are gone, and none may be written again. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $staffingErasedAt = null;

    /** The minutes everyone worked together, kept through that erasure only where they cannot say who worked them. */
    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $keptWorkedMinutes = null;

    /** Set by the fixed retention run (sc-207713): nobody is named or linked on its service records, and ErasedServiceAttributionListener keeps later ones so. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $serviceAttributionErasedAt = null;

    /** Set by the fixed retention run (sc-210692): nobody is linked to its arrivals or walk-ins, and ErasedDoorAttributionListener keeps later ones so. */
    // @mago-expect analysis:unused-property DoorAttributionEraser and ErasedDoorAttributionListener own this field through DBAL.
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $doorAttributionErasedAt = null;

    /** Set once a guest data run has erased every guest's details (sc-210687); erasing one guest on request never sets it. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $guestDetailsErasedAt = null;

    /** Moved by CalendarChangeListener only when what a guest's calendar shows changes, so a pause leaves a subscribed calendar as it was (sc-3627). */
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $calendarSequence = 0;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $calendarChangedAt = null;

    /** Moved by Doctrine on every update; the resource's ETag (sc-3587). */
    #[ORM\Version]
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 1])]
    private int $version = 1;

    public function __construct(Organisation $organisation, string $name, EventType $type, DateTimeImmutable $startsAt, DateTimeImmutable $endsAt, string $currency)
    {
        $this->id = Uuid::v7();
        $this->organisation = $organisation;
        $this->name = $name;
        $this->type = $type;
        $this->status = EventStatus::Draft;
        $this->setTimes($startsAt, $endsAt);
        $this->currency = $currency;
    }

    public function guestsCanWrite(): bool
    {
        return $this->guestsCanWrite;
    }

    public function setGuestsCanWrite(bool $enabled): void
    {
        $this->guestsCanWrite = $enabled;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getMadeFromEnquiryId(): ?Uuid
    {
        return $this->madeFromEnquiryId;
    }

    public function setMadeFromEnquiryId(Uuid $madeFromEnquiryId): void
    {
        $this->madeFromEnquiryId = $madeFromEnquiryId;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getName(): string
    {
        return $this->name;
    }

    public function getType(): EventType
    {
        return $this->type;
    }

    public function getStatus(): EventStatus
    {
        return $this->status;
    }

    /** In the event's zone, at the offset its rules give today. */
    public function getStartsAt(): DateTimeImmutable
    {
        return $this->zoned($this->startsAt, $this->startsAtUtc);
    }

    public function getEndsAt(): DateTimeImmutable
    {
        return $this->zoned($this->endsAt, $this->endsAtUtc);
    }

    public function getTimeZone(): string
    {
        return $this->timeZone;
    }

    /** UTC; null while it is a Draft (sc-3584). */
    public function getMadeLiveAt(): ?DateTimeImmutable
    {
        return $this->madeLiveAt;
    }

    /** The member who last made it live, while their account remains (sc-163882). */
    public function getMadeLiveBy(): ?User
    {
        return $this->madeLiveBy;
    }

    public function setMadeLiveBy(?User $madeLiveBy): void
    {
        $this->madeLiveBy = $madeLiveBy;
    }

    /** UTC; null unless it is Paused (sc-3586). */
    public function getPausedAt(): ?DateTimeImmutable
    {
        return $this->pausedAt;
    }

    /** When it was ended early, before its own end (sc-3585). */
    public function getEndedAt(): ?DateTimeImmutable
    {
        return $this->endedAt;
    }

    /** UTC, generated by the database: `ended_at`, else `ends_at_utc`. Null until the row is read back. */
    public function getClosesAt(): ?DateTimeImmutable
    {
        return $this->closesAt;
    }

    public function getCurrency(): string
    {
        return $this->currency;
    }

    /** The venue is written whole, by setVenue(); a column on its own means nothing (sc-3589). */
    public function getVenueName(): ?string
    {
        return $this->venueName;
    }

    public function getVenueAddress(): ?string
    {
        return $this->venueAddress;
    }

    public function getVenueLine1(): ?string
    {
        return $this->venueLine1;
    }

    public function getVenueLine2(): ?string
    {
        return $this->venueLine2;
    }

    public function getVenueCity(): ?string
    {
        return $this->venueCity;
    }

    public function getVenueRegion(): ?string
    {
        return $this->venueRegion;
    }

    public function getVenuePostalCode(): ?string
    {
        return $this->venuePostalCode;
    }

    public function getVenueCountryCode(): ?string
    {
        return $this->venueCountryCode;
    }

    public function getVenueLatitude(): ?float
    {
        return $this->venueLatitude;
    }

    public function getVenueLongitude(): ?float
    {
        return $this->venueLongitude;
    }

    public function getVenuePlaceId(): ?string
    {
        return $this->venuePlaceId;
    }

    public function getVersion(): int
    {
        return $this->version;
    }

    /** Only EventLifecycle calls this, once /event-states.json's transition and its guards allow it. */
    public function makeLive(DateTimeImmutable $at): void
    {
        $this->status = EventStatus::Live;
        $this->madeLiveAt = $at->setTimezone(new DateTimeZone('UTC'));
    }

    /** Only EventLifecycle calls this: before the start it calls the event off, after it ends it early (sc-3585). */
    public function end(DateTimeImmutable $at): void
    {
        $this->status = EventStatus::Ended;
        $this->endedAt = $at->setTimezone(new DateTimeZone('UTC'));
        $this->pausedAt = null;
    }

    /** Only EventLifecycle calls this: guests can do nothing until it resumes, and nothing is lost (sc-3586). */
    public function pause(DateTimeImmutable $at): void
    {
        $this->status = EventStatus::Paused;
        $this->pausedAt = $at->setTimezone(new DateTimeZone('UTC'));
    }

    /** Only EventLifecycle calls this. */
    public function resume(): void
    {
        $this->status = EventStatus::Live;
        $this->pausedAt = null;
    }

    public function getThankYou(): ?string
    {
        return $this->thankYou;
    }

    /** Only ThankYouEditor calls this, once the event is Finished and the line is cleaned (sc-6476). */
    public function setThankYou(?string $thankYou): void
    {
        $this->thankYou = $thankYou;
    }

    public function getStaffRules(): ?string
    {
        return $this->staffRules;
    }

    public function setStaffRules(?string $staffRules): void
    {
        $this->staffRules = $staffRules;
    }

    public function remindsStaff(): bool
    {
        return $this->staffReminder;
    }

    public function setStaffReminder(bool $on): void
    {
        $this->staffReminder = $on;
    }

    public function remindsGuestsToAnswer(): bool
    {
        return $this->answerReminders;
    }

    public function setAnswerReminders(bool $on): void
    {
        $this->answerReminders = $on;
    }

    public function textsAnswerReminders(): bool
    {
        return $this->answerReminderTexts;
    }

    public function setAnswerReminderTexts(bool $on): void
    {
        $this->answerReminderTexts = $on;
    }

    public function whatsAppsAnswerReminders(): bool
    {
        return $this->answerReminderWhatsApp;
    }

    public function setAnswerReminderWhatsApp(bool $on): void
    {
        $this->answerReminderWhatsApp = $on;
    }

    public function sendsBeforeYouCome(): bool
    {
        return $this->beforeYouCome;
    }

    public function setBeforeYouCome(bool $on): void
    {
        $this->beforeYouCome = $on;
    }

    public function textsBeforeYouCome(): bool
    {
        return $this->beforeYouComeTexts;
    }

    public function setBeforeYouComeTexts(bool $on): void
    {
        $this->beforeYouComeTexts = $on;
    }

    public function isStaffingErased(): bool
    {
        return null !== $this->staffingErasedAt;
    }

    public function getStaffingErasedAt(): ?DateTimeImmutable
    {
        return $this->staffingErasedAt;
    }

    public function isServiceAttributionErased(): bool
    {
        return null !== $this->serviceAttributionErasedAt;
    }

    public function isGuestDetailsErased(): bool
    {
        return null !== $this->guestDetailsErasedAt;
    }

    public function getKeptWorkedMinutes(): ?int
    {
        return $this->keptWorkedMinutes;
    }

    public function getCalendarSequence(): int
    {
        return $this->calendarSequence;
    }

    public function getCalendarChangedAt(): DateTimeImmutable
    {
        return $this->calendarChangedAt ?? $this->getCreatedAt();
    }

    public function calendarChanged(DateTimeImmutable $at): void
    {
        ++$this->calendarSequence;
        $this->calendarChangedAt = $at->setTimezone(new DateTimeZone('UTC'));
    }

    public function setName(string $name): void
    {
        $this->name = $name;
    }

    /** @return list<string> */
    public function getHosts(): array
    {
        return $this->hosts;
    }

    /** @param list<string> $hosts */
    public function setHosts(array $hosts): void
    {
        $this->hosts = $hosts;
    }

    public function getArrivalNote(): ?string
    {
        return $this->arrivalNote;
    }

    public function setArrivalNote(?string $note): void
    {
        $this->arrivalNote = $note;
    }

    public function getReplyBy(): ?DateTimeImmutable
    {
        return $this->replyBy;
    }

    public function setReplyBy(?DateTimeImmutable $day): void
    {
        $this->replyBy = $day;
    }

    public function getRepliesClosedOn(): ?DateTimeImmutable
    {
        return $this->repliesClosedOn;
    }

    public function setRepliesClosedOn(?DateTimeImmutable $day): void
    {
        $this->repliesClosedOn = $day;
    }

    public function setType(EventType $type): void
    {
        $this->type = $type;
    }

    public function setCurrency(string $currency): void
    {
        $this->currency = $currency;
    }

    public function setVenue(
        ?string $name,
        ?string $address,
        ?string $line1 = null,
        ?string $line2 = null,
        ?string $city = null,
        ?string $region = null,
        ?string $postalCode = null,
        ?string $countryCode = null,
        ?float $latitude = null,
        ?float $longitude = null,
        ?string $placeId = null,
    ): void {
        $this->venueName = $name;
        $this->venueAddress = $address;
        $this->venueLine1 = $line1;
        $this->venueLine2 = $line2;
        $this->venueCity = $city;
        $this->venueRegion = $region;
        $this->venuePostalCode = $postalCode;
        $this->venueCountryCode = $countryCode;
        $this->venueLatitude = $latitude;
        $this->venueLongitude = $longitude;
        $this->venuePlaceId = $placeId;
    }

    /** Both in the start's zone. The UTC columns are derived here and in rederiveUtc(), and written nowhere else. */
    public function setTimes(DateTimeImmutable $startsAt, DateTimeImmutable $endsAt): void
    {
        $zone = $startsAt->getTimezone();
        $utc = new DateTimeZone('UTC');

        $this->timeZone = $zone->getName();
        $this->startsAt = self::wallClock($startsAt);
        $this->endsAt = self::wallClock($endsAt->setTimezone($zone));
        $this->startsAtUtc = $startsAt->setTimezone($utc);
        $this->endsAtUtc = $endsAt->setTimezone($utc);
    }

    /** @param Closure(DateTimeImmutable, DateTimeZone): DateTimeImmutable $resolve applied to the stored wall-clock times, which it leaves as the host entered them */
    public function rederiveUtc(Closure $resolve): bool
    {
        $zone = new DateTimeZone($this->timeZone);
        $utc = new DateTimeZone('UTC');
        $startsAtUtc = (self::matchingInstant($this->startsAt, $this->startsAtUtc, $zone) ?? $resolve($this->startsAt, $zone))->setTimezone($utc);
        $endsAtUtc = (self::matchingInstant($this->endsAt, $this->endsAtUtc, $zone) ?? $resolve($this->endsAt, $zone))->setTimezone($utc);

        if ($startsAtUtc->format('Y-m-d H:i:s') === $this->startsAtUtc->format('Y-m-d H:i:s') && $endsAtUtc->format('Y-m-d H:i:s') === $this->endsAtUtc->format('Y-m-d H:i:s')) {
            return false;
        }

        $this->startsAtUtc = $startsAtUtc;
        $this->endsAtUtc = $endsAtUtc;

        return true;
    }

    private function zoned(DateTimeImmutable $wallClock, DateTimeImmutable $utc): DateTimeImmutable
    {
        $zone = new DateTimeZone($this->timeZone);

        return self::matchingInstant($wallClock, $utc, $zone) ?? new DateTimeImmutable($wallClock->format('Y-m-d H:i:s'), $zone);
    }

    private static function matchingInstant(DateTimeImmutable $wallClock, DateTimeImmutable $utc, DateTimeZone $zone): ?DateTimeImmutable
    {
        $saved = new DateTimeImmutable($utc->format('Y-m-d H:i:s'), new DateTimeZone('UTC'))->setTimezone($zone);

        return $saved->format('Y-m-d H:i:s') === $wallClock->format('Y-m-d H:i:s') ? $saved : null;
    }

    private static function wallClock(DateTimeImmutable $zoned): DateTimeImmutable
    {
        return new DateTimeImmutable($zoned->format('Y-m-d H:i:s'), new DateTimeZone('UTC'));
    }
}
