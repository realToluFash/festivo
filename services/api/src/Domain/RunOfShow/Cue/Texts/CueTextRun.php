<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Domain\Billing\Meter\Exception\ReservationRefused;
use App\Domain\Billing\Meter\Exception\Unpriced;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\RunOfShow\Cue\OwnerCues;
use App\Domain\RunOfShow\Cue\OwnerName;
use App\Entity\CueText;
use App\Entity\CueTextNumber;
use App\Entity\ScheduleItem;
use App\Enum\CueCorrection;
use App\Enum\EventPhase;
use App\Enum\GuestChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Repository\CueTextCodeRepository;
use App\Repository\CueTextNumberRepository;
use App\Repository\CueTextRepository;
use App\Repository\ScheduleItemRepository;
use App\Repository\VerificationChallengeRepository;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/**
 * Every minute (sc-14611): each text due goes, and each correction due (sc-14700), each one a cue no longer needs is given back, a cue that came to the name later is set aside, and every number with nothing left to text for is erased. A text is due when its cue's expected start, as it stands then, is 10 minutes away; none goes while another of the owner's cues is running.
 */
final readonly class CueTextRun
{
    public function __construct(
        private CueTextNumberRepository $cueTextNumberRepository,
        private CueTextCodeRepository $cueTextCodeRepository,
        private CueTextRepository $cueTextRepository,
        private VerificationChallengeRepository $verificationChallengeRepository,
        private ScheduleItemRepository $scheduleItemRepository,
        private CueTexts $cueTexts,
        private CueTextUses $cueTextUses,
        private CueTextQueue $cueTextQueue,
        private CueCodeCharges $cueCodeCharges,
        private OwnerCues $ownerCues,
        private UsageMeter $usageMeter,
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    /** @return array{sent: int, erased: int} */
    public function run(): array
    {
        $erased = $this->eraseOnGoneEvents();
        $sent = 0;

        foreach ($this->cueTextNumberRepository->findAllPending() as $number) {
            $erased += $this->erasePendingIfLapsed($number) ? 1 : 0;
        }

        foreach ($this->cueTextNumberRepository->findAllOn() as $number) {
            $result = $this->runOn($number);
            $sent += $result['sent'];
            $erased += $result['erased'] ? 1 : 0;
        }

        $this->cueCodeCharges->chargeLapsed();
        $this->forgetSentNumbers();

        return ['sent' => $sent, 'erased' => $erased];
    }

    /** Deleted events, and deleted organisations' events, are read past the soft-delete filter: their numbers go at once, with their holds. */
    private function eraseOnGoneEvents(): int
    {
        $ids = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            <<<'SQL'
                SELECT n.id
                FROM cue_text_numbers n
                JOIN event_links l ON l.id = n.link_id
                JOIN events e ON e.id = l.event_id
                JOIN organisations o ON o.id = e.organisation_id
                WHERE e.deleted_at IS NOT NULL OR o.deleted_at IS NOT NULL OR l.replaced_at IS NOT NULL
                SQL,
        ));

        foreach ($ids as $id) {
            $number = $this->cueTextNumberRepository->find($id);

            if (null !== $number) {
                $this->cueTexts->erase($number);
            }
        }

        return Iter\count($ids);
    }

    /** A number whose code was never entered goes when the code expires, or when its code could not go for credits. */
    private function erasePendingIfLapsed(CueTextNumber $number): bool
    {
        $newest = $this->verificationChallengeRepository->findNewestFor($number);
        $code = $this->cueTextCodeRepository->findOneBy(['number' => $number], ['id' => 'DESC']);
        $lapsed = null === $newest || $newest->isExpired() || (null !== $code && $code->isCreditsRefused()) || !$this->stillNamed($number);

        if ($lapsed) {
            $link = $number->getLink();
            $this->cueTexts->erase($number);
            $this->cueTexts->signal($link);
        }

        return $lapsed;
    }

    /** @return array{sent: int, erased: bool} */
    private function runOn(CueTextNumber $number): array
    {
        $now = $this->clock->now();
        $link = $number->getLink();
        $event = $link->getEvent();

        if (EventPhase::Finished === EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now) || !$this->stillNamed($number)) {
            $this->cueTexts->erase($number);
            $this->cueTexts->signal($link);

            return ['sent' => 0, 'erased' => true];
        }

        $cues = $this->ownerCues->of($link, $now);
        $byItem = [];

        foreach ($cues as $cue) {
            $byItem[$cue['item']->getId()->toRfc4122()] = $cue;
        }

        $running = Iter\any($cues, static fn (array $cue): bool => $cue['running']);
        $texts = $this->cueTextRepository->findFor($number);
        $waiting = $this->cueTextQueue->waiting($number);
        $known = [];
        $changed = false;
        $sent = 0;
        $name = OwnerName::namesOn($this->scheduleItemRepository->findOnEvent($event))[$link->getKey()] ?? '';

        foreach ($texts as $text) {
            $item = $text->getItem();

            if (null !== $item) {
                $known[$item->getId()->toRfc4122()] = $text;
            }

            if (!$text->isOpen()) {
                continue;
            }

            $cue = null === $item ? null : $byItem[$item->getId()->toRfc4122()] ?? null;

            if (null === $cue || $cue['running']) {
                $this->cueTexts->giveBack($text);
                $changed = true;

                continue;
            }

            if ($cue['startsAt']->modify('-' . CueTexts::LEAD_MINUTES . ' minutes') > $now) {
                continue;
            }

            if ($running) {
                $this->cueTexts->giveBack($text);
            } elseif ($this->cueTextQueue->queue($text, $number, $cue['item'], $name, $cue['startsAt'], $now)) {
                $text->sentAt($now);
                ++$sent;
            } else {
                $this->entityManager->refresh($text);
            }

            $changed = true;
        }

        foreach ($texts as $text) {
            if ($waiting[$text->getId()->toRfc4122()]['queued'] ?? false) {
                $this->follow($text, $byItem[$text->getItem()?->getId()->toRfc4122() ?? ''] ?? null, $now);

                continue;
            }

            $changed = $this->correct($text, $number, $byItem, $running, $name, $now) || $changed;
        }

        foreach ($cues as $cue) {
            $text = $known[$cue['item']->getId()->toRfc4122()] ?? null;

            if (null !== $text && $text->isOpen() && isset($waiting[$text->getId()->toRfc4122()])) {
                $changed = $this->holdAgain($text, $number) || $changed;
            }

            if ($cue['running'] || null !== $text) {
                continue;
            }

            $this->entityManager->persist($this->later($number, $cue['item'], $cue['startsAt'] > $now->modify('+' . CueTexts::LEAD_MINUTES . ' minutes')));
            $changed = true;
        }

        $this->entityManager->flush();

        if ($changed) {
            $this->cueTexts->signal($link);
        }

        return ['sent' => $sent, 'erased' => false];
    }

    /**
     * A queued text waiting for credits (sc-201663) gives its cue's start as it moves, until the cue starts, is skipped or leaves the name.
     *
     * @param array{item: ScheduleItem, startsAt: DateTimeImmutable, running: bool}|null $cue
     */
    private function follow(CueText $text, ?array $cue, DateTimeImmutable $now): void
    {
        if (null !== $cue && !$cue['running'] && $this->cueTextQueue->startsAt($text, $cue['startsAt'], $now)) {
            $text->startMoved();
        }
    }

    /** A text whose credits a refund or a reversal took (sc-201663), set aside on others once there are enough: the soonest cue's first. */
    private function holdAgain(CueText $text, CueTextNumber $number): bool
    {
        try {
            $text->heldAgain($this->setAside($number));
        } catch (ReservationRefused|Unpriced) {
            return false;
        }

        return true;
    }

    private function setAside(CueTextNumber $number): Uuid
    {
        return $this->usageMeter->reserve($number->getLink()->getEvent()->getOrganisation()->getId(), $this->cueTextUses->text($number->getChannel() ?? GuestChannel::Texts, $number->getCountryCode()), untilDue: true)->reservationId;
    }

    /**
     * A correction due (sc-14700) goes once none of the owner's cues is running, and is dropped once its own cue has started, been skipped or left the name. One queued and still held for credits goes no later than its cue's expected start; one the outbox cancelled as no longer due is the cue's to fall due again.
     *
     * @param array<string, array{item: ScheduleItem, startsAt: DateTimeImmutable, running: bool}> $byItem
     */
    private function correct(CueText $text, CueTextNumber $number, array $byItem, bool $running, string $name, DateTimeImmutable $now): bool
    {
        $correction = $text->getCorrection();

        if (CueCorrection::Due !== $correction && CueCorrection::Queued !== $correction) {
            return false;
        }

        $item = $text->getItem();
        $cue = null === $item ? null : $byItem[$item->getId()->toRfc4122()] ?? null;

        if (CueCorrection::Queued === $correction && $this->cueTextQueue->correctionCancelled($text)) {
            $text->reopenCorrection(CueCorrections::LATER_MINUTES * 60);

            return true;
        }

        if (CueCorrection::Queued === $correction) {
            $this->cueTextQueue->sendBy($text, null === $cue || $cue['running'] ? $now->modify('-1 second') : $cue['startsAt']);

            return false;
        }

        if (null === $cue || $cue['running']) {
            $text->correct(CueCorrection::Dropped);

            return true;
        }

        if ($running) {
            return false;
        }

        if ($this->cueTextQueue->correct($text, $number, $cue['item'], $name, $cue['startsAt'], $now)) {
            $text->correct(CueCorrection::Queued);
        } else {
            $this->entityManager->refresh($text);
        }

        return true;
    }

    /** A cue that came to the owner's name after texts were turned on: set aside now, or named as having no credits; one already too close gets none. */
    private function later(CueTextNumber $number, ScheduleItem $item, bool $farEnough): CueText
    {
        if (!$farEnough) {
            return CueText::withoutText($number, $item, $this->clock->now());
        }

        try {
            return new CueText($number, $item, $this->setAside($number));
        } catch (ReservationRefused) {
            return new CueText($number, $item, null);
        } catch (Unpriced) {
            return CueText::withoutText($number, $item, $this->clock->now());
        }
    }

    /** An owner left with no items has no link (sc-3896), and its number goes. */
    private function stillNamed(CueTextNumber $number): bool
    {
        $link = $number->getLink();

        return isset(OwnerName::namesOn($this->scheduleItemRepository->findOnEvent($link->getEvent()))[$link->getKey()]);
    }

    /** Once a text before a cue, or its correction, is handed over and charged, its delivery keeps no number. */
    private function forgetSentNumbers(): void
    {
        $this->connection->executeStatement(
            'UPDATE notification_deliveries SET address = NULL WHERE type IN (:types) AND address IS NOT NULL AND usage_reservation_id IS NULL AND status <> :pending',
            ['types' => [CueTextNotice::NAME, CueCorrectionNotice::NAME], 'pending' => NotificationDeliveryStatus::Pending->value],
            ['types' => ArrayParameterType::STRING],
        );
    }
}
