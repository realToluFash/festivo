<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link\Text;

use App\Domain\Messaging\Interfaces\FollowsDeliveryInterface;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Interfaces\PaidTextInterface;
use App\Domain\Messaging\Interfaces\SpeaksForOrganisationInterface;
use App\Domain\Messaging\Interfaces\UsageLineInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\Sms\FirstTexts;
use App\Domain\Messaging\Sms\SmsSenders;
use App\Domain\Messaging\Sms\StaffStopLinks;
use App\Domain\Staff\Link\StaffLinkIssuer;
use App\Entity\StaffLinkText;
use App\Enum\EventPhase;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Enum\StaffLinkTextState;
use App\Enum\UsageLine;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** A person's own link by text (sc-77904), or their briefing, which is that link under other words (sc-95657): SMS only, in the organisation's language, paid from its credits and held for them and for the night as a guest's text is. The token is issued as the text goes, so a text that never goes issues none. */
final readonly class StaffLinkTextNotice implements NotificationTypeInterface, FollowsDeliveryInterface, PaidTextInterface, SpeaksForOrganisationInterface, UsageLineInterface
{
    public const string NAME = 'staff.link_text';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private StaffLinkIssuer $staffLinkIssuer,
        private StaffLinkTextWording $staffLinkTextWording,
        private StaffTextNight $staffTextNight,
        private StaffLinkTextOutcomes $staffLinkTextOutcomes,
        private FirstTexts $firstTexts,
        private SmsSenders $smsSenders,
        private StaffStopLinks $staffStopLinks,
        private ClockInterface $clock,
    ) {
    }

    public static function key(Uuid $entry): string
    {
        return self::NAME . ':' . $entry->toRfc4122();
    }

    public function name(): string
    {
        return self::NAME;
    }

    public function audienceKind(): NotificationAudienceKind
    {
        return NotificationAudienceKind::Person;
    }

    public function category(): NotificationCategory
    {
        return NotificationCategory::Messages;
    }

    public function priority(): NotificationPriority
    {
        return NotificationPriority::Normal;
    }

    public function channels(): array
    {
        return [NotificationChannel::Sms];
    }

    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::Automatic;
    }

    public function canBeSwitchedOff(): bool
    {
        return false;
    }

    /** Its delivery's send_by is the end of the person's link window, which only the text knows (epic 36 §3). */
    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return null;
    }

    public function speaksForOrganisation(): bool
    {
        return true;
    }

    public function carriesCode(): bool
    {
        return false;
    }

    public function supersedesEarlier(): bool
    {
        return false;
    }

    public function reachesSuppressed(): bool
    {
        return false;
    }

    public function usageLine(array $payload): UsageLine
    {
        return true === $this->text($payload)?->isBriefing() ? UsageLine::Briefing : UsageLine::StaffLink;
    }

    public function isGuestMessage(): bool
    {
        return false;
    }

    public function collapseKey(array $payload): ?string
    {
        return null;
    }

    /** Withdrawn by Mark as sent, Replace link or the person's removal. A briefing text is not sent once the event is Finished, called off or ended early included (sc-95657). */
    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        $text = $this->text($payload);

        if (null === $text || StaffLinkTextState::Queued !== $text->getState()) {
            return false;
        }

        $event = $text->getStaffMember()->getEvent();

        return !$text->isBriefing() || EventPhase::Finished !== EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $this->clock->now());
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $text = $this->text($payloads[0]) ?? throw new LogicException('A staff link text rendered after its person left the roster.');
        $entry = $text->getStaffMember();
        $event = $entry->getEvent();
        $number = $recipient->emailAddress ?? throw new LogicException('A text needs a number.');
        $organisation = $event->getOrganisation();
        $first = $this->firstTexts->isFirst($organisation->getId(), $number);
        $from = $this->smsSenders->to($number);
        $stopLink = $first && !$from->takesReplies ? $this->staffStopLinks->url($organisation->getId(), $number) : null;
        $body = $this->staffLinkTextWording->text($event->getName(), $organisation->getName(), $this->staffLinkIssuer->issue($entry), $number, $recipient->locale, $first, $stopLink, $text->isBriefing());
        $this->entityManager->flush();

        return new RenderedNotification('', $body, senderName: $from->sender);
    }

    public function releaseAt(array $payload, string $number, DateTimeImmutable $now): ?DateTimeImmutable
    {
        $text = $this->text($payload);

        return null === $text ? null : $this->staffTextNight->releaseAt($text->getStaffMember(), $number, $now);
    }

    public function waitsForCredits(): bool
    {
        return true;
    }

    public function finished(array $payload, NotificationDeliveryStatus $status, ?Uuid $recipient = null, ?NotificationChannel $channel = null): void
    {
        $text = $this->text($payload);

        if (null !== $text) {
            $this->staffLinkTextOutcomes->handedOver($text, $status);
        }
    }

    /** @param array<string, mixed> $payload */
    private function text(array $payload): ?StaffLinkText
    {
        $id = Type\shape(['textId' => Type\string()], true)->coerce($payload)['textId'];

        return $this->entityManager->find(StaffLinkText::class, $id);
    }
}
