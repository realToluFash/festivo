<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Domain\Guest\Export\CsvFile;
use App\Domain\Service\Model\ServingTable;
use App\Domain\Service\ServingPlaceNames;
use App\Enum\NeedKind;
use Psl\File;
use Psl\Filesystem;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;
use RuntimeException;
use Symfony\Contracts\Translation\TranslatorInterface;
use ZipArchive;

/**
 * Download CSV (sc-4029): one file per table of How service went, each with its header row even when it has no other. The file names are the same in every language; the headings are the reader's.
 *
 * @phpstan-import-type Summary from HowServiceWent
 */
final readonly class SummaryFiles
{
    public function __construct(
        private TranslatorInterface $translator,
        private ServingPlaceNames $servingPlaceNames,
    ) {
    }

    /** @param Summary $summary */
    public static function name(array $summary): string
    {
        return 'how-service-went-' . $summary['firstDay'] . '.zip';
    }

    /** @param Summary $summary */
    public function zip(array $summary, string $locale): string
    {
        $path = Filesystem\create_temporary_file(null, 'service');
        $zip = new ZipArchive();

        try {
            if (true !== $zip->open($path, ZipArchive::OVERWRITE)) {
                throw new RuntimeException('The archive could not be opened for writing.');
            }

            foreach ($this->files($summary, $locale) as $name => $rows) {
                $zip->addFromString($name, CsvFile::of($rows));
            }

            if (!$zip->close()) {
                throw new RuntimeException('The archive could not be written.');
            }

            return File\read($path);
        } finally {
            Filesystem\delete_file($path);
        }
    }

    /**
     * @param Summary $summary
     *
     * @return array<string, non-empty-list<list<string>>> by file name, the headings first
     */
    public function files(array $summary, string $locale): array
    {
        $say = fn (string $key, array $values = []): string => $this->translator->trans('how_service_went.' . $key, $values, 'messages', $locale);
        $head = static fn (string ...$columns): array => Vec\map($columns, static fn (string $column): string => $say('column.' . $column));
        $named = static fn (?string $item): string => $item ?? $say('chefs_choice');
        $total = static fn (string $column): string => (string) Iter\reduce($summary['requests'], static fn (int $sum, array $one): int => $sum + match ($column) {
            'done' => $one['done'],
            'declined' => $one['declined'],
            'open' => $one['open'],
            default => $one['done'] + $one['declined'] + $one['open'],
        }, 0);

        return [
            'courses.csv' => [
                $head('course', 'fired_at', 'first_served', 'last_served', 'guests_served', 'guests_due', 'median_wait', 'longest_wait', 'tables_behind'),
                ...Vec\map($summary['courses'], static fn (array $one): array => [
                    $one['name'],
                    $one['firedAt'] ?? '',
                    $one['firstServedAt'] ?? '',
                    $one['lastServedAt'] ?? '',
                    ...null === $one['firedAt'] ? ['', ''] : [(string) $one['served'], (string) $one['due']],
                    self::seconds($one['medianWait']),
                    self::seconds($one['longestWait']),
                    null === $one['firedAt'] ? '' : (string) $one['tablesBehind'],
                ]),
            ],
            'sent-back-and-owed.csv' => [
                $head('course', 'bring_after', 'to_follow', 'wrong_dish', 'not_right', 'dropped', 'allergy_concern'),
                ...Vec\map($summary['sentBack'], static fn (array $one): array => [
                    $one['course']['name'],
                    ...Vec\map([$one['bringAfter'], $one['toFollow'], $one['wrongDish'], $one['notRight'], $one['dropped'], $one['allergyConcern']], static fn (int $count): string => (string) $count),
                ]),
            ],
            'kitchen.csv' => [
                $head('course', 'item', 'station', 'times_preparing', 'longest_preparing', 'guests_held'),
                ...Vec\flat_map($summary['kitchen'], static fn (array $one): array => Vec\map($one['items'], static fn (array $item): array => [
                    $one['course']['name'], $named($item['name']), $item['station'], (string) $item['times'], self::seconds($item['longest']), (string) $item['held'],
                ])),
            ],
            'what-ran-out.csv' => [
                $head('item', 'course', 'station', 'run_out_at', 'run_out_by', 'available_at', 'available_by', 'got_instead', 'chosen'),
                ...Vec\map($summary['ranOut'], static fn (array $one): array => [
                    $named($one['item']),
                    $one['course'],
                    $one['station'],
                    $one['at'],
                    $one['by'] ?? '',
                    $one['availableAt'] ?? '',
                    $one['availableBy'] ?? '',
                    Str\join(Vec\map($one['instead'], static fn (array $got): string => null === $got['with'] ? $say('without_line', ['item' => $named($one['item']), 'count' => $got['count']]) : $say('instead_line', ['item' => $got['with'], 'count' => $got['count']])), '; '),
                    (string) $one['chosen'],
                ]),
            ],
            'flagged-guests.csv' => [
                $head('flag', 'guests', 'served', 'ruled_out'),
                ...Vec\map($summary['flags'], fn (array $one): array => [
                    match (true) {
                        NeedKind::Allergen->value === $one['kind'] => $say('allergy.' . $one['code']),
                        NeedKind::OTHER === $one['code'] => $say('other_diet'),
                        default => $this->translator->trans('guest_export.diet.' . $one['code'], [], 'messages', $locale),
                    },
                    (string) $one['guests'],
                    (string) $one['served'],
                    (string) $one['ruledOut'],
                ]),
            ],
            'sections-and-waiters.csv' => [
                $head('section', 'person', 'tables', 'guests_served', 'median_wait', 'trays', 'requests_done', 'requests_declined'),
                ...Vec\flat_map($summary['sections'], static function (array $one) use ($say): array {
                    $section = $one['name'] ?? $say('no_section');
                    $row = static fn (string $person, array $of, string $wait): array => [$section, $person, (string) $of['tables'], (string) $of['served'], $wait, (string) $of['trays'], (string) $of['done'], (string) $of['declined']];

                    return [$row('', $one, self::seconds($one['medianWait'])), ...Vec\map($one['people'], static fn (array $person): array => $row($person['name'], $person, ''))];
                }),
            ],
            'requests.csv' => [
                $head('kind', 'done', 'declined', 'still_open', 'all'),
                ...Vec\map($summary['requests'], static fn (array $one): array => [$say('kind.' . $one['kind']), (string) $one['done'], (string) $one['declined'], (string) $one['open'], (string) ($one['done'] + $one['declined'] + $one['open'])]),
                ...[] === $summary['requests'] ? [] : [[$say('all_requests'), $total('done'), $total('declined'), $total('open'), $total('all')]],
            ],
            'requests-declined.csv' => [
                $head('reason', 'kind', 'table', 'declined_at', 'declined_by'),
                ...Vec\map($summary['declined'], fn (array $one): array => [
                    $one['reason'],
                    $say('kind.' . $one['kind']),
                    null === $one['table'] ? '' : $this->servingPlaceNames->named(ServingPlaceNames::wordsFor(new ServingTable('', $one['table']['kind'], $one['table']['name'], $one['table']['seats'], null, [])), $locale) ?? '',
                    $one['at'],
                    $one['by'] ?? '',
                ]),
            ],
        ];
    }

    private static function seconds(?float $wait): string
    {
        return null === $wait ? '' : (string) (int) Math\round($wait);
    }
}
