<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk\Model;

use App\Enum\PlanFeature;

/** A locked Enterprise page Ask an owner can be pressed on, which the owners' email names (sc-72241). */
enum LockedPage: string
{
    case DataAndControl = 'data_and_control';
    case EmailDomains = 'email_domains';
    case AuditLog = 'audit_log';
    case GuestDataDeletion = 'guest_data_deletion';

    /** The hub is locked while email domains are, the first of the settings it leads to. */
    public function feature(): PlanFeature
    {
        return match ($this) {
            self::DataAndControl, self::EmailDomains => PlanFeature::EmailDomains,
            self::AuditLog => PlanFeature::AuditLog,
            self::GuestDataDeletion => PlanFeature::GuestDataDeletion,
        };
    }
}
