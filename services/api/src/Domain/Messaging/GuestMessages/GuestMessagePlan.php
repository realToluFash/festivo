<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Model\PlannedDelivery;
use App\Domain\Messaging\Sms\EventSmsDestinations;
use App\Enum\DeliveryNotSentReason;
use App\Enum\GuestChannel;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/** Everyone a message goes to on their own page, and which of them Soirely can tell by email. */
final readonly class GuestMessagePlan
{
    /**
     * @param non-empty-list<PlannedDelivery> $deliveries     one per guest, as email would reach them: the people the message is for
     * @param list<PlannedDelivery>           $texts          the same guests as texts would reach them, when SMS is ticked, less those WhatsApp tells instead
     * @param list<GuestChannel>              $channels       what the host ticked
     * @param int                             $textCredits    what the texts and WhatsApp messages that go take, and $creditsAfter what is free once they have (sc-3946)
     * @param list<PlannedDelivery>           $whatsApp       the same guests as WhatsApp would reach them, when it is ticked (sc-110578)
     * @param int                             $insteadOfTexts how many of them WhatsApp tells and a text would have too: their texts are left out of $texts (sc-3954)
     * @param list<string>                    $textable       with SMS not ticked, the guests a text would have reached, read by the check only: their why ends in "SMS is off" (sc-3954)
     * @param list<array<string, ?string>>    $alreadyInvited an invitation's guests already invited, A to Z, each with how and when (sc-3971), read by the check only
     * @param bool                            $choice         whether the check offers Leave them out and Send again: only when leaving them out still leaves somebody
     * @param array<string, int>              $rates          credits per segment of each country the formula priced, which a check hands back with the send (sc-148721)
     */
    public function __construct(
        public array $deliveries,
        public array $texts = [],
        public array $channels = [GuestChannel::Email],
        public int $textCredits = 0,
        public int $creditsAfter = 0,
        public array $whatsApp = [],
        public int $insteadOfTexts = 0,
        public array $textable = [],
        public array $alreadyInvited = [],
        public bool $choice = false,
        public array $rates = [],
        public int $heldCredits = 0,
    ) {
    }

    /** @param list<string> $textable */
    public function withTextable(array $textable): self
    {
        return new self($this->deliveries, $this->texts, $this->channels, $this->textCredits, $this->creditsAfter, $this->whatsApp, $this->insteadOfTexts, $textable, $this->alreadyInvited, $this->choice, $this->rates, $this->heldCredits);
    }

    /** @param list<array<string, ?string>> $alreadyInvited */
    public function withInvited(array $alreadyInvited, bool $choice): self
    {
        return new self($this->deliveries, $this->texts, $this->channels, $this->textCredits, $this->creditsAfter, $this->whatsApp, $this->insteadOfTexts, $this->textable, $alreadyInvited, $choice, $this->rates, $this->heldCredits);
    }

    /** Nobody a ticked channel reaches: an invitation is refused then, where a message still goes on their pages. */
    public function reachesNobody(): bool
    {
        return Iter\count($this->untold()) === Iter\count($this->deliveries);
    }

    /** @return list<string> the guests a ticked channel tells: nobody when nothing is ticked */
    public function told(): array
    {
        if ([] === $this->channels) {
            return [];
        }

        $untold = Dict\flip(Vec\map($this->untold(), static fn (array $guest): string => $guest['guestId']));

        return Vec\values(Vec\filter(
            Vec\map($this->deliveries, static fn (PlannedDelivery $delivery): string => $delivery->recipientId->toRfc4122()),
            static fn (string $id): bool => !isset($untold[$id]),
        ));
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

    public function toldByWhatsApp(): int
    {
        return self::queued($this->whatsApp());
    }

    /** @return list<PlannedDelivery> the WhatsApp messages to write: none when WhatsApp is not ticked */
    public function whatsApp(): array
    {
        return Iter\contains($this->channels, GuestChannel::WhatsApp) ? $this->whatsApp : [];
    }

    /** @return list<PlannedDelivery> */
    public function cantBeToldByWhatsApp(): array
    {
        return Vec\filter($this->whatsApp(), static fn (PlannedDelivery $delivery): bool => !$delivery->isQueued());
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
     * @return list<array{guestId: string, name: string, reasons: list<array{channel: string, reason: ?string, country?: ?string}>, smsOff: bool}>
     */
    public function untold(): array
    {
        $texts = self::byRecipient($this->texts());
        $whatsApp = self::byRecipient($this->whatsApp());
        $textable = Dict\flip($this->textable);
        $untold = [];

        foreach ($this->deliveries as $delivery) {
            $id = $delivery->recipientId->toRfc4122();
            $text = $texts[$id] ?? null;
            $message = $whatsApp[$id] ?? null;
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

                $reasons[] = [
                    'channel' => 'sms',
                    'reason' => $text->notSent?->value,
                    ...DeliveryNotSentReason::SmsDestinationUnavailable === $text->notSent ? ['country' => EventSmsDestinations::country($text->address)] : [],
                ];
            }

            if (null !== $message) {
                if ($message->isQueued()) {
                    continue;
                }

                $reasons[] = ['channel' => 'whatsapp', 'reason' => $message->notSent?->value];
            }

            if ([] !== $reasons) {
                $untold[] = ['guestId' => $id, 'name' => $delivery->name, 'reasons' => $reasons, 'smsOff' => isset($textable[$id])];
            }
        }

        return $untold;
    }

    /**
     * The resend check's Still can't be told: with nothing ticked, everyone it is for, by name with no reason.
     *
     * @return list<array{guestId: string, name: string, reasons: list<array{channel: string, reason: ?string, country?: ?string}>, smsOff: bool}>
     */
    public function untoldOnResend(): array
    {
        if ([] !== $this->channels) {
            return Vec\map($this->untold(), static fn (array $guest): array => ['reasons' => Vec\map($guest['reasons'], self::noWhatsAppNumberAsNotAgreed(...))] + $guest);
        }

        return Vec\map($this->deliveries, static fn (PlannedDelivery $delivery): array => ['guestId' => $delivery->recipientId->toRfc4122(), 'name' => $delivery->name, 'reasons' => [], 'smsOff' => false]);
    }

    /**
     * @param array{channel: string, reason: ?string, country?: ?string} $reason
     *
     * @return array{channel: string, reason: ?string, country?: ?string}
     */
    private static function noWhatsAppNumberAsNotAgreed(array $reason): array
    {
        return 'whatsapp' === $reason['channel'] && DeliveryNotSentReason::NoAddress->value === $reason['reason']
            ? ['channel' => 'whatsapp', 'reason' => DeliveryNotSentReason::NoWhatsAppConsent->value]
            : $reason;
    }

    /** How many texts wait for quiet hours: each goes at 09:00 their time, so one figure says it. */
    public function textsWaiting(): int
    {
        return Iter\count(Vec\filter($this->texts(), static fn (PlannedDelivery $delivery): bool => $delivery->isQueued() && null !== $delivery->notBefore));
    }

    /** How many texts the credits do not cover yet: held, and sent in order once they return (sc-3946). */
    public function textsHeld(): int
    {
        return self::held($this->texts());
    }

    public function whatsAppWaiting(): int
    {
        return Iter\count(Vec\filter($this->whatsApp(), static fn (PlannedDelivery $delivery): bool => $delivery->isQueued() && null !== $delivery->notBefore));
    }

    /** How many people a text or a WhatsApp message waits for at 09:00, each counted once whichever channel waits (sc-110578). */
    public function peopleWaiting(): int
    {
        $waiting = static fn (PlannedDelivery $delivery): bool => $delivery->isQueued() && null !== $delivery->notBefore;

        return Iter\count(self::byRecipient([...Vec\filter($this->texts(), $waiting), ...Vec\filter($this->whatsApp(), $waiting)]));
    }

    /** How many WhatsApp messages the credits do not cover yet, held in the same hold as the texts (sc-110578). */
    public function whatsAppHeld(): int
    {
        return self::held($this->whatsApp());
    }

    /** @return ?array{used: int, after: int} what the send takes in credits: texts and WhatsApp, email taking none; nothing when nothing is ticked */
    public function credits(): ?array
    {
        return [] === $this->channels ? null : ['used' => $this->textCredits, 'after' => $this->creditsAfter];
    }

    private function emailTicked(): bool
    {
        return Iter\contains($this->channels, GuestChannel::Email);
    }

    /** The guests with a text or WhatsApp message held for credits, each counted once: the email sentence after a send takes its form from them (sc-3932). */
    public function guestsHeld(): int
    {
        $held = Vec\filter([...$this->texts(), ...$this->whatsApp()], static fn (PlannedDelivery $delivery): bool => $delivery->isQueued() && null !== $delivery->held);

        return Iter\count(Dict\unique(Vec\map($held, static fn (PlannedDelivery $delivery): string => $delivery->recipientId->toRfc4122())));
    }

    private static function held(array $deliveries): int
    {
        return Iter\count(Vec\filter($deliveries, static fn (PlannedDelivery $delivery): bool => $delivery->isQueued() && null !== $delivery->held));
    }

    /**
     * @param list<PlannedDelivery> $deliveries
     *
     * @return array<string, PlannedDelivery>
     */
    private static function byRecipient(array $deliveries): array
    {
        return Dict\from_entries(Vec\map($deliveries, static fn (PlannedDelivery $delivery): array => [$delivery->recipientId->toRfc4122(), $delivery]));
    }

    /** @param list<PlannedDelivery> $deliveries */
    private static function queued(array $deliveries): int
    {
        return Iter\count(Vec\filter($deliveries, static fn (PlannedDelivery $delivery): bool => $delivery->isQueued()));
    }
}
