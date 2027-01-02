<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\ChangeNotices\ChangeLine;
use App\Domain\Messaging\ChangeNotices\ChangeNoticeWording;
use App\Domain\Messaging\EventGate;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Entity\InboundMessage;
use App\Enum\GuestMessageKind;
use App\Locale\SupportedLocales;
use App\Repository\GuestMessageRepository;
use App\Repository\InboundMessageRepository;
use DateTimeInterface;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;

final readonly class GuestPageMessages
{
    public function __construct(
        private GuestMessageRepository $guestMessages,
        private InboundMessageRepository $inboundMessageRepository,
        private ChangeNoticeWording $changeWording,
        private ClockInterface $clock,
    ) {
    }

    /** @return list<array{id: string, at: string, follows: ?string, kind: string, text: string, lines: array<string, list<string>>, eventDays: ?array{firstDay: string, lastDay: string, timeZone: string}}> */
    public function of(Guest $guest): array
    {
        $event = $guest->getEvent();
        $entries = [];

        foreach ($this->messagesFor($guest) as $message) {
            $wentAt = $message->getWentAt();
            $kind = $message->getKind();
            if (null === $wentAt) {
                continue;
            }

            $lines = GuestMessageKind::Change === $kind ? ChangeLine::toldBy($message, $guest->getId()->toRfc4122()) : [];

            $prepared = [];
            if ([] !== $lines) {
                foreach (SupportedLocales::ALL as $locale) {
                    $prepared[$locale] = $this->changeWording->pageLines($event, $lines, $locale);
                }
            }

            $entries[] = [
                'id' => $message->getId()->toRfc4122(),
                'at' => $wentAt->format(DateTimeInterface::ATOM),
                'follows' => $message->getFollows()?->getId()->toRfc4122(),
                'kind' => $kind->value,
                'text' => $message->getBody(),
                'lines' => $prepared,
                'eventDays' => $message->getEventDays(),
            ];
        }

        return $entries;
    }

    /** @return list<array{id: string, at: string, text: string}> */
    public function sentBy(Guest $guest): array
    {
        if (null !== EventGate::hostMessagesClosed($guest->getEvent(), $this->clock->now())) {
            return [];
        }

        return Vec\map($this->inboundMessageRepository->sentFromPage($guest), static fn (InboundMessage $message): array => [
            'id' => $message->getId()->toRfc4122(),
            'at' => $message->getReceivedAt()->format(DateTimeInterface::ATOM),
            'text' => $message->getBody(),
        ]);
    }

    /** @return list<GuestMessage> */
    public function messagesFor(Guest $guest): array
    {
        if (null !== EventGate::hostMessagesClosed($guest->getEvent(), $this->clock->now())) {
            return [];
        }

        return $this->onPage($guest, $this->guestMessages->sentTo($guest, GuestMessageNotice::NAME));
    }

    /**
     * @param list<GuestMessage> $sent
     *
     * @return list<GuestMessage>
     */
    public function onPage(Guest $guest, array $sent): array
    {
        $guestId = $guest->getId()->toRfc4122();
        $messages = [];
        foreach ($sent as $message) {
            if (($message->isInvitation() || $message->isChange()) && '' === Str\trim($message->getBody())) {
                continue;
            }
            if ($message->isChange() && [] === ($message->getChangeDetails()[$guestId] ?? [])) {
                continue;
            }

            $messages[$message->getId()->toRfc4122()] = $message;
        }

        $visible = [];
        foreach ($messages as $message) {
            $follows = $message->getFollows()?->getId()->toRfc4122();
            if (null === $follows || isset($messages[$follows])) {
                $visible[] = $message;
            }
        }

        return $visible;
    }
}
