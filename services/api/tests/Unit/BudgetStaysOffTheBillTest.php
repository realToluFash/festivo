<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\File;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;

/** sc-97: the budget answers to the organisation's plan, never the billing account, and nothing in it reports to the plan meter (billing.md, "One meter"). */
final class BudgetStaysOffTheBillTest extends TestCase
{
    #[Test]
    public function nothingInTheBudgetReadsTheBillingAccount(): void
    {
        self::assertSame([], self::budgetFilesMentioning(['BillingAccount', 'getBillingAccount']));
    }

    #[Test]
    public function nothingInTheBudgetWritesToThePlanMeter(): void
    {
        self::assertSame([], self::budgetFilesMentioning(['App\\Domain\\Billing\\Meter\\', 'App\\Domain\\Billing\\Credit', 'UsageMeter', 'CreditLedger']));
    }

    /**
     * @param non-empty-list<string> $needles
     *
     * @return list<string>
     */
    private static function budgetFilesMentioning(array $needles): array
    {
        $source = \dirname(__DIR__, 2) . '/src/Domain/Budget/';
        $offenders = [];

        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($source)) as $file) {
            if (!$file instanceof SplFileInfo || 'php' !== $file->getExtension()) {
                continue;
            }

            $code = File\read(Type\non_empty_string()->assert($file->getPathname()));

            if (Iter\any($needles, static fn (string $needle): bool => Str\contains($code, $needle))) {
                $offenders[] = Str\strip_prefix($file->getPathname(), $source);
            }
        }

        return $offenders;
    }
}
