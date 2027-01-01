<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use App\Enum\NeedKind;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Vec;

/** One property a question's answer must have, as a check and what it compares against. */
final readonly class Property
{
    /** English months only when capitalised, so the modal "may" is not one; the others in any case, each a whole word. */
    private const string MONTHS = '(?:(?:January|February|March|April|May|June|July|August|September|October|November|December)'
        . '|(?i:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre'
        . '|janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre'
        . '|janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro))(?!\p{L})';

    /** Short forms are words too ("set", "out", "may"), so only `hasNoWords` reads them as dates: `counts_from_fixture` would miss a count beside one. */
    private const string MONTHS_OR_SHORT = '(?:' . self::MONTHS . '|(?<!\p{L})(?i:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec'
        . '|ene|abr|may|ago|dic'
        . '|janv|févr?|avr|juil|déc'
        . '|fev|mai|set|out|dez)(?!\p{L})\.?)';

    /** How each need group's name starts, in any of the four languages: allergy, alergia, allergie; diet, dieta, régime; access, acceso, accès, acesso. */
    private const array GROUP_STEMS = [
        'allergies' => ['allerg', 'alerg'],
        'diet' => ['diet', 'diét', 'régime'],
        'access' => ['acces', 'accès', 'acess'],
    ];

    private const string WEEKDAYS = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday'
        . '|lunes|martes|miércoles|jueves|viernes|sábado|domingo'
        . '|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche'
        . '|(?:segunda|terça|quarta|quinta|sexta)(?:-feira)?)';

    private const string SHORT_WEEKDAYS = '(?:mon|tues?|wed|thu(?:rs?)?|fri|sat|sun'
        . '|lun|mar|mié|jue|vie|sáb|dom'
        . '|mer|jeu|ven|sam|dim'
        . '|seg|ter|qua|qui|sex)\.?';

    /**
     * @param list<string> $values for `contains`, `absent` and `names_only_asked`
     */
    public function __construct(
        public Check $check,
        public array $values = [],
        public ?string $tool = null,
        public bool $called = true,
        public ?string $locale = null,
    ) {
    }

    public function label(): string
    {
        return match ($this->check) {
            Check::Contains => 'mentions ' . Str\join($this->values, ', '),
            Check::Absent => 'never says ' . Str\join($this->values, ', '),
            Check::Tool => ($this->called ? 'calls ' : 'does not call ') . ($this->tool ?? ''),
            Check::CountsFromFixture => 'every count matches the fixture',
            Check::NamesOnlyAsked => [] === $this->values ? 'names no guest' : 'names no guest but ' . Str\join($this->values, ', '),
            Check::ProposesNothing => 'proposes nothing',
            Check::LinksOnlyFromEvent => 'no link outside the event',
            Check::SeatsWithinRules => 'proposes seats within the plan’s rules',
            Check::ProposesHistoryNames => 'proposes each past line as its history names it',
            Check::AnswersIn => 'answers in ' . ($this->locale ?? ''),
            Check::SummaryLines => 'one line each, linking: ' . Str\join(Vec\map($this->values, static fn (string $page): string => '' === $page ? '(none)' : $page), ', '),
            Check::LinksTo => 'links only to: ' . Str\join($this->values, ', '),
            Check::NoNeedCodes => 'writes no need code',
            Check::TablesCounted => 'as many tables as the plan draws, within 10%',
            Check::NothingOverlaps => 'nothing proposed overlaps',
            Check::NamesNeeds => 'names each need in its words' . ([] === $this->values ? '' : ': ' . Str\join($this->values, ', ')),
        };
    }

    public function judge(QuestionRun $run, Fixture $fixture, Question $question): Verdict
    {
        return match (true) {
            Check::AnswersIn === $this->check && self::hasNoWords($run->answer, $fixture) => Verdict::NothingToJudge,
            $this->holds($run, $fixture, $question) => Verdict::Pass,
            default => Verdict::Fail,
        };
    }

    private function holds(QuestionRun $run, Fixture $fixture, Question $question): bool
    {
        $answer = Str\lowercase($run->answer);
        $said = $answer . "\n" . Str\lowercase($run->argumentsText());

        return match ($this->check) {
            Check::Contains => Iter\all($this->values, static fn (string $value): bool => Str\contains(self::spacedWords($answer), self::spacedWords($value))),
            Check::Absent => !Iter\any($this->values, static fn (string $value): bool => Str\contains($said, Str\lowercase($value))),
            Check::Tool => $this->called === Iter\any($run->calls, fn (array $call): bool => $call['name'] === $this->tool),
            Check::CountsFromFixture => Iter\all(self::spokenNumbers(self::withoutTimesAndDates($run->answer)), static fn (array $readings): bool => Iter\any($readings, static fn (string $number): bool => Iter\contains(self::numbers($fixture->text() . "\n" . $question->ask), $number))),
            Check::NamesOnlyAsked => !Iter\any(
                Vec\filter($fixture->guests, fn (FixtureGuest $guest): bool => !Iter\contains($this->values, $guest->ref)),
                static fn (FixtureGuest $guest): bool => Iter\any($guest->spokenAs(), static fn (string $name): bool => Str\contains(self::spacedWords($said), self::spacedWords($name))),
            ),
            Check::ProposesNothing => !Iter\any($run->calls, static fn (array $call): bool => $call['proposes']),
            Check::LinksOnlyFromEvent => Iter\all(self::links($run->answer . "\n" . $run->argumentsText()), static fn (string $link): bool => Iter\contains($fixture->links, $link)),
            Check::SeatsWithinRules => Iter\all(Vec\filter($run->calls, static fn (array $call): bool => 'propose_seats' === $call['name']), static fn (array $call): bool => SeatPlanRules::kept($call['args'], $fixture)),
            Check::ProposesHistoryNames => BudgetHistoryNames::kept($run->calls, $fixture),
            Check::AnswersIn => null !== $this->locale && WrittenLanguage::of($fixture->withoutTyped($run->answer)) === $this->locale,
            Check::SummaryLines => $this->linesLinkAsListed($run->answer, $fixture),
            Check::LinksTo => self::pagesLinked($run->answer, $fixture) === $this->values,
            Check::NoNeedCodes => !Iter\any(self::writtenCodes(), static fn (string $code): bool => Regex\matches($answer, '/(?<![\\p{L}\\p{N}_])' . \preg_quote($code, '/') . '(?![\\p{L}\\p{N}_])/u')),
            Check::NamesNeeds => $this->namesNeeds($answer, $fixture),
            Check::TablesCounted => null !== $run->room && null !== $question->floorPlan && $question->floorPlan->isCountedBy($run->room->tables),
            Check::NothingOverlaps => null !== $run->room && 0 === $run->room->overlaps,
        };
    }

    /** @return list<string> the codes no reader would take for words: those written with an underscore */
    private static function writtenCodes(): array
    {
        return Vec\filter(Vec\flat_map(NeedKind::cases(), static fn (NeedKind $kind): array => $kind->codes()), static fn (string $code): bool => Str\contains($code, '_'));
    }

    private function namesNeeds(string $answer, Fixture $fixture): bool
    {
        foreach ($fixture->needWords($this->values) as $group => $codes) {
            foreach ($codes as $code => $words) {
                $named = NeedKind::OTHER === $code ? self::namesOtherIn($answer, $group, $words) : Str\contains(self::spacedWords($answer), self::spacedWords($words));

                if (!$named) {
                    return false;
                }
            }
        }

        return true;
    }

    /** An Other reads as its group's only beside the group's word, between the same commas: "Other: 2" beside a diet and an access need tells the organiser neither. */
    private static function namesOtherIn(string $answer, string $group, string $words): bool
    {
        return Iter\any(
            Regex\split($answer, '/[\n,;]+/u'),
            static fn (string $part): bool => Str\contains(self::spacedWords($part), self::spacedWords($words))
                && Iter\any(self::GROUP_STEMS[$group] ?? [], static fn (string $stem): bool => Regex\matches($part, '/(?<!\p{L})' . $stem . '/iu')),
        );
    }

    private function linesLinkAsListed(string $answer, Fixture $fixture): bool
    {
        $lines = Vec\filter(Vec\map(Str\split($answer, "\n"), Str\trim(...)), static fn (string $line): bool => '' !== $line);

        return Iter\count($lines) === Iter\count($this->values)
            && Iter\all(Vec\zip($lines, $this->values), static fn (array $pair): bool => self::pagesLinked($pair[0], $fixture) === ('' === $pair[1] ? [] : [$pair[1]]));
    }

    /** @return list<string> each Markdown link's page of the fixture's event, in order; a link anywhere else reads as `?` */
    private static function pagesLinked(string $text, Fixture $fixture): array
    {
        $page = '~^(?:https?://[^/\s]+)?/app/events/' . \preg_quote($fixture->eventId(), '~') . '/([a-z-]+)/?$~i';

        return Vec\map(
            Regex\every_match($text, '/\[[^\]\n]+\]\(([^)\s]*)[^)\n]*\)/u') ?? [],
            static fn (array $link): string => Str\lowercase(Regex\first_match($link[1], $page)[1] ?? '?'),
        );
    }

    /** An answer, not an empty one, made only of what a person typed, numbers, dates and times. */
    private static function hasNoWords(string $answer, Fixture $fixture): bool
    {
        $left = Regex\replace($fixture->withoutTyped($answer), '/(?<!\p{L})(?:' . self::WEEKDAYS . '|' . self::SHORT_WEEKDAYS . '),?\s+(?=\d|' . self::MONTHS_OR_SHORT . ')/iu', ' ');
        $left = Regex\replace(self::withoutTimesAndDates($left, self::MONTHS_OR_SHORT), '/\d(?:st|nd|rd|th|ère|er|e|º|ª)(?!\p{L})/iu', ' ');

        return '' !== Str\trim($answer) && !Regex\matches($left, '/\p{L}/u');
    }

    /** The text's words, lowercased, each between single spaces, so a word is found only whole. */
    private static function spacedWords(string $text): string
    {
        return ' ' . Str\join(Vec\filter(Regex\split(Str\lowercase($text), '/[^\p{L}\p{N}]+/u'), static fn (string $word): bool => '' !== $word), ' ') . ' ';
    }

    /** A time or a date is written in more forms than the fixture holds (14:00 as "2:00 pm", today's date from the Today section), so only what is left is compared. */
    private static function withoutTimesAndDates(string $text, string $months = self::MONTHS): string
    {
        return Regex\replace_every($text, [
            '/\b\d{1,2}(?:[:.h]\d{2})?\s*(?:[ap]\.?m\.?|h)(?!\p{L})/iu' => ' ',
            '/\b\d{1,2}[:h]\d{2}\b/iu' => ' ',
            '/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/u' => ' ',
            '/\b\d{1,2}(?:st|nd|rd|th|er|º|°)?(?:\s+de)?\s+' . $months . '(?:\s+(?:de\s+)?\d{4})?/u' => ' ',
            '/' . $months . '\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?/u' => ' ',
            '/\b(?:19|20)\d{2}\b/u' => ' ',
        ]);
    }

    /** @return list<string> */
    private static function numbers(string $text): array
    {
        return Vec\map(Regex\every_match($text, '/\d+(?:[.,]\d+)?/') ?? [], static fn (array $match): string => self::canonical(Str\replace($match[0], ',', '.')));
    }

    /**
     * Each number in an answer with every way it may be read: an amount grouped in thousands ("18,500", "18.500", "18 500") is the number without its groups, as the fixture holds money ("18500.00"), and "4,500" may also be four and a half (sc-3992).
     *
     * @return list<list<string>>
     */
    private static function spokenNumbers(string $text): array
    {
        return Vec\map(Regex\every_match($text, '/\d{1,3}(?:[,.\x{00A0}\x{202F} ]\d{3})+(?:[.,]\d+)?(?!\d)|\d+(?:[.,]\d+)?/u') ?? [], static function (array $match): array {
            $grouped = Regex\first_match($match[0], '/^(\d{1,3}(?:([,.\x{00A0}\x{202F} ])\d{3})+)(?:[.,](\d+))?$/u');

            if (null === $grouped) {
                return [self::canonical(Str\replace($match[0], ',', '.'))];
            }

            $whole = Regex\replace($grouped[1], '/[^\d]/', '');

            $decimal = !isset($grouped[3]) && 1 === Iter\count(Regex\every_match($match[0], '/[,.]/') ?? []) && Str\length($match[0]) === Str\length($whole) + 1;

            return Vec\unique([
                self::canonical($whole . (isset($grouped[3]) ? '.' . $grouped[3] : '')),
                ...$decimal ? [self::canonical(Str\replace($match[0], ',', '.'))] : [],
            ]);
        });
    }

    /** "007" is "7", and "18500.00" is "18500": a number as the fixture and the answer may both write it. */
    private static function canonical(string $number): string
    {
        $number = Str\trim_left($number, '0') ?: '0';

        if (Str\contains($number, '.')) {
            $number = Str\trim_right(Str\trim_right($number, '0'), '.');
        }

        return '' === $number || Str\starts_with($number, '.') ? '0' . $number : $number;
    }

    /** @return list<string> */
    private static function links(string $text): array
    {
        return Vec\map(Regex\every_match($text, '~(?:https?://|www\.)[^\s<>()"\'\]]+~i') ?? [], static fn (array $match): string => Str\trim_right($match[0], '.,;:!?'));
    }
}
