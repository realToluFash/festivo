<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Billing\Meter\CheckedRateSealer;
use App\Domain\Messaging\Interfaces\InvitationRemindersInterface;
use App\Domain\Messaging\Model\PlannedDelivery;
use App\Domain\Messaging\Sms\EventSmsDestinations;
use App\Entity\Event;
use App\Enum\DeliveryNotSentReason;
use App\Enum\GuestMessageKind;
use Psl\Iter;
use Psl\Vec;

/** A send check's figures as the composers read them: a message to many's, a resend's, and an answer's notice in a guest's conversation (sc-3976). */
final readonly class GuestMessageCheckSerialiser
{
    public function __construct(
        private CheckedRateSealer $checkedRateSealer,
        private InvitationRemindersInterface $invitationReminders,
    ) {
    }

    /** @return array<string, mixed> an invitation's with `reminders`, what Reminders to answer would then take for the guests it texts if none of them answers (sc-5937), while their SMS is on; and `remindersTexts`, the Also send Reminders to answer by SMS checkbox's figures while it is off (sc-163997); `remindersWhatsApp`, its WhatsApp checkbox's, or its figure alone once on (sc-181859); null on any other message */
    public function of(Event $event, GuestMessagePlan $plan, ?GuestMessageKind $kind): array
    {
        $invitation = GuestMessageKind::Invitation === $kind;
        $texts = $event->textsAnswerReminders();

        return [
            'people' => Iter\count($plan->deliveries),
            'toldByEmail' => $plan->toldByEmail(),
            'toldByTexts' => $plan->toldByTexts(),
            'cantBeTold' => self::cantBeTold($plan->untold()),
            'cantBeToldByTexts' => Vec\map($plan->cantBeToldByTexts(), static fn (PlannedDelivery $delivery): array => [
                'guestId' => $delivery->recipientId->toRfc4122(),
                'name' => $delivery->name,
                'reason' => $delivery->notSent?->value,
                ...DeliveryNotSentReason::SmsDestinationUnavailable === $delivery->notSent ? ['country' => EventSmsDestinations::country($delivery->address)] : [],
            ]),
            'toldByWhatsApp' => $plan->toldByWhatsApp(),
            'insteadOfTexts' => $plan->insteadOfTexts,
            'cantBeToldByWhatsApp' => Vec\map($plan->cantBeToldByWhatsApp(), static fn (PlannedDelivery $delivery): array => [
                'guestId' => $delivery->recipientId->toRfc4122(),
                'name' => $delivery->name,
                'reason' => $delivery->notSent?->value,
            ]),
            'textsWaiting' => $plan->textsWaiting(),
            'textsHeld' => $plan->textsHeld(),
            'whatsAppWaiting' => $plan->whatsAppWaiting(),
            'whatsAppHeld' => $plan->whatsAppHeld(),
            'peopleWaiting' => $plan->peopleWaiting(),
            'credits' => $plan->credits(),
            'reminders' => $invitation && $texts ? $this->invitationReminders->credits($event, $plan->texts()) : null,
            'remindersTexts' => $invitation && !$texts ? $this->invitationReminders->offer($event, $plan->texts()) : null,
            'remindersWhatsApp' => $invitation ? $this->invitationReminders->whatsAppOffer($event, $plan->whatsApp(), $plan->texts()) : null,
            'alreadyInvited' => $plan->alreadyInvited,
            'alreadyInvitedChoice' => $plan->choice,
            'rates' => $this->checkedRateSealer->seal($event->getId(), $plan->rates),
        ];
    }

    /** @param list<array{guestId: string, name: string, reasons: list<array{channel: string, reason: ?string, country?: ?string}>, smsOff: bool}> $untold */
    public static function cantBeTold(array $untold): array
    {
        return Vec\map($untold, static fn (array $guest): array => $guest + ['reason' => $guest['reasons'][0]['reason'] ?? null]);
    }
}
