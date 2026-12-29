<?php

declare(strict_types=1);

namespace App\AI\Interfaces;

use App\AI\Exception\DraftingOff;
use App\AI\Model\DraftCharge;
use App\AI\Model\Drafting;
use App\Enum\UsageKind;
use Symfony\Component\Uid\Uuid;

/** A delivered proposal is one use of its context's kind on the meter, an `ai_request` (sc-3989) or a `floor_plan` (sc-3996): held before its tool runs, charged once it is delivered, given back otherwise. */
interface DraftMeterInterface
{
    /** Read fresh: a draft delivered or credits added show on the next read. */
    public function drafting(Uuid $organisationId, UsageKind $kind = UsageKind::AiRequest): Drafting;

    /**
     * @return Uuid the hold
     *
     * @throws DraftingOff when neither the included drafts nor the credits cover one more
     */
    public function hold(Uuid $organisationId, UsageKind $kind = UsageKind::AiRequest): Uuid;

    /**
     * @param Uuid $interactionId the turn whose answer asked for the call, the meter's idempotency key: the same proposal settled twice is charged once
     */
    public function charge(Uuid $holdId, Uuid $interactionId, UsageKind $kind = UsageKind::AiRequest): DraftCharge;

    public function release(Uuid $holdId): void;
}
