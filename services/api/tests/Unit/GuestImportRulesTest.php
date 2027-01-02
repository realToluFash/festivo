<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Guest\GuestRules;
use App\Domain\Guest\Import\GuestImportRules;
use App\Domain\User\Phone\PhoneNumberParser;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Dict;
use Psl\File;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Translation\IdentityTranslator;

final class GuestImportRulesTest extends TestCase
{
    /**
     * @param array<string, mixed> $row
     * @param list<string>         $problems
     */
    #[Test]
    #[DataProvider('cases')]
    public function eachRowIsRefusedOnTheFieldsTheCasesName(array $row, array $problems): void
    {
        self::assertSame($problems, self::refused([$row]));
    }

    #[Test]
    public function eachRefusalNamesTheFileRowAndAGoodRowBesideABadOneIsNotCreatedEither(): void
    {
        $cases = self::cases();
        $good = [...$cases['a name alone is a guest'][0], 'row' => 7];
        $bad = [...$cases['an email without an @'][0], 'row' => 12];

        try {
            self::rules()->rows(self::wire([$good, $bad]));
            self::fail('a bad row was accepted');
        } catch (ApiException $refused) {
            self::assertSame(ErrorCode::ValidationFailed, $refused->errorCode);
            self::assertSame(
                ['rows.12.email'],
                Vec\map($refused->violations, static fn (array $one): string => $one['propertyPath']),
            );
        }
    }

    #[Test]
    public function noRowsMoreThan5000OrOneRowSentTwiceIsRefused(): void
    {
        $row = self::cases()['a name alone is a guest'][0];

        foreach ([[], Vec\map(Vec\range(1, 5_001), static fn (int $at): array => [...$row, 'row' => $at])] as $rows) {
            try {
                self::rules()->rows(self::wire($rows));
                self::fail('accepted');
            } catch (ApiException $refused) {
                self::assertSame(
                    ['rows'],
                    Vec\map($refused->violations, static fn (array $one): string => $one['propertyPath']),
                );
            }
        }

        self::assertCount(
            5_000,
            self::rules()->rows(self::wire(Vec\map(Vec\range(1, 5_000), static fn (int $at): array => [
                ...$row,
                'row' => $at,
            ]))),
        );
        self::assertSame(['row'], self::refused([$row, $row]));
    }

    /** @return array<string, array{0: array<string, mixed>, 1: list<string>}> */
    public static function cases(): array
    {
        $path = $_SERVER['GUEST_IMPORT_ROWS_FILE'] ?? \getenv('GUEST_IMPORT_ROWS_FILE') ?: null;

        self::assertIsString($path, 'GUEST_IMPORT_ROWS_FILE is not set — see compose.yaml');
        self::assertFileExists($path, 'The guest import cases are missing');

        $declared = Json\typed(
            File\read($path),
            Type\shape([
                'cases' => Type\vec(Type\shape([
                    'name' => Type\string(),
                    'row' => Type\dict(Type\string(), Type\mixed()),
                    'problems' => Type\vec(Type\string()),
                ])),
            ], true),
        );

        return Dict\from_entries(Vec\map($declared['cases'], static fn (array $one): array => [
            $one['name'],
            [$one['row'], $one['problems']],
        ]));
    }

    /**
     * @param list<array<string, mixed>> $rows
     *
     * @return list<string>
     */
    private static function refused(array $rows): array
    {
        try {
            self::rules()->rows(self::wire($rows));

            return [];
        } catch (ApiException $refused) {
            $fields = Vec\unique(Vec\map(
                $refused->violations,
                static fn (array $one): string => Str\split($one['propertyPath'], '.')[2] ?? '',
            ));
            $order = ['fullName', 'email', 'mobile', 'companions', 'needs', 'group', 'row'];

            return Vec\filter($order, static fn (string $field): bool => Iter\contains($fields, $field));
        }
    }

    /**
     * @param list<array<string, mixed>> $rows
     *
     * @return list<array{row: int, fullName: string, email?: ?string, mobile?: ?array{countryCode: string, number: string}, companions?: int, needs?: ?array{allergies?: list<string>, diet?: list<string>, note?: ?string}, group?: ?array{id?: ?string, name?: ?string}, update?: ?string}>
     */
    private static function wire(array $rows): array
    {
        return Type\vec(GuestImportRules::rowType())->coerce($rows);
    }

    private static function rules(): GuestImportRules
    {
        $translator = new IdentityTranslator();

        return new GuestImportRules(new GuestRules($translator, new PhoneNumberParser($translator)));
    }
}
