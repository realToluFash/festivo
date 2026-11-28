<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Enum\GuestChannel;
use App\Http\Exception\ApiException;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The ways a host ticked for telling guests (sc-3946): email and sms until sc-3954 adds WhatsApp, an empty list is allowed and tells nobody. */
final readonly class GuestMessageChannels
{
    public function __construct(
        private TranslatorInterface $translator,
    ) {
    }

    /**
     * @param list<string>|null $names null is a request from before the channels, which tells by email
     *
     * @return list<GuestChannel> each once, in the order email, sms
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

        return Vec\values(Vec\filter([GuestChannel::Email, GuestChannel::Texts], static fn (GuestChannel $channel): bool => isset($ticked[$channel->value])));
    }
}
