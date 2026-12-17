<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\Credits\TextsEstimate;
use App\Domain\Messaging\GuestMessages\GuestReach;
use App\Domain\Messaging\Interfaces\InvitationRemindersInterface;
use App\Domain\Messaging\Model\PlannedDelivery;
use App\Domain\Messaging\Sms\FirstTexts;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Enum\AnswerDue;
use App\Enum\EventStatus;
use App\Enum\GuestConditionType;
use App\Enum\GuestReply;
use App\Enum\NotificationChannel;
use App\Locale\GuestLanguage;
use App\Repository\GuestRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

final readonly class AutomaticCredits implements InvitationRemindersInterface
{
    public function __construct(
        private AnswerReminders $answerReminders,
        private AnswerReminder $answerReminder,
        private BeforeYouComes $beforeYouComes,
        private BeforeYouCome $beforeYouCome,
        private GuestReach $guestReach,
        private GuestRepository $guestRepository,
        private TextsEstimate $textsEstimate,
        private FirstTexts $firstTexts,
        private ClockInterface $clock,
    ) {
    }

    public function reminders(Event $event): int
    {
        return $event->textsAnswerReminders() ? $this->remindersWith($event, $this->beforeYouComeTexts($event)) : 0;
    }

    /** The row's Also by SMS figure (sc-163997): on, what its texts will spend; off, what switching it on would add. Null for none to show. */
    public function reminderTexts(Event $event): ?int
    {
        if (!$this->answerReminders->isOn($event)) {
            return null;
        }

        $credits = $this->remindersWith($event, $this->beforeYouComeTexts($event), true);

        return $credits > 0 ? $credits : null;
    }

    /** Counts this send's guests and those an earlier send invited by SMS. */
    public function offer(Event $event, array $texts): ?array
    {
        $queued = Vec\filter($texts, static fn (PlannedDelivery $text): bool => $text->isQueued() && null !== $text->address);

        if ($event->textsAnswerReminders() || !$this->answerReminders->isOn($event) || [] === $queued) {
            return null;
        }

        $byGuest = Dict\filter($this->sendMessages($event, $queued), static fn (array $messages): bool => [] !== $messages);

        foreach ($this->remindersBySend($event, $this->beforeYouComeTexts($event), true) as $send) {
            foreach ($send['guests'] as $id => $message) {
                if (!Iter\any($queued, static fn (PlannedDelivery $text): bool => $text->recipientId->toRfc4122() === $id)) {
                    $byGuest[$id][] = $message;
                }
            }
        }

        $credits = $this->textsEstimate->credits(Vec\flatten(Vec\values($byGuest)));

        if ($credits <= 0) {
            return null;
        }

        $ids = Vec\map(Vec\keys($byGuest), static fn (int|string $id): Uuid => Uuid::fromString((string) $id));
        $noEmail = Vec\filter(
            $this->guestReach->deliveries($event->getOrganisation()->getId(), $ids),
            static fn (PlannedDelivery $email): bool => !$email->isQueued(),
        );

        return ['credits' => $credits, 'noEmail' => Iter\count($noEmail)];
    }

    /** Off, what switching its texts on would add; after the day's send, only the guests it missed for want of an email, and that no text or WhatsApp message of it reached. */
    public function beforeYouCome(Event $event): ?int
    {
        if (EventStatus::Draft === $event->getStatus() || !$event->sendsBeforeYouCome() || $this->clock->now() >= $event->getStartsAt()) {
            return null;
        }

        $texts = $event->textsBeforeYouCome();

        if ($this->beforeYouComes->dayWent($event)) {
            $credits = $texts ? 0 : $this->beforeYouComeCredits($event, true);
        } else {
            $credits = $this->beforeYouComeCredits($event, false);
            $credits -= $texts ? 0 : $this->remindersWith($event, false) - $this->remindersWith($event, true);
        }

        return $credits > 0 ? $credits : null;
    }

    /** A guest the event has invited is reminded as `ahead` has them, by what they still owe and the days already sent them; one it has not yet invited owes the reply, on each reply day still to go. */
    public function credits(Event $event, array $texts): int
    {
        $queued = Vec\filter($texts, static fn (PlannedDelivery $text): bool => $text->isQueued() && null !== $text->address);

        return [] === $queued ? 0 : $this->textsEstimate->credits(Vec\flatten(Vec\values($this->sendMessages($event, $queued))));
    }

    /**
     * @param non-empty-list<PlannedDelivery> $queued
     *
     * @return array<string, list<array{number: string, text: string}>>
     */
    private function sendMessages(Event $event, array $queued): array
    {
        $sends = $this->answerReminders->ahead($event);
        $owedBy = [];

        foreach ($sends as $send) {
            foreach ($send['owed'] as $id => $owed) {
                $owedBy[$id][] = $owed;
            }
        }

        $days = $this->answerReminders->replyDaysAhead($event);
        $guests = $this->guests(Vec\map($queued, static fn (PlannedDelivery $text): Uuid => $text->recipientId));
        $byGuest = [];

        foreach ($queued as $text) {
            $id = $text->recipientId->toRfc4122();
            $guest = $guests[$id] ?? null;

            if (null === $guest) {
                continue;
            }

            $number = Type\string()->coerce($text->address);
            $reminders = $owedBy[$id] ?? ($guest->isInvited() || !Iter\contains([null, GuestReply::NoReply], $guest->getReply()) ? [] : Vec\fill(Math\maxva($days, 0), [AnswerDue::Reply]));
            $rendered = [];
            $byGuest[$id] = [];

            foreach ($reminders as $owed) {
                $key = Str\join(Vec\map($owed, static fn (AnswerDue $due): string => $due->value), ',');
                $rendered[$key] ??= $this->reminderText($event, $guest, $owed, $number);
                $byGuest[$id][] = $rendered[$key];
            }
        }

        return $byGuest;
    }

    /**
     * Each scheduled send still to go, email only at 0, with what its texts and WhatsApp messages would take, each counted as `reminders()` and `beforeYouCome()` count them (sc-163882). A send that goes at once is not among them.
     *
     * @return list<array{row: string, rules: list<string>, day: string, credits: int}>
     */
    public function sends(Event $event): array
    {
        $sends = Vec\map(
            $this->remindersBySend($event, $this->beforeYouComeTexts($event)),
            static fn (array $send): array => ['row' => AnswerReminders::REMINDERS, 'rules' => $send['rules'], 'day' => $send['day'], 'credits' => $send['credits']],
        );

        if ($event->sendsBeforeYouCome() && !$this->beforeYouComes->dayWent($event)) {
            $credits = $this->beforeYouComeTexts($event) ? $this->beforeYouComeCredits($event, false) : 0;
            $sends[] = ['row' => BeforeYouComes::ROW, 'rules' => ['day'], 'day' => BeforeYouComes::day($event), 'credits' => $credits];
        }

        return $sends;
    }

    private function remindersWith(Event $event, bool $beforeYouComeTexts, bool $asIfTexts = false): int
    {
        return Iter\reduce($this->remindersBySend($event, $beforeYouComeTexts, $asIfTexts), static fn (int $sum, array $send): int => $sum + $send['credits'], 0);
    }

    /**
     * @return list<array{day: string, rules: list<string>, credits: int, guests: array<string, array{number: string, text: string}>}>
     */
    private function remindersBySend(Event $event, bool $beforeYouComeTexts, bool $asIfTexts = false): array
    {
        $sends = $this->answerReminders->ahead($event);
        $ids = $event->textsAnswerReminders() || $asIfTexts ? Vec\unique(Vec\flat_map($sends, static fn (array $send): array => Vec\keys($send['owed']))) : [];

        if ([] === $ids) {
            return Vec\map($sends, static fn (array $send): array => ['day' => $send['day'], 'rules' => $send['rules'], 'credits' => 0, 'guests' => []]);
        }

        $uuids = Vec\map($ids, Uuid::fromString(...));
        $numbers = [];

        foreach ($this->guestReach->automatic($event->getId(), $uuids, [NotificationChannel::Email, NotificationChannel::Sms]) as [$channel, $delivery]) {
            if (NotificationChannel::Sms === $channel && $delivery->isQueued() && null !== $delivery->address) {
                $numbers[$delivery->recipientId->toRfc4122()] = $delivery->address;
            }
        }

        $day = BeforeYouComes::day($event);
        $toldByBeforeYouCome = $beforeYouComeTexts ? Dict\flip(Vec\map($this->beforeYouComeTexted($event, false), static fn (array $row): string => $row[1]->recipientId->toRfc4122())) : [];
        $guests = $this->guests($uuids);
        $bySend = [];

        foreach ($sends as $send) {
            $messages = [];

            foreach ($send['owed'] as $id => $owed) {
                $guest = $guests[$id] ?? null;
                $number = $numbers[$id] ?? null;

                if (null === $guest || null === $number || ($send['day'] === $day && isset($toldByBeforeYouCome[$id]))) {
                    continue;
                }

                $messages[$id] = $this->reminderText($event, $guest, $owed, $number);
            }

            $bySend[] = ['day' => $send['day'], 'rules' => $send['rules'], 'credits' => $this->textsEstimate->credits(Vec\values($messages)), 'guests' => $messages];
        }

        return $bySend;
    }

    private function beforeYouComeTexts(Event $event): bool
    {
        return $event->sendsBeforeYouCome() && $event->textsBeforeYouCome() && !$this->beforeYouComes->dayWent($event);
    }

    private function beforeYouComeCredits(Event $event, bool $noEmail): int
    {
        $rows = $this->beforeYouComeTexted($event, $noEmail);
        $guests = $this->guests(Vec\map($rows, static fn (array $row): Uuid => $row[1]->recipientId));
        $first = $this->firstTexts->among($event->getOrganisation()->getId(), Vec\map($rows, static fn (array $row): string => Type\string()->coerce($row[1]->address)));
        $messages = [];

        foreach ($rows as [$channel, $delivery]) {
            $guest = $guests[$delivery->recipientId->toRfc4122()] ?? null;
            $number = Type\string()->coerce($delivery->address);

            if (null === $guest) {
                continue;
            }

            $messages[] = ['number' => $number, 'text' => NotificationChannel::WhatsApp === $channel ? null : $this->beforeYouCome->smsText($event, $guest, $number, GuestLanguage::forMessage($guest), $first[$number] ?? true)];
        }

        return $this->textsEstimate->credits($messages);
    }

    /** @return list<array{NotificationChannel, PlannedDelivery}> */
    private function beforeYouComeTexted(Event $event, bool $noEmail): array
    {
        $coming = GuestAudienceResolver::audience($event->getId(), GuestMessage::CONDITIONS, [], [['type' => GuestConditionType::Coming->value]]);
        $ids = Vec\map($this->guestReach->plan($event, $coming), static fn (PlannedDelivery $email): Uuid => $email->recipientId);
        $only = $noEmail ? Vec\values(Dict\diff($this->beforeYouComes->noEmail($event), $this->beforeYouCome->texted($event))) : null;
        $ids = null === $only ? $ids : Vec\filter($ids, static fn (Uuid $id): bool => Iter\contains($only, $id->toRfc4122()));

        return Vec\filter(
            $this->guestReach->bySwitches($event->getId(), $ids, false, true),
            static fn (array $row): bool => $row[1]->isQueued() && null !== $row[1]->address,
        );
    }

    /**
     * @param list<AnswerDue> $owed
     *
     * @return array{number: string, text: string}
     */
    private function reminderText(Event $event, Guest $guest, array $owed, string $number): array
    {
        return ['number' => $number, 'text' => $this->answerReminder->smsText($event, $guest, $owed, $number, GuestLanguage::forMessage($guest), false)];
    }

    /**
     * @param list<Uuid> $ids
     *
     * @return array<string, Guest>
     */
    private function guests(array $ids): array
    {
        return [] === $ids ? [] : Dict\from_entries(Vec\map(
            Type\vec(Type\instance_of(Guest::class))->coerce($this->guestRepository->findBy(['id' => $ids])),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest],
        ));
    }
}
