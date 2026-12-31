<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Domain\Billing\Credits\Model\LedgerLine;
use App\Domain\Billing\Credits\Model\PackBalance;
use App\Enum\CreditLedgerKind;
use Psl\Dict;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** Which pack each used credit came from, read off an account's ledger from its first line (sc-201663): included credits first, the month that ends soonest first, then the oldest pack, then what support gave. */
final class PackReplay
{
    public const string PACK = 'pack/';
    public const string CLOSED = 'closed/';

    private const string BOUGHT = 'bought/';

    /** @var array<string, array{left: int, ends: string}> */
    private array $months = [];

    /** @var array<string, int> */
    private array $packs = [];

    /** @var array<string, int> */
    private array $carried = [];

    private int $other = 0;

    private function __construct()
    {
    }

    /**
     * @param list<LedgerLine> $lines  in the order they happened
     * @param int              $spoken credits already promised to messages handed over, spent as the next use would be
     */
    public static function pack(string $transactionRef, array $lines, int $spoken): PackBalance
    {
        $replay = new self();

        foreach ($lines as $line) {
            $replay->apply($line);
        }

        $replay->spend($spoken);

        return new PackBalance($replay->packs[$transactionRef] ?? 0, $replay->carried[$transactionRef] ?? 0);
    }

    private function apply(LedgerLine $line): void
    {
        $parts = Str\split($line->reference, '/');
        $named = $parts[1] ?? '';

        if (CreditLedgerKind::Used === $line->kind) {
            $this->spend(-$line->credits);
        } elseif (Str\starts_with($line->reference, self::BOUGHT) || Str\starts_with($line->reference, self::PACK)) {
            $this->packs[$named] = Math\maxva(0, ($this->packs[$named] ?? 0) + $line->credits);
        } elseif (Str\starts_with($line->reference, self::CLOSED) && $line->credits < 0) {
            $this->carryAway(-$line->credits);
        } elseif (CreditLedgerKind::Lapsed === $line->kind) {
            $left = $this->months[$named]['left'] ?? 0;
            $lapsed = Math\minva(-$line->credits, $left);
            $this->months[$named] = ['left' => $left - $lapsed, 'ends' => $this->months[$named]['ends'] ?? $line->monthEnds ?? ''];
            // The month kept these for a hold while another send, replayed here as the month's, was paid from what comes after it.
            $this->spend(-$line->credits - $lapsed);
        } elseif (CreditLedgerKind::Included === $line->kind || Str\starts_with($line->reference, 'month/')) {
            $month = $this->months[$named] ?? ['left' => 0, 'ends' => $line->monthEnds ?? ''];
            $this->months[$named] = ['left' => Math\maxva(0, $month['left'] + $line->credits), 'ends' => $month['ends']];
        } else {
            $this->other = Math\maxva(0, $this->other + $line->credits);
        }
    }

    private function spend(int $credits): void
    {
        $this->months = Dict\sort_by($this->months, static fn (array $month): string => $month['ends']);

        foreach ($this->months as $id => $month) {
            $taken = Math\minva($credits, $month['left']);
            $this->months[$id]['left'] -= $taken;
            $credits -= $taken;
        }

        foreach ($this->packs as $id => $left) {
            $taken = Math\minva($credits, $left);
            $this->packs[$id] -= $taken;
            $credits -= $taken;
        }

        $this->other -= Math\minva($credits, $this->other);
    }

    /** What stays behind is held for messages, which spend from the front, so what leaves comes from the back. */
    private function carryAway(int $credits): void
    {
        $taken = Math\minva($credits, $this->other);
        $this->other -= $taken;
        $credits -= $taken;

        foreach (Vec\reverse(Vec\keys($this->packs)) as $id) {
            $taken = Math\minva($credits, $this->packs[$id]);
            $this->packs[$id] -= $taken;
            $this->carried[$id] = ($this->carried[$id] ?? 0) + $taken;
            $credits -= $taken;
        }

        foreach (Vec\keys($this->months) as $id) {
            $taken = Math\minva($credits, $this->months[$id]['left']);
            $this->months[$id]['left'] -= $taken;
            $credits -= $taken;
        }
    }
}
