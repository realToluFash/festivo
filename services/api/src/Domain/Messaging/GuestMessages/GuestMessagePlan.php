<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Model\PlannedDelivery;
use App\Enum\GuestChannel;
use Psl\Iter;
use Psl\Vec;

/** Everyone a message goes to on their own page, and which of them Soirely can tell by email. */
final readonly class GuestMessagePlan
{
    /**
     * @param non-empty-list<PlannedDelivery> $deliveries  one per guest, as email would reach them: the people the message is for
     * @param list<PlannedDelivery>           $texts       the same guests as texts would reach them, when SMS is ticked
     * @param list<GuestChannel>              $channels    what the host ticked
     * @param int                             $textCredits what the texts that go take, and $creditsAfter what is free once they have (sc-3946)
     */
    public function __construct(
        public array $deliveries,
        public array $texts = [],
        public array $channels = [GuestChannel::Email],
        public int $textCredits = 0,
        public int $creditsAfter = 0,
    ) {
    }

    public function toldByEmail(): int
    {
        return $this->emailTicked() ? self::queued($this->deliveries) : 0;
    }

    public function toldByTexts(): int
    {
        return self::queued($this->texts);
    }

    /** @return list<PlannedDelivery> the texts to write: none when SMS is not ticked */
    public function texts(): array
    {
        return Iter\contains($this->channels, GuestChannel::Texts) ? $this->texts : [];
    }

    /** @return list<PlannedDelivery> the emails to write: none when email is not ticked */
    public function emails(): array
    {
        return $this->emailTicked() ? $this->deliveries : [];
    }

    /** @return list<PlannedDelivery> */
    public function cantBeTold(): array
    {
        return Vec\filter($this->emails(), static fn (PlannedDelivery $delivery): bool => !$delivery->isQueued());
    }

    /** @return list<PlannedDelivery> */
    public function cantBeToldByTexts(): array
    {
        return Vec\filter($this->texts, static fn (PlannedDelivery $delivery): bool => !$delivery->isQueued());
    }

    /**
     * Guests no ticked channel reaches, each with why per channel: a guest who gets the text is not listed for having no email.
     *
     * @return list<array{guestId: string, name: string, reasons: list<array{channel: string, reason: ?string}>}>
     */
    public function untold(): array
    {
        $texts = [];

        foreach ($this->texts() as $text) {
            $texts[$text->recipientId->toRfc4122()] = $text;
        }

        $untold = [];

        foreach ($this->deliveries as $delivery) {
            $id = $delivery->recipientId->toRfc4122();
            $text = $texts[$id] ?? null;
            $reasons = [];

            if ($this->emailTicked()) {
                if ($delivery->isQueued()) {
                    continue;
                }

                $reasons[] = ['channel' => 'email', 'reason' => $delivery->notSent?->value];
            }

            if (null !== $text) {
                if ($text->isQueued()) {
                    continue;
                }

                $reasons[] = ['channel' => 'sms', 'reason' => $text->notSent?->value];
            }

            if ([] !== $reasons) {
                $untold[] = ['guestId' => $id, 'name' => $delivery->name, 'reasons' => $reasons];
            }
        }

        return $untold;
    }

    /** How many texts wait for quiet hours: each goes at 09:00 their time, so one figure says it. */
    public function textsWaiting(): int
    {
        return Iter\count(Vec\filter($this->texts(), static fn (PlannedDelivery $delivery): bool => $delivery->isQueued() && null !== $delivery->notBefore));
    }

    /** How many texts the credits do not cover yet: held, and sent in order once they return (sc-3946). */
    public function textsHeld(): int
    {
        return Iter\count(Vec\filter($this->texts(), static fn (PlannedDelivery $delivery): bool => $delivery->isQueued() && null !== $delivery->held));
    }

    /** @return ?array{used: int, after: int} what the send takes in credits: texts only, email taking none; nothing when nothing is ticked */
    public function credits(): ?array
    {
        return [] === $this->channels ? null : ['used' => $this->textCredits, 'after' => $this->creditsAfter];
    }

    private function emailTicked(): bool
    {
        return Iter\contains($this->channels, GuestChannel::Email);
    }

    /** @param list<PlannedDelivery> $deliveries */
    private static function queued(array $deliveries): int
    {
        return Iter\count(Vec\filter($deliveries, static fn (PlannedDelivery $delivery): bool => $delivery->isQueued()));
    }
}
