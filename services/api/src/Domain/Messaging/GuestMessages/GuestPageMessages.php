<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\ChangeNotices\ChangeLine;
use App\Domain\Messaging\ChangeNotices\ChangeNoticeWording;
use App\Domain\Messaging\EventGate;
use App\Entity\Guest;
use App\Enum\GuestMessageKind;
use App\Locale\SupportedLocales;
use App\Repository\GuestMessageRepository;
use DateTimeInterface;
use Psl\Str;
use Psr\Clock\ClockInterface;

final readonly class GuestPageMessages
{
    public function __construct(
        private GuestMessageRepository $guestMessages,
        private ChangeNoticeWording $changeWording,
        private ClockInterface $clock,
    ) {
    }

    /** @return list<array{id: string, at: string, follows: ?string, kind: string, text: string, lines: array<string, list<string>>}> */
    public function of(Guest $guest): array
    {
        $event = $guest->getEvent();
        if (null !== EventGate::hostMessagesClosed($event, $this->clock->now())) {
            return [];
        }

        $entries = [];

        foreach ($this->guestMessages->sentTo($guest, GuestMessageNotice::NAME) as $message) {
            $wentAt = $message->getWentAt();
            $kind = $message->getKind();
            $text = $message->getBody();
            $note = GuestMessageKind::Invitation === $kind || GuestMessageKind::Change === $kind;
            if (null === $wentAt || ($note && '' === Str\trim($text))) {
                continue;
            }

            $lines = GuestMessageKind::Change === $kind ? ChangeLine::toldBy($message, $guest->getId()->toRfc4122()) : [];
            if (GuestMessageKind::Change === $kind && [] === $lines) {
                continue;
            }

            $prepared = [];
            if ([] !== $lines) {
                foreach (SupportedLocales::ALL as $locale) {
                    $prepared[$locale] = $this->changeWording->lines($event, $lines, $locale, headings: false);
                }
            }

            $entries[] = [
                'id' => $message->getId()->toRfc4122(),
                'at' => $wentAt->format(DateTimeInterface::ATOM),
                'follows' => $message->getFollows()?->getId()->toRfc4122(),
                'kind' => $kind->value,
                'text' => $text,
                'lines' => $prepared,
            ];
        }

        return $entries;
    }
}
