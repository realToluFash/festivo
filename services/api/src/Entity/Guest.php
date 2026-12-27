<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\AskAgain;
use App\Enum\GuestInvitationMethod;
use App\Enum\GuestReply;
use App\Enum\GuestReplyHow;
use App\Enum\GuestReplySource;
use App\Enum\NeedKind;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;

/** On an event's list (sc-1468). A companion has a `host` and no contact, reply, link or invitation: they come as their host replies, and are invited when their host is. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'guests')]
#[ORM\Index(name: 'idx_guest_mobile', columns: ['mobile'])]
#[ORM\Index(name: 'idx_guests_removal', columns: ['removal_id'])]
#[ORM\Index(name: 'idx_guest_reply_recorded_by', columns: ['reply_recorded_by_id'], options: ['where' => '(reply_recorded_by_id IS NOT NULL)'])]
#[ORM\Index(name: 'idx_guest_replies_reopened_by', columns: ['replies_reopened_by_id'], options: ['where' => '(replies_reopened_by_id IS NOT NULL)'])]
#[ORM\UniqueConstraint(name: 'uniq_guest_check_in_code', columns: ['check_in_code'])]
#[ORM\UniqueConstraint(name: 'uniq_guest_add_key', columns: ['event_id', 'added_by_id', 'add_key'], options: ['where' => '(add_key IS NOT NULL)'])]
class Guest
{
    use Timestampable;

    public const int NAME_MAXIMUM = 200;

    public const int COMPANIONS_MAXIMUM = 10;

    public const int GREET_AS_MAXIMUM = 60;

    public const int ADD_KEY_MAXIMUM = 100;

    /** The guest's own page, followed by their link token (sc-1526). */
    public const string PAGE_PATH = '/i/';

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $pageWritingStoppedAt = null;

    #[ORM\Column(type: Types::STRING, length: 720, nullable: true)]
    private ?string $pageWritingStoppedBy = null;

    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $pageWritingStoppedById = null;

    #[ORM\ManyToOne(targetEntity: self::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'CASCADE')]
    private ?Guest $host;

    /** Exactly as typed, title and all; null only for a companion left unnamed. */
    #[ORM\Column(type: Types::STRING, length: 800, nullable: true)]
    private ?string $fullName;

    /** The name without case or accents, for "already on the list". */
    #[ORM\Column(type: Types::STRING, length: 800, nullable: true)]
    private ?string $nameKey;

    #[ORM\Column(type: Types::STRING, length: 254, nullable: true)]
    private ?string $email;

    /** E.164. */
    #[ORM\Column(type: Types::STRING, length: 20, nullable: true)]
    private ?string $mobile;

    #[ORM\Column(type: 'datetime_ms_immutable', nullable: true)]
    private ?DateTimeImmutable $mobileAddedAt = null;

    /** A hard bounce on an email to this address (sc-3942): later messages skip it until the address is changed. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $emailBouncingAt = null;

    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: GuestReply::class)]
    private ?GuestReply $reply;

    /** When the current reply was given; sending the same answer again keeps it. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $repliedAt = null;

    #[ORM\Column(type: Types::STRING, length: 32, nullable: true, enumType: GuestReplySource::class)]
    private ?GuestReplySource $replySource = null;

    /** Who recorded a reply a host gave for the guest, and how the guest told them (sc-3787); null for the guest's own. */
    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $replyRecordedBy = null;

    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $replyRecordedById = null;

    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: GuestReplyHow::class)]
    private ?GuestReplyHow $replyRecordedHow = null;

    /** Set on the guest's page after Not sure yet (sc-1363); any other reply recorded, or a new link, clears it. */
    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: AskAgain::class)]
    private ?AskAgain $askAgain = null;

    /** The day, in the event's zone, an `On` or `TooLate` ask was for. */
    #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $askAgainOn = null;

    /** A companion's place under their host, from 1; a host's is 0. */
    #[ORM\Column(type: Types::SMALLINT, options: ['default' => 0])]
    private int $position;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $addedBy;

    #[ORM\Column(type: Types::STRING, length: self::ADD_KEY_MAXIMUM, nullable: true)]
    private ?string $addKey = null;

    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $addFingerprint = null;

    /** A host's ETag (sc-3773): GuestEditor raises it on each saved change, their companions' included. */
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 1])]
    private int $version = 1;

    /** What `/i/<token>` carries (sc-1526); null for a companion, who has no link. */
    #[ORM\Column(type: Types::STRING, length: 43, unique: true, nullable: true)]
    private ?string $linkToken;

    /** What the guest shows at the door (sc-1301): held by whoever holds a link, and never the link itself. */
    #[ORM\Column(type: Types::STRING, length: 43, nullable: true)]
    private ?string $checkInCode;

    /** A host's Let them change their reply: they may answer after Reply by, until the start (sc-3780). */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $repliesReopenedAt = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $repliesReopenedBy = null;

    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $repliesReopenedById = null;

    /** Somebody holding the link said it reached the wrong person; replacing the link clears it. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $linkFlagged = false;

    /** Null while Not yet invited (sc-3788); any reply sets it, and only a mark by hand is ever taken back. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $invitedAt = null;

    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: GuestInvitationMethod::class)]
    private ?GuestInvitationMethod $invitationMethod = null;

    /** Who marked them by hand; null for the other methods. */
    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $invitedBy = null;

    /** How messages address them (sc-3960), such as "Auntie Bisi"; null greets them by their full name. */
    #[ORM\Column(type: Types::STRING, length: 240, nullable: true)]
    private ?string $greetAs = null;

    /** The host's Language for them (sc-3790): one of SupportedLocales::ALL, or null for Not set. */
    #[ORM\Column(type: Types::STRING, length: 8, nullable: true)]
    private ?string $language = null;

    /** What the guest picked on their own page, which outranks the host's Language. */
    #[ORM\Column(type: Types::STRING, length: 8, nullable: true)]
    private ?string $chosenLanguage = null;

    /** The words of each ticked Other (sc-3777), keyed by NeedKind::otherField(); its code is a GuestNeed. */
    #[ORM\Column(type: Types::STRING, length: 400, nullable: true)]
    private ?string $otherAllergy = null;

    #[ORM\Column(type: Types::STRING, length: 400, nullable: true)]
    private ?string $otherDiet = null;

    #[ORM\Column(type: Types::STRING, length: 400, nullable: true)]
    private ?string $otherAccess = null;

    /** For those who manage guests only: never the kitchen, the floor or the guest. */
    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $needsNote = null;

    /** When the needs were last changed, and whether by the guest on their own page (sc-3778) or by a host; null until anyone records one. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $needsChangedAt = null;

    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $needsChangedByGuest = false;

    /** A companion the guest unticked (sc-3779): Not coming only while their host is Coming, and kept while Held so Coming again restores it. On a host, only a household's named guest (sc-5223). */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $notComingByGuest = false;

    /** The host's switch (sc-5223): the household answers together and can be Coming without its named guest. Never on without a place for a companion. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $invitedAsHousehold = false;

    /** The guest typed this companion's name on their page; the host changing it clears it (sc-3779). */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $namedByGuest = false;

    /** A host's group (sc-3775); a companion's is always null, since they are in their host's. Deleting the group leaves the guest in none. */
    #[ORM\ManyToOne(targetEntity: GuestGroup::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?GuestGroup $group = null;

    /** Taken off the list and inside their undo (sc-3774): gone from the list and the counts, their link still working, until GuestRemovals erases them. A companion carries their host's. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $removedAt = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $removedBy = null;

    /** The many-guest removal they went in (sc-3776), so its one Undo and its one erasure take them all; null for one removed alone. A companion carries none. */
    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $removalId = null;

    /** Recorded at the door (sc-1454): once, with when and by whom, and never touching their reply, companions or details. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $arrivedAt = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $arrivedBy = null;

    /** Added at the door with a full name and nothing else (sc-1454): no reply, companions or link. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $walkIn = false;

    /** Erased on a guest's request (sc-30193): from this instant nothing is sent to them and nothing of theirs changes; GuestErasures takes their name and contact details. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $erasedAt = null;

    private function __construct(Event $event, ?Guest $host, ?string $fullName, ?string $nameKey, ?string $email, ?string $mobile, ?GuestReply $reply, int $position, ?User $addedBy, #[SensitiveParameter] ?string $linkToken, #[SensitiveParameter] ?string $checkInCode)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->host = $host;
        $this->fullName = $fullName;
        $this->nameKey = $nameKey;
        $this->email = $email;
        $this->mobile = $mobile;
        $this->reply = $reply;
        $this->position = $position;
        $this->addedBy = $addedBy;
        $this->linkToken = $linkToken;
        $this->checkInCode = $checkInCode;
    }

    /** Not yet invited, until somebody invites them (sc-3788). */
    public static function listed(Event $event, string $fullName, string $nameKey, ?string $email, ?string $mobile, ?User $addedBy, #[SensitiveParameter] string $linkToken, #[SensitiveParameter] string $checkInCode): self
    {
        return new self($event, null, $fullName, $nameKey, $email, $mobile, GuestReply::NoReply, 0, $addedBy, $linkToken, $checkInCode);
    }

    public static function walkedIn(Event $event, string $fullName, string $nameKey, User $by, DateTimeImmutable $at): self
    {
        $guest = new self($event, null, $fullName, $nameKey, null, null, null, 0, $by, null, null);
        $guest->walkIn = true;
        $guest->arrive($at, $by);

        return $guest;
    }

    public static function companionOf(self $host, ?string $fullName, ?string $nameKey, int $position, ?User $addedBy): self
    {
        return new self($host->event, $host, $fullName, $nameKey, null, null, null, $position, $addedBy, null, null);
    }

    public function getPageWritingStoppedAt(): ?DateTimeImmutable
    {
        return $this->pageWritingStoppedAt;
    }

    public function getPageWritingStoppedBy(): ?string
    {
        return $this->pageWritingStoppedBy;
    }

    public function getPageWritingStoppedById(): ?Uuid
    {
        return $this->pageWritingStoppedById;
    }

    public function stopPageWriting(User $user, DateTimeImmutable $at): void
    {
        $this->pageWritingStoppedAt = $at;
        $this->pageWritingStoppedBy = $user->getName();
        $this->pageWritingStoppedById = $user->getId();
    }

    public function allowPageWriting(): void
    {
        $this->pageWritingStoppedAt = null;
        $this->pageWritingStoppedBy = null;
        $this->pageWritingStoppedById = null;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getHost(): ?Guest
    {
        return $this->host;
    }

    public function getFullName(): ?string
    {
        return $this->fullName;
    }

    public function getNameKey(): ?string
    {
        return $this->nameKey;
    }

    public function getEmail(): ?string
    {
        return $this->email;
    }

    public function getMobile(): ?string
    {
        return $this->mobile;
    }

    public function getReply(): ?GuestReply
    {
        return $this->reply;
    }

    public function getRepliedAt(): ?DateTimeImmutable
    {
        return $this->repliedAt;
    }

    public function getReplySource(): ?GuestReplySource
    {
        return $this->replySource;
    }

    public function getReplyRecordedBy(): ?string
    {
        return $this->replyRecordedBy;
    }

    public function getReplyRecordedHow(): ?GuestReplyHow
    {
        return $this->replyRecordedHow;
    }

    /** Replaces the reply; the same answer from the same hand changes nothing and keeps its date, while the guest's own answer always replaces one a host recorded. False when nothing changed. */
    public function reply(GuestReply $reply, DateTimeImmutable $at, GuestReplySource $source, ?User $recordedBy = null, ?GuestReplyHow $how = null): bool
    {
        if ($reply === $this->reply && $recordedBy?->getName() === $this->replyRecordedBy && $how === $this->replyRecordedHow) {
            return false;
        }

        $this->reply = $reply;
        $this->repliedAt = $at;
        $this->replySource = $source;
        $this->replyRecordedBy = $recordedBy?->getName();
        $this->replyRecordedById = $recordedBy?->getId();
        $this->replyRecordedHow = $how;
        $this->forgetAskAgain();

        if (!$this->isInvited()) {
            $this->invite(GuestInvitationMethod::Reply, $at, null);
        }

        return true;
    }

    public function getAskAgain(): ?AskAgain
    {
        return $this->askAgain;
    }

    public function getAskAgainOn(): ?DateTimeImmutable
    {
        return $this->askAgainOn;
    }

    /** A day, or null for Don't ask me again; the last save wins. */
    public function askAgain(?DateTimeImmutable $on): void
    {
        $this->askAgain = null === $on ? AskAgain::Never : AskAgain::On;
        $this->askAgainOn = $on;
    }

    public function askAgainTooLate(): void
    {
        $this->askAgain = AskAgain::TooLate;
    }

    private function forgetAskAgain(): void
    {
        $this->askAgain = null;
        $this->askAgainOn = null;
    }

    public function getRepliesReopenedAt(): ?DateTimeImmutable
    {
        return $this->repliesReopenedAt;
    }

    public function getRepliesReopenedBy(): ?string
    {
        return $this->repliesReopenedBy;
    }

    public function setRepliesReopened(DateTimeImmutable $at, User $by): void
    {
        $this->repliesReopenedAt = $at;
        $this->repliesReopenedBy = $by->getName();
        $this->repliesReopenedById = $by->getId();
    }

    public function isInvited(): bool
    {
        return null !== $this->invitedAt;
    }

    public function getInvitedAt(): ?DateTimeImmutable
    {
        return $this->invitedAt;
    }

    public function getInvitationMethod(): ?GuestInvitationMethod
    {
        return $this->invitationMethod;
    }

    public function getInvitedBy(): ?User
    {
        return $this->invitedBy;
    }

    /** The first invitation stands: a guest already invited stays as recorded. False when nothing changed. */
    public function invite(GuestInvitationMethod $method, DateTimeImmutable $at, ?User $by): bool
    {
        if ($this->isInvited()) {
            return false;
        }

        $this->invitedAt = $at;
        $this->invitationMethod = $method;
        $this->invitedBy = $by;

        return true;
    }

    /** Only a mark made by hand on a guest who has not replied can be taken back. */
    public function canUninvite(): bool
    {
        return true === $this->invitationMethod?->isByHand() && (null === $this->reply || GuestReply::NoReply === $this->reply);
    }

    public function uninvite(): void
    {
        $this->invitedAt = null;
        $this->invitationMethod = null;
        $this->invitedBy = null;
    }

    public function getPosition(): int
    {
        return $this->position;
    }

    public function getAddedBy(): ?User
    {
        return $this->addedBy;
    }

    /** As the host typed it: a name the guest gave becomes the host's once the host changes it. */
    public function setFullName(?string $fullName, ?string $nameKey): void
    {
        if ($fullName !== $this->fullName) {
            $this->namedByGuest = false;
        }

        $this->fullName = $fullName;
        $this->nameKey = $nameKey;
    }

    public function nameByGuest(string $fullName, string $nameKey): void
    {
        if ($fullName === $this->fullName) {
            return;
        }

        $this->fullName = $fullName;
        $this->nameKey = $nameKey;
        $this->namedByGuest = true;
    }

    public function isNamedByGuest(): bool
    {
        return $this->namedByGuest;
    }

    public function isNotComingByGuest(): bool
    {
        return $this->notComingByGuest;
    }

    public function markComingByGuest(bool $coming): void
    {
        $this->notComingByGuest = !$coming;
    }

    public function isInvitedAsHousehold(): bool
    {
        return $this->invitedAsHousehold;
    }

    /** Off drops the named guest's own Not coming, so they answer as any guest again. */
    public function inviteAsHousehold(bool $household): void
    {
        $this->invitedAsHousehold = $household;

        if (!$household && null === $this->host) {
            $this->notComingByGuest = false;
        }
    }

    /** The case a host's change may not undo (sc-5223): the household is Coming and its named guest is not. */
    public function isComingWithoutHolder(): bool
    {
        return $this->invitedAsHousehold && GuestReply::Coming === $this->reply && $this->notComingByGuest;
    }

    public function setEmail(?string $email): void
    {
        if ($email !== $this->email) {
            $this->emailBouncingAt = null;
        }

        $this->email = $email;
    }

    public function isEmailBouncing(): bool
    {
        return null !== $this->emailBouncingAt;
    }

    public function emailBounced(DateTimeImmutable $at): void
    {
        $this->emailBouncingAt = $at;
    }

    public function setMobile(?string $mobile, ?DateTimeImmutable $at = null): void
    {
        if (null === $mobile || null === $this->mobile) {
            $this->mobileAddedAt = null === $mobile ? null : $at;
        }

        $this->mobile = $mobile;
    }

    public function getGreetAs(): ?string
    {
        return $this->greetAs;
    }

    public function setGreetAs(?string $greetAs): void
    {
        $this->greetAs = $greetAs;
    }

    /** What {greeting} fills in: their Greet as, or their full name. */
    public function greeting(): string
    {
        return $this->greetAs ?? $this->fullName ?? '';
    }

    public function getLanguage(): ?string
    {
        return $this->language;
    }

    public function setLanguage(?string $language): void
    {
        $this->language = $language;
    }

    public function getChosenLanguage(): ?string
    {
        return $this->chosenLanguage;
    }

    public function choseLanguage(string $language): void
    {
        $this->chosenLanguage = $language;
    }

    public function getOther(NeedKind $kind): ?string
    {
        return match ($kind) {
            NeedKind::Allergen => $this->otherAllergy,
            NeedKind::Diet => $this->otherDiet,
            NeedKind::Access => $this->otherAccess,
        };
    }

    public function setOther(NeedKind $kind, ?string $words): void
    {
        match ($kind) {
            NeedKind::Allergen => $this->otherAllergy = $words,
            NeedKind::Diet => $this->otherDiet = $words,
            NeedKind::Access => $this->otherAccess = $words,
        };
    }

    public function getNeedsNote(): ?string
    {
        return $this->needsNote;
    }

    public function setNeedsNote(?string $note): void
    {
        $this->needsNote = $note;
    }

    public function getGroup(): ?GuestGroup
    {
        return $this->group;
    }

    public function setGroup(?GuestGroup $group): void
    {
        $this->group = $group;
    }

    public function getNeedsChangedAt(): ?DateTimeImmutable
    {
        return $this->needsChangedAt;
    }

    public function isNeedsChangedByGuest(): bool
    {
        return $this->needsChangedByGuest;
    }

    public function needsChanged(DateTimeImmutable $at, bool $byGuest): void
    {
        $this->needsChangedAt = $at;
        $this->needsChangedByGuest = $byGuest;
    }

    public function setPosition(int $position): void
    {
        $this->position = $position;
    }

    public function getVersion(): int
    {
        return $this->version;
    }

    public function raiseVersion(): void
    {
        ++$this->version;
    }

    public function getLinkToken(): ?string
    {
        return $this->linkToken;
    }

    public function getCheckInCode(): ?string
    {
        return $this->checkInCode;
    }

    /** Ends the old link and the check-in code its page showed at once, and clears the wrong-person flag. */
    public function replaceLink(#[SensitiveParameter] string $linkToken, #[SensitiveParameter] string $checkInCode): void
    {
        $this->linkToken = $linkToken;
        $this->checkInCode = $checkInCode;
        $this->linkFlagged = false;
        $this->forgetAskAgain();
    }

    public function isLinkFlagged(): bool
    {
        return $this->linkFlagged;
    }

    public function flagLink(): void
    {
        $this->linkFlagged = true;
    }

    public function isErased(): bool
    {
        return null !== $this->erasedAt;
    }

    public function getErasedAt(): ?DateTimeImmutable
    {
        return $this->erasedAt;
    }

    public function isRemoved(): bool
    {
        return null !== $this->removedAt;
    }

    public function recordAdd(string $key, string $fingerprint): void
    {
        $this->addKey = $key;
        $this->addFingerprint = $fingerprint;
    }

    public function matchesAdd(string $fingerprint): bool
    {
        return $this->addFingerprint === $fingerprint;
    }

    public function clearAdd(): void
    {
        $this->addKey = null;
        $this->addFingerprint = null;
    }

    public function getRemovedAt(): ?DateTimeImmutable
    {
        return $this->removedAt;
    }

    public function getRemovedBy(): ?User
    {
        return $this->removedBy;
    }

    public function getRemovalId(): ?Uuid
    {
        return $this->removalId;
    }

    public function remove(DateTimeImmutable $at, ?User $by, ?Uuid $removalId = null): void
    {
        $this->removedAt = $at;
        $this->removedBy = $by;
        $this->removalId = $removalId;
    }

    public function undoRemoval(): void
    {
        $this->removedAt = null;
        $this->removedBy = null;
        $this->removalId = null;
    }

    public function isWalkIn(): bool
    {
        return $this->walkIn;
    }

    public function hasArrived(): bool
    {
        return null !== $this->arrivedAt;
    }

    public function getArrivedAt(): ?DateTimeImmutable
    {
        return $this->arrivedAt;
    }

    public function getArrivedBy(): ?User
    {
        return $this->arrivedBy;
    }

    /** The first arrival stands, so a second press of Arrived changes nothing; one recorded earlier on a device that was offline takes its place (sc-1301). False when nothing changed. */
    public function arrive(DateTimeImmutable $at, User $by): bool
    {
        if (null !== $this->arrivedAt && $this->arrivedAt <= $at) {
            return false;
        }

        $this->arrivedAt = $at;
        $this->arrivedBy = $by;

        return true;
    }

    /** False when they had not arrived. */
    public function undoArrival(): bool
    {
        if (!$this->hasArrived()) {
            return false;
        }

        $this->arrivedAt = null;
        $this->arrivedBy = null;

        return true;
    }

    public function hasDoorAttribution(): bool
    {
        return null !== $this->arrivedBy || ($this->walkIn && null !== $this->addedBy);
    }

    /** Names nobody at the door any more, and keeps the arrival, its time, and who added a guest to the list. */
    public function clearDoorAttribution(): void
    {
        $this->arrivedBy = null;

        if ($this->walkIn) {
            $this->addedBy = null;
        }
    }
}
