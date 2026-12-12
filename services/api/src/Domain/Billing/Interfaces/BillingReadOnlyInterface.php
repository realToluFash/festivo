<?php

declare(strict_types=1);

namespace App\Domain\Billing\Interfaces;

use App\Entity\Event;
use App\Entity\Organisation;

/** An organisation that has not paid makes no new work, and a live event runs on untouched (sc-3937, docs/architecture/billing.md). */
interface BillingReadOnlyInterface
{
    /** Refused 403 `billing_read_only`: creating an event, making a draft live, inviting a member. */
    public function requireNewWork(Organisation $organisation): void;

    /** Adding a guest or messaging guests: refused only on an event that is not live. */
    public function requireNewWorkOn(Event $event): void;
}
