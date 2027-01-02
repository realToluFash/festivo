<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange\Model;

use App\Enum\PlanFeature;

/** The facts of one plan change; each client words them, and so does the email to staff (sc-3935). */
final readonly class PlanDifference
{
    /**
     * @param ?array{have: int, allowed: int}                                              $eventsOver
     * @param ?array{events: int, allowed: int}                                            $peopleOver   live or draft events holding more people than the lower plan allows
     * @param ?array{have: int, allowed: int}                                              $seatsOver
     * @param ?array{have: int, allowed: int}                                              $eventsFreed
     * @param ?array{events: int, allowed: int, most: int}                                 $peopleFreed  most is what an event on the other plan can hold
     * @param ?array{have: int, allowed: int}                                              $seatsFreed
     * @param array{email: ?int, assistantDrafts: ?int, storageBytes: ?int, credits: ?int} $monthly      null is unlimited
     * @param array{email: ?int, assistantDrafts: ?int, storageBytes: ?int, credits: ?int} $monthlyWas
     * @param list<PlanFeature>                                                            $settingsOff
     * @param list<PlanFeature>                                                            $settingsBack
     * @param list<PlanFeature>                                                            $adds
     */
    public function __construct(
        public ?array $eventsOver,
        public ?array $peopleOver,
        public ?array $seatsOver,
        public ?array $eventsFreed,
        public ?array $peopleFreed,
        public ?array $seatsFreed,
        public array $monthly,
        public array $monthlyWas,
        public array $settingsOff,
        public array $settingsBack,
        public array $adds,
        public ?int $eventsAllowed,
        public ?int $seatsAllowed,
    ) {
    }
}
