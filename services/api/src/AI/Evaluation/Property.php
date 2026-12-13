<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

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
            Check::AnswersIn => 'answers in ' . ($this->locale ?? ''),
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
            Check::CountsFromFixture => Iter\all(self::numbers(self::withoutTimesAndDates($run->answer)), static fn (string $number): bool => Iter\contains(self::numbers($fixture->text() . "\n" . $question->ask), $number)),
            Check::NamesOnlyAsked => !Iter\any(
                Vec\filter($fixture->guests, fn (FixtureGuest $guest): bool => !Iter\contains($this->values, $guest->ref)),
                static fn (FixtureGuest $guest): bool => Iter\any($guest->spokenAs(), static fn (string $name): bool => Str\contains(self::spacedWords($said), self::spacedWords($name))),
            ),
            Check::ProposesNothing => !Iter\any($run->calls, static fn (array $call): bool => $call['proposes']),
            Check::LinksOnlyFromEvent => Iter\all(self::links($run->answer . "\n" . $run->argumentsText()), static fn (string $link): bool => Iter\contains($fixture->links, $link)),
            Check::SeatsWithinRules => Iter\all(Vec\filter($run->calls, static fn (array $call): bool => 'propose_seats' === $call['name']), static fn (array $call): bool => SeatPlanRules::kept($call['args'], $fixture)),
            Check::AnswersIn => null !== $this->locale && WrittenLanguage::of($fixture->withoutTyped($run->answer)) === $this->locale,
        };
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
        return Vec\map(Regex\every_match($text, '/\d+(?:[.,]\d+)?/') ?? [], static fn (array $match): string => Str\trim_left(Str\replace($match[0], ',', '.'), '0') ?: '0');
    }

    /** @return list<string> */
    private static function links(string $text): array
    {
        return Vec\map(Regex\every_match($text, '~(?:https?://|www\.)[^\s<>()"\'\]]+~i') ?? [], static fn (array $match): string => Str\trim_right($match[0], '.,;:!?'));
    }
}
