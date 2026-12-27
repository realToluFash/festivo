<?php

declare(strict_types=1);

namespace App\Domain\Staff\Batch;

use App\Domain\Staff\Model\BatchPerson;
use App\Domain\Staff\StaffRules;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

/** What a batch may be (sc-209812): 1 to 200 people, each by StaffRules, every problem at once under `people.<n>.<field>`, n from 0. */
final readonly class StaffBatchRules
{
    public const int PEOPLE_MAXIMUM = 200;

    public function __construct(
        private StaffRules $staffRules,
        private TranslatorInterface $translator,
    ) {
    }

    /** @return Type\TypeInterface<array{fullName: string, mobile?: ?array{countryCode: string, number: string}, email?: ?string, job?: ?string, shift?: ?string, allowShared?: bool, sharedWith?: list<string>}> */
    public static function personType(): Type\TypeInterface
    {
        return Type\shape([
            'fullName' => Type\string(),
            'mobile' => Type\optional(Type\nullable(Type\shape([
                'countryCode' => Type\string(),
                'number' => Type\string(),
            ]))),
            'email' => Type\optional(Type\nullable(Type\string())),
            'job' => Type\optional(Type\nullable(Type\string())),
            'shift' => Type\optional(Type\nullable(Type\string())),
            'allowShared' => Type\optional(Type\bool()),
            'sharedWith' => Type\optional(Type\vec(Type\string())),
        ]);
    }

    /**
     * @param list<array{fullName: string, mobile?: ?array{countryCode: string, number: string}, email?: ?string, job?: ?string, shift?: ?string, allowShared?: bool, sharedWith?: list<string>}> $rows
     *
     * @return non-empty-list<BatchPerson>
     */
    public function people(array $rows): array
    {
        $this->requireSize($rows);
        $people = [];
        $violations = [];

        foreach ($rows as $index => $row) {
            try {
                $people[] = new BatchPerson(
                    $this->staffRules->details($row['fullName'], $row['mobile'] ?? null, $row['email'] ?? null),
                    $row['job'] ?? null,
                    $row['shift'] ?? null,
                    $row['allowShared'] ?? false,
                    $row['sharedWith'] ?? [],
                );
            } catch (ApiException $refused) {
                $violations = [
                    ...$violations,
                    ...Vec\map($refused->violations, static fn (array $violation): array => [
                        ...$violation,
                        'propertyPath' => Str\format('people.%d.%s', $index, $violation['propertyPath']),
                    ]),
                ];
            }
        }

        if ([] !== $violations || [] === $people) {
            throw ApiException::validation($violations);
        }

        return $people;
    }

    /** @param list<mixed> $rows */
    public function requireSize(array $rows): void
    {
        if ([] !== $rows && Iter\count($rows) <= self::PEOPLE_MAXIMUM) {
            return;
        }

        throw ApiException::validation([[
            'propertyPath' => 'people',
            'message' => $this->translator->trans('validation.staff_batch_size', ['{max}' => (string) self::PEOPLE_MAXIMUM]),
            'code' => ErrorCode::ValidationFailed->value,
        ]]);
    }
}
