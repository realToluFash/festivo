<?php

declare(strict_types=1);

namespace App\AI\Interfaces;

use App\AI\Exception\DraftingOff;
use App\AI\Model\DraftCharge;
use App\AI\Model\Drafting;
use App\Enum\UsageLine;
use Symfony\Component\Uid\Uuid;

/** A delivered proposal is one `ai_request` on the meter (sc-3989): held before its tool runs, charged once it is delivered, given back otherwise. */
interface DraftMeterInterface
{
    /** Read fresh: a draft delivered or credits added show on the next read. */
    public function drafting(Uuid $organisationId): Drafting;

    /**
     * @param UsageLine $line what the draft is for, kept on its record; it never changes the charge
     *
     * @return Uuid the hold
     *
     * @throws DraftingOff when neither the included drafts nor the credits cover one more
     */
    public function hold(Uuid $organisationId, UsageLine $line = UsageLine::Other): Uuid;

    /**
     * @param Uuid $interactionId the turn whose answer asked for the call, the meter's idempotency key: the same proposal settled twice is charged once
     */
    public function charge(Uuid $holdId, Uuid $interactionId): DraftCharge;

    public function release(Uuid $holdId): void;
}
