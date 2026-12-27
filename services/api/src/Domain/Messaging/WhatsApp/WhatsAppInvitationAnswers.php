<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Domain\Guest\Reply\GuestAnswers;
use App\Domain\Messaging\GuestMessages\GuestMessagesChanged;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\GuestReplies\GuestReplyWording;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\PlannedDelivery;
use App\Domain\Messaging\NotificationScheduler;
use App\Entity\Guest;
use App\Entity\InboundMessage;
use App\Enum\GuestChannel;
use App\Enum\GuestPagePhase;
use App\Enum\GuestReply;
use App\Enum\GuestReplySource;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use App\Locale\GuestLanguage;
use App\Locale\SupportedLocales;
use App\Repository\GuestRepository;
use App\Repository\InboundMessageRepository;
use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use IntlDateFormatter;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A tap on an answer quick reply, on the invitation (sc-46343) or on a reminder to answer (sc-187551), which records its source as the reminder's. */
final readonly class WhatsAppInvitationAnswers
{
    public function __construct(
        private WhatsAppAnswerButtons $buttons,
        private GuestAnswers $answers,
        private GuestRepository $guests,
        private InboundMessageRepository $inbound,
        private EntityManagerInterface $entityManager,
        private NotificationScheduler $scheduler,
        private GuestMessagesChanged $messagesChanged,
        private GuestSuppressions $suppressions,
        private GuestReplyWording $replyWording,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    public function accept(string $from, string $reference, string $providerId, ?int $stamp): void
    {
        if ('' === $providerId || 32 !== Str\length($reference)) {
            return;
        }

        $tapped = $this->buttons->tapped($reference, $from);

        if (null === $tapped) {
            return;
        }

        $event = $this->entityManager->wrapInTransaction(function () use ($tapped, $from, $providerId, $stamp): ?string {
            $guestId = Uuid::fromString($tapped['guest']);
            $this->guests->holdEventOf($guestId);
            $guest = $this->entityManager->find(Guest::class, $guestId, LockMode::PESSIMISTIC_WRITE);
            $providerKey = 'whatsapp:' . $providerId;

            if (null === $guest || null !== $guest->getRemovedAt() || null !== $guest->getErasedAt()
                || null !== $guest->getEvent()->getDeletedAt() || null !== $this->inbound->findOneBy(['providerId' => $providerKey])
            ) {
                return null;
            }

            $event = $guest->getEvent();
            $at = $this->clock->now()->setTimezone(new DateTimeZone('UTC'));
            $reply = $tapped['reply'];
            $kind = InboundKind::TapNoop;
            $locale = GuestLanguage::forMessage($guest);
            $closed = $this->answers->closedOn($guest);
            $zone = new DateTimeZone($event->getTimeZone());

            if (GuestPagePhase::Paused === $this->answers->phase($guest)) {
                $text = $this->trans('paused', $locale);
            } elseif (null !== $closed || $this->answers->started($guest)) {
                $date = null === $closed ? $event->getStartsAt() : new DateTimeImmutable($closed, $zone);
                $formatted = IntlDateFormatter::create(SupportedLocales::dates($locale), IntlDateFormatter::LONG, IntlDateFormatter::NONE, $zone)?->format($date);
                $text = $this->trans('closed', $locale, ['date' => false === $formatted || null === $formatted ? $date->setTimezone($zone)->format('Y-m-d') : $formatted]);
            } elseif (!$this->answers->open($guest)) {
                return null;
            } elseif (GuestReply::Coming === $guest->getReply()) {
                $text = $this->trans($tapped['reminder'] ? 'reminder_coming' : 'coming', $locale);
            } elseif ($reply === $guest->getReply()) {
                $last = $this->inbound->findOneBy(['guest' => $guest, 'kind' => InboundKind::TapRepeat], ['receivedAt' => 'DESC']);
                $kind = null !== $last && $last->getReceivedAt() > $at->modify('-24 hours') ? InboundKind::TapSilent : InboundKind::TapRepeat;
                $text = $this->trans('repeated', $locale, ['answer' => $this->trans(GuestReply::NotComing === $reply ? 'not_coming' : 'not_sure', $locale)]);
            } else {
                $this->answers->answer($guest, $reply, source: $tapped['reminder'] ? GuestReplySource::WhatsAppReminderButton : GuestReplySource::WhatsAppButton);
                $kind = InboundKind::TapReply;
                $hosts = [] === $event->getHosts() ? $event->getOrganisation()->getName() : $this->replyWording->names(Vec\values($event->getHosts()), $locale);
                $notComing = GuestReply::NotComing === $reply;
                $text = Str\join([
                    $this->trans($notComing ? 'confirmed_no' : 'confirmed_maybe', $locale, ['hosts' => $hosts]),
                    ...[] === $this->guests->findCompanionsOf($guest) ? [] : [$this->trans($notComing ? 'companions_no' : 'companions_maybe', $locale)],
                    $this->trans($tapped['reminder'] ? 'reminder_change' : 'change', $locale),
                ], "\n\n");
            }

            $id = Uuid::v7();
            $this->entityManager->persist(new InboundMessage($id, $event, $guest, InboundChannel::WhatsApp, $kind, $from, $reply->value, 0, 0, $providerKey, $at));

            if (InboundKind::TapSilent === $kind) {
                return null;
            }

            $openedAt = null === $stamp || $stamp >= $at->getTimestamp() ? $at : $at->setTimestamp($stamp);
            $stoppedAt = $this->suppressions->optedOutSince($event->getOrganisation()->getId(), GuestChannel::WhatsApp, $from);
            $audience = Audience::guests($event->getId(), ['guestIds' => [$guest->getId()->toRfc4122()]]);
            $this->scheduler->scheduleFannedOut(
                WhatsAppTapNotice::NAME,
                $id->toRfc4122(),
                $audience,
                ['text' => $text, 'tap' => $providerId, 'locale' => $locale, 'stoppedAt' => $stoppedAt?->format(DateTimeInterface::ATOM), 'reminder' => $tapped['reminder']],
                $event,
                [],
                whatsApp: [new PlannedDelivery($guest->getId(), $guest->getFullName() ?? '', $from, null)],
                sendBy: $openedAt->modify('+24 hours'),
            );

            return $event->getId()->toRfc4122();
        });

        if (null !== $event) {
            $this->messagesChanged->onEvent($event);
        }
    }

    /** @param array<string, string> $parameters */
    private function trans(string $key, string $locale, array $parameters = []): string
    {
        return $this->translator->trans('whatsapp_tap.' . $key, $parameters, locale: $locale);
    }
}
