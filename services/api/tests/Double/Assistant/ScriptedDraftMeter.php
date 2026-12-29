<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Interfaces\DraftMeterInterface;
use App\AI\Model\DraftCharge;
use App\AI\Model\Drafting;
use App\Enum\UsageKind;
use RuntimeException;
use Symfony\Component\Uid\Uuid;

/** The draft meter in the suite: the real one, unless a test makes its charge fail as a lost connection inside the settle would. */
final class ScriptedDraftMeter implements DraftMeterInterface
{
    /** Static, because the client boots a fresh kernel for each request. */
    public static bool $chargeFails = false;

    public function __construct(
        private readonly DraftMeterInterface $meter,
    ) {
    }

    public function drafting(Uuid $organisationId, UsageKind $kind = UsageKind::AiRequest): Drafting
    {
        return $this->meter->drafting($organisationId, $kind);
    }

    public function hold(Uuid $organisationId, UsageKind $kind = UsageKind::AiRequest): Uuid
    {
        return $this->meter->hold($organisationId, $kind);
    }

    public function charge(Uuid $holdId, Uuid $interactionId, UsageKind $kind = UsageKind::AiRequest): DraftCharge
    {
        if (self::$chargeFails) {
            throw new RuntimeException('The connection was lost while settling.');
        }

        return $this->meter->charge($holdId, $interactionId, $kind);
    }

    public function release(Uuid $holdId): void
    {
        $this->meter->release($holdId);
    }
}
