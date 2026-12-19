<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Domain\Messaging\Model\PlannedDelivery;
use App\Entity\Event;

/** What the guest scope's Reminders to answer would then spend on the guests an invitation texts (sc-5937), so the invitation's check shows it under its own credits. */
interface InvitationRemindersInterface
{
    /** @param list<PlannedDelivery> $texts the invitation's texts: those queued are the guests reminded by text too, if none of them answers */
    public function credits(Event $event, array $texts): int;

    /**
     * Also send Reminders to answer by SMS (sc-163997): while their SMS is off, what ticking it would add and how many of those guests have no email address; null for no checkbox.
     *
     * @param list<PlannedDelivery> $texts
     *
     * @return ?array{credits: int, noEmail: int}
     */
    public function offer(Event $event, array $texts): ?array;

    /**
     * Also send Reminders to answer by WhatsApp (sc-181859): what the WhatsApp reminders would take with this send's WhatsApp guests, how many would go without any reminder while it is off, and whether it is on already; null for neither checkbox nor figure.
     *
     * @param list<PlannedDelivery> $whatsApp the invitation's WhatsApp messages
     * @param list<PlannedDelivery> $texts    the invitation's texts
     *
     * @return ?array{credits: int, noEmail: int, on: bool}
     */
    public function whatsAppOffer(Event $event, array $whatsApp, array $texts): ?array;
}
