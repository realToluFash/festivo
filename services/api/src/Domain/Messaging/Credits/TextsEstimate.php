<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Credits;

use App\Domain\Billing\Meter\UnitPricer;
use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\WhatsApp\WhatsAppMeteredUse;
use App\Domain\Messaging\WhatsApp\WhatsAppNoticeTemplate;
use Psl\Vec;

/** What texts and WhatsApp messages not yet sent would take at today's prices, whatever the balance covers (sc-5937): a text's own parts at its number's country's rate, a WhatsApp message at its country's, as the meter prices them when they go. */
final readonly class TextsEstimate
{
    public function __construct(
        private UnitPricer $unitPricer,
        private WhatsAppNoticeTemplate $whatsAppNoticeTemplate,
    ) {
    }

    /** @param list<array{number: string, text: ?string}> $messages a text with its words as it would go; a WhatsApp message with none */
    public function credits(array $messages): int
    {
        return $this->unitPricer->credits(...Vec\filter_nulls(Vec\map(
            $messages,
            fn (array $message): mixed => null === $message['text']
                ? WhatsAppMeteredUse::of($message['number'], $this->whatsAppNoticeTemplate->category)
                : SmsMeteredUse::of($message['number'], SmsSegmentCounter::count($message['text'])->parts),
        )));
    }
}
