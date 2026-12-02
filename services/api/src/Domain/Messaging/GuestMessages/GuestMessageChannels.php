<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Enum\GuestChannel;
use App\Http\Exception\ApiException;
use Psl\Iter;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The ways a host ticked for telling guests (sc-3946, WhatsApp sc-110578): an empty list is allowed and tells nobody. */
final readonly class GuestMessageChannels
{
    public function __construct(
        private TranslatorInterface $translator,
    ) {
    }

    /**
     * @param list<string>|null $names null is a request from before the channels, which tells by email
     *
     * @return list<GuestChannel> each once, in the order email, sms, whatsapp
     */
    public function read(?array $names): array
    {
        if (null === $names) {
            return [GuestChannel::Email];
        }

        $ticked = [];

        foreach ($names as $name) {
            $channel = match ($name) {
                GuestChannel::Email->value => GuestChannel::Email,
                GuestChannel::Texts->value => GuestChannel::Texts,
                GuestChannel::WhatsApp->value => GuestChannel::WhatsApp,
                default => null,
            };

            if (null === $channel) {
                throw ApiException::validation([[
                    'propertyPath' => 'channels',
                    'message' => $this->translator->trans('validation.guest_message_channel_unknown', ['channel' => $name]),
                    'code' => 'channel_unknown',
                ]]);
            }

            $ticked[$channel->value] = $channel;
        }

        return Vec\values(Vec\filter(GuestChannel::cases(), static fn (GuestChannel $channel): bool => isset($ticked[$channel->value])));
    }

    /**
     * Send without (sc-114844): the paid channels taken off what was ticked, each one ticked, and at least one ticked channel left; email is never one.
     *
     * @param list<string>       $names
     * @param list<GuestChannel> $ticked
     *
     * @return list<GuestChannel> each once, in the order sms, whatsapp
     */
    public function dropped(array $names, array $ticked): array
    {
        $dropped = $this->read($names);

        foreach ($dropped as $channel) {
            if (GuestChannel::Email === $channel || !Iter\contains($ticked, $channel)) {
                throw ApiException::validation([[
                    'propertyPath' => 'without',
                    'message' => $this->translator->trans('validation.guest_message_without_unticked', ['channel' => $channel->value]),
                    'code' => 'without_unticked',
                ]]);
            }
        }

        // Email is never dropped, so dropping as many as were ticked leaves nothing to send by.
        if ([] !== $dropped && Iter\count($dropped) === Iter\count($ticked)) {
            throw ApiException::validation([[
                'propertyPath' => 'without',
                'message' => $this->translator->trans('validation.guest_message_without_everything'),
                'code' => 'without_everything',
            ]]);
        }

        return $dropped;
    }
}
