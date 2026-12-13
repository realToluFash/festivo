<?php

declare(strict_types=1);

namespace App\AI\Model;

use DateTimeImmutable;
use DateTimeZone;

/** Whether an organisation can be sent a draft now, and the numbers each flow's cost line and Questions only show (sc-3989). */
final readonly class Drafting
{
    public const string UNLIMITED = 'unlimited';

    /**
     * @param ?int $includedLeft  null on a plan with no cap
     * @param ?int $includedTotal null on a plan with no cap
     * @param int  $creditsLeft   never below 0, as Plan and billing shows it
     */
    public function __construct(
        public bool $on,
        public ?int $includedLeft,
        public ?int $includedTotal,
        public int $creditsPerDraft,
        public int $creditsLeft,
        public DateTimeImmutable $periodEnd,
        public string $timeZone,
    ) {
    }

    /** The first day of the next period in the organisation's time zone, the day included drafts come back (sc-3934). */
    public function backOn(): DateTimeImmutable
    {
        return $this->periodEnd->setTimezone(new DateTimeZone($this->timeZone));
    }

    /** @return array{on: bool, includedLeft: int|'unlimited', includedTotal: int|'unlimited', creditsPerDraft: int, creditsLeft: int, backOn: ?string} */
    public function written(): array
    {
        return [
            'on' => $this->on,
            'includedLeft' => $this->includedLeft ?? self::UNLIMITED,
            'includedTotal' => $this->includedTotal ?? self::UNLIMITED,
            'creditsPerDraft' => $this->creditsPerDraft,
            'creditsLeft' => $this->creditsLeft,
            'backOn' => $this->on ? null : $this->backOn()->format('Y-m-d'),
        ];
    }
}
