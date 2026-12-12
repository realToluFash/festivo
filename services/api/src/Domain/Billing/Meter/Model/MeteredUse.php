<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter\Model;

use App\Enum\UsageKind;
use App\Enum\UsageLine;
use App\Enum\WhatsAppCategory;
use InvalidArgumentException;

/** What a caller reserves or settles: a kind, how many, what sets its price, and what it was for. */
final readonly class MeteredUse
{
    /** @var int<1, max> segments for an SMS, otherwise 1 per message or request */
    public int $quantity;

    /**
     * @param ?string $country               ISO 3166-1 alpha-2 of the recipient, which prices an SMS or a WhatsApp message
     * @param ?int    $checkedCreditsPerUnit the price the host's check showed for it, which it is then held at whatever the price is now (sc-148721)
     */
    public function __construct(
        public UsageKind $kind,
        int $quantity = 1,
        public ?string $country = null,
        public ?WhatsAppCategory $whatsAppCategory = null,
        public ?int $checkedCreditsPerUnit = null,
        public UsageLine $line = UsageLine::Other,
    ) {
        if (UsageKind::StorageBytes === $kind) {
            throw new InvalidArgumentException('Storage is a gauge: it is measured, never reserved or settled.');
        }

        if ($quantity < 1) {
            throw new InvalidArgumentException('A metered use counts at least one unit.');
        }

        $this->quantity = $quantity;

        if ((UsageKind::Sms === $kind || UsageKind::WhatsApp === $kind) && null === $country) {
            throw new InvalidArgumentException('An SMS or a WhatsApp message is priced by its country.');
        }

        if (UsageKind::WhatsApp === $kind && null === $whatsAppCategory) {
            throw new InvalidArgumentException('A WhatsApp message is priced by the category Meta billed.');
        }
    }
}
