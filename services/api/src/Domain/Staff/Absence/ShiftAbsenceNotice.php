<?php

declare(strict_types=1);

namespace App\Domain\Staff\Absence;

use App\Domain\Messaging\Interfaces\NamesPeopleInterface;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Staff\ShiftNotice\ShiftNoticeWording;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Locale\FormerMember;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Type;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Each Can't make it and each I can make it after all, at once, to the members who manage the event's staff (sc-112434); by push alone, and Mute this event does not hold it. */
final readonly class ShiftAbsenceNotice implements NotificationTypeInterface, NamesPeopleInterface
{
    public const string NAME = 'staff.shift_absence';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ShiftNoticeWording $shiftNoticeWording,
        private TranslatorInterface $translator,
        private FormerMember $formerMember,
    ) {
    }

    /** @return array<string, mixed> what the push says, kept as it was when they pressed */
    public static function payload(Event $event, User $by, string $name, string $job, DateTimeImmutable $startsAt, DateTimeImmutable $endsAt, bool $cant): array
    {
        return [
            'eventId' => $event->getId()->toRfc4122(),
            'name' => $name,
            'accountId' => $by->getId()->toRfc4122(),
            'job' => $job,
            'startsAt' => $startsAt->format('Y-m-d\TH:i'),
            'endsAt' => $endsAt->format('Y-m-d\TH:i'),
            'cant' => $cant,
        ];
    }

    public function name(): string
    {
        return self::NAME;
    }

    public function nameKeys(): array
    {
        return ['name' => 'accountId'];
    }

    public function audienceKind(): NotificationAudienceKind
    {
        return NotificationAudienceKind::Member;
    }

    public function category(): NotificationCategory
    {
        return NotificationCategory::EventDay;
    }

    public function priority(): NotificationPriority
    {
        return NotificationPriority::Urgent;
    }

    public function channels(): array
    {
        return [NotificationChannel::Push];
    }

    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::ChangeNotice;
    }

    public function canBeSwitchedOff(): bool
    {
        return true;
    }

    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return null;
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

    public function isGuestMessage(): bool
    {
        return false;
    }

    public function collapseKey(array $payload): ?string
    {
        return null;
    }

    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        return false === $this->event($payload)?->isStaffingErased();
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $event = $this->event($payloads[0]) ?? throw new LogicException('Its event went after it was found still due.');
        $said = Type\shape([
            'name' => Type\string(),
            'job' => Type\string(),
            'startsAt' => Type\string(),
            'endsAt' => Type\string(),
            'cant' => Type\bool(),
        ], true)->coerce($payloads[0]);
        $utc = new DateTimeZone('UTC');
        $span = $this->shiftNoticeWording->span($event, new DateTimeImmutable($said['startsAt'], $utc), new DateTimeImmutable($said['endsAt'], $utc), $recipient->locale);

        return new RenderedNotification(
            $event->getName(),
            $this->translator->trans($said['cant'] ? 'staff.cant_make_it.marked' : 'staff.cant_make_it.unmarked', [
                'name' => $this->formerMember->named($said['name'], $recipient->locale) ?? '',
                'job' => $said['job'],
                ...$span,
            ], 'messages', $recipient->locale),
            place: '/app/events/' . $event->getId()->toRfc4122() . '/staff',
        );
    }

    /** @param array<string, mixed> $payload */
    private function event(array $payload): ?Event
    {
        return $this->entityManager->find(Event::class, Type\shape(['eventId' => Type\string()], true)->coerce($payload)['eventId']);
    }
}
