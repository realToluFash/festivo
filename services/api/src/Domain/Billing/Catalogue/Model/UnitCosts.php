<?php

declare(strict_types=1);

namespace App\Domain\Billing\Catalogue\Model;

use App\Enum\WhatsAppCategory;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Math;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** One published version of what each unit costs in credits, for everyone from `effectiveFrom` (sc-3928). A country it does not price is priced from the provider's cost by the formula. */
final readonly class UnitCosts
{
    /**
     * @param array<string, int<0, max>>                $creditPrice                   a credit in the smallest pack, minor units by ISO 4217 code
     * @param int<1, max>                               $providerMicroDollarsPerCredit the formula's divisor: credits = ⌈provider cost ÷ this⌉
     * @param array<string, int<0, max>>                $smsPerSegment                 by ISO 3166-1 alpha-2 country
     * @param array<string, array<string, int<0, max>>> $whatsApp                      by `WhatsAppCategory` value, then country
     * @param list<CreditPack>                          $packs                         smallest first; none in a version published before sc-3932
     * @param ?int<0, max>                              $supportApprovalAbove          a correction by support of more credits than this waits for a second agent (sc-147455); null in a version published before it, when every one waits
     * @param ?int<0, max>                              $refundApprovalAboveUsdCents   a refund by support worth more US cents than this waits for a second agent (sc-147456); null in a version published before it, when every one waits
     * @param ?int<0, max>                              $aiFloorPlan                   a floor-plan proposal (sc-3996); null in a version published before it, which prices none
     */
    public function __construct(
        public Uuid $versionId,
        public string $name,
        public DateTimeImmutable $effectiveFrom,
        public array $creditPrice,
        public int $providerMicroDollarsPerCredit,
        public int $email,
        public string $aiModel,
        public int $aiProposal,
        public int $aiQuestion,
        private array $smsPerSegment,
        private array $whatsApp,
        public array $packs = [],
        public ?int $supportApprovalAbove = null,
        public ?int $refundApprovalAboveUsdCents = null,
        public ?int $aiFloorPlan = null,
    ) {
    }

    public function waitsForApproval(int $credits): bool
    {
        return null === $this->supportApprovalAbove || $credits > $this->supportApprovalAbove;
    }

    public function pack(int $credits): ?CreditPack
    {
        foreach ($this->packs as $pack) {
            if ($pack->credits === $credits) {
                return $pack;
            }
        }

        return null;
    }

    /** @return ?int<0, max> null when this version leaves the country to the formula */
    public function smsPerSegment(string $country): ?int
    {
        return $this->smsPerSegment[$country] ?? null;
    }

    /** @return ?int<0, max> null when this version leaves the country to the formula */
    public function whatsApp(WhatsAppCategory $category, string $country): ?int
    {
        $priced = WhatsAppCategory::Service === $category ? WhatsAppCategory::Utility : $category;

        return $this->whatsApp[$priced->value][$country] ?? null;
    }

    /** @return int<0, max> */
    public function creditsForProviderCost(int $providerMicroDollars): int
    {
        return Math\maxva(0, Math\div($providerMicroDollars + $this->providerMicroDollarsPerCredit - 1, $this->providerMicroDollarsPerCredit));
    }

    /**
     * Each unit that costs more here than in `$was`, both prices known, as Plan and billing lists them under its notice (sc-3934).
     *
     * @return list<array{unit: 'email'|'assistant_draft'|'assistant_question'|'assistant_floor_plan'|'sms'|'whatsapp', country: ?string, category: ?string, from: int, to: int}>
     */
    public function risesOver(self $was): array
    {
        $pairs = [
            ['unit' => 'email', 'country' => null, 'category' => null, 'from' => $was->email, 'to' => $this->email],
        ];

        foreach ($this->smsPerSegment as $country => $to) {
            $pairs[] = ['unit' => 'sms', 'country' => $country, 'category' => null, 'from' => $was->smsPerSegment[$country] ?? null, 'to' => $to];
        }

        foreach (WhatsAppCategory::cases() as $category) {
            foreach ($this->whatsApp[$category->value] ?? [] as $country => $to) {
                $pairs[] = ['unit' => 'whatsapp', 'country' => $country, 'category' => $category->value, 'from' => $was->whatsApp[$category->value][$country] ?? null, 'to' => $to];
            }
        }

        $pairs[] = ['unit' => 'assistant_draft', 'country' => null, 'category' => null, 'from' => $was->aiProposal, 'to' => $this->aiProposal];
        $pairs[] = ['unit' => 'assistant_question', 'country' => null, 'category' => null, 'from' => $was->aiQuestion, 'to' => $this->aiQuestion];
        $pairs[] = ['unit' => 'assistant_floor_plan', 'country' => null, 'category' => null, 'from' => $was->aiFloorPlan, 'to' => $this->aiFloorPlan];

        $rises = [];

        foreach ($pairs as $pair) {
            ['from' => $from, 'to' => $to] = $pair;

            if (null !== $from && null !== $to && $to > $from) {
                $rises[] = [...$pair, 'from' => $from, 'to' => $to];
            }
        }

        return $rises;
    }

    /** Whether any unit costs more here than in `$was`, which takes the notice before it applies. A cell only one of the two prices counts as a rise either way, since nothing here shows what the formula charges for it; a floor plan priced for the first time is none, since nothing was charged for one before (sc-3996). */
    public function risesFrom(self $was): bool
    {
        $pairs = [[$was->email, $this->email], [$was->aiProposal, $this->aiProposal], [$was->aiQuestion, $this->aiQuestion], [$was->aiFloorPlan ?? $this->aiFloorPlan ?? 0, $this->aiFloorPlan ?? 0]];

        foreach (Dict\unique([...Vec\keys($was->smsPerSegment), ...Vec\keys($this->smsPerSegment)]) as $country) {
            $pairs[] = [$was->smsPerSegment[$country] ?? null, $this->smsPerSegment[$country] ?? null];
        }

        foreach (WhatsAppCategory::cases() as $category) {
            $before = $was->whatsApp[$category->value] ?? [];
            $after = $this->whatsApp[$category->value] ?? [];

            foreach (Dict\unique([...Vec\keys($before), ...Vec\keys($after)]) as $country) {
                $pairs[] = [$before[$country] ?? null, $after[$country] ?? null];
            }
        }

        foreach ($pairs as [$before, $after]) {
            if (null === $before || null === $after || $after > $before) {
                return true;
            }
        }

        return $this->providerMicroDollarsPerCredit < $was->providerMicroDollarsPerCredit;
    }
}
