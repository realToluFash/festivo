<?php

declare(strict_types=1);

namespace App\Enum;

use Psl\Iter;

/** Something a plan may switch on; which plan has which is the catalogue's to say, never a test of the plan by name (sc-581, sc-3928). */
enum PlanFeature: string
{
    case ServiceFloor = 'service_floor';
    case GuestList = 'guest_list';
    case Seating = 'seating';
    case Invitations = 'invitations';
    case Budget = 'budget';
    case Vendors = 'vendors';
    case SmsChannel = 'sms_channel';
    case WhatsAppChannel = 'whatsapp_channel';
    case Assistant = 'assistant';
    case EmailDomains = 'email_domains';
    case AuditLog = 'audit_log';
    case GuestDataDeletion = 'guest_data_deletion';
    case Margin = 'margin';
    case Branding = 'branding';
    case Api = 'api';
    case Enquiries = 'enquiries';

    /** In the catalogue and not built yet. The web's `planFeatures.ts` holds the same list, and its `pricing.test.ts` compares the two (sc-218501). */
    private const array NOT_BUILT = [self::Branding, self::Api];

    public function isShownToBuyers(): bool
    {
        return !Iter\contains(self::NOT_BUILT, $this);
    }

    /** Tracking spend or selling the event on presumes planning it, so no plan grants either without `budget` (sc-97). */
    public function requires(): ?self
    {
        return match ($this) {
            self::Vendors, self::Margin => self::Budget,
            default => null,
        };
    }
}
