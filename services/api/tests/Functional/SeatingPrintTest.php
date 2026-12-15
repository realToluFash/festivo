<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Seating\FeatureGeometry;
use App\Domain\Seating\FloorGeometry;
use App\Domain\Seating\Print\InstrumentSans;
use App\Domain\Seating\Print\LineBreaks;
use App\Domain\Seating\Print\MarginLine;
use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Segment;
use App\Domain\Seating\Print\SpaceEdge;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\SeatAssignment;
use App\Entity\SeatingFeature;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\FeatureShape;
use App\Enum\MembershipStatus;
use App\Enum\RoomFeatureKind;
use App\Enum\SeededRole;
use App\Enum\TableShape;
use App\Locale\NameNormaliser;
use App\Pdf\Deadline;
use App\Pdf\Interfaces\PdfMakerInterface;
use App\Pdf\Pdftocairo;
use App\Pdf\RenderService;
use App\Pdf\WeasyPrint;
use App\Repository\SeatingPlanRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\ScriptedPngMaker;
use App\Tests\Double\ScriptedRenderMaker;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Dict;
use Psl\File;
use Psl\Filesystem;
use Psl\Html;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Regex;
use Psl\Shell;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpClient\HttpClient;
use ZipArchive;

/** The plan on paper (sc-4024): Table lists and Table cards, with nothing private on them. */
final class SeatingPrintTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** The room's wall, 3 pt as the demo strokes it, drawn outside the room it walls. */
    private const float WALL_MM = 3 * 25.4 / 72;

    private const string KOREAN_EVENT = '신랑과신부의결혼식에오신모든분을환영합니다함께축하해주세요서울한강공원야외정원에서열리는가을잔치입니다';

    private const string LONG_EVENT = 'The wedding of Oluwaseun Adeyemi-Okonkwo and Chukwuemeka Fitzgerald-Nwachukwu with both families and friends at Lagos 26';

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array NAMES = ['Ada Obi', 'Zoë Łukasz', 'Ñandú Çelik', 'Йосип Петров', 'Γιώργος', 'علي', '李娜', '佐藤', '김민수', 'Yorùbá Ọlá'];

    private const array PRIVATE = ['secret@private.example', 'ada.private@example.test', '+447700900123', 'Allergic to sesame', 'Wheelchair user', 'Replying from the airport'];

    private const float PRINT_TIME_LIMIT = 15.0;

    /** sc-144352: an event line that wraps beside Spanish and Portuguese as-of lines made at LONGEST_AS_OF, and in no language at SHORTEST_AS_OF. */
    private const string NAME_AT_THE_WRAP = 'Adeyemi and Okonkwo wedding Adeyemi and Okonkwo wedd';

    private const string SHORTEST_AS_OF = '2026-05-01T11:11:00+00:00';

    private const string LONGEST_AS_OF = '2026-09-30T20:08:00+00:00';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = $this->account('owner@ire.events');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEvent();
        self::service(ScriptedRenderMaker::class)->answer('%PDF-1.7');
        self::mockTime(new DateTimeImmutable('2026-11-11T15:05:00+00:00'));
    }

    #[Test]
    public function tableListsHaveOneBlockPerTableInNameOrderWithGuestsInChairOrderAndEmptyChairsCounted(): void
    {
        $this->startPlan();
        $second = $this->addTable();
        $first = $this->addTable();
        $this->rename($second, 'Table 10');
        $this->rename($first, 'Table 2');
        $this->seat($this->guest('Ada Obi'), $first, 2);
        $this->seat($this->guest('Tunde Bello'), $first, 1);

        $html = $this->print('table-lists');

        self::assertSame(200, $this->statusCode());
        self::assertSame('%PDF-1.7', $this->client->getResponse()->getContent());
        self::assertLessThan(Str\search($html, 'Table 10') ?? 0, Str\search($html, 'Table 2') ?? \PHP_INT_MAX, 'natural order: 2 before 10');
        self::assertLessThan(Str\search($html, 'Ada Obi') ?? 0, Str\search($html, 'Tunde Bello') ?? \PHP_INT_MAX, 'chair 1 before chair 2');
        self::assertStringContainsString('2/10', $html);
        self::assertStringContainsString('<tr class="quiet"><th class="chair" scope="row">3</th><td><span>Empty</span></td></tr>', $html);
        self::assertStringContainsString('.quiet td span { display: inline-block; max-width: 100%; transform: skewX(-14deg); }', $html, 'no italic in Instrument Sans, so the word is slanted');
        self::assertStringContainsString('As of Wednesday 11 November, 16:05', $html);
        self::assertStringContainsString("filename*=utf-8''" . \rawurlencode('Owambe – Table lists.pdf'), (string) $this->client->getResponse()->headers->get('Content-Disposition'));
    }

    #[Test]
    public function tableCardsAreOnePagePerTableWithTheNameOnBothHalves(): void
    {
        $this->startPlan();
        $this->rename($this->addTable(), 'Top table');
        $this->rename($this->addTable(), 'Table 3');

        $html = $this->print('table-cards');

        self::assertSame(2, \substr_count($html, 'class="card"'));
        self::assertSame(2, \substr_count($html, '<h1>Top table</h1>'));
        self::assertStringContainsString('class="face top"', $html);
        self::assertStringContainsString('font-size: 99pt', $html);
    }

    #[Test]
    public function aRowIsHeadedAsARowAndSortsByThatNameAndSingleSeatsShareOneBlockAtTheEnd(): void
    {
        $this->startPlan();
        $this->rename($this->addTable(), 'Bar table');
        $this->rename($this->addTable(), 'Top table');
        $this->addPlace('rows', 'rowId', 5);
        $this->addPlace('seats', 'seatId');
        $this->addPlace('seats', 'seatId');
        $this->seat($this->guest('Ada Obi'), $this->firstTable(), 1);

        $html = $this->print('table-lists');

        $headings = Vec\map(Regex\every_match($html, '~<span class="name">(.*?)</span>~') ?? [], static fn (array $match): string => $match[1]);
        self::assertSame(['Bar table', 'Row A', 'Top table', 'Single seats'], $headings);
        self::assertStringContainsString('<span class="meta">0/2</span>', $html);
        self::assertSame(2, \substr_count($html, '<th class="seat" scope="row">'));
    }

    #[Test]
    public function aRowAndASingleSeatGetNoTableCard(): void
    {
        $this->startPlan();
        $this->rename($this->addTable(), 'Table 1');
        $this->addPlace('rows', 'rowId', 5);
        $this->addPlace('seats', 'seatId');

        $html = $this->print('table-cards');

        self::assertSame(1, \substr_count($html, 'class="card"'));
        self::assertStringNotContainsString('Row A', $html);
        self::assertStringContainsString('<span class="fold-word">Fold</span>', $html);
        self::assertStringContainsString('<span class="file">Owambe – Table cards.pdf · As of Wednesday 11 November, 16:05</span><span class="number">Page 1 of 1</span>', $html);
    }

    #[Test]
    public function aPlanWithNoTablesMakesOnePageOfTableCardsThatSaysSo(): void
    {
        $this->startPlan();
        $this->addPlace('rows', 'rowId', 5);

        $html = $this->print('table-cards');

        self::assertStringContainsString('<p class="empty-page">This plan has no tables.</p>', $html);
        self::assertStringNotContainsString('class="card"', $html);

        self::service(ScriptedRenderMaker::class)->real();
        $pdf = $this->pdf('table-cards');

        self::assertSame(1, $this->pageCount($pdf));
        $text = $this->pdftotext($pdf);
        foreach (['Table cards', 'This plan has no tables.', 'As of Wednesday 11 November, 16:05', 'Owambe – Table cards.pdf', 'Page 1 of 1'] as $words) {
            self::assertStringContainsString($words, $text);
        }
        self::assertStringNotContainsString('Chairs are numbered', $text);
        $this->assertPdfUa($pdf, 'a plan with no tables');
    }

    #[Test]
    public function everyPageOfTableListsHasItsHeadItsFootAndBlocksInTwoColumns(): void
    {
        $this->startPlan();
        for ($i = 0; $i < 11; ++$i) {
            $this->addTable();
        }
        $this->seat($this->guest('Ada Obi'), $this->firstTable(), 1);
        self::service(ScriptedRenderMaker::class)->real();

        $pdf = $this->pdf('table-lists');

        $pages = Vec\filter(Str\split($this->pdftotext($pdf), "\f"), static fn (string $page): bool => '' !== Str\trim($page));
        $count = Iter\count($pages);
        self::assertGreaterThan(1, $count);
        foreach ($pages as $index => $page) {
            foreach (['Table lists', 'Wednesday, 12 Jun 2030', 'As of Wednesday 11 November, 16:05', 'Chairs are numbered from 1.', 'Owambe – Table lists.pdf', 'Page ' . ($index + 1) . ' of ' . $count] as $words) {
                self::assertStringContainsString($words, $page, 'page ' . ($index + 1));
            }
            self::assertNotNull(Regex\first_match($page, '~\bEmpty\b~'), 'page ' . ($index + 1) . ' holds a list, not only its head and foot');
        }
        self::assertTrue(Regex\matches($pages[0], '~Table \d+ +0/10 +Table \d+ +0/10~'), 'two blocks side by side: ' . $pages[0]);
        $this->assertOneHeadInTheTags($pdf, 'Table lists', 'table lists');
        $this->assertPdfUa($pdf, 'table lists over several pages');
    }

    #[Test]
    public function everyNameIsInTheRealPdfsTextAsTypedAndNothingPrivateIs(): void
    {
        $this->startPlan();
        $table = $this->addTable(12);
        $private = $this->seedPrivateGuests();
        foreach (self::NAMES as $number => $name) {
            $this->seat($this->guest($name, 'secret@private.example'), $table, $number + 1);
        }
        $second = $this->addTable();
        $this->seat($private['host'], $second, 1);
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['table-lists', 'table-cards'] as $document) {
            $text = $this->pdfText($document);
            self::assertStringNotContainsString("\u{FFFD}", $text, $document . ' has a replacement character');
            foreach (self::PRIVATE as $secret) {
                self::assertStringNotContainsString($secret, $text, $document . ' prints ' . $secret);
            }
        }
        self::assertStringContainsString('<td>Yorùbá <span class="noto">Ọ</span>lá</td>', $this->print('table-lists'), 'a run Instrument Sans lacks is set in Noto');
        self::service(ScriptedRenderMaker::class)->real();
        $lists = $this->pdf('table-lists');
        self::assertStringContainsString('Instrument-Sans', $this->fonts($lists), 'the house face');
        self::assertStringContainsString('Noto-Sans-CJK', $this->fonts($lists), 'Noto for what Instrument Sans lacks');
        $text = $this->pdfText('table-lists');
        foreach (self::NAMES as $name) {
            self::assertStringContainsString($name, $text, 'every name as entered');
        }
        self::assertStringContainsString('Guest of Bisi Adewale', $text);
    }

    #[Test]
    public function bothMadeDocumentsPassVeraPdfsPdfUa1Profile(): void
    {
        $this->startPlan();
        $table = $this->addTable(12);
        foreach (self::NAMES as $number => $name) {
            $this->seat($this->guest($name), $table, $number + 1);
        }
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['table-lists', 'table-cards'] as $document) {
            $this->assertPdfUa($this->pdf($document), $document);
        }
    }

    #[Test]
    public function aLetterCardIsOnePageAndTheFoldIsAtTheSheetsHalf(): void
    {
        $this->startPlan();
        $this->rename($this->addTable(), 'Table 1');
        $this->rename($this->addTable(), 'Table 2');
        self::service(ScriptedRenderMaker::class)->real();

        self::assertSame(2, $this->pages($this->pdf('table-cards', '?paper=letter')));
        self::assertSame(2, $this->pages($this->pdf('table-cards', '?paper=a4')));
        self::assertStringContainsString('height: 278.4mm', $this->print('table-cards', '?paper=letter'));
    }

    #[Test]
    public function eachCardChoosesItsOwnSizeFromItsOwnName(): void
    {
        $this->startPlan();
        $this->rename($this->addTable(), 'Top');
        $this->rename($this->addTable(), 'The Adeyemi-Okonkwo table');

        $html = $this->print('table-cards');

        self::assertStringContainsString('<h1>Top</h1>', $html);
        self::assertStringContainsString('<h1 class="long">The Adeyemi-Okonkwo table</h1>', $html);
    }

    #[Test]
    #[TestWith(['新娘大学时代的同窗好友与从远方赶来的家人朋友们一同欢聚于此桌', '', 'pt64'])]
    #[TestWith(['新娘大学时代的同窗好友与从远方赶来的家人朋友们一同欢聚于此桌', '?paper=letter', 'pt64'])]
    #[TestWith(['신부의대학교동기들과멀리서찾아온가족과친구들이다함께앉는자리', '', 'long'])]
    #[TestWith(['신부의대학교동기들과멀리서찾아온가족과친구들이다함께앉는자리', '?paper=letter', 'long'])]
    #[TestWith(["The bride's university friends", '', 'long'])]
    #[TestWith(["The bride's university friends", '?paper=letter', 'long'])]
    #[TestWith(['新娘大学时代的同窗好友', '?paper=letter', null])]
    #[TestWith(['신부의대학교동기들과멀리서찾', '?paper=letter', null])]
    #[TestWith(['Top table', '', null])]
    #[TestWith(['Top table', '?paper=letter', null])]
    public function aNameTooTallForItsHalfAtItsOwnSizeShrinksUntilEveryCharacterFitsAndAnyOtherKeepsItsSize(string $name, string $paper, ?string $class): void
    {
        $this->startPlan();
        $this->rename($this->addTable(), $name);

        self::assertStringContainsString('<h1' . (null === $class ? '' : ' class="' . $class . '"') . '>' . InstrumentSans::html($name) . '</h1>', $this->print('table-cards', $paper));
    }

    #[Test]
    #[TestWith(['', 'pt64'])]
    #[TestWith(['?paper=letter', 'pt56'])]
    public function aKoreanNameAboveAMadeLineOfThreeLinesStepsDown(string $paper, string $class): void
    {
        self::assertSame(120, Str\length(self::LONG_EVENT));
        $this->startPlan();
        $this->rename($this->addTable(), '신부의대학교동기들과멀리서찾아온가족과친구들이다함께앉는자리');
        $this->nameTheEvent(self::LONG_EVENT);

        self::assertStringContainsString('<h1 class="' . $class . '">', $this->print('table-cards', $paper));
    }

    #[Test]
    public function aKoreanEventNameIsMeasuredAtItsOwnWidthInTheMadeLine(): void
    {
        $this->startPlan();
        $this->rename($this->addTable(), '신부의대학교동기들과멀리서찾아온가족과친구들이다함께앉는자리');
        $this->nameTheEvent(self::KOREAN_EVENT);

        self::assertStringContainsString('<h1 class="long">', $this->print('table-cards', '?paper=a4'));
    }

    #[Test]
    #[TestWith(["The bride's university friends", ''])]
    #[TestWith(["The bride's university friends", '?paper=letter'])]
    #[TestWith(['新娘大学时代的同窗好友与从远方赶来的家人朋友们一同欢聚于此桌', ''])]
    #[TestWith(['新娘大学时代的同窗好友与从远方赶来的家人朋友们一同欢聚于此桌', '?paper=letter'])]
    #[TestWith(['신부의대학교동기들과멀리서찾아온가족과친구들이다함께앉는자리', ''])]
    #[TestWith(['신부의대학교동기들과멀리서찾아온가족과친구들이다함께앉는자리', '?paper=letter'])]
    #[TestWith(['신부의대학교동기들과멀리서찾아온가족과친구들이다함께앉는자리', '', self::LONG_EVENT, 3])]
    #[TestWith(['신부의대학교동기들과멀리서찾아온가족과친구들이다함께앉는자리', '?paper=letter', self::LONG_EVENT, 3])]
    public function theLongestNameATableMayHavePrintsWholeOnEachHalfClearOfTheFoldAndAboveTheMadeLine(string $name, string $paper, ?string $event = null, int $madeLines = 1): void
    {
        self::assertSame(SeatingTable::NAME_MAXIMUM, Str\length($name));
        $this->startPlan();
        $this->rename($this->addTable(), $name);
        if (null !== $event) {
            $this->nameTheEvent($event);
        }
        self::service(ScriptedRenderMaker::class)->real();

        $pdf = $this->pdf('table-cards', $paper);
        $boxes = $this->pageWords($pdf)[0] ?? self::fail('no page');
        $height = Type\float()->coerce((Regex\first_match($this->print('table-cards', $paper), '~\.card \{[^}]*height: ([0-9.]+)mm~', Type\shape([1 => Type\string()], true)) ?? self::fail('no card height'))[1]);
        $fold = $height / 2 * 72 / 25.4;
        $made = Vec\filter($boxes, static fn (array $word): bool => $word['yMax'] - $word['yMin'] < 40.0 && 'Fold' !== $word['text']);
        $madeTop = Math\min(Vec\map($made, static fn (array $word): float => $word['yMin']));
        $words = Vec\filter($boxes, static fn (array $word): bool => 'Fold' !== $word['text'] && !Iter\contains($made, $word));
        $top = Vec\filter($words, static fn (array $word): bool => $word['yMin'] + $word['yMax'] < 2 * $fold);
        $bottom = Vec\filter($words, static fn (array $word): bool => $word['yMin'] + $word['yMax'] >= 2 * $fold);
        $what = '' === $paper ? 'A4' : 'Letter';
        // pdftotext's box is Noto Sans CJK's whole 1.448 em line, 0.168 em of it under the letter's em.
        $underEm = LineBreaks::eastAsian($name) ? 0.168 / 1.448 : 0.0;

        self::assertSame(1, $this->pages($pdf), $what . ': one card');
        self::assertCount($madeLines, Dict\unique(Vec\map($made, static fn (array $word): float => Math\round($word['yMin']))), $what . ': the made line\'s lines');
        $this->assertPdfUa($pdf, $what);
        $letters = static fn (string $text): array => Vec\sort(Str\split(Str\replace($text, ' ', ''), ''));
        self::assertSame($letters($name), $letters(Str\join(Vec\map($top, static fn (array $word): string => $word['text']), '')), $what . ': every character on the top half');
        self::assertSame($letters($name), $letters(Str\join(Vec\map($bottom, static fn (array $word): string => $word['text']), '')), $what . ': every character on the bottom half');
        foreach ($top as $word) {
            self::assertGreaterThanOrEqual(0.0, $word['yMin'], $what . ': "' . $word['text'] . '" inside the sheet');
            self::assertLessThan($fold, $word['yMax'], $what . ': "' . $word['text'] . '" clear of the fold');
        }
        foreach ($bottom as $word) {
            self::assertGreaterThan($fold, $word['yMin'], $what . ': "' . $word['text'] . '" clear of the fold');
            self::assertLessThan($madeTop, $word['yMax'] - $underEm * ($word['yMax'] - $word['yMin']), $what . ': "' . $word['text'] . '" above the made line');
        }
        foreach ($words as $word) {
            self::assertGreaterThanOrEqual(0.0, $word['xMin'], $what . ': "' . $word['text'] . '" inside the left edge');
            self::assertLessThanOrEqual($word['width'], $word['xMax'], $what . ': "' . $word['text'] . '" inside the right edge');
        }
    }

    #[Test]
    #[TestWith(['en', 'Page %d of 2'])]
    #[TestWith(['es', 'Página %d de 2'])]
    #[TestWith(['fr', 'Page %d sur 2'])]
    #[TestWith(['pt', 'Página %d de 2'])]
    public function aHundredAndTwentyCharacterWordInTheEventsNameBreaksTheCardsFootClearOfPageNOfMTheNameAndTheFold(string $language, string $count): void
    {
        $event = Str\repeat('Adeyemiokonkwo', 8) . 'weddings';
        $long = 'Adeyemiokonkwofamilyandfriends';
        self::assertSame(120, Str\length($event));
        self::assertSame(SeatingTable::NAME_MAXIMUM, Str\length($long));
        $this->startPlan();
        $this->rename($this->addTable(), 'Table 12');
        $this->rename($this->addTable(), $long);
        self::service(Connection::class)->executeStatement('UPDATE events SET name = :name WHERE id = :id', ['name' => $event, 'id' => $this->eventId]);
        self::em()->clear();
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['?paper=a4' => 'A4', '?paper=letter' => 'Letter'] as $paper => $size) {
            $this->as($this->owner, 'POST', $this->path('table-cards') . $paper, language: $language);
            self::assertSame(200, $this->statusCode(), (string) $this->client->getResponse()->getContent());
            $pdf = (string) $this->client->getResponse()->getContent();
            $html = self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html');
            $file = \html_entity_decode((Regex\first_match($html, '~<span class="file">([^<]*)</span>~', Type\shape([1 => Type\string()], true)) ?? self::fail('no file name'))[1], \ENT_QUOTES | \ENT_HTML5);
            $height = Type\float()->coerce((Regex\first_match($html, '~\.card \{[^}]*height: ([0-9.]+)mm~', Type\shape([1 => Type\string()], true)) ?? self::fail('no card height'))[1]);
            $fold = $height / 2 * 72 / 25.4;
            $pages = $this->pageWords($pdf);
            $fileWords = Regex\split($file, '~\s+~u');
            $eventWord = Iter\first(Vec\filter($fileWords, static fn (string $word): bool => Str\contains($word, $event))) ?? self::fail('no event name in the file name');

            self::assertStringContainsString($event, $file, $size . ' ' . $language);
            self::assertCount(2, $pages, $size . ' ' . $language . ': a card per table');
            foreach ($pages as $index => $words) {
                $what = $size . ' ' . $language . ' card ' . ($index + 1);
                $below = Vec\filter($words, static fn (array $word): bool => $word['yMin'] > $fold);
                $name = Vec\filter($below, static fn (array $word): bool => $word['yMax'] - $word['yMin'] >= 40.0);
                $small = Vec\filter($below, static fn (array $word): bool => $word['yMax'] - $word['yMin'] < 40.0);
                $first = Str\before(Str\format($count, 1), ' ') ?? self::fail('no page word');
                $page = Iter\last(Vec\sort_by(Vec\filter($small, static fn (array $word): bool => $first === $word['text']), static fn (array $word): float => $word['yMin'])) ?? self::fail($what . ': no "Page n of m"');
                $number = Vec\filter($small, static fn (array $word): bool => Math\abs($word['yMin'] - $page['yMin']) < 2.0 && $word['xMin'] >= $page['xMin']);
                $foot = Vec\sort(Vec\filter($small, static fn (array $word): bool => !Iter\contains($number, $word)), static fn (array $a, array $b): int => [Math\round($a['yMin']), $a['xMin']] <=> [Math\round($b['yMin']), $b['xMin']]);
                $box = ['xMin' => Math\min(Vec\map($number, static fn (array $word): float => $word['xMin'])), 'yMin' => $page['yMin'], 'xMax' => Math\max(Vec\map($number, static fn (array $word): float => $word['xMax'])), 'yMax' => $page['yMax']];
                $nameBottom = Math\max(Vec\map($name, static fn (array $word): float => $word['yMax']));

                self::assertContains(Str\join(Vec\map($name, static fn (array $word): string => $word['text']), ''), ['Table12', $long], $what . ': the table\'s name whole');
                self::assertSame(Str\format($count, $index + 1), Str\join(Vec\map($number, static fn (array $word): string => $word['text']), ' '), $what . ': "Page n of m" whole on one line');
                self::assertSame(Regex\replace($file, '~\s~u', ''), Str\join(Vec\map($foot, static fn (array $word): string => $word['text']), ''), $what . ': every character of the file name and the time, in order, with no hyphen added');
                self::assertGreaterThan(1, Iter\count(Dict\unique(Vec\map($foot, static fn (array $word): float => Math\round($word['yMin'])))), $what . ': the file name takes more than one line');
                self::assertEqualsWithDelta($page['yMin'], Math\max(Vec\map($foot, static fn (array $word): float => $word['yMin'])), 2.0, $what . ': the file name\'s last line is level with "Page n of m"');
                foreach ($foot as $word) {
                    self::assertTrue(Iter\contains($fileWords, $word['text']) || Str\contains($eventWord, $word['text']), $what . ': "' . $word['text'] . '" is a whole word of the file name or a piece of the event\'s name');
                    self::assertTrue($word['xMax'] <= $box['xMin'] || $word['yMax'] <= $box['yMin'] || $word['yMin'] >= $box['yMax'], $what . ': "' . $word['text'] . '" clear of "Page n of m"');
                    self::assertGreaterThan($nameBottom, $word['yMin'], $what . ': "' . $word['text'] . '" below the table\'s name');
                    self::assertGreaterThan($fold, $word['yMin'], $what . ': "' . $word['text'] . '" below the fold');
                    self::assertLessThanOrEqual($word['width'], $word['xMax'], $what . ': "' . $word['text'] . '" inside the right edge');
                }
            }
        }
    }

    #[Test]
    public function fiveHundredSeatedGuestsMakeEachDocumentInUnderTenSeconds(): void
    {
        $this->seatFiveHundred();
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['table-lists', 'table-cards'] as $document) {
            $started = \microtime(true);
            $bytes = $this->pdf($document);
            self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, $document . ' took too long');
            self::assertStringStartsWith('%PDF-', $bytes);
        }
    }

    #[Test]
    #[TestWith([''])]
    #[TestWith(['?paper=letter'])]
    public function fiveHundredSeatedGuestsKeepEachTablesBlockOnOnePageBetweenItsHeadAndFoot(string $paper): void
    {
        $this->seatFiveHundred();
        self::service(ScriptedRenderMaker::class)->real();

        $pages = Vec\values(Vec\filter(Str\split($this->pdftotext($this->pdf('table-lists', $paper)), "\f"), static fn (string $page): bool => '' !== Str\trim($page)));
        $count = Iter\count($pages);
        for ($table = 1; $table <= 50; ++$table) {
            $page = self::pageOf($pages, '~\bTable ' . $table . '\b~');
            self::assertSame($page, self::pageOf($pages, '~\bGuest ' . (($table - 1) * 10 + 1) . '\b~'), 'Table ' . $table . ' and its first chair');
            self::assertSame($page, self::pageOf($pages, '~\bGuest ' . ($table * 10) . '\b~'), 'Table ' . $table . ' and its last chair');
        }
        foreach ($pages as $index => $page) {
            $lines = Str\split($page, "\n");
            $head = Iter\first_key(Dict\filter($lines, static fn (string $line): bool => Str\contains($line, 'Table lists'))) ?? self::fail('no head on page ' . ($index + 1));
            $foot = Iter\first_key(Dict\filter($lines, static fn (string $line): bool => Str\contains($line, 'Page ' . ($index + 1) . ' of ' . $count))) ?? self::fail('no foot on page ' . ($index + 1));
            $guests = Vec\keys(Dict\filter($lines, static fn (string $line): bool => Regex\matches($line, '~\bGuest \d+\b~')));
            self::assertNotSame([], $guests, 'page ' . ($index + 1) . ' holds guests');
            self::assertLessThan(Math\min($guests), $head, 'page ' . ($index + 1) . ': no guest above or beside its head');
            self::assertGreaterThan(Math\max($guests), $foot, 'page ' . ($index + 1) . ': no guest below or beside its foot');
        }
    }

    #[Test]
    public function nobodySeatedSaysSo(): void
    {
        $this->startPlan();
        $this->addTable();

        self::assertStringContainsString('Nobody is seated yet.', $this->print('table-lists'));
    }

    #[Test]
    public function paperSizeIsChosenOrComesFromTheOrganisationsCountry(): void
    {
        $this->startPlan();
        $this->addTable();

        self::assertStringContainsString('size: A4', $this->print('table-cards'));
        self::assertStringContainsString('size: letter', $this->print('table-cards', '?paper=letter'));
        $this->as($this->owner, 'POST', $this->path('table-cards') . '?paper=a3');
        self::assertSame(422, $this->statusCode());
    }

    #[Test]
    public function theDocumentsAreInTheViewersLanguage(): void
    {
        $this->startPlan();
        $this->addTable();

        $this->as($this->owner, 'POST', $this->path('table-lists'), language: 'fr');

        $html = self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html');
        self::assertStringContainsString('<html lang="fr">', $html);
        self::assertStringContainsString('Personne n’est encore placé.', $html);
        self::assertStringContainsString(\rawurlencode('Owambe – Listes de tables.pdf'), (string) $this->client->getResponse()->headers->get('Content-Disposition'));
    }

    #[Test]
    public function printingChangesNothingOnThePlan(): void
    {
        $this->startPlan();
        $table = $this->addTable();
        $this->seat($this->guest('Ada Obi'), $table, 1);
        $before = Json\encode($this->as($this->owner, 'GET', $this->plan()));

        $this->print('table-lists');
        $this->print('table-cards');

        self::assertSame($before, Json\encode($this->as($this->owner, 'GET', $this->plan())));
    }

    #[Test]
    public function aViewerMayPrintOneWithoutSeatingReadIsRefusedAnotherOrganisationAndNoPlanGet404(): void
    {
        $this->startPlan();
        $this->addTable();
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);
        $floor = $this->member('floor@ire.events', EventRole::CanWorkFloor);
        $stranger = $this->account('stranger@else.where');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();

        $this->as($viewer, 'POST', $this->path('table-lists'));
        self::assertSame(200, $this->statusCode());
        $this->as($floor, 'POST', $this->path('table-lists'));
        self::assertSame(403, $this->statusCode());
        $this->as($stranger, 'POST', $this->path('table-lists'));
        self::assertSame(404, $this->statusCode());

        $other = $this->newEvent();
        $this->as($this->owner, 'POST', '/api/events/' . $other . '/seating/print/table-lists');
        self::assertSame(404, $this->statusCode(), 'no plan, nothing to print');
    }

    #[Test]
    public function theFloorPlanDrawsEveryTableRowAndSeatWithItsCountAndItsLegendAndNoGuestName(): void
    {
        $this->startPlan();
        $table = $this->addTable(4);
        $this->rename($table, 'Table 7');
        $this->seat($this->guest('Ada Obi', 'secret@private.example'), $table, 1);
        $this->patch($table, ['unusableSeats' => [4]]);

        $html = $this->print('floor-plan');

        self::assertStringContainsString('size: A4 landscape', $html);
        self::assertStringContainsString('<h1>Floor plan</h1>', $html);
        self::assertStringContainsString('Table 7', $html);
        self::assertStringContainsString('1/3', $html);
        self::assertSame(4, \substr_count(self::readable($html), 'class="chair '));
        self::assertSame(1, \substr_count(self::readable($html), 'class="chair taken'));
        self::assertSame(1, \substr_count($html, 'class="chair unusable'));
        self::assertStringContainsString('class="key taken"', $html);
        self::assertStringContainsString('class="key unusable"', $html);
        self::assertStringContainsString('As of Wednesday 11 November, 16:05', $html);
        self::assertStringNotContainsString('Ada Obi', $html);
        self::assertStringNotContainsString('secret@private.example', $html);
        self::assertStringContainsString("filename*=utf-8''" . \rawurlencode('Owambe – Floor plan.pdf'), (string) $this->client->getResponse()->headers->get('Content-Disposition'));
    }

    #[Test]
    public function aSeatHeldForAnUnnamedCompanionDrawsAsHeldWithItsOwnLegendEntry(): void
    {
        $this->startPlan();
        $table = $this->addTable(4);
        $private = $this->seedPrivateGuests();
        $this->seat($private['host'], $table, 1);

        $html = $this->print('floor-plan');

        self::assertSame(1, \substr_count(self::readable($html), 'class="chair taken'));
        self::assertSame(1, \substr_count(self::readable($html), 'class="chair held'));
        self::assertStringContainsString('class="key held"', $html);
        self::assertStringContainsString('Held for a companion', $html);
        self::assertStringContainsString('2/4', $html);
    }

    #[Test]
    public function theFloorPlanFollowsThePapersSize(): void
    {
        $this->startPlan();
        $this->addTable();

        self::assertStringContainsString('size: letter landscape', $this->print('floor-plan', '?paper=letter'));
    }

    #[Test]
    public function aRoomLongerThanItIsWideTurnsThePageAndASquareOneStaysOnItsSide(): void
    {
        $this->startPlan(1200, 1800);
        $this->addTable();
        $portrait = $this->print('floor-plan');

        self::assertStringContainsString('size: A4;', $portrait);
        self::assertStringNotContainsString('landscape', $portrait);

        $this->as($this->owner, 'PATCH', $this->plan(), ['widthCm' => 1800, 'lengthCm' => 1800], '"' . $this->planVersion() . '"');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertStringContainsString('size: A4 landscape', $this->print('floor-plan'));
    }

    #[Test]
    public function everyKindOfItemIsDrawnAndAHeadTableSeatsOnlyItsBottomSide(): void
    {
        $this->startPlan();
        $this->addTable(4);
        $rectangular = $this->addShape('rectangular');
        $this->patch($rectangular, ['seats' => 6, 'endSeats' => 2, 'unusableSeats' => [2]]);
        $head = $this->addShape('head');
        $this->patch($head, ['seats' => 4, 'endSeats' => 0]);
        $cocktail = $this->addShape('cocktail');
        $this->patch($cocktail, ['seats' => 3]);
        $this->addPlace('rows', 'rowId', 5);
        $this->addPlace('seats', 'seatId');

        $html = $this->print('floor-plan');

        self::assertSame(4 + 6 + 4 + 3 + 5 + 1, \substr_count(self::readable($html), 'class="chair '));
        self::assertSame(1, \substr_count($html, 'class="chair unusable'));
        self::assertSame(1, \substr_count($html, 'class="chair unusable" style="'), 'one unusable chair');
        self::assertSame(2, \substr_count($html, 'class="cross"'), 'drawn crossed in the plan and in the legend, not as a dashed rim');
        self::assertSame(4, \substr_count($html, 'class="item table '), 'round, rectangular, head and cocktail');

        $this->assertHeadTableChairsShareOneSide($html);
    }

    #[Test]
    public function theRoomFillsTheSheetAsTheDemoDrawsItWithTheScaleBarUnderItAndBeforeTheLegend(): void
    {
        $this->startPlan();
        $this->addTable();

        $html = $this->print('floor-plan', '?paper=a4');

        self::assertStringContainsString('width: 185.93mm; height: 139.44mm;"><div class="item', $html, 'from 92 pt down to 108 pt above the foot of an A4 on its side');
        self::assertEqualsWithDelta($this->roomTop($html) + 139.44 + 14 * 25.4 / 72, $this->topOf($html, '<p class="scale"'), 0.02, 'the scale bar prints 14 pt under the room');
    }

    #[Test]
    public function eachExtraLineOfTheHeadMovesTheRoomDownByThatLine(): void
    {
        $this->startPlan();
        $this->addTable();
        $short = $this->roomTop($this->printAtVenue('Hall'));

        foreach (['spaces' => Str\repeat('Gardens ', 24), 'hyphens' => Str\repeat('Gardens-', 24), 'no spaces, East Asian' => Str\repeat('東京庭園', 24)] as $kind => $venue) {
            $extraLines = ($this->roomTop($this->printAtVenue($venue)) - $short) / (16.8 * 25.4 / 72);

            self::assertGreaterThan(1.99, $extraLines, $kind . ': a run three lines long takes at least two more');
            self::assertEqualsWithDelta(Math\round($extraLines), $extraLines, 0.01, $kind);
        }
    }

    #[Test]
    public function aLegendThatWrapsPastItsTwoLinesTakesHeightFromTheRoom(): void
    {
        $this->startPlan();
        $this->addTable();
        $short = $this->roomHeight($this->print('floor-plan', '?paper=a4'));

        foreach (Vec\range(1, 12) as $n) {
            $this->as($this->owner, 'POST', $this->plan() . '/sections', ['name' => 'Garden side terrace ' . $n]);
            self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        }

        self::assertLessThan($short, $this->roomHeight($this->print('floor-plan', '?paper=a4')));
    }

    #[Test]
    public function aLegendThatChromiumSetsOnItsTwoLinesTakesNoHeightFromTheRoom(): void
    {
        $this->startPlan();
        $this->addTable();
        $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=a4', language: 'fr');
        $short = $this->roomHeight(self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html'));

        foreach (['Ẹbí ìyàwó', 'Ọ̀rẹ́ ọkọ'] as $name) {
            $this->as($this->owner, 'POST', $this->plan() . '/sections', ['name' => $name]);
            self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        }
        $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=a4', language: 'fr');

        self::assertEqualsWithDelta($short, $this->roomHeight(self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html')), 0.01, 'the sections and the proposed note end 28 pt short of the sheet\'s edge in French (sc-127977)');
    }

    #[Test]
    public function aTablesOwnLabelStartsBelowItsLowestChair(): void
    {
        $this->startPlan();
        foreach ([$this->addTable(), $this->addShape('rectangular'), $this->addShape('head'), $this->addShape('cocktail')] as $i => $id) {
            (self::em()->find(SeatingTable::class, $id) ?? self::fail('no table'))->moveTo(400 + 500 * $i, 900);
        }
        self::em()->flush();

        $html = $this->print('floor-plan');

        $tables = Vec\slice(Str\split($html, '<div class="item table '), 1);
        self::assertCount(4, $tables);
        foreach ($tables as $table) {
            [$drawn, $label] = Str\split($table, '<div class="label"', 2);
            [$top] = $this->verticals($drawn);
            $lowest = Math\max(Vec\map($this->seatMarks($drawn), static fn (array $chair): float => $chair[2] + $chair[3]));

            self::assertGreaterThan($top + $lowest, $this->verticals($label)[0]);
        }
    }

    #[Test]
    public function aSectionIsOutlinedInItsOwnDashAndNamedInTheLegendAndThePageHasAScaleAndAFoot(): void
    {
        $this->startPlan();
        $table = $this->addTable(4);
        $this->as($this->owner, 'POST', $this->plan() . '/sections', ['name' => 'Garden side']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $section = Type\string()->coerce(Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($this->last()['seating'] ?? null)['plan'] ?? null)['sections'][0]['id'] ?? null);
        $this->patch($table, ['sectionId' => $section]);

        $html = $this->print('floor-plan');

        self::assertStringContainsString('stroke-dasharray="1.8 1"', self::readable($html));
        self::assertStringContainsString('<li><svg class="dash"', $html);
        self::assertSame(\substr_count($html, 'data:'), \substr_count($html, 'data:image/svg+xml,'), 'the renderer refuses every URL but an svg drawn into the page, so a mark drawn from one never prints');
        self::assertStringContainsString('Garden side</li>', $html);
        self::assertStringContainsString('5 m</p>', $html);
        self::assertStringContainsString('Seats proposed by Auto-seat and not yet accepted print as Empty.', $html);
        self::assertStringContainsString('font-size: 12pt;', $html, 'a table\'s name, count and section print at the demo\'s 12 pt');
        self::assertStringContainsString('.label { position: absolute; text-align: center;', $html);
        [$drawn, $label] = Str\split(Str\split($html, '<div class="item table ', 2)[1], '<div class="label"', 2);
        self::assertEqualsWithDelta($this->leftOf($drawn) + $this->widthOf($drawn) / 2, $this->leftOf($label) + $this->widthOf($label) / 2, 0.1, 'the label is centred on the table\'s middle');
        self::assertGreaterThan(2 * 297, $this->widthOf($label), 'twice A4\'s long side, so a name of any width is centred from anywhere on the sheet');
        self::assertGreaterThanOrEqual(2 * 12 * 25.4 / 72 * 1.15, $this->verticals($label)[1], 'room for the name and the section at 12 pt');
        self::assertStringContainsString('<br><span>Garden side</span></div></div>', $html);
        self::assertStringContainsString('<span class="file">Owambe – Floor plan.pdf</span><span class="number">Page 1 of 1</span>', $html);
    }

    #[Test]
    public function theLegendTheScaleAndTheFootPrintAtTwelvePointsAndTheWallAtThreeOnAPlainSheetOnA4AndLetter(): void
    {
        $this->startPlan();
        $this->addTable();

        foreach (['a4', 'letter'] as $paper) {
            $html = $this->print('floor-plan', '?paper=' . $paper);

            self::assertStringNotContainsString('class="item-key"', $html, $paper . ': not keyed');
            $this->assertDemoSizes($html, $paper);
        }
    }

    #[Test]
    public function theLegendTheScaleAndTheFootPrintAtTwelvePointsAndTheWallAtThreeOnAKeyedSheetOnA4AndLetter(): void
    {
        $this->crowdedHall();

        foreach (['a4', 'letter'] as $paper) {
            $html = $this->print('floor-plan', '?paper=' . $paper);

            self::assertStringContainsString('class="item-key"', $html, $paper . ': keyed');
            $this->assertDemoSizes($html, $paper);
        }
    }

    #[Test]
    public function aNameThatRunsPastTheWallIsSetOnWhiteOverItOnA4AndLetter(): void
    {
        $this->startPlan();
        $table = $this->addTable();
        $name = 'Adeyemi and Okonkwo family';
        $this->rename($table, $name);
        self::service(Connection::class)->executeStatement('UPDATE seating_tables SET x_cm = 100, y_cm = 900 WHERE id = :id', ['id' => $table]);
        self::em()->clear();

        foreach (['a4', 'letter'] as $paper) {
            $html = $this->print('floor-plan', '?paper=' . $paper);
            $label = Str\split(Str\split($html, '<div class="label"', 2)[1] ?? self::fail($paper . ': no label'), '</div>', 2)[0];
            $middle = $this->leftOf($label) + $this->widthOf($label) / 2;
            $wide = InstrumentSans::width($name . ' 0/10', 12) * 25.4 / 72;

            self::assertLessThan(-self::WALL_MM, $middle - $wide / 2, $paper . ': the name runs across the wall\'s 3 pt band');
            self::assertStringContainsString('><b>' . $name . ' 0/10</b></div>', $html, $paper . ': the name is in its white run');
            self::assertStringContainsString('.label b, .label > span { background: #fff; }', $html, $paper . ': set on white, so the wall stops where the letters cross it');
            self::assertLessThan(Str\search($html, '<p class="scale"') ?? 0, Str\search($html, '<div class="label"') ?? \PHP_INT_MAX, $paper . ': inside the room, so drawn over its wall, not under it');
        }
    }

    #[Test]
    public function aKeyedSheetNamesNothingOnTheWallAndKeepsTheWallInsideThePrintableEdgeOnA4AndLetter(): void
    {
        $this->crowdedHall();

        foreach (['a4', 'letter'] as $paper) {
            $html = $this->print('floor-plan', '?paper=' . $paper);
            $room = Str\split($html, '<div class="room', 2)[1];

            self::assertStringContainsString('class="item-key"', $html, $paper . ': keyed');
            self::assertStringNotContainsString('<div class="label', $html, $paper . ': the names are in the key, not on the plan');
            self::assertStringContainsString('.ref.off { background: #fff; }', $html, $paper . ': a reference off its item is set on white');
            self::assertGreaterThanOrEqual(12.0 - 0.01, 36 + $this->leftOf($room) * 72 / 25.4, $paper . ': the wall\'s outer edge is inside the paper\'s 12 pt edge');
        }
    }

    #[Test]
    public function aHundredAndTwentyCharacterEventNameWrapsTheFootWholeAndLiftsTheLegendAboveIt(): void
    {
        $this->startPlan();
        $this->addTable();
        $short = $this->roomBottom($this->print('floor-plan', '?paper=a4'));
        $name = Str\repeat('Adeyemi and Okonkwo wedding ', 4) . 'Adeyemis';
        self::service(Connection::class)->executeStatement('UPDATE events SET name = :name WHERE id = :id', ['name' => $name, 'id' => $this->eventId]);
        self::em()->clear();

        $html = $this->print('floor-plan', '?paper=a4');

        self::assertStringContainsString('<span class="file">' . $name . ' – Floor plan.pdf</span><span class="number">Page 1 of 1</span>', $html);
        self::assertStringContainsString('.foot .file { flex: 1; min-width: 0; overflow-wrap: anywhere; }', $html, 'the file name wraps beside the page number');
        self::assertStringContainsString('.foot .number { white-space: nowrap; }', $html, '"Page 1 of 1" stays on one line');
        self::assertStringContainsString('<footer class="legend" style="bottom: 39.60pt;">', $html, 'the legend sits above the foot\'s second line');
        self::assertSame(120, Str\length($name));
        self::assertEqualsWithDelta($short - 15.6 * 25.4 / 72, $this->roomBottom($html), 0.02, 'the plan ends higher by the foot\'s second line');

        self::service(ScriptedRenderMaker::class)->real();
        foreach (['?paper=a4', '?paper=letter'] as $paper) {
            self::assertSame(1, $this->pageCount($this->pdf('floor-plan', $paper)), $paper);
        }
    }

    #[Test]
    public function aHundredAndTwentyTablesPrintTheirReferencesClearOfEachOtherWithTheKeyOnOnePageInUnderTenSeconds(): void
    {
        $this->crowdedHall();
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['a4', 'letter'] as $paper) {
            $started = \microtime(true);
            $bytes = $this->pdf('floor-plan', '?paper=' . $paper);

            self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, $paper);
            self::assertSame(1, $this->pageCount($bytes), $paper);
            $html = self::service(ScriptedRenderMaker::class)->html ?? '';
            self::assertStringNotContainsString('<div class="label', $html, 'no name stays on the plan beside a reference');
            $refs = $this->assertReferencesClear($html);
            foreach (Vec\range(1, 120) as $n) {
                self::assertSame((string) $n, $refs['Table ' . $n] ?? null, $paper . ': Table ' . $n);
            }
            $this->assertNothingUnderSevenPoints($html);
            $this->assertKeyBesideThePlan($html);
            $this->assertPdfUa($bytes, $paper);
            $text = $this->pdftotext($bytes);
            foreach (Vec\range(1, 120) as $n) {
                self::assertCount(1, Regex\every_match($text, '/\bTable ' . $n . '\b/') ?? [], $paper . ': Table ' . $n . ' is in the text once, in the key');
            }
            self::assertStringContainsString('Tables, rows and seats', $text);

            $started = \microtime(true);
            $this->as($this->owner, 'POST', $this->path('floor-plan') . '?format=png&paper=' . $paper);
            self::assertSame(200, $this->statusCode(), $paper);
            self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, $paper . ' as the Image');
            self::assertSame('image/png', $this->client->getResponse()->headers->get('Content-Type'));
            self::assertSame(Str\before($html, '<div class="foot">'), Str\before(self::service(ScriptedRenderMaker::class)->html ?? '', '<div class="foot">'), $paper . ': the Image is the same drawing, only its file name differs');
        }
    }

    #[Test]
    public function aTableRenamedTwelveCarriesTwelveAndTableTwelveCarriesFiveAndALongNamePrintsWholeInTheKey(): void
    {
        $this->crowdedHall();
        $long = 'The Adeyemi, Okonkwo and Fernández-Silva families with the bridesmaids from Lisbon';
        $this->renameDirectly('Table 5', '12');
        $this->renameDirectly('Table 7', $long);
        self::service(ScriptedRenderMaker::class)->real();

        $bytes = $this->pdf('floor-plan', '?paper=a4');
        $html = self::service(ScriptedRenderMaker::class)->html ?? '';
        $refs = $this->assertReferencesClear($html);

        self::assertSame('12', $refs['12'] ?? null);
        self::assertSame('5', $refs['Table 12'] ?? null);
        self::assertSame('7', $refs[$long] ?? null, 'the number its name ends with is no other item\'s');
        $keyed = Regex\first_match($html, '~<td class="r">7</td><td class="n">(.*?)</td>~', Type\shape([1 => Type\string()], true)) ?? self::fail('no key row for 7');
        $lines = Vec\map(Regex\every_match($keyed[1], '~<span[^>]*>([^<]*)</span>~', Type\shape([1 => Type\string()], true)) ?? [], static fn (array $line): string => \html_entity_decode($line[1], \ENT_QUOTES));
        self::assertGreaterThan(1, Iter\count($lines), 'a long name wraps');
        self::assertSame($long, Str\join($lines, ''), 'and reads back whole, never cut');
        $this->assertNothingUnderSevenPoints($html);
        $this->assertPdfUa($bytes, 'renamed');
    }

    #[Test]
    public function keyNamesBreakWhereTheyPrintInMediumOnA4AndLetterAsThePdfAndTheImage(): void
    {
        $this->crowdedHall();
        $nfc = static fn (string $text): string => \normalizer_normalize($text) ?: $text;
        $names = [
            'Bridesmaids' => ['Bridesmaids'],
            $nfc('Ẹbí Ọláṣẹ̀ṣẹ̀') => [$nfc('Ẹbí Ọláṣẹ̀ṣẹ̀')],
            $nfc('Ẹgbẹ́ aláṣọ') => [$nfc('Ẹgbẹ́ aláṣọ')],
            $nfc('Ọ̀rẹ́ ọkọ ìyàwó') => [$nfc('Ọ̀rẹ́ ọkọ '), $nfc('ìyàwó')],
            'Adeyemi-Okonkwo' => ['Adeyemi-', 'Okonkwo'],
            'مائدة العائلة' => null,
            '家人桌' => null,
        ];
        foreach (Vec\keys($names) as $at => $name) {
            $this->renameDirectly('Table ' . ($at + 1), $name);
        }
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['a4', 'letter'] as $paper) {
            foreach (['', '&format=png'] as $format) {
                $this->pdf('floor-plan', '?paper=' . $paper . $format);
                $html = self::service(ScriptedRenderMaker::class)->html ?? '';
                $key = $this->keyNames($html);
                foreach ($names as $name => $lines) {
                    $printed = $key[$name] ?? self::fail($paper . $format . ': no key row for ' . $name);
                    self::assertSame($name, Str\join($printed, ''), $paper . $format . ': ' . $name . ' reads back whole');
                    if (null !== $lines) {
                        self::assertSame($lines, $printed, $paper . $format . ': ' . $name);
                    }
                }
            }
        }
    }

    #[Test]
    public function aHundredAndTwentyFortyCentimetreTablesOnA4EachCarryTheirReferenceOnALineThatCrossesNoOther(): void
    {
        $this->crowdedHall();
        foreach (self::em()->getRepository(SeatingTable::class)->findAll() as $table) {
            $table->lay($table->getShape(), $table->getSeats(), SeatingTable::SIZE_MINIMUM_CM, SeatingTable::SIZE_MINIMUM_CM, 0, 0, []);
        }
        self::em()->flush();
        self::em()->clear();
        self::service(ScriptedRenderMaker::class)->real();

        $bytes = $this->pdf('floor-plan', '?paper=a4');
        $html = self::service(ScriptedRenderMaker::class)->html ?? '';
        $refs = $this->assertReferencesClear($html);

        self::assertCount(120, $refs);
        self::assertSame(120, \substr_count($html, '<span class="ref off"'), 'no 40 cm top holds a reference at 7 pt');
        $this->assertLinesApart($html);
        $this->assertNothingUnderSevenPoints($html);
        self::assertSame(1, $this->pageCount($bytes));
    }

    #[Test]
    public function twoHundredFourSeatFortyCentimetreTablesInSixtyByFortyMetresOnA4PrintAsAnOverviewAndPartsAndAZipWithinTenSeconds(): void
    {
        $this->startPlan(6000, 4000);
        $this->addFortyCentimetreTables(200);
        $private = $this->seedPrivateGuests();
        $first = (self::em()->getRepository(SeatingTable::class)->findOneBy(['name' => 'Table 1']) ?? self::fail('no Table 1'))->getId()->toRfc4122();
        $this->seat($private['host'], $first, 1);
        self::service(ScriptedRenderMaker::class)->real();

        $started = \microtime(true);
        $bytes = $this->pdf('floor-plan', '?paper=a4');
        self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, 'pdf, of which the render took ' . Math\round(self::service(ScriptedRenderMaker::class)->seconds, 2) . ' s');
        $html = self::service(ScriptedRenderMaker::class)->html ?? '';
        $pages = $this->assertPartsClear($html, 200);
        foreach (Vec\drop(Vec\map(Regex\every_match($html, '~<section class="sheet"[^>]*>(.*?)</section>~s', Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => $one[1]), 1) as $part) {
            [$letter, $cell] = $this->partCell($part, 6000);
            $this->assertKeptToItsPart($part, $cell, 6000, 4000, 'Part ' . $letter);
        }
        self::assertSame($pages, $this->pageCount($bytes));
        self::assertGreaterThan(2, $pages);
        $this->assertPdfUa($bytes, 'parts');
        $text = $this->pdftotext($bytes);
        foreach (self::PRIVATE as $secret) {
            self::assertStringNotContainsString($secret, $text);
        }
        foreach (Vec\range(1, 200) as $n) {
            self::assertCount(1, Regex\every_match($text, '~(?<![0-9])Table ' . $n . '(?![0-9])~') ?? [], 'Table ' . $n . ' once, in its page\'s key');
        }

        $started = \microtime(true);
        $zip = $this->pdf('floor-plan', '?paper=a4&format=png');
        self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, 'png');
        $this->assertZipOfPages($zip, $pages);
    }

    #[Test]
    public function aHundredAndSixtyFortyCentimetreTablesInFortyByTwentySixMetresPrintOnOnePageWithinTenSeconds(): void
    {
        $this->startPlan(4000, 2600);
        $this->addFortyCentimetreTables(160);
        self::service(ScriptedRenderMaker::class)->real();

        $started = \microtime(true);
        $bytes = $this->pdf('floor-plan', '?paper=a4');
        self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, 'pdf');
        $html = self::service(ScriptedRenderMaker::class)->html ?? '';
        self::assertSame(1, $this->pageCount($bytes));
        self::assertStringNotContainsString('<section class="sheet"', $html);
        self::assertCount(160, $this->assertReferencesClear($html));
        $this->assertNothingUnderSevenPoints($html);

        $started = \microtime(true);
        $this->pdf('floor-plan', '?paper=a4&format=png');
        self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, 'png');
        self::assertSame('image/png', $this->client->getResponse()->headers->get('Content-Type'));
        self::assertStringContainsString(\rawurlencode('Owambe – Floor plan.png'), (string) $this->client->getResponse()->headers->get('Content-Disposition'));
    }

    #[Test]
    public function anExitOnAPartEdgeKeepsItsNameOverTheOverviewsDashedEdgeAndEveryHeadKeepsItsAsOfBesideTheEventInEveryLocale(): void
    {
        $this->startPlan(6000, 4000);
        $this->feature(RoomFeatureKind::Exit, 'Garden exit', FeatureShape::Rectangle, 200, 30, 3000, 15);
        $this->addFortyCentimetreTables(200);
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['fr' => ['a4', 'jour', 'Partie'], 'es' => ['letter', 'Actualización:', 'Parte'], 'pt' => ['a4', 'Atualização:', 'Parte'], 'en' => ['letter', 'As', 'Part']] as $language => [$paper, $asOf, $part]) {
            $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=' . $paper, language: $language);
            self::assertSame(200, $this->statusCode(), $language);
            $html = self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html');
            $overview = Str\split($html, '</section>')[0];
            self::assertLessThan(
                Str\search($overview, '<div class="chip exit"') ?? self::fail('no exit chip'),
                Str\search($overview, '<span class="marks" style="left: 0.00mm; top: 0.00mm;') ?? self::fail('no part edges'),
                $language . ': the dashed part edges are drawn under the exit\'s name',
            );

            $pages = $this->pageWords((string) $this->client->getResponse()->getContent());
            self::assertCount(5, $pages, $language);
            foreach ($pages as $n => $words) {
                $top = static fn (string $text): array => Iter\first(Vec\filter($words, static fn (array $word): bool => $text === $word['text'])) ?? self::fail($language . ' page ' . ($n + 1) . ': no ' . $text);
                self::assertEqualsWithDelta($top('Owambe')['yMax'], $top($asOf)['yMax'], 1.0, $language . ' page ' . ($n + 1) . ': the as-of sits on the event\'s line');
                $tags = Vec\filter($words, static fn (array $word): bool => $part === $word['text'] && $word['yMin'] > $top('Owambe')['yMin']);
                self::assertNotSame([], $tags, $language . ' page ' . ($n + 1) . ': a part named in the room or on a match line');
                foreach (Vec\filter($words, static fn (array $word): bool => $word['yMin'] > $top('Owambe')['yMin'] + 0.5) as $drawn) {
                    self::assertGreaterThan($top($asOf)['yMax'] + 10, $drawn['yMin'], $language . ' page ' . ($n + 1) . ': the room\'s "' . $drawn['text'] . '" is under the head\'s rule');
                }
            }
        }
    }

    #[Test]
    public function eachPartPageNamesTheFeaturesItDrawsTheGardenExitOnBothPartsItLiesInAndOnceInThePdfsTextWithinTenSeconds(): void
    {
        $this->startPlan(6000, 4000);
        $this->feature(RoomFeatureKind::Exit, 'Garden exit', FeatureShape::Rectangle, 200, 30, 3000, 15);
        $this->feature(RoomFeatureKind::Bar, null, FeatureShape::Rectangle, 400, 150, 5200, 3600);
        $this->feature(RoomFeatureKind::Pillar, null, FeatureShape::Oval, 40, 40, 3040, 800);
        $this->addFortyCentimetreTables(200);
        self::service(ScriptedRenderMaker::class)->real();

        $started = \microtime(true);
        $bytes = $this->pdf('floor-plan', '?paper=a4');
        self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, 'pdf, of which the render took ' . Math\round(self::service(ScriptedRenderMaker::class)->seconds, 2) . ' s');
        $html = self::service(ScriptedRenderMaker::class)->html ?? '';
        self::assertSame(5, $this->assertPartsClear($html, 200), 'the overview and Parts A to D');
        $sections = Vec\map(Regex\every_match($html, '~<section class="sheet"[^>]*>(.*?)</section>~s', Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => $one[1]);
        self::assertSame(
            [[], ['Exit', 'Garden exit'], ['Exit', 'Garden exit', 'Pillar'], [], ['Bar']],
            Vec\map($sections, $this->partNames(...)),
            'the Garden exit named with its name on Parts A and B, the Pillar on Part B, the unnamed Bar by its kind on Part D, nothing drawn as a name on the overview',
        );
        foreach ([1, 2] as $part) {
            self::assertStringContainsString(\rawurlencode('<path d="M11 3.5v9h3"/>'), $sections[$part], 'the exit sign on Part ' . Str\chr(64 + $part));
        }
        self::assertStringContainsString('<div class="grey"><span class="marks"', $sections[1], 'Part A draws the Pillar past its match line, grey');
        self::assertStringNotContainsString('<div class="grey"><span class="marks"', $sections[2], 'Part B draws it as its own');
        self::assertSame(3, \substr_count($html, '<div class="chip'), 'the overview still names each feature, the Exit, the Bar and the Pillar, as text');

        $tagged = $this->structText($bytes);
        $seen = $this->pdftotext($bytes);
        foreach (['Garden exit' => 3, 'Bar' => 2, 'Pillar' => 2] as $name => $drawn) {
            self::assertCount(1, Regex\every_match($tagged, '~\\b' . $name . '\\b~') ?? [], $name . ' once in the PDF\'s tagged text, on the overview');
            self::assertCount($drawn, Regex\every_match($seen, '~\\b' . $name . '\\b~') ?? [], $name . ' on the overview and drawn on each part page that names it');
        }
        $this->assertPdfUa($bytes, 'parts with names');

        $started = \microtime(true);
        $zip = $this->pdf('floor-plan', '?paper=a4&format=png');
        self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, 'png');
        $this->assertZipOfPages($zip, 5);

        $this->assertTheSamePartsInEveryLanguage(4);
    }

    #[Test]
    public function twoHundredFourSeatFortyCentimetreTablesInFortyByTwentySixMetresPrintOnTwoParts(): void
    {
        $this->startPlan(4000, 2600);
        $this->addFortyCentimetreTables(200);
        self::service(ScriptedRenderMaker::class)->real();

        $bytes = $this->pdf('floor-plan', '?paper=a4');
        $html = self::service(ScriptedRenderMaker::class)->html ?? '';
        self::assertSame(3, $this->assertPartsClear($html, 200), 'the overview and 2 parts');
        self::assertSame(3, $this->pageCount($bytes));
        self::assertStringContainsString('<h1>Floor plan · Overview</h1>', $html);
        self::assertStringContainsString('<h1>Floor plan · Part A</h1>', $html);
        self::assertStringContainsString('<h1>Floor plan · Part B</h1>', $html);
        self::assertStringContainsString('Page 3 of 3', $html);
        self::assertSame(2, \substr_count($html, 'page: tall;'), 'each part of a room cut in two along its length is upright');

        $this->assertZipOfPages($this->pdf('floor-plan', '?paper=a4&format=png'), 3);
    }

    #[Test]
    public function twoHundredTablesFiftySixCentimetresApartAreRefusedInEveryLanguageAsThePdfAndTheImage(): void
    {
        $this->startPlan(4000, 2600);
        $this->tablesApart(56);
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['en', 'es', 'fr', 'pt'] as $language) {
            foreach (['', '&format=png'] as $format) {
                self::service(ScriptedRenderMaker::class)->html = null;
                $started = \microtime(true);
                $body = $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=a4' . $format, language: $language);

                self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, $language . $format);
                self::assertSame(409, $this->statusCode(), $language . $format);
                self::assertSame('https://soirely.com/errors/seating_plan_too_dense', $body['type'] ?? null, $language . $format);
                self::assertNull(self::service(ScriptedRenderMaker::class)->html, $language . $format . ': nothing is sent to be made');
            }
        }
    }

    #[Test]
    public function qa8sTwoHundredTablesAHundredCentimetresApartUnderAnEventLineThatWrapsOnlyInSpanishAndPortuguesePrintTheSamePartsAtTheSameScaleInEveryLanguage(): void
    {
        $this->startPlan(4000, 2600);
        $this->tablesApart(100);
        $this->nameTheEvent(self::NAME_AT_THE_WRAP);
        self::mockTime(new DateTimeImmutable(self::LONGEST_AS_OF));
        self::service(ScriptedRenderMaker::class)->real();

        $this->assertTheSamePartsInEveryLanguage(9);
    }

    #[Test]
    public function qa8sTwoHundredTablesAHundredAndFortyCentimetresApartPrintTheSamePartsAtTheSameScaleInEveryLanguage(): void
    {
        $this->startPlan(4000, 2600);
        $this->tablesApart(140);
        self::service(ScriptedRenderMaker::class)->real();

        $this->assertTheSamePartsInEveryLanguage(null);
    }

    #[Test]
    public function twoHundredFortyCentimetreTablesInSixtyByFortyMetresPrintAsAnOverviewAndPartsAToDInEveryLanguage(): void
    {
        $this->startPlan(6000, 4000);
        $this->addFortyCentimetreTables(200);
        self::service(ScriptedRenderMaker::class)->real();

        $this->assertTheSamePartsInEveryLanguage(4);
    }

    #[Test]
    public function aPlanInPartsMadeOnTheDayWithTheLongestAsOfLineIsCutAsOnTheDayWithTheShortest(): void
    {
        $this->startPlan(4000, 2600);
        $this->tablesApart(140);
        $this->nameTheEvent(self::NAME_AT_THE_WRAP);
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['en', 'es', 'fr', 'pt'] as $language) {
            self::mockTime(new DateTimeImmutable(self::SHORTEST_AS_OF));
            $short = $this->partsIn($language);
            self::mockTime(new DateTimeImmutable(self::LONGEST_AS_OF));
            $long = $this->partsIn($language);
            self::assertNotSame($short['made'], $long['made'], $language);
            self::assertSame([...$short, 'made' => ''], [...$long, 'made' => ''], $language . ': the same grid, parts and scale on both days');
        }
    }

    #[Test]
    public function aLongerHeadInSpanishFrenchOrPortugueseKeepsItsAsOfLineAndRuleAboveTheRoomOnEveryPage(): void
    {
        $this->startPlan(4000, 2600);
        $this->addFortyCentimetreTables(200);
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['es' => 'Actualización:', 'fr' => 'Mise', 'pt' => 'Atualização:'] as $language => $asOf) {
            $this->assertHeadsAboveTheRoom($language, $asOf);
        }
    }

    #[Test]
    public function anUprightOverviewWhoseTitleWrapsInSpanishStartsTheRoomUnderItsSecondLine(): void
    {
        $this->startPlan(2600, 4000);
        $this->addFortyCentimetreTables(260);
        self::service(ScriptedRenderMaker::class)->real();

        $first = $this->assertHeadsAboveTheRoom('es', 'Actualización:');
        $at = static fn (string $text): float => (Iter\first(Vec\filter($first, static fn (array $word): bool => $text === $word['text'])) ?? self::fail('no ' . $text))['yMin'];
        self::assertGreaterThan($at('Plano') + 10, $at('general'), 'the title wraps on an upright overview');
    }

    #[Test]
    public function twoHundredFortyCentimetreTablesCloseTogetherInAHundredAndFiftyByAHundredMetresAreRefusedOnlyAfterNinePartsWithinTenSeconds(): void
    {
        $this->startPlan(15000, 10000);
        $this->addFortyCentimetreTables(200);
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['', '&format=png'] as $format) {
            self::service(ScriptedRenderMaker::class)->html = null;
            $started = \microtime(true);
            $body = $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=a4' . $format);

            self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, 'pdf' . $format);
            self::assertSame(409, $this->statusCode(), 'pdf' . $format);
            self::assertSame('https://soirely.com/errors/seating_plan_too_dense', $body['type'] ?? null, 'pdf' . $format);
            self::assertNull(self::service(ScriptedRenderMaker::class)->html, 'nothing is sent to be made' . $format);
        }
    }

    #[Test]
    public function tablesStackedOnOneSpotAreRefusedEvenAcrossNinePartsWithNothingMadeWithinTenSeconds(): void
    {
        $this->startPlan(2400, 1800);
        $ids = [];
        for ($i = 0; $i < 40; ++$i) {
            $ids[] = $this->addTable();
        }
        foreach ($ids as $id) {
            (self::em()->find(SeatingTable::class, $id) ?? self::fail('no table'))->moveTo(1200, 900);
        }
        self::em()->flush();
        self::em()->clear();
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['', '&format=png'] as $format) {
            self::service(ScriptedRenderMaker::class)->html = null;
            $started = \microtime(true);
            $body = $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=a4' . $format);

            self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, 'pdf' . $format);
            self::assertSame(409, $this->statusCode(), 'pdf' . $format);
            self::assertSame('https://soirely.com/errors/seating_plan_too_dense', $body['type'] ?? null, 'pdf' . $format);
            self::assertSame('Some tables, rows and seats are too close together to label each one clearly, even across several pages.', $body['detail'] ?? null, 'pdf' . $format);
            self::assertNull(self::service(ScriptedRenderMaker::class)->html, 'nothing is sent to be made' . $format);
        }
        foreach (['table-lists', 'table-cards'] as $document) {
            $this->pdf($document, '?paper=a4');
        }
    }

    #[Test]
    public function tablesDrawnAlikeShareOneImageForTheRenderServiceAndEachIsReadByItsName(): void
    {
        $this->startPlan(6000, 4000);
        $this->tablesOnAGrid(180);

        $html = $this->print('floor-plan', '?paper=a4');

        $tables = Regex\every_match($html, '~<img class="outline" alt="([^"]*)" style="[^"]*" src="(data:image/svg\+xml,[^"]*)">~', Type\shape([1 => Type\string(), 2 => Type\string()], true)) ?? [];
        $grey = Regex\every_match($html, '~<span class="outline" style="[^"]*background-image: url\(\'(data:image/svg\+xml,[^\']*)\'\)~', Type\shape([1 => Type\string()], true)) ?? [];
        self::assertCount(726 + 726, $tables, 'every table on the overview and on its own part page, each as one image read by its name');
        self::assertCount(162, $grey, 'and its neighbours\' tables greyed past a part\'s edge, drawn from the same image');
        self::assertSame(2, Iter\count(Vec\unique([...Vec\map($tables, static fn (array $table): string => $table[2]), ...Vec\map($grey, static fn (array $table): string => $table[1])])), 'the tables alike are one image at the overview\'s scale and one at the parts\'');
        self::assertSame(162, \substr_count($html, '\'); background-size: 100% 100%; background-repeat: no-repeat;"></span>'), 'each grey table placed once, not as a repeating pattern, which Apple\'s PDF viewers draw as stray strokes');
        self::assertSame(['Table 1', 'Table 2'], Vec\map(Vec\slice($tables, 0, 2), static fn (array $table): string => $table[1]));
        self::assertSame(0, \substr_count($html, '<span class="chair '), 'no chair drawn as a box of its own');
        self::assertSame(4 * (726 + 726 + 162), \substr_count(self::readable($html), '<circle class="chair empty"'));
    }

    /** sc-158577: the half-size gap costs no grid, so the 1.9 m plan prints on 3 × 3 on A4 and 3 × 2 on US Letter as before the rule, in every language. */
    #[Test]
    public function tablesOneMetreNinetyApartKeepTheirGridOnA4AndLetterWithReferencesOnOneLineHalfTheirSizeApart(): void
    {
        $this->startPlan(6000, 4000);
        $this->tablesOnAGrid(190);

        foreach (['a4' => 10, 'letter' => 7] as $paper => $sheets) {
            foreach (['en', 'es', 'fr', 'pt'] as $language) {
                $html = $this->print('floor-plan', '?paper=' . $paper, $language);
                self::assertSame($sheets, \substr_count($html, '<section class="sheet"'), $paper . ' in ' . $language . ': the overview and its parts');
                $this->assertReferencesApart($html);
            }
        }
    }

    /** sc-158577: on qa2's plan, a close pair against Part A's cut has room for the half-size gap only once neighbours that were in no close pair move, and the plan keeps its 2 × 2 on A4 and US Letter in every language. */
    #[Test]
    public function tablesOnTheCutsKeepTheirTwoByTwoGridWhenNeighboursMakeRoomForTheHalfSizeGap(): void
    {
        $this->startPlan(6000, 4000);
        $this->tablesOnTheCuts();

        foreach (['a4', 'letter'] as $paper) {
            foreach (['en', 'es', 'fr', 'pt'] as $language) {
                $html = $this->print('floor-plan', '?paper=' . $paper, $language);
                self::assertSame(5, $this->assertPartsClear($html, 202), $paper . ' in ' . $language . ': the overview and Parts A to D');
                $this->assertReferencesApart($html);
            }
        }
    }

    #[Test]
    public function twoHundredFortyCentimetreTablesInSixtyByFortyMetresKeepTheirTwoByTwoGridWithTheHalfSizeGapOnA4AndLetterInEveryLanguage(): void
    {
        $this->startPlan(6000, 4000);
        $this->addFortyCentimetreTables(200);

        foreach (['a4', 'letter'] as $paper) {
            foreach (['en', 'es', 'fr', 'pt'] as $language) {
                $html = $this->print('floor-plan', '?paper=' . $paper, $language);
                self::assertSame(5, $this->assertPartsClear($html, 200), $paper . ' in ' . $language . ': the overview and Parts A to D');
                $this->assertReferencesApart($html);
            }
        }
    }

    #[Test]
    public function aPillarInTheMiddlePartOfNineIsNamedBelowItsPlanAsTheDesignDrawsIt(): void
    {
        $this->startPlan(6000, 4000);
        $this->tablesOnAGrid(180);
        $this->feature(RoomFeatureKind::Pillar, null, FeatureShape::Rectangle, 60, 60, 3090, 2180);

        foreach (['en' => 'Pillar', 'es' => 'Columna', 'fr' => 'Pilier', 'pt' => 'Pilar'] as $language => $pillar) {
            $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=a4', language: $language);
            self::assertSame(200, $this->statusCode(), $language . ': the Pillar\'s name finds a place below Part E\'s plan, though es, fr and pt wrap the legend to more lines');
            $html = self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html');
            $sections = Vec\map(Regex\every_match($html, '~<section class="sheet"[^>]*>(.*?)</section>~s', Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => $one[1]);
            self::assertSame([[], [], [], [], [], [$pillar], [], [], [], []], Vec\map($sections, $this->partNames(...)), $language . ': the overview and Parts A to I, only Part E naming the Pillar');
        }
    }

    #[Test]
    public function tenNamedExitsOnOneWallBesideFortyTablesPrintInPartsOnA4WithEveryExitsNameOnTheOverviewAndAreRefusedOnLetterWhereNoPartPageCanNameThemWithinTenSeconds(): void
    {
        $this->startPlan(3000, 2000);
        foreach (Vec\range(0, 9) as $i) {
            $this->feature(RoomFeatureKind::Exit, 'Fire exit to the garden terrace ' . ($i + 1), FeatureShape::Rectangle, 200, 30, 15, 300 + 160 * $i, 90);
        }
        for ($i = 0; $i < 40; ++$i) {
            $this->addTable();
        }
        $english = null;
        foreach (['en', 'es', 'fr', 'pt'] as $language) {
            $printed = $this->partsIn($language);
            $html = self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html');
            self::assertSame(7, $this->assertPartsClear($html, 40), $language . ': the overview and Parts A to F');
            $this->assertReferencesApart($html);
            $this->assertMatchNamesClear($html, $language);
            $printed['made'] = '';
            $english ??= $printed;
            self::assertSame($english, $printed, $language . ': the same grid, the same items on each part and the same scale as in English');
        }
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['', '&format=png'] as $format) {
            $started = \microtime(true);
            $body = $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=letter' . $format);

            self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, 'letter' . $format);
            self::assertSame(409, $this->statusCode(), 'letter' . $format . ': sc-145401, the tables against the wall leave no part page room for the Exits\' three-line names');
            self::assertSame('https://soirely.com/errors/seating_plan_too_dense', $body['type'] ?? null, 'letter' . $format);
        }
        foreach (['a4'] as $paper) {
            foreach (['', '&format=png'] as $format) {
                $started = \microtime(true);
                $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=' . $paper . $format);

                self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, $paper . $format);
                self::assertSame(200, $this->statusCode(), $paper . $format);
                self::assertSame('' === $format ? 'application/pdf' : 'application/zip', $this->client->getResponse()->headers->get('Content-Type'), $paper . $format);
                $html = self::service(ScriptedRenderMaker::class)->html ?? '';
                if ('' === $format) {
                    self::assertSame(\substr_count($html, '<span class="key held"'), \substr_count((string) $this->client->getResponse()->getContent(), '/PatternType 1'), 'the legend\'s held mark is the only pattern: Apple\'s PDF viewers draw a grey chair in one as stray strokes');
                }
                self::assertStringContainsString('<section class="sheet"', $html, $paper . $format);
                self::assertSame(10, \substr_count($html, '<div class="chip exit"'), $paper . $format . ': every exit named once, on the overview');
                $this->assertPartsClear($html, 40);
                $this->assertMatchNamesClear($html, 'en');
                $parts = Vec\drop(Vec\map(Regex\every_match($html, '~<section class="sheet"[^>]*>(.*?)</section>~s', Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => $one[1]), 1);
                self::assertGreaterThan(1, Iter\count($parts), $paper . $format);
                $named = [];
                foreach ($parts as $part) {
                    [$letter, $cell] = $this->partCell($part, 3000);
                    $this->assertKeptToItsPart($part, $cell, 3000, 2000, $paper . $format . ' Part ' . $letter);
                    $drawn = $this->partNames($part);
                    foreach (Vec\range(1, 10) as $n) {
                        $exit = Box::of(FeatureGeometry::box(FeatureShape::Rectangle, 200, 30, 90, 15, 300 + 160 * ($n - 1)));
                        if (Math\minva($exit->x1, $cell->x1) - Math\maxva($exit->x0, $cell->x0) > 0.5 && Math\minva($exit->y1, $cell->y1) - Math\maxva($exit->y0, $cell->y0) > 0.5) {
                            self::assertContains('terrace ' . $n, $drawn, $paper . $format . ': sc-145401, exit ' . $n . ' named on Part ' . $letter . ', which it lies in');
                            $named[$n] = true;
                        }
                    }
                }
                self::assertCount(10, $named, $paper . $format . ': every exit lies in some part');
            }
        }
        foreach (['table-lists', 'table-cards'] as $document) {
            $this->pdf($document, '?paper=a4');
        }
    }

    #[Test]
    public function tablesNamedOneToOneHundredAndTwentyCarryOnlyTheirOwnNamesOnTheSheet(): void
    {
        $this->crowdedHall();
        foreach (self::em()->getRepository(SeatingTable::class)->findAll() as $table) {
            $number = Str\after($table->getName(), 'Table ') ?? self::fail('not added with Add table: ' . $table->getName());
            $table->rename($number, NameNormaliser::key($number));
        }
        self::em()->flush();
        self::em()->clear();
        self::service(ScriptedRenderMaker::class)->real();

        $this->pdf('floor-plan', '?paper=a4');
        $refs = $this->assertReferencesClear(self::service(ScriptedRenderMaker::class)->html ?? '');

        foreach (Vec\range(1, 120) as $n) {
            self::assertSame((string) $n, $refs[(string) $n] ?? null, 'Table ' . $n . ' renamed ' . $n);
        }
    }

    #[Test]
    public function aPlanWhoseNamesFitPrintsNoReferenceAndNoKey(): void
    {
        $this->startPlan();
        $this->addTable();

        $html = $this->print('floor-plan', '?paper=a4');

        self::assertStringContainsString('<div class="label"', $html);
        self::assertStringNotContainsString('class="ref', $html);
        self::assertStringNotContainsString('item-key', $html);
    }

    #[Test]
    public function aPortraitRoomAsAnImageOnLetterIsTwentyFiveFiftyBy3300(): void
    {
        $this->startPlan(1200, 1800);
        $this->addTable();
        self::service(ScriptedRenderMaker::class)->real();

        $this->as($this->owner, 'POST', $this->path('floor-plan') . '?format=png&paper=letter');

        self::assertSame(200, $this->statusCode());
        $size = \getimagesizefromstring((string) $this->client->getResponse()->getContent());
        self::assertIsArray($size);
        self::assertEqualsWithDelta(2550, $size[0], 1);
        self::assertEqualsWithDelta(3300, $size[1], 1);
    }

    #[Test]
    public function theFloorPlanPdfIsPassedByVeraPdfAndHoldsNoGuestsDetails(): void
    {
        $this->startPlan();
        $table = $this->addTable();
        $this->seat($this->guest('Ada Obi', 'secret@private.example'), $table, 1);
        self::service(ScriptedRenderMaker::class)->real();

        $pdf = $this->pdf('floor-plan');
        $text = $this->pdftotext($pdf);
        $file = Filesystem\create_temporary_file(null, 'seating') . '.pdf';
        File\write($file, $pdf);

        try {
            $report = Shell\execute('verapdf', ['--flavour', 'ua1', '--format', 'xml', $file]);
        } catch (Shell\Exception\FailedExecutionException $failed) {
            $report = $failed->getOutput();
        } finally {
            Filesystem\delete_file($file);
        }

        self::assertStringContainsString('isCompliant="true"', $report);
        self::assertStringNotContainsString('Ada Obi', $text);
        self::assertStringNotContainsString('secret@private.example', $text);
        self::assertStringContainsString('1/10', $text);
    }

    #[Test]
    public function theFloorPlanAsAnImageIsA300DpiPngOfTheSamePage(): void
    {
        $this->startPlan();
        $this->addTable();
        self::service(ScriptedRenderMaker::class)->real();

        $this->as($this->owner, 'POST', $this->path('floor-plan') . '?format=png');

        self::assertSame(200, $this->statusCode());
        self::assertSame('image/png', $this->client->getResponse()->headers->get('Content-Type'));
        self::assertStringContainsString(\rawurlencode('Owambe – Floor plan.png'), (string) $this->client->getResponse()->headers->get('Content-Disposition'));
        $size = \getimagesizefromstring((string) $this->client->getResponse()->getContent());
        self::assertIsArray($size);
        self::assertSame(3508, $size[0], 'A4 landscape at 300 dpi, wide');
        self::assertEqualsWithDelta(2480, $size[1], 1, 'A4 landscape at 300 dpi, high, to the pixel the PDF page rounds to');
    }

    #[Test]
    public function onlyTheFloorPlanIsAnImage(): void
    {
        $this->startPlan();
        $this->addTable();

        $this->as($this->owner, 'POST', $this->path('table-lists') . '?format=png');

        self::assertSame(422, $this->statusCode());
    }

    #[Test]
    public function aViewerMayPrintTheFloorPlanAndOneWithoutSeatingReadMayNot(): void
    {
        $this->startPlan();
        $this->addTable();
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);
        $floor = $this->member('floor@ire.events', EventRole::CanWorkFloor);

        $this->as($viewer, 'POST', $this->path('floor-plan'));
        self::assertSame(200, $this->statusCode());
        $this->as($floor, 'POST', $this->path('floor-plan'));
        self::assertSame(403, $this->statusCode());
    }

    #[Test]
    public function theFloorPlansHeadNamesTheEventItsDateAndVenueWithAsOfAtTheRightAndARowIsNamedAsARow(): void
    {
        $this->startPlan();
        $this->addPlace('rows', 'rowId', 5);
        self::service(Connection::class)->executeStatement("UPDATE events SET venue_name = 'The Landmark', venue_city = 'London' WHERE id = :id", ['id' => $this->eventId]);
        self::em()->clear();

        $html = $this->print('floor-plan');

        self::assertStringContainsString('<h1>Floor plan</h1><p>Owambe · Wednesday, 12 Jun 2030 · The Landmark, London</p></div><p class="as-of">As of Wednesday 11 November, 16:05</p></header>', $html);
        self::assertStringContainsString('<b>Row A 0/5</b>', $html);
    }

    #[Test]
    public function aFloorPlanForAnEventWithNoVenueLeavesTheVenueOut(): void
    {
        $this->startPlan();
        $this->addTable();

        self::assertStringContainsString('<p>Owambe · Wednesday, 12 Jun 2030</p>', $this->print('floor-plan'));
    }

    #[Test]
    public function theFloorPlanIsSetInInstrumentSansWithNotoForWhatItLacks(): void
    {
        $this->startPlan();
        $this->rename($this->addTable(), 'Table 李娜');
        self::service(ScriptedRenderMaker::class)->real();

        $floor = $this->pdf('floor-plan');

        self::assertStringContainsString('Instrument-Sans', $this->fonts($floor));
        self::assertStringContainsString('Noto-Sans-CJK', $this->fonts($floor));
        self::assertStringContainsString('Table 李娜', $this->pdftotext($floor));
    }

    #[Test]
    public function tableListsAndTableCardsInEnglishLettersAreSetInInstrumentSansAloneEmptyOrNot(): void
    {
        $this->startPlan();
        $this->addPlace('rows', 'rowId', 5);
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['table-lists' => 'Nobody is seated yet.', 'table-cards' => 'This plan has no tables.'] as $document => $words) {
            $pdf = $this->pdf($document);
            self::assertStringContainsString($words, $this->pdftotext($pdf));
            self::assertStringContainsString('Instrument-Sans', $this->fonts($pdf), $document . ', empty');
            self::assertStringNotContainsString('Noto', $this->fonts($pdf), $document . ', empty');
        }

        $this->rename($this->addTable(), 'Top table');
        $this->seat($this->guest('Ada Obi'), $this->firstTable(), 1);

        foreach (['table-lists', 'table-cards'] as $document) {
            foreach (['a4', 'letter'] as $paper) {
                $pdf = $this->pdf($document, '?paper=' . $paper);
                self::assertStringContainsString('Instrument-Sans', $this->fonts($pdf), $document . ' on ' . $paper);
                self::assertStringNotContainsString('Noto', $this->fonts($pdf), $document . ' on ' . $paper);
                self::assertStringNotContainsString('Oblique', $this->fonts($pdf), $document . ' on ' . $paper . ': an empty chair is slanted, not set in an italic the face lacks');
            }
        }
    }

    #[Test]
    public function aYorubaTableNameIsSetLetterAndMarksInOneFaceOnTheFloorPlanAndItsCard(): void
    {
        $this->startPlan();
        $this->rename($this->addTable(), 'Ọ̀rẹ́ àti ẹbí, Àdùnní');

        self::assertStringContainsString('<b><span class="noto">Ọ̀</span>r<span class="noto">ẹ́</span> àti <span class="noto">ẹ</span>bí, Àdùnní 0/10</b>', $this->print('floor-plan'));
        self::assertSame(2, \substr_count($this->print('table-cards'), '<h1 class="long"><span class="noto">Ọ̀</span>r<span class="noto">ẹ́</span> àti <span class="noto">ẹ</span>bí, Àdùnní</h1>'), 'both halves');

        self::service(ScriptedRenderMaker::class)->real();
        $floor = $this->pdf('floor-plan');

        self::assertStringContainsString('Instrument-Sans', $this->fonts($floor));
        self::assertMatchesRegularExpression('/Noto-?Sans(?!-CJK)/', $this->fonts($floor));
        self::assertStringContainsString('Àdùnní', $this->pdftotext($floor));

        $cards = $this->pdf('table-cards');

        self::assertStringContainsString('Instrument-Sans', $this->fonts($cards));
        self::assertMatchesRegularExpression('/Noto-?Sans(?!-CJK)/', $this->fonts($cards));
        self::assertStringContainsString('Àdùnní', $this->pdftotext($cards));
    }

    #[Test]
    public function aLongEventAndVenueNameStillFitTheFloorPlanOnOnePage(): void
    {
        $this->startPlan();
        $this->addTable();
        $section = $this->as($this->owner, 'POST', $this->plan() . '/sections', ['name' => 'Garden side']);
        self::assertSame(201, $this->statusCode(), Json\encode($section));
        self::service(Connection::class)->executeStatement('UPDATE events SET name = :name, venue_name = :venue, venue_city = :city WHERE id = :id', ['name' => Str\repeat('Adeyemi and Okonkwo wedding ', 4), 'venue' => Str\repeat('The Landmark Gardens ', 5), 'city' => 'London', 'id' => $this->eventId]);
        self::em()->clear();
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['?paper=a4', '?paper=letter'] as $paper) {
            self::assertSame(1, $this->pageCount($this->pdf('floor-plan', $paper)), $paper);
        }
    }

    #[Test]
    public function aPdfThatCannotBeMadeIs503AndSaysNothingChanged(): void
    {
        $this->startPlan();
        $this->addTable();
        self::service(ScriptedRenderMaker::class)->takeDown();

        $this->as($this->owner, 'POST', $this->path('table-lists'));

        self::assertSame(503, $this->statusCode());
    }

    #[Test]
    public function eachOfTheSixKindsOfFeatureIsDrawnUnderTheFurnitureAndNamedOrCalledByItsKind(): void
    {
        $this->startPlan();
        $this->addTable(8);
        $this->roomFeatures();

        $html = $this->print('floor-plan');

        self::assertStringContainsString('<div class="room marked"', $html);
        self::assertSame(6, \substr_count($html, '<div class="chip'));
        foreach (['Stage', 'Dance floor', 'Champagne bar', 'Pillar', 'Cake table'] as $name) {
            self::assertMatchesRegularExpression('~<div class="chip" [^>]*>' . $name . '</div>~', $html, $name);
        }
        self::assertMatchesRegularExpression('~<div class="chip exit" [^>]*><img alt="Exit" src="data:image/svg\+xml,[^"]+">Exit</div>~', $html);
        self::assertLessThan(Str\search($html, 'class="item table') ?? 0, Str\search($html, '<span class="marks"') ?? \PHP_INT_MAX, 'the features under the furniture');
        self::assertGreaterThan(Str\search($html, 'class="item table') ?? \PHP_INT_MAX, Str\search($html, '<div class="chip') ?? 0, 'their names after the tables, so they are read after them');
        self::assertStringContainsString(\rawurlencode('stroke-dasharray="5 3"'), $html, 'an Area is edged in dashes');
        self::assertStringContainsString(\rawurlencode('stroke-width="0.6"'), $html, 'hatched');
        self::assertStringContainsString(\rawurlencode('fill="#000" stroke="#000" stroke-width="1.2"'), $html, 'an Exit is solid ink');
        self::assertStringContainsString('.label b, .label > span { background: #fff; }', $html, 'a table\'s name over hatching is set on white');
        self::assertStringContainsString('.marked .label b, .marked .label > span { padding: 0 3pt; }', $html, 'with a white edge either side');
        $this->assertNoNameUnderAChipOrALine($html);
    }

    #[Test]
    public function theFeaturesNamesAreInThePdfsTextOnceAndThePdfPassesVeraPdfAndTheImageIsMade(): void
    {
        $this->startPlan();
        $table = $this->addTable(8);
        $this->patch($table, ['wheelchairSpaces' => [3]]);
        $this->roomFeatures();
        self::service(ScriptedRenderMaker::class)->real();

        $pdf = $this->pdf('floor-plan');
        $text = $this->pdftotext($pdf);

        foreach (['Stage', 'Dance floor', 'Champagne bar', 'Pillar', 'Cake table', 'Wheelchair space'] as $name) {
            self::assertSame(1, \substr_count($text, $name), $name . ' once in ' . $text);
        }
        self::assertSame(1, \substr_count($text, 'Exit'), 'the Exit\'s word, once; its sign is a figure');
        self::assertStringContainsString('isCompliant="true"', $this->veraPdf($pdf));

        $this->as($this->owner, 'POST', $this->path('floor-plan') . '?format=png');
        self::assertSame(200, $this->statusCode());
        self::assertSame('image/png', $this->client->getResponse()->headers->get('Content-Type'));
        $sent = self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html');
        self::assertSame(6, \substr_count($sent, '<div class="chip'), 'the image is drawn with the features\' names');
        self::assertStringContainsString('Wheelchair space</li>', $sent, 'and the wheelchair space in its legend');
    }

    #[Test]
    public function aTurnedOvalIsDrawnAtItsTurnAndALongNameWrapsWhole(): void
    {
        $this->startPlan();
        $this->addTable(8);
        $this->feature(RoomFeatureKind::Area, 'Zona de fotografía con los novios', FeatureShape::Oval, 460, 300, 1600, 500, 45);
        self::service(ScriptedRenderMaker::class)->real();

        $html = $this->print('floor-plan');
        $text = $this->pdftotext($this->pdf('floor-plan'));

        self::assertMatchesRegularExpression('~' . \preg_quote(\rawurlencode('<ellipse '), '~') . '[^"]*' . \preg_quote(\rawurlencode('transform="rotate(45 '), '~') . '~', $html);
        self::assertMatchesRegularExpression('~<div class="chip" [^>]*>[^<]+<br>[^<]+</div>~', $html, 'wrapped at a space');
        self::assertStringContainsString('fotografía', $text);
        self::assertStringContainsString('novios', $text);
    }

    #[Test]
    public function aWheelchairSpaceShowsItsSymbolEmptyOrTakenAndTheLegendNamesIt(): void
    {
        $this->startPlan();
        $table = $this->addTable(8);
        $this->patch($table, ['wheelchairSpaces' => [2, 5]]);
        $this->seat($this->guest('Ada Obi'), $table, 5);

        $html = $this->print('floor-plan');

        self::assertSame(1, \substr_count($html, '<span class="space" '), 'seat 2, free');
        self::assertSame(1, \substr_count($html, '<span class="space taken" '), 'seat 5, taken');
        self::assertSame(2, \substr_count($html, '<img alt="Wheelchair space"'));
        self::assertSame(6, \substr_count(self::readable($html), 'class="chair '), 'the other six chairs');
        self::assertStringContainsString('Wheelchair space</li>', $html);
        self::assertLessThan(Str\search($html, 'Wheelchair space</li>') ?? 0, Str\search($html, 'Unusable</li>') ?? \PHP_INT_MAX, 'after Unusable');
        self::assertStringContainsString('.key.space { position: static;', $html, 'the legend\'s symbol sits beside its words, not over them');
    }

    #[Test]
    #[TestWith(['the sample room', 2400, 1800, 7.0])]
    #[TestWith(['a long room drawn smaller', 9000, 600, 3.0])]
    public function anEmptyWheelchairSpacesEdgeAndItsLegendKeyAreAWholeNumberOfEqualDashesAndATakenOneIsSolidInk(string $room, int $width, int $length, float $atLeastPt): void
    {
        $this->startPlan($width, $length);
        $table = $this->addTable(8);
        $this->patch($table, ['wheelchairSpaces' => [2, 5]]);
        $this->seat($this->guest('Ada Obi'), $table, 5);

        $html = $this->print('floor-plan');

        $empty = Regex\first_match($html, '~<span class="space" style="left: [-0-9.]+mm; top: [-0-9.]+mm; width: ([0-9.]+)mm; height: [0-9.]+mm; background-image: url\(\'data:image/svg\+xml,([^\']+)\'\);">~', Type\shape([1 => Type\string(), 2 => Type\string()], true)) ?? self::fail($room . ': no empty space drawn with its edge');
        $side = $this->assertEvenDashes(\rawurldecode($empty[2]), Type\float()->coerce($empty[1]), $room);
        self::assertMatchesRegularExpression('~<span class="space taken" style="left: [-0-9.]+mm; top: [-0-9.]+mm; width: [0-9.]+mm; height: [0-9.]+mm;"><img~', $html, $room . ': a taken space has no dashes');
        self::assertStringContainsString('.space.taken { background: #000; border-color: #000; }', $html, $room . ': solid ink, the symbol knocked out white');
        self::assertMatchesRegularExpression('~\\.space \\{ position: absolute;[^}]* border-radius: 17\\.5%;~', $html, $room . ': a space, taken or empty, rounded at 17.5% of its side');
        self::assertMatchesRegularExpression('~\\.key\\.space \\{[^}]* border-radius: 17\\.5%;~', $html, $room . ': the legend key rounded the same');
        self::assertMatchesRegularExpression('~\\.space \\{ position: absolute;[^}]* background-size: 100% 100%; background-repeat: no-repeat;~', $html, $room . ': the edge is drawn once, with no sliver of it repeated past a box that is not a whole number of pixels');
        self::assertMatchesRegularExpression('~\\.marks \\{[^}]* background-size: 100% 100%; background-repeat: no-repeat;~', $html, $room . ': and so are the features\' hatching and outlines');

        $key = Regex\first_match($html, '~<span class="key space" style="background-image: url\(\'data:image/svg\+xml,([^\']+)\'\), url\(\'data:image/svg\+xml,([^\']+)\'\);">~', Type\shape([1 => Type\string(), 2 => Type\string()], true)) ?? self::fail($room . ': no legend key drawn with its edge');
        $this->assertEvenDashes(\rawurldecode($key[1]), 3.2, $room . ', the legend key');
        self::assertStringContainsString('<circle', \rawurldecode($key[2]), $room . ': the key keeps its symbol');
        self::assertGreaterThan($atLeastPt, $side, $room);
    }

    #[Test]
    public function aRoomWithNoFeaturesAndNoWheelchairSpacesPrintsExactlyAsSc5032s(): void
    {
        $this->startPlan();
        $this->addTable(8);
        $before = $this->print('floor-plan');

        $feature = $this->feature(RoomFeatureKind::Stage, null, FeatureShape::Rectangle, 600, 300, 1200, 200);
        self::assertNotSame($before, $this->print('floor-plan'));
        self::em()->remove(self::em()->find(SeatingFeature::class, $feature) ?? self::fail('no feature'));
        self::em()->flush();

        $after = $this->print('floor-plan');
        self::assertSame($before, $after);
        foreach (['marked', 'class="chip', 'class="marks"', 'class="space', 'margin-left', 'Wheelchair space'] as $mark) {
            self::assertStringNotContainsString($mark, $after);
        }
    }

    #[Test]
    public function aNameWithNoRoomInALongRoomsMarginDrawsThePlanSmallerAndCentredWithItsLineToTheFeature(): void
    {
        $this->startPlan(4400, 1000);
        $this->longGallery();
        $this->feature(RoomFeatureKind::Exit, null, FeatureShape::Rectangle, 200, 30, 4100, 985);

        $html = $this->print('floor-plan');

        $across = 297 - 2 * 36 * 25.4 / 72;
        $room = Regex\first_match($html, '~<div class="room marked" style="left: ([-0-9.]+)mm; top: [-0-9.]+mm; width: ([0-9.]+)mm;~', Type\shape([1 => Type\string(), 2 => Type\string()], true)) ?? self::fail('no room');
        [$shift, $width] = [Type\float()->coerce($room[1]) + self::WALL_MM, Type\float()->coerce($room[2])];
        self::assertLessThan($across, $width, 'smaller than sc-5032\'s, which fills A4\'s width');
        self::assertEqualsWithDelta(($across - $width) / 2, $shift, 0.02, 'centred');
        self::assertStringContainsString(\rawurlencode('<polyline '), $html, 'a line to the feature');
        self::assertStringContainsString(\rawurlencode('r="1.6"'), $html, 'ending in a dot');
        $chip = Regex\first_match($html, '~<div class="chip exit" style="left: ([-0-9.]+)mm; top: [-0-9.]+mm; width: ([0-9.]+)mm;~', Type\shape([1 => Type\string(), 2 => Type\string()], true)) ?? self::fail('no chip');
        [$left, $wide] = [Type\float()->coerce($chip[1]), Type\float()->coerce($chip[2])];
        self::assertGreaterThan($width, $left, 'beside the right wall');
        self::assertLessThanOrEqual(297 - 25.4 / 72 * 12, 36 * 25.4 / 72 + $shift + $left + $wide, '12 pt from the paper\'s edge');
        self::service(ScriptedRenderMaker::class)->real();
        $this->assertNamesPrintWhereTheMarkupPutsThem($html, $this->pdf('floor-plan'));
    }

    #[Test]
    public function aPillarUnderTablesWhoseNamesCannotFitIsNamedClearOfTheirReferences(): void
    {
        $this->startPlan();
        $tables = Vec\map(Vec\range(-2, 2), fn (int $row): string => $this->addTable(8));
        foreach ($tables as $i => $id) {
            $this->rename($id, 'T' . $i . ' ' . Str\repeat('W', 27));
        }
        foreach ($tables as $i => $id) {
            (self::em()->find(SeatingTable::class, $id) ?? self::fail('no table'))->moveTo(1200, 300 + 300 * $i);
        }
        self::em()->flush();
        $table = self::em()->find(SeatingTable::class, $tables[2]) ?? self::fail('no table');

        $this->feature(RoomFeatureKind::Pillar, null, FeatureShape::Oval, 6, 6, 1200, 900 + Math\div($table->getLengthCm(), 2) + 44 + 12);
        $mm = static fn (string $v): float => Type\float()->coerce($v);

        foreach (['a4' => 297.0, 'letter' => 279.4] as $paper => $paperMm) {
            $html = $this->print('floor-plan', '?paper=' . $paper);

            self::assertCount(5, $this->assertReferencesClear($html), $paper);
            $this->assertRoomOnThePaper($html, $paperMm, $paper);
            $chip = Regex\first_match($html, '~<div class="chip" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;">Pillar</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? self::fail('no chip');
            $chipBox = new Box($mm($chip[1]), $mm($chip[2]), $mm($chip[1]) + $mm($chip[3]), $mm($chip[2]) + $mm($chip[4]));
            foreach (Regex\every_match($html, '~<span class="ref(?: off)?" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? [] as $ref) {
                self::assertFalse($chipBox->crosses(new Box($mm($ref[1]), $mm($ref[2]), $mm($ref[1]) + $mm($ref[3]), $mm($ref[2]) + $mm($ref[4]))), $paper . ': the pillar\'s name covers a reference');
            }
        }
        self::service(ScriptedRenderMaker::class)->real();
        $this->assertPdfUa($this->pdf('floor-plan'), 'a4');
    }

    #[Test]
    public function aPillarUnderATablesReferenceOnAKeyedSheetKeepsTheRoomOnTheLetterPaper(): void
    {
        $this->startPlan();
        $tables = Vec\map(Vec\range(-2, 2), fn (int $row): string => $this->addTable(8));
        foreach ($tables as $i => $id) {
            $this->rename($id, 'T' . $i . ' ' . Str\repeat('W', 27));
            (self::em()->find(SeatingTable::class, $id) ?? self::fail('no table'))->moveTo(1200, 300 + 300 * $i);
        }
        self::em()->flush();
        $this->feature(RoomFeatureKind::Pillar, null, FeatureShape::Oval, 6, 6, 1200, 900);

        foreach (['a4' => 297.0, 'letter' => 279.4] as $paper => $paperMm) {
            $html = $this->print('floor-plan', '?paper=' . $paper);

            self::assertCount(5, $this->assertReferencesClear($html), $paper);
            $this->assertRoomOnThePaper($html, $paperMm, $paper);
            $this->assertEveryLineReachesItsDot($html);
        }
    }

    #[Test]
    public function aPillarWhoseMiddleIsFourPointsAboveATablesWordsIsNamedBesideItAndNotInTheMargin(): void
    {
        $this->startPlan();
        $id = $this->addTable(8);
        $this->rename($id, 'T1');
        (self::em()->find(SeatingTable::class, $id) ?? self::fail('no table'))->moveTo(1200, 900);
        self::em()->flush();
        $room = '~<div class="room(?: marked)?" style="left: [-0-9.]+mm; top: [-0-9.]+mm; width: ([0-9.]+)mm;~';
        $html = $this->print('floor-plan');
        $width = Regex\first_match($html, $room, Type\shape([1 => Type\string()], true))[1] ?? self::fail('no room');
        $words = Type\float()->coerce(Regex\first_match($html, '~<div class="label" style="left: [-0-9.]+mm; top: ([-0-9.]+)mm;~', Type\shape([1 => Type\string()], true))[1] ?? null);
        $mmPerCm = Type\float()->coerce($width) / 2400;
        $middle = $words - 4.4 * 25.4 / 72;
        $pillar = new Box(1197 * $mmPerCm, $middle - 3 * $mmPerCm, 1203 * $mmPerCm, $middle + 3 * $mmPerCm);

        $this->feature(RoomFeatureKind::Pillar, null, FeatureShape::Oval, 6, 6, 1200, (int) Math\round($middle / $mmPerCm));
        $html = $this->print('floor-plan');

        $chip = Regex\first_match($html, '~<div class="chip" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;">Pillar</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? self::fail('no chip');
        [$left, $top] = [Type\float()->coerce($chip[1]), Type\float()->coerce($chip[2])];
        $chipBox = new Box($left, $top, $left + Type\float()->coerce($chip[3]), $top + Type\float()->coerce($chip[4]));
        self::assertStringNotContainsString(\rawurlencode('<polyline '), $html, 'no line to the margin');
        self::assertTrue($chipBox->x0 >= 0 && $chipBox->x1 <= Type\float()->coerce($width), 'its chip inside the room');
        self::assertLessThanOrEqual(45 * 25.4 / 72, $chipBox->gapTo($pillar), 'its chip within the furthest ring beside the pillar');
        self::assertSame($width, Regex\first_match($html, $room, Type\shape([1 => Type\string()], true))[1] ?? null, 'the plan keeps its size');
        $this->assertNoNameUnderAChipOrALine($html);
    }

    #[Test]
    public function aPillarsNameThatWouldCoverAWheelchairSpaceTakesTheNextSpotBesideItEmptyOrTakenOnA4AndLetter(): void
    {
        [$near, $far] = $this->ringOfTablesRoundAPillar();
        $today = [];
        foreach (['a4', 'letter'] as $paper) {
            $html = $this->print('floor-plan', '?paper=' . $paper);
            $today[$paper] = $this->pillarChip($html);
            self::assertTrue($today[$paper]->crosses($this->chairOf($html, 'T4', 2)), $paper . ': with no space there, the name sits over chair 2');
        }

        $this->patch($far, ['wheelchairSpaces' => [1]]);
        foreach (['a4', 'letter'] as $paper) {
            self::assertEquals($today[$paper], $this->pillarChip($this->print('floor-plan', '?paper=' . $paper)), $paper . ': a space no name touches moves nothing');
        }

        $this->patch($near, ['wheelchairSpaces' => [2]]);
        foreach ([false, true] as $taken) {
            if ($taken) {
                $this->seat($this->guest('Ada Obi'), $near, 2);
            }
            foreach (['a4', 'letter'] as $paper) {
                $html = $this->print('floor-plan', '?paper=' . $paper);
                $chip = $this->pillarChip($html);
                $space = $this->spaceOf($html, 'T4', $taken);

                self::assertFalse($chip->crosses($space), $paper . ($taken ? ', taken' : ', empty') . ': the name covers the wheelchair space');
                self::assertStringNotContainsString(\rawurlencode('<polyline '), $html, $paper . ': the name stays beside the pillar');
                self::assertLessThanOrEqual(45 * 25.4 / 72, $chip->gapTo(Box::around(960 * $this->mmPerCm($html), 700 * $this->mmPerCm($html), 30 * $this->mmPerCm($html), 30 * $this->mmPerCm($html))), $paper . ': within 44 pt of the pillar');
                $this->assertNoNameUnderAChipOrALine($html);
            }
        }
    }

    #[Test]
    public function onAKeyedSheetAPillarsNameStaysOffTheWheelchairSpaceBesideIt(): void
    {
        [$near] = $this->ringOfTablesRoundAPillar(' ' . Str\repeat('W', 27));
        $this->patch($near, ['wheelchairSpaces' => [2]]);

        foreach ([false, true] as $taken) {
            if ($taken) {
                $this->seat($this->guest('Ada Obi'), $near, 2);
            }
            foreach (['a4', 'letter'] as $paper) {
                $html = $this->print('floor-plan', '?paper=' . $paper);
                $state = $paper . ($taken ? ', taken' : ', empty');

                self::assertStringContainsString('class="ref', $html, $state . ': keyed');
                self::assertFalse($this->pillarChip($html)->crosses($this->spaceOf($html, null, $taken)), $state . ': the name covers the wheelchair space');
            }
        }
    }

    #[Test]
    public function whoSitsWhereListsEveryoneInAChairInTheGuestListsOrderWithWhereTheySit(): void
    {
        $this->startPlan();
        $garden = $this->section('Garden side');
        $head = $this->addTable();
        $this->rename($head, 'Head table');
        $this->patch($head, ['sectionId' => $garden]);
        $four = $this->addTable();
        $this->rename($four, 'Table 4');
        $row = $this->addPlaceId('rows', 'rowId', 6);
        $seat = $this->addPlaceId('seats', 'seatId');
        $this->patchKind('seats', $seat, ['name' => 'Piano stool', 'sectionId' => $garden]);
        $this->sit($this->replied($this->guest('Zainab Musa'), 'coming'), $head, 3);
        $this->sit($this->replied($this->guest('Chief Adaeze Nwosu'), 'coming'), $four, 1);
        $this->sit($this->replied($this->guest('Ámaka Eze'), 'coming'), $row, 4);
        $this->sit($this->replied($this->guest('Bisi Ola'), 'maybe'), $seat, 1);
        $this->sit($this->guest('Dele Ade'), $four, 2);
        $this->replied($this->guest('Femi Coker'), 'coming');

        $html = $this->print('who-sits-where');

        self::assertSame(200, $this->statusCode());
        self::assertSame([
            ['Ámaka Eze', 'Row A, seat 4', ''],
            ['Bisi Ola', 'Piano stool', 'Garden side'],
            ['Chief Adaeze Nwosu', 'Table 4', ''],
            ['Dele Ade', 'Table 4', ''],
            ['Zainab Musa', 'Head table', 'Garden side'],
        ], $this->whoLines($html), 'the full name as entered, title included; a table and a single seat by name, a row with its seat');
        self::assertStringContainsString('<th class="name" scope="col">Name</th><th scope="col">Where</th><th class="section" scope="col">Section</th>', $html);
        self::assertStringContainsString('<strong>3 of 4 seated</strong>', $html, 'coming and seated, of everyone coming: Bisi (Not sure yet) and Dele (no reply) are listed but not counted');
        self::assertStringContainsString('As of Wednesday 11 November, 16:05', $html);
        self::assertStringContainsString("filename*=utf-8''" . \rawurlencode('Owambe – Who sits where.pdf'), (string) $this->client->getResponse()->headers->get('Content-Disposition'));
    }

    #[Test]
    public function whoSitsWhereSortsInTheCollationOfTheReadersLanguage(): void
    {
        $this->startPlan();
        $table = $this->addTable(12);
        foreach (['Nzinga Obi', 'Ñandú Çelik', 'Nanda Lee', 'Ezra Pound', 'Émile Zola', 'Йосип Петров', 'Γιώργος', 'علي', 'Ada Obi'] as $number => $name) {
            $this->sit($this->guest($name), $table, $number + 1);
        }

        $names = fn (string $language): array => Vec\map($this->whoLines($this->printIn($language)), static fn (array $line): string => $line[0]);

        self::assertSame(['Ada Obi', 'Émile Zola', 'Ezra Pound', 'Nanda Lee', 'Ñandú Çelik', 'Nzinga Obi', 'Γιώργος', 'Йосип Петров', 'علي'], $names('en'));
        self::assertSame(['Ada Obi', 'Émile Zola', 'Ezra Pound', 'Nanda Lee', 'Nzinga Obi', 'Ñandú Çelik', 'Γιώργος', 'Йосип Петров', 'علي'], $names('es'), 'ñ is a letter of its own after n in Spanish');
        self::assertSame($names('en'), $names('fr'));
        self::assertSame($names('en'), $names('pt'));
    }

    #[Test]
    public function anUnnamedCompanionFollowsTheirHostOrSitsWhereTheHostsNameWould(): void
    {
        $this->startPlan();
        $two = $this->addTable();
        $this->rename($two, 'Table 2');
        $ten = $this->addTable();
        $this->rename($ten, 'Table 10');
        $kwame = $this->party('Kwame Mensah', [null]);
        $this->sit($kwame['host'], $ten, 1);
        $this->sit($kwame['companions'][0], $two, 5);
        $amaka = $this->party('Amaka Eze', [null, null]);
        $this->sit($amaka['companions'][0], $ten, 4);
        $this->sit($amaka['companions'][1], $two, 6);
        $named = $this->party('Yemi Bello', ['Ada Obi']);
        $this->sit($named['host'], $two, 1);
        $this->sit($named['companions'][0], $two, 2);
        $first = $this->party('Ben Ola', [null]);
        $this->sit($first['host'], $two, 3);
        $this->sit($first['companions'][0], $two, 4);
        $second = $this->party('Ben Ola the second', [null]);
        self::service(Connection::class)->executeStatement("UPDATE guests SET full_name = 'Ben Ola' WHERE id = :id", ['id' => $second['host']]);
        self::em()->clear();
        $this->sit($second['host'], $ten, 2);
        $this->sit($second['companions'][0], $ten, 3);
        $this->sit($this->guest('Guest of Zed'), $ten, 5);

        self::assertSame([
            ['Ada Obi', 'Table 2', ''],
            ['Guest of Amaka Eze', 'Table 2', ''],
            ['Guest of Amaka Eze', 'Table 10', ''],
            ['Ben Ola', 'Table 2', ''],
            ['Guest of Ben Ola', 'Table 2', ''],
            ['Ben Ola', 'Table 10', ''],
            ['Guest of Ben Ola', 'Table 10', ''],
            ['Guest of Zed', 'Table 10', ''],
            ['Kwame Mensah', 'Table 10', ''],
            ['Guest of Kwame Mensah', 'Table 2', ''],
            ['Yemi Bello', 'Table 2', ''],
        ], $this->whoLines($this->print('who-sits-where')), 'tied to the host by the party, never by name; a named companion sorts under their own name');
    }

    #[Test]
    public function whoSitsWhereWithNobodySeatedIsOnePageThatSaysSo(): void
    {
        $this->startPlan();
        $this->addTable();
        self::service(ScriptedRenderMaker::class)->real();

        $pdf = $this->pdf('who-sits-where');

        self::assertSame(1, $this->pageCount($pdf));
        $text = $this->pdftotext($pdf);
        foreach (['Who sits where', 'Nobody is seated yet.', '0 of 0 seated', 'Owambe – Who sits where.pdf', 'Page 1 of 1'] as $words) {
            self::assertStringContainsString($words, $text);
        }
        $this->assertPdfUa($pdf, 'who sits where, nobody seated');
    }

    #[Test]
    public function everyPageOfWhoSitsWhereHasItsHeadAndFootAndALongNamePrintsWhole(): void
    {
        $this->startPlan();
        $long = Str\repeat('Adebayo Okonkwo ', 7) . 'Olusegun';
        self::assertSame(120, Str\length($long));
        $tables = Vec\map(Vec\range(1, 8), fn (int $_): string => $this->addTable(12));
        foreach (Vec\range(0, 89) as $n) {
            $this->sit($this->guest(0 === $n ? $long : 'Guest ' . Str\format('%02d', $n)), $tables[Math\div($n, 12)], $n % 12 + 1);
        }
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['a4', 'letter'] as $paper) {
            $pdf = $this->pdf('who-sits-where', '?paper=' . $paper);
            $pages = Vec\filter(Str\split($this->pdftotext($pdf), "\f"), static fn (string $page): bool => '' !== Str\trim($page));
            $count = Iter\count($pages);
            self::assertGreaterThan(2, $count, $paper);
            foreach ($pages as $index => $page) {
                foreach (['Who sits where', 'Wednesday, 12 Jun 2030', 'As of Wednesday 11 November, 16:05', '0 of 0 seated', 'Owambe – Who sits where.pdf', 'Page ' . ($index + 1) . ' of ' . $count, 'Name', 'Where'] as $words) {
                    self::assertStringContainsString($words, $page, $paper . ' page ' . ($index + 1));
                }
            }
            self::assertStringContainsString('Guest 89', $pages[$count - 1], $paper . ': the last name reaches the last page');
            $this->assertColumnHeadUnderTheHeadOnEveryPage($pdf, $paper);
            $this->assertOneHeadInTheTags($pdf, 'Who sits where', $paper);
            $flat = Regex\replace($this->pdftotextRaw($pdf), '~\s+~', ' ');
            self::assertStringContainsString($long, Str\replace($flat, ' Table 1 ', ' '), $paper . ': the long name whole, wrapped in its own column beside where its person sits');
            $this->assertPdfUa($pdf, 'who sits where on ' . $paper);
        }
    }

    #[Test]
    public function aHeadThatWrapsPushesTheColumnHeadDownOnEveryPageOfWhoSitsWhere(): void
    {
        $this->startPlan();
        self::service(Connection::class)->executeStatement('UPDATE events SET name = :name, venue_name = :venue, venue_city = :city WHERE id = :id', ['name' => 'Tolu and Adeolu Wedding Reception', 'venue' => 'Eko Hotel and Suites', 'city' => 'Lagos', 'id' => $this->eventId]);
        self::em()->clear();
        $tables = Vec\map(Vec\range(1, 8), fn (int $_): string => $this->addTable(12));
        foreach (Vec\range(0, 89) as $n) {
            $this->sit($this->guest('Guest ' . Str\format('%02d', $n)), $tables[Math\div($n, 12)], $n % 12 + 1);
        }
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['a4', 'letter'] as $paper) {
            $pdf = $this->pdf('who-sits-where', '?paper=' . $paper);
            $first = $this->pageWords($pdf)[0] ?? self::fail('no page');
            $at = static fn (string $text): float => (Iter\first(Vec\filter($first, static fn (array $word): bool => $text === $word['text'])) ?? self::fail('no ' . $text))['yMin'];
            self::assertGreaterThan($at('Wedding') + 10, $at('Lagos'), $paper . ': the event\'s line wraps under the title');
            $this->assertColumnHeadUnderTheHeadOnEveryPage($pdf, $paper);
            $this->assertOneHeadInTheTags($pdf, 'Who sits where', $paper);
            $this->assertPdfUa($pdf, 'who sits where with a head that wraps, on ' . $paper);
        }
    }

    #[Test]
    public function aWordTooLongForTheHeadKeepsTheColumnHeadWhereAnOrdinaryHeadPutsIt(): void
    {
        $this->startPlan();
        $this->sit($this->guest('Guest 01'), $this->addTable(12), 1);
        self::service(ScriptedRenderMaker::class)->real();
        $gap = function (): float {
            $first = $this->pageWords($this->pdf('who-sits-where'))[0] ?? self::fail('no page');
            $name = (Iter\first(Vec\filter($first, static fn (array $word): bool => 'Name' === $word['text'])) ?? self::fail('no Name'))['yMin'];

            return $name - Math\max(Vec\map(Vec\filter($first, static fn (array $word): bool => $word['yMin'] < $name), static fn (array $word): float => $word['yMax']));
        };
        $ordinary = $gap();
        self::service(Connection::class)->executeStatement('UPDATE events SET venue_name = :venue WHERE id = :id', ['venue' => Str\repeat('Eko', 60), 'id' => $this->eventId]);
        self::em()->clear();

        self::assertEqualsWithDelta($ordinary, $gap(), 0.5, 'the unseen copy of the head lays the long word out as the drawn head does, so the column head sits as far under the drawn head as it does under an ordinary one');
    }

    #[Test]
    public function aOneWordNameAndVenueOfAHundredAndTwentyCharactersBreakInsideTheirColumnsOnEveryPaperAndPage(): void
    {
        $this->startPlan();
        $tables = Vec\map(Vec\range(1, 9), fn (int $_): string => $this->addTable(12));
        foreach (Vec\range(0, 89) as $n) {
            $this->sit($this->guest('Guest ' . Str\format('%02d', $n)), $tables[Math\div($n, 12)], $n % 12 + 1);
        }
        $name = Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 120);
        $venue = Str\slice(Str\repeat('Landmarkgardens', 8), 0, 120);
        self::service(Connection::class)->executeStatement('UPDATE events SET name = :name, venue_name = :venue, venue_city = :city WHERE id = :id', ['name' => $name, 'venue' => $venue, 'city' => 'Lagos', 'id' => $this->eventId]);
        self::em()->clear();
        self::service(ScriptedRenderMaker::class)->real();
        $part = static fn (array $word): bool => Str\length($word['text']) >= 4 && (Str\contains($name, $word['text']) || Str\contains($venue, $word['text']));

        foreach (['table-lists' => 'Table lists', 'who-sits-where' => 'Who sits where', 'floor-plan' => 'Floor plan'] as $document => $title) {
            foreach (['a4', 'letter'] as $paper) {
                $pdf = $this->pdf($document, '?paper=' . $paper);
                $what = $title . ' on ' . $paper;
                $flat = Regex\replace($this->pdftotextRaw($pdf), '~\s+~', '');
                self::assertStringContainsString($name, $flat, $what . ': every character of the name prints, in order');
                self::assertStringContainsString($venue, $flat, $what . ': every character of the venue prints, in order');
                self::assertStringContainsString(Regex\replace($name . ' – ' . $title . '.pdf', '~\s+~', ''), $flat, $what . ': every character of the file name prints, in order');

                foreach ($this->pageWords($pdf) as $index => $words) {
                    $on = $what . ' page ' . ($index + 1);
                    $first = static fn (string $text): array => Iter\first(Vec\filter($words, static fn (array $word): bool => $text === $word['text'])) ?? self::fail($on . ': no ' . $text);
                    $page = Iter\last(Vec\filter($words, static fn (array $word): bool => 'Page' === $word['text'])) ?? self::fail($on . ': no Page');
                    $asOf = $first('As');
                    $sameLine = static fn (float $yMin, float $xMin): array => Vec\filter($words, static fn (array $word): bool => Math\abs($word['yMin'] - $yMin) < 1 && $word['xMin'] >= $xMin - 0.5);
                    $head = Vec\filter($words, static fn (array $word): bool => $part($word) && $word['yMin'] < $asOf['yMax']);
                    $file = Vec\filter($words, static fn (array $word): bool => $part($word) && $word['yMin'] > $asOf['yMax']);

                    self::assertNotEmpty($head, $on . ': the head carries the event line');
                    self::assertNotEmpty($file, $on . ': the foot carries the file name');
                    self::assertGreaterThan(2, Iter\count($head), $on . ': the event line breaks inside its words');
                    foreach ($head as $word) {
                        self::assertLessThanOrEqual($asOf['xMin'], $word['xMax'], $on . ': "' . $word['text'] . '" stays left of "As of …"');
                    }
                    self::assertCount(6, $sameLine($asOf['yMin'], $asOf['xMin']), $on . ': "As of Wednesday 11 November, 16:05" is one line');
                    if ('who-sits-where' === $document) {
                        $count = Iter\first(Vec\filter($words, static fn (array $word): bool => 'seated' === $word['text'] && $word['yMin'] > $asOf['yMin'])) ?? self::fail($on . ': no count');
                        self::assertCount(4, Vec\filter($words, static fn (array $word): bool => Math\abs($word['yMin'] - $count['yMin']) < 1 && $word['xMin'] >= $asOf['xMin'] - 0.5), $on . ': "{seated} of {coming} seated" is one line under "As of …"');
                    }
                    self::assertCount(4, $sameLine($page['yMin'], $page['xMin']), $on . ': "Page n of m" is one line');
                    foreach ($file as $word) {
                        self::assertLessThanOrEqual($page['xMin'], $word['xMax'], $on . ': "' . $word['text'] . '" stays left of "Page n of m"');
                    }

                    $headBottom = Math\max(Vec\map([...$head, ...$sameLine($asOf['yMin'], $asOf['xMin'])], static fn (array $word): float => $word['yMax']));
                    $fileTop = Math\min(Vec\map($file, static fn (array $word): float => $word['yMin']));
                    $body = Vec\filter($words, static fn (array $word): bool => Regex\matches($word['text'], '~^(Guest|Empty|\d+/\d+|Taken|Held|Unusable|Chairs|numbered)$~'));
                    self::assertNotEmpty($body, $on . ': the page has a body');
                    foreach ($body as $word) {
                        self::assertGreaterThan($headBottom, $word['yMin'], $on . ': "' . $word['text'] . '" is below the head');
                        self::assertLessThan($fileTop, $word['yMax'], $on . ': "' . $word['text'] . '" ends above the file name');
                    }
                }

                if ('who-sits-where' === $document) {
                    $this->assertColumnHeadUnderTheHeadOnEveryPage($pdf, $paper);
                }
                if ('a4' === $paper) {
                    $this->assertPdfUa($pdf, $what . ' for a one-word name and venue');
                }
            }
        }
    }

    #[Test]
    public function tableListsLaterPagesStartTheirFirstBlockAsFarUnderALongHeadAsUnderAUsualOne(): void
    {
        $this->startPlan();
        $tables = Vec\map(Vec\range(1, 9), fn (int $_): string => $this->addTable(12));
        foreach (Vec\range(0, 89) as $n) {
            $this->sit($this->guest('Guest ' . Str\format('%02d', $n)), $tables[Math\div($n, 12)], $n % 12 + 1);
        }
        self::service(ScriptedRenderMaker::class)->real();
        $events = [
            'a usual head' => ['Owambe', 'Landmark Gardens'],
            'a one-word name and venue' => [Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 120), Str\slice(Str\repeat('Landmarkgardens', 8), 0, 120)],
            'a name and venue with spaces' => [Str\slice(Str\repeat('Adeyemi Okonkwo ', 8), 0, 120), Str\slice(Str\repeat('Landmark Gardens ', 8), 0, 120)],
            'a one-word name of 104' => [Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 104), Str\slice(Str\repeat('Landmarkgardens', 8), 0, 120)],
            'a one-word name of 108' => [Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 108), Str\slice(Str\repeat('Landmarkgardens', 8), 0, 120)],
            'a one-word name of 112' => [Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 112), Str\slice(Str\repeat('Landmarkgardens', 8), 0, 120)],
            'a one-word name of 116' => [Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 116), Str\slice(Str\repeat('Landmarkgardens', 8), 0, 120)],
        ];

        foreach (['a4', 'letter'] as $paper) {
            $usual = null;
            foreach ($events as $what => [$name, $venue]) {
                self::service(Connection::class)->executeStatement('UPDATE events SET name = :name, venue_name = :venue, venue_city = :city WHERE id = :id', ['name' => $name, 'venue' => $venue, 'city' => 'Lagos', 'id' => $this->eventId]);
                self::em()->clear();
                $pages = $this->pageWords($this->pdf('table-lists', '?paper=' . $paper));
                self::assertGreaterThan(1, Iter\count($pages), $what . ' on ' . $paper . ': Table lists runs onto a later page');

                foreach (Vec\slice($pages, 1) as $index => $words) {
                    $on = $what . ' on ' . $paper . ', page ' . ($index + 2);
                    $asOf = Iter\first(Vec\filter($words, static fn (array $word): bool => 'As' === $word['text'])) ?? self::fail($on . ': no As of');
                    $block = Iter\first(Vec\filter($words, static fn (array $word): bool => $word['yMin'] > $asOf['yMax'])) ?? self::fail($on . ': no table block');
                    $gap = $block['yMin'] - $asOf['yMax'];
                    $usual ??= $gap;

                    self::assertEqualsWithDelta($usual, $gap, 1.0, $on . ': the first block starts as far under the head as under a usual head, not a line lower');
                }
            }
        }
    }

    #[Test]
    public function theFloorPlansRoomStartsAsFarUnderALongHeadsRuleAsUnderAUsualOne(): void
    {
        $this->startPlan();
        $this->addTable();
        self::service(ScriptedRenderMaker::class)->real();
        $venue = Str\slice(Str\repeat('Landmarkgardens', 8), 0, 120);
        $events = [
            'a usual head' => ['Owambe', 'Landmark Gardens'],
            'a one-word name of 104' => [Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 104), $venue],
            'a one-word name of 108' => [Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 108), $venue],
            'a one-word name of 112' => [Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 112), $venue],
            'a one-word name of 116' => [Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 116), $venue],
            'a one-word name of 118' => [Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 118), $venue],
            'a one-word name of 119' => [Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 119), $venue],
        ];

        foreach (['a4', 'letter'] as $paper) {
            $usual = null;
            foreach ($events as $what => [$name, $place]) {
                $on = $what . ' on ' . $paper;
                self::service(Connection::class)->executeStatement('UPDATE events SET name = :name, venue_name = :venue, venue_city = :city WHERE id = :id', ['name' => $name, 'venue' => $place, 'city' => 'Lagos', 'id' => $this->eventId]);
                self::em()->clear();
                $pages = $this->pageWords($this->pdf('floor-plan', '?paper=' . $paper));
                self::assertCount(1, $pages, $on);
                $asOf = Iter\first(Vec\filter($pages[0], static fn (array $word): bool => 'As' === $word['text'])) ?? self::fail($on . ': no As of');
                $ruleBottom = $asOf['yMax'] + 10 + 1.5;
                $wallTop = 30 + $this->topOf(self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html'), '<div class="room"') * 72 / 25.4;
                $gap = $wallTop - $ruleBottom;
                $usual ??= $gap;

                self::assertGreaterThan(0, $gap, $on . ': the wall starts under the head\'s rule');
                self::assertEqualsWithDelta($usual, $gap, 1.0, $on . ': the wall starts as far under the head\'s rule as under a usual head\'s, not a line higher or lower');
            }
        }
    }

    #[Test]
    public function whoSitsWhereKeepsEveryRowOnThePageWhenItsFileNameWrapsAtSpaces(): void
    {
        $this->startPlan();
        $tables = Vec\map(Vec\range(1, 9), fn (int $_): string => $this->addTable(12));
        foreach (Vec\range(0, 89) as $n) {
            $this->sit($this->guest('Guest ' . Str\format('%02d', $n)), $tables[Math\div($n, 12)], $n % 12 + 1);
        }
        self::service(ScriptedRenderMaker::class)->real();
        $events = [
            'a file name on one line' => ['Owambe', Str\slice(Str\repeat('Landmark Gardens Event Centre ', 5), 0, 120)],
            'a file name that wraps at spaces' => [Str\slice(Str\repeat('Adeyemi Okonkwo ', 6), 0, 90), 'Landmark Gardens Event Centre'],
        ];

        foreach (['a4', 'letter'] as $paper) {
            $seen = [];
            foreach ($events as $what => [$name, $venue]) {
                self::service(Connection::class)->executeStatement('UPDATE events SET name = :name, venue_name = :venue, venue_city = :city WHERE id = :id', ['name' => $name, 'venue' => $venue, 'city' => 'Lagos', 'id' => $this->eventId]);
                self::em()->clear();
                $pages = $this->pageWords($this->pdf('who-sits-where', '?paper=' . $paper));
                $asOf = Iter\first(Vec\filter($pages[0], static fn (array $word): bool => 'As' === $word['text'])) ?? self::fail($what . ': no As of');
                $seen[$what] = [
                    'head' => Math\round($asOf['yMin']),
                    'rows' => Vec\map($pages, static fn (array $words): int => Iter\count(Vec\filter($words, static fn (array $word): bool => 'Guest' === $word['text']))),
                ];

                self::assertStringContainsString(' 36pt 70.00pt;', $this->print('who-sits-where', '?paper=' . $paper), $paper . ', ' . $what . ': the file name fits the 70 pt foot');
            }

            [$one, $two] = Vec\values($seen);
            self::assertSame($one['head'], $two['head'], $paper . ': both events take a head of the same lines');
            self::assertSame($one['rows'], $two['rows'], $paper . ': a file name that wraps at spaces leaves every row the one-line foot does');
        }
    }

    #[Test]
    #[TestWith(['en'])]
    #[TestWith(['es'])]
    #[TestWith(['fr'])]
    #[TestWith(['pt'])]
    public function whoSitsWheresPageOneHoldsAsManyOneLineRowsAsEachLaterFullPageUnderEveryHead(string $language): void
    {
        $this->startPlan();
        $tables = Vec\map(Vec\range(1, 10), fn (int $_): string => $this->addTable(12));
        foreach (Vec\range(0, 99) as $n) {
            $this->sit($this->guest('Guest ' . Str\format('%03d', $n)), $tables[Math\div($n, 12)], $n % 12 + 1);
        }
        self::service(ScriptedRenderMaker::class)->real();
        $spaced = Str\slice(Str\repeat('Adeyemi Okonkwo ', 8), 0, 120);
        $heads = [
            'the usual head' => ['Owambe', null],
            'a one-word name of 104 characters' => [Str\slice(Str\repeat('Adeyemiokonkwo', 8), 0, 104), null],
            'a one-word name and venue of 120 characters' => [Str\slice(Str\repeat('Adeyemiokonkwo', 9), 0, 120), Str\slice(Str\repeat('Landmarkgardens', 8), 0, 120)],
            'a spaced name that wraps the head' => [$spaced, 'Landmark Gardens Event Centre'],
            'a one-word name of 112 wide letters, where page 1 held 27 rows in Portuguese on A4 and every later page 28' => [Str\slice(Str\repeat('Wwwwwwwwwwwwww', 9), 0, 112), null],
        ];

        foreach ($heads as $what => [$name, $venue]) {
            self::service(Connection::class)->executeStatement('UPDATE events SET name = :name, venue_name = :venue, venue_city = :city WHERE id = :id', ['name' => $name, 'venue' => $venue, 'city' => null === $venue ? null : 'Lagos', 'id' => $this->eventId]);
            self::em()->clear();
            foreach (['a4', 'letter'] as $paper) {
                $on = $language . ', ' . $paper . ', ' . $what;
                $this->as($this->owner, 'POST', $this->path('who-sits-where') . '?paper=' . $paper, language: $language);
                self::assertSame(200, $this->statusCode(), $on);
                $pages = $this->pageWords((string) $this->client->getResponse()->getContent());
                $rows = Vec\map($pages, static fn (array $words): int => Iter\count(Vec\filter($words, static fn (array $word): bool => 'Guest' === $word['text'])));

                self::assertSame(100, Math\sum($rows), $on . ': every row prints once');
                self::assertGreaterThan(2, Iter\count($rows), $on . ': the paper runs to three pages or more');
                foreach ($rows as $index => $later) {
                    if (0 < $index && $index < Iter\count($rows) - 1) {
                        self::assertSame($later, $rows[0], $on . ': page 1 holds as many rows as page ' . ($index + 1) . ' (' . Json\encode($rows) . ')');
                    }
                }
                if ($spaced === $name) {
                    $firstRow = (Iter\first(Vec\filter($pages[0], static fn (array $word): bool => 'Guest' === $word['text'])) ?? self::fail($on . ': no row'))['yMin'];
                    $headWords = ['Adeyemi', 'Okonkwo', 'Landmark', 'Gardens', 'Event', 'Centre', 'Lagos'];
                    $lines = Dict\unique(Vec\map(Vec\filter($pages[0], static fn (array $word): bool => Iter\contains($headWords, Str\trim($word['text'], ',·')) && $word['yMin'] < $firstRow), static fn (array $word): float => Math\round($word['yMin'])));
                    self::assertGreaterThanOrEqual(3, Iter\count($lines), $on . ': the event\'s name and venue take three lines or more in the head');
                }
            }
        }
    }

    /** The chairs note is one line across the page in English and two in Spanish, French and Portuguese, so there the file name's line no longer fits the 70 pt foot beneath it (sc-137985). */
    #[Test]
    #[TestWith(['en', '70.00pt'])]
    #[TestWith(['es', '85.60pt'])]
    #[TestWith(['fr', '85.60pt'])]
    #[TestWith(['pt', '85.60pt'])]
    public function tableListsFootMarginCountsTheChairsNoteInItsOwnLanguage(string $language, string $foot): void
    {
        $this->startPlan();
        $this->seat($this->guest('Ada Obi'), $this->addTable(), 1);

        foreach (['a4', 'letter'] as $paper) {
            $this->as($this->owner, 'POST', $this->path('table-lists') . '?paper=' . $paper, language: $language);
            self::assertSame(200, $this->statusCode());
            self::assertStringContainsString(' 36pt ' . $foot . ';', self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html'), $paper . ': the foot holds the note\'s lines and the file name');
        }
    }

    #[Test]
    public function whoSitsWhereHasEveryNameAsTypedAndNothingPrivate(): void
    {
        $this->startPlan();
        $table = $this->addTable(12);
        $private = $this->seedPrivateGuests();
        foreach (self::NAMES as $number => $name) {
            $this->sit($this->guest($name, 'secret@private.example'), $table, $number + 1);
        }
        $second = $this->addTable();
        $this->sit($private['host'], $second, 1);
        $this->sit($private['companion'], $second, 2);
        self::service(ScriptedRenderMaker::class)->real();

        $pdf = $this->pdf('who-sits-where');
        $text = $this->pdftotext($pdf);

        self::assertStringContainsString('Instrument-Sans', $this->fonts($pdf), 'the house face, as the demo sets it');
        self::assertStringContainsString('Noto-Sans-CJK', $this->fonts($pdf), 'Noto for what Instrument Sans lacks');
        self::assertStringNotContainsString("\u{FFFD}", $text);
        foreach (self::PRIVATE as $secret) {
            self::assertStringNotContainsString($secret, $text);
        }
        foreach (self::NAMES as $name) {
            self::assertStringContainsString($name, $text, 'every name as entered');
        }
        self::assertStringContainsString('Guest of Bisi Adewale', $text);
        $this->assertPdfUa($pdf, 'who sits where in every script');
    }

    #[Test]
    public function fiveHundredSeatedPeopleMakeWhoSitsWhereInUnderTenSeconds(): void
    {
        $this->startPlan();
        $tables = Vec\map(Vec\range(1, 50), fn (int $_): string => $this->addTable());
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $seat = 0;
        foreach ($tables as $id) {
            $table = self::em()->find(SeatingTable::class, $id) ?? self::fail('no table');
            foreach (Vec\range(1, 10) as $chair) {
                $name = 'Guest ' . ++$seat . ' ' . self::NAMES[$seat % Iter\count(self::NAMES)];
                $guest = Guest::listed($event, $name, NameNormaliser::key($name), null, null, null, 'link-' . $seat, 'C' . $seat);
                self::em()->persist($guest);
                self::em()->persist(new SeatAssignment($guest, $table, $chair));
            }
        }
        self::em()->flush();
        self::em()->clear();
        self::service(ScriptedRenderMaker::class)->real();

        $started = \microtime(true);
        $bytes = $this->pdf('who-sits-where');

        self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started);
        self::assertStringStartsWith('%PDF-', $bytes);
    }

    #[Test]
    public function aViewerAndADoorPersonPrintWhoSitsWhereWithoutSeatingReadIsRefusedAndAStrangerGets404(): void
    {
        $this->startPlan();
        $table = $this->addTable();
        $this->sit($this->guest('Ada Obi'), $table, 1);
        $before = Json\encode($this->as($this->owner, 'GET', $this->plan()));
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);
        $door = $this->member('door@ire.events', EventRole::CanCheckIn);
        $floor = $this->member('floor@ire.events', EventRole::CanWorkFloor);
        $outside = $this->account('bisi@lagoslights.example');
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/people', ['address' => 'bisi@lagoslights.example', 'role' => 'can_view']);
        self::assertSame(201, $this->statusCode(), 'granted from outside the organisation');
        $stranger = $this->account('stranger@else.where');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();

        foreach (['viewer' => [$viewer, 200], 'outside viewer' => [$outside, 200], 'door' => [$door, 200], 'floor' => [$floor, 403], 'stranger' => [$stranger, 404]] as $role => [$who, $status]) {
            $this->as($who, 'POST', $this->path('who-sits-where'));
            self::assertSame($status, $this->statusCode(), $role);
        }
        self::assertSame($before, Json\encode($this->as($this->owner, 'GET', $this->plan())), 'printing changes nothing on the plan');
    }

    #[Test]
    public function aFailedWhoSitsWhereRenderIs503(): void
    {
        $this->startPlan();
        $this->addTable();
        self::service(ScriptedRenderMaker::class)->takeDown();

        $this->as($this->owner, 'POST', $this->path('who-sits-where'));

        self::assertSame(503, $this->statusCode());
    }

    /** @return array{string, string} eight round tables of 8 round a 30 cm pillar, up and right of the fourth, whose chairs 2 and 3 its name covers today; and the eighth, far from it */
    private function ringOfTablesRoundAPillar(string $after = ''): array
    {
        $this->startPlan();
        $at = [[800, 500], [1200, 500], [1600, 500], [800, 900], [1600, 900], [800, 1300], [1200, 1300], [1600, 1300]];
        $ids = Vec\map($at, fn (array $_): string => $this->addTable(8));
        foreach ($ids as $i => $id) {
            $this->rename($id, 'T' . ($i + 1) . $after);
        }
        foreach ($at as $i => [$x, $y]) {
            (self::em()->find(SeatingTable::class, $ids[$i]) ?? self::fail('no table'))->moveTo($x, $y);
        }
        self::em()->flush();
        $this->feature(RoomFeatureKind::Pillar, null, FeatureShape::Rectangle, 30, 30, 960, 700);

        return [$ids[3], $ids[7]];
    }

    private function pillarChip(string $html): Box
    {
        $chip = Regex\first_match($html, '~<div class="chip" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;">Pillar</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? self::fail('no chip');
        $f = static fn (string $v): float => Type\float()->coerce($v);

        return new Box($f($chip[1]), $f($chip[2]), $f($chip[1]) + $f($chip[3]), $f($chip[2]) + $f($chip[4]));
    }

    /** The page with each svg drawn from a data URL written out, so what it draws can be read. */
    private static function readable(string $html): string
    {
        return Regex\replace_with($html, '~data:image/svg\+xml,([^"\')]*)~', static fn (array $url): string => 'data:image/svg+xml,' . \rawurldecode($url[1]));
    }

    /** @return list<array{string, float, float, float}> each chair and wheelchair space of a table's markup, by class, with its left, top and width in millimetres from the table's top-left: those drawn in its image, then those beside it */
    private function seatMarks(string $markup): array
    {
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $marks = [];
        foreach (Regex\every_match($markup, '~src="data:image/svg\+xml,([^"]*)"~', Type\shape([1 => Type\string()], true)) ?? [] as $image) {
            foreach (Regex\every_match(\rawurldecode($image[1]), '~<circle class="([^"]+)" cx="([-0-9.]+)" cy="([-0-9.]+)" r="([0-9.]+)"~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? [] as $circle) {
                $width = 2 * $f($circle[4]) + 0.3;
                $marks[] = [$circle[1], $f($circle[2]) - $width / 2, $f($circle[3]) - $width / 2, $width];
            }
        }
        foreach (Regex\every_match($markup, '~<span class="((?:chair|space)[^"]*)" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm;~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? [] as $span) {
            $marks[] = [$span[1], $f($span[2]), $f($span[3]), $f($span[4])];
        }

        return $marks;
    }

    /** The table's nth chair as drawn, in millimetres from the room's inside top-left. */
    private function chairOf(string $html, string $table, int $nth): Box
    {
        return $this->seatsOf($html, $table, 'chair[^"]*')[$nth - 1] ?? self::fail('no chair ' . $nth);
    }

    /** The one wheelchair space drawn, on the table named or on any. */
    private function spaceOf(string $html, ?string $table, bool $taken): Box
    {
        $spaces = $this->seatsOf($html, $table, $taken ? 'space taken' : 'space');
        self::assertCount(1, $spaces, 'one ' . ($taken ? 'taken' : 'empty') . ' space');

        return $spaces[0];
    }

    /** @return list<Box> */
    private function seatsOf(string $html, ?string $table, string $class): array
    {
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $seats = [];
        foreach (Regex\every_match($html, '~<div class="item table round" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm;[^"]*"><img class="outline" alt="([^"]*)"(.*?)</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? [] as $one) {
            if (null !== $table && \html_entity_decode($one[3], \ENT_QUOTES) !== $table) {
                continue;
            }
            foreach (Vec\filter($this->seatMarks($one[4]), static fn (array $seat): bool => Regex\matches($seat[0], '~^' . $class . '$~')) as [, $left, $top, $width]) {
                $x = $f($one[1]) + $left;
                $y = $f($one[2]) + $top;
                $seats[] = new Box($x, $y, $x + $width, $y + $width);
            }
        }

        return $seats;
    }

    private function mmPerCm(string $html): float
    {
        $width = Regex\first_match($html, '~<div class="room(?: marked)?" style="left: [-0-9.]+mm; top: [-0-9.]+mm; width: ([0-9.]+)mm;~', Type\shape([1 => Type\string()], true))[1] ?? self::fail('no room');

        return Type\float()->coerce($width) / 2400;
    }

    #[Test]
    public function aBanquetOfTablesJoinedEndToEndOnOnePageKeepsReferencesOnOneLineHalfTheirSizeApartInEveryLanguage(): void
    {
        $this->startPlan(6000, 4000);
        $this->banquet();

        foreach (['en', 'es', 'fr', 'pt'] as $language) {
            foreach (['a4', 'letter'] as $paper) {
                $html = $this->print('floor-plan', '?paper=' . $paper, $language);
                $what = $language . ' ' . $paper;

                self::assertStringNotContainsString('<section class="sheet"', $html, $what . ': one page');
                $this->assertReferencesApart($html);
                $refs = Vec\map(Regex\every_match($html, '~<span class="ref(?: off)?" [^>]*>([^<]*)</span>~', Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => $one[1]);
                self::assertCount(40, $refs, $what);
                self::assertCount(40, Dict\unique($refs), $what . ': each table\'s reference once');
                $this->assertEveryLineReachesItsDot($html);
            }
        }
    }

    #[Test]
    public function sixExitsLowOnTheRightWallBesideLongTableNamesKeepTheirChipsApartAndOffEveryName(): void
    {
        $this->startPlan();
        foreach (Vec\range(0, 3) as $i) {
            $id = $this->addTable(8);
            $this->rename($id, 'Table ' . ($i + 1) . ' ' . Str\repeat('W', 8));
            (self::em()->find(SeatingTable::class, $id) ?? self::fail('no table'))->moveTo(2150, 250 + 400 * $i);
            self::em()->flush();
        }
        foreach (Vec\range(0, 5) as $i) {
            $this->feature(RoomFeatureKind::Exit, 'Door ' . ($i + 1), FeatureShape::Rectangle, 100, 30, 2385, 1150 + 110 * $i, 90);
        }

        foreach (['a4', 'letter'] as $paper) {
            $html = $this->print('floor-plan', '?paper=' . $paper);

            $this->assertNoNameUnderAChipOrALine($html);
            $this->assertChipsApart($html);
        }
    }

    #[Test]
    public function sixOverlappingExitsLowOnTheRightWallBesideLongTableNamesKeepEveryNameClearOnBothPapers(): void
    {
        $this->startPlan();
        foreach (Vec\range(0, 5) as $i) {
            $id = $this->addTable(8);
            $this->rename($id, 'Table ' . ($i + 1) . ' ' . Str\repeat('W', 20));
            (self::em()->find(SeatingTable::class, $id) ?? self::fail('no table'))->moveTo(2150, 300 + 220 * $i);
            self::em()->flush();
        }
        $room = '~<div class="room(?: marked)?" style="left: [-0-9.]+mm; top: [-0-9.]+mm; width: ([0-9.]+)mm;~';
        $sizes = Dict\from_keys(['a4', 'letter'], fn (string $paper): string => Regex\first_match($this->print('floor-plan', '?paper=' . $paper), $room, Type\shape([1 => Type\string()], true))[1] ?? self::fail('no room'));
        foreach (Vec\range(0, 5) as $i) {
            $this->feature(RoomFeatureKind::Exit, 'Door ' . ($i + 1), FeatureShape::Rectangle, 100, 30, 2385, 1150 + 80 * $i, 90);
        }

        foreach ($sizes as $paper => $size) {
            $html = $this->print('floor-plan', '?paper=' . $paper);

            self::assertSame($size, Regex\first_match($html, $room, Type\shape([1 => Type\string()], true))[1] ?? null, $paper . ': the plan keeps its size');
            self::assertCount(6, $this->assertReferencesClear($html), $paper);
            $this->assertRoomOnThePaper($html, 'a4' === $paper ? 297.0 : 279.4, $paper);
            $this->assertLinesApartOrCrossingStraightOver($html);
            $this->assertEveryLineReachesItsDot($html);
        }
    }

    #[Test]
    public function aHundredAndTwentyTablesAndTwentyFeaturesWithBarsOnBothSideWallsAreKeyedOnOnePageInUnderTenSeconds(): void
    {
        $this->startPlan(6000, 4000);
        foreach ([[RoomFeatureKind::Stage, 3000, 230, 1200, 400, 0, null], [RoomFeatureKind::DanceFloor, 3000, 3150, 1500, 1100, 0, null], [RoomFeatureKind::Bar, 900, 60, 600, 100, 0, null], [RoomFeatureKind::Bar, 5100, 60, 600, 100, 0, null], [RoomFeatureKind::Bar, 50, 2000, 600, 100, 90, 'West bar'], [RoomFeatureKind::Bar, 5950, 2000, 600, 100, 90, 'East bar'], [RoomFeatureKind::Exit, 15, 1000, 200, 30, 90, null], [RoomFeatureKind::Exit, 15, 3300, 200, 30, 90, null], [RoomFeatureKind::Exit, 5985, 1000, 200, 30, 90, null], [RoomFeatureKind::Exit, 5985, 3300, 200, 30, 90, null], [RoomFeatureKind::Exit, 1800, 3985, 200, 30, 0, null], [RoomFeatureKind::Exit, 4200, 3985, 200, 30, 0, null], [RoomFeatureKind::Pillar, 1950, 2700, 60, 60, 0, null], [RoomFeatureKind::Pillar, 4050, 2700, 60, 60, 0, null], [RoomFeatureKind::Pillar, 1950, 3600, 60, 60, 0, null], [RoomFeatureKind::Pillar, 4050, 3600, 60, 60, 0, null], [RoomFeatureKind::Pillar, 700, 3600, 60, 60, 0, null], [RoomFeatureKind::Pillar, 5300, 3600, 60, 60, 0, null], [RoomFeatureKind::Area, 1900, 230, 400, 200, 0, 'Cake table'], [RoomFeatureKind::Area, 4100, 230, 400, 200, 0, 'Photo booth']] as [$kind, $x, $y, $w, $l, $turn, $name]) {
            $this->feature($kind, $name, RoomFeatureKind::Pillar === $kind ? FeatureShape::Oval : FeatureShape::Rectangle, $w, $l, $x, $y, $turn);
        }
        for ($i = 0; $i < 120; ++$i) {
            $this->addTable();
        }
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['a4', 'letter'] as $paper) {
            $started = \microtime(true);
            $bytes = $this->pdf('floor-plan', '?paper=' . $paper);

            self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, $paper);
            self::assertSame(1, $this->pageCount($bytes), $paper);
            $html = self::service(ScriptedRenderMaker::class)->html ?? '';
            self::assertSame(20, \substr_count($html, '<div class="chip'), $paper);
            self::assertCount(120, $this->assertReferencesClear($html), $paper . ': every table\'s reference is on its top or on a line to it');
            $this->assertLinesApart($html);
            $this->assertNothingUnderSevenPoints($html);
            $this->assertKeyBesideThePlan($html);
            $this->assertNamedAboveThePlan($html, 'Cake table', 1900, 230, 400, 200, $paper);
            $this->assertNamedAboveThePlan($html, 'Photo booth', 4100, 230, 400, 200, $paper);
            $this->assertNoChipOverFurniture($html, $paper);
            self::assertSame(['bottom', 'bottom'], $this->exitsInTheMargin($html), $paper . ': only the two Exits on the bottom wall go to the margin');
            $this->assertPdfUa($bytes, $paper);
        }
    }

    #[Test]
    public function inTheDemosCrowdedSampleBarIsNamedOnTheBarClearOfTable10sWordsAndEveryOtherNameWhereTheDemoPutsIt(): void
    {
        $this->crowdedSample();
        $features = ['Stage' => [[400, 200, 600, 300]], 'Dance floor' => [[1350, 1360, 600, 300]], 'Bar' => [[2050, 1200, 500, 80]], 'Exit' => [[15, 620, 30, 160], [2385, 620, 30, 160]], 'Pillar' => [[1005, 820, 50, 50]], 'Cake table' => [[2200, 260, 150, 150]]];
        $inset = 0.6 * 25.4 / 72 - 0.01;
        $f = static fn (string $v): float => Type\float()->coerce($v);

        foreach (['a4', 'letter'] as $paper) {
            $html = $this->print('floor-plan', '?paper=' . $paper);
            $mm = $this->mmPerCm($html);
            $where = [];
            foreach (Regex\every_match($html, '~<div class="chip(?: exit)?" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;">(?:<img[^>]*>)?([^<]+)</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string()], true)) ?? [] as $chip) {
                $box = new Box($f($chip[1]), $f($chip[2]), $f($chip[1]) + $f($chip[3]), $f($chip[2]) + $f($chip[4]));
                $own = Vec\sort_by($features[$chip[5]] ?? self::fail('no feature ' . $chip[5]), static fn (array $cm): float => Math\abs($cm[0] * $mm - ($box->x0 + $box->x1) / 2));
                [$x, $y, $w, $l] = $own[0];
                $on = $box->x0 >= ($x - $w / 2) * $mm + $inset && $box->x1 <= ($x + $w / 2) * $mm - $inset && $box->y0 >= ($y - $l / 2) * $mm + $inset && $box->y1 <= ($y + $l / 2) * $mm - $inset;
                $out = $box->x1 <= 0 || $box->y1 <= 0 || $box->x0 >= 2400 * $mm || $box->y0 >= 1800 * $mm;
                $where[] = $chip[5] . ': ' . match (true) {
                    $on => 'on',
                    $out => 'margin',
                    default => 'beside',
                };
                if ('Bar' === $chip[5]) {
                    self::assertEqualsWithDelta(1200 * $mm, ($box->y0 + $box->y1) / 2, 0.05, $paper . ': on the bar\'s middle line, slid along it');
                }
            }

            self::assertSame(['Bar: on', 'Cake table: beside', 'Dance floor: on', 'Exit: beside', 'Exit: beside', 'Pillar: beside', 'Stage: on'], Vec\sort($where), $paper);
        }
    }

    #[Test]
    public function theSameTwentyFeaturesAmongAHundredAndTwentyNamedTablesOnAGridPrintKeyedOnA4WithinTenSecondsWithAFeaturesNameInABand(): void
    {
        $this->namedGrid();

        foreach (['', '&format=png'] as $format) {
            $started = \microtime(true);
            $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=a4' . $format);

            self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, 'a4' . $format);
            self::assertSame(200, $this->statusCode(), (string) $this->client->getResponse()->getContent());
            self::assertSame('' === $format ? 'application/pdf' : 'image/png', $this->client->getResponse()->headers->get('Content-Type'));
            $html = self::service(ScriptedRenderMaker::class)->html ?? '';
            if ('' === $format) {
                $bytes = (string) $this->client->getResponse()->getContent();
                self::assertSame(1, $this->pageCount($bytes));
                $this->assertPdfUa($bytes, 'a4');
            }
            $this->assertKeyedSheetClear($html, 841.89, 595.28, 'a4' . $format);
        }
    }

    #[Test]
    public function theSameNamedGridOnLetterPrintsInPartsAsThePdfAndThePngWithinTenSeconds(): void
    {
        $this->namedGrid();

        foreach (['', '&format=png'] as $format) {
            $started = \microtime(true);
            $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=letter' . $format);

            self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, 'letter' . $format);
            self::assertSame(200, $this->statusCode(), 'letter' . $format);
            self::assertSame('' === $format ? 'application/pdf' : 'application/zip', $this->client->getResponse()->headers->get('Content-Type'), 'letter' . $format);
            $html = self::service(ScriptedRenderMaker::class)->html ?? '';
            self::assertGreaterThan(2, $this->assertPartsClear($html, 120), 'letter' . $format);
            self::assertSame(20, \substr_count($html, '<div class="chip'), 'letter' . $format . ': every feature named once, on the overview');
        }
    }

    #[Test]
    public function aPillarClosedInByThreeColumnsOfLongTableNamesHasALineThatReachesItsDotOnBothPapers(): void
    {
        $this->startPlan();
        foreach (['A' => 600, 'B' => 1200, 'C' => 1800] as $column => $x) {
            foreach (Vec\range(0, 8) as $i) {
                $id = $this->addTable(8);
                $this->rename($id, $column . $i . ' ' . Str\repeat('W', 20));
                (self::em()->find(SeatingTable::class, $id) ?? self::fail('no table'))->moveTo($x, 300 + 150 * $i);
                self::em()->flush();
            }
        }
        $this->feature(RoomFeatureKind::Pillar, null, FeatureShape::Oval, 20, 20, 1200, 1110);

        foreach (['a4', 'letter'] as $paper) {
            $html = $this->print('floor-plan', '?paper=' . $paper);

            self::assertCount(27, $this->assertReferencesClear($html), $paper);
            $this->assertEveryLineReachesItsDot($html);
        }
    }

    #[Test]
    public function aRenderServiceThatNeverAnswersEndsEachPrintIn503WithinItsPatience(): void
    {
        $this->startPlan();
        $this->addTable();
        $silent = Type\resource()->coerce(\stream_socket_server('tcp://127.0.0.1:0'));
        $address = Type\string()->coerce(\stream_socket_get_name($silent, false));
        self::service(ScriptedRenderMaker::class)->through(new RenderService(HttpClient::create(), 'http://' . $address, 1.0));

        foreach (['table-lists', 'table-cards', 'floor-plan', 'floor-plan?format=png'] as $document) {
            $started = \hrtime(true);
            $body = $this->as($this->owner, 'POST', $this->path($document));
            $took = (\hrtime(true) - $started) / 1e9;

            self::assertSame(503, $this->statusCode(), $document);
            self::assertSame('https://soirely.com/errors/service_unavailable', $body['type'] ?? null, $document);
            self::assertLessThan(5.0, $took, $document);
        }

        \fclose($silent);
    }

    #[Test]
    public function aFloorPlanWhoseRequestHasRunOutOfTimeStopsInItsLayoutWithA503(): void
    {
        $this->startPlan();
        $this->addTable();
        self::service(ScriptedRenderMaker::class)->answer('%PDF-');
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');

        $this->client->request('POST', $this->path('floor-plan'), server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'REQUEST_TIME_FLOAT' => \microtime(true) - PdfMakerInterface::PATIENCE - 1.0,
        ]);
        $body = $this->last();

        self::assertSame(503, $this->statusCode(), Json\encode($body));
        self::assertSame('https://soirely.com/errors/service_unavailable', $body['type'] ?? null);
        self::assertNull(self::service(ScriptedRenderMaker::class)->html, 'the layout gave up before the render service was asked');
    }

    #[Test]
    public function aFloorPlanThatWaitedForPHPPastItsDeadlineCountsFromWhenCaddyReadItAndStopsInItsLayoutWithA503(): void
    {
        $this->startPlan();
        $this->addTable();
        self::service(ScriptedRenderMaker::class)->answer('%PDF-');
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');

        $this->client->request('POST', $this->path('floor-plan'), server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_' . Str\uppercase(Str\replace(Deadline::ARRIVED, '-', '_')) => (string) (int) ((\microtime(true) - PdfMakerInterface::PATIENCE - 1.0) * 1000),
        ]);
        $body = $this->last();

        self::assertSame(503, $this->statusCode(), Json\encode($body));
        self::assertNull(self::service(ScriptedRenderMaker::class)->html, 'the layout gave up before the render service was asked');
    }

    #[Test]
    public function aCrowdedFloorPlanGivesUpWithinHalfASecondOfItsDeadlineWhereverInItsLayoutTheDeadlineFalls(): void
    {
        $this->startPlan(6000, 4000);
        $this->addFortyCentimetreTables(200);
        self::service(ScriptedRenderMaker::class)->answer('%PDF-');
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');

        foreach ([0.4, 0.8, 1.2, 1.6, 2.0] as $after) {
            $started = \microtime(true);
            $this->client->request('POST', $this->path('floor-plan') . '?paper=a4', server: [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
                'REQUEST_TIME_FLOAT' => $started - PdfMakerInterface::PATIENCE + $after,
            ]);
            $over = \microtime(true) - $started - $after;

            self::assertSame(503, $this->statusCode(), $after . ' s in: ' . Json\encode($this->last()));
            self::assertLessThan(0.5, $over, $after . ' s in');
        }
    }

    /** @param positive-int $pages */
    #[Test]
    #[TestWith([1])]
    #[TestWith([3])]
    public function aPageDrawerThatNeverFinishesEndsTheFloorPlansImageIn503WithinTheRequestsLimitAndLeavesNothingBehind(int $pages): void
    {
        $this->startPlan();
        $this->addTable();
        $temp = Filesystem\canonicalize(\sys_get_temp_dir()) ?? self::fail('no temporary directory');
        self::service(ScriptedRenderMaker::class)->answer(self::service(WeasyPrint::class)->make('<!doctype html><html lang="en"><head><title>Pages</title></head><body>' . Str\repeat('<p style="break-after: page">Page</p>', $pages) . '</body></html>'));
        self::service(ScriptedPngMaker::class)->through(new Pdftocairo(__DIR__ . '/../Fixtures/Print/never-draws'));
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');

        $started = \microtime(true);
        $this->client->request('POST', $this->path('floor-plan') . '?format=png', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'REQUEST_TIME_FLOAT' => $started - (PdfMakerInterface::PATIENCE - 2.0),
        ]);
        $took = \microtime(true) - $started;
        $body = $this->last();

        self::assertSame(503, $this->statusCode(), Json\encode($body));
        self::assertSame('https://soirely.com/errors/service_unavailable', $body['type'] ?? null);
        self::assertArrayNotHasKey('detail', $body);
        self::assertFalse($this->client->getResponse()->headers->has('Retry-After'));
        self::assertLessThan(PdfMakerInterface::REQUEST_LIMIT - (PdfMakerInterface::PATIENCE - 2.0), $took);

        $logs = Vec\filter(Filesystem\read_directory($temp), static fn (string $file): bool => Str\starts_with(Filesystem\get_basename($file), 'never-draws-'));
        self::assertCount($pages, $logs);
        foreach ($logs as $log) {
            $page = Str\trim(File\read($log));
            Filesystem\delete_file($log);
            self::assertFalse(Filesystem\exists('/proc/' . Str\strip_prefix(Str\strip_suffix(Filesystem\get_basename($log), '.log'), 'never-draws-')), 'a drawer is still running');
            self::assertFalse(Filesystem\exists($page . '.png'), $page);
            self::assertFalse(Filesystem\exists(Regex\replace($page, '~-\\d+$~', '')), 'the PDF its pages came from');
        }
    }

    /** @return array{host: string, companion: string} a host with a note and needs and an unnamed companion */
    private function seedPrivateGuests(): array
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', [
            'fullName' => 'Bisi Adewale',
            'email' => 'ada.private@example.test',
            'needs' => ['allergies' => ['other'], 'otherAllergy' => 'Allergic to sesame', 'access' => ['other'], 'otherAccess' => 'Wheelchair user', 'note' => 'Replying from the airport'],
            'companions' => [['fullName' => null]],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $host = Type\string()->coerce($body['guest']['id'] ?? null);
        self::service(Connection::class)->executeStatement("UPDATE guests SET mobile = '+447700900123' WHERE id = :id", ['id' => $host]);
        $companion = Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT id FROM guests WHERE host_id = :id', ['id' => $host]));

        return ['host' => $host, 'companion' => $companion];
    }

    private function section(string $name): string
    {
        $this->as($this->owner, 'POST', $this->plan() . '/sections', ['name' => $name]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $sections = Type\vec(Type\shape(['id' => Type\string(), 'name' => Type\string()], true))->coerce(Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($this->last()['seating'] ?? null)['plan'] ?? null)['sections'] ?? null);

        return (Iter\first(Vec\filter($sections, static fn (array $one): bool => $one['name'] === $name)) ?? self::fail('no section'))['id'];
    }

    private function addPlaceId(string $kind, string $key, ?int $seats = null): string
    {
        $body = $this->as($this->owner, 'POST', $this->plan() . '/' . $kind);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\string()->coerce($body[$key] ?? null);

        if (null !== $seats) {
            $this->patchKind($kind, $id, ['seats' => $seats]);
        }

        return $id;
    }

    /** Straight into the chair, so a companion sits apart from their host and a guest who has not replied is seated. */
    private function sit(string $guest, string $place, int $seat): void
    {
        $em = self::em();
        $at = $em->find(SeatingTable::class, $place) ?? $em->find(SeatingRow::class, $place) ?? $em->find(SeatingSeat::class, $place) ?? self::fail('no place');
        $em->persist(new SeatAssignment($em->find(Guest::class, $guest) ?? self::fail('no guest'), $at, $seat));
        $em->flush();
    }

    private function replied(string $guest, string $reply): string
    {
        self::service(Connection::class)->executeStatement('UPDATE guests SET reply = :reply WHERE id = :id', ['reply' => $reply, 'id' => $guest]);
        self::em()->clear();

        return $guest;
    }

    /**
     * @param list<?string> $companions
     *
     * @return array{host: string, companions: list<string>} the companions in the order given
     */
    private function party(string $host, array $companions): array
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $host, 'companions' => Vec\map($companions, static fn (?string $name): array => ['fullName' => $name])]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\string()->coerce($body['guest']['id'] ?? null);
        $ids = Type\vec(Type\string())->coerce(self::service(Connection::class)->fetchFirstColumn('SELECT id FROM guests WHERE host_id = :id ORDER BY position', ['id' => $id]));

        return ['host' => $id, 'companions' => $ids];
    }

    /** @return list<array{string, string, string}> name, where and section, line by line */
    private function whoLines(string $html): array
    {
        return Vec\map(
            Regex\every_match(Str\after($html, '<tbody>') ?? '', '~<tr><th class="name" scope="row">(.*?)</th><td>(.*?)</td><td class="section">(.*?)</td></tr>~') ?? [],
            static fn (array $match): array => [\html_entity_decode(Html\strip_tags($match[1])), \html_entity_decode(Html\strip_tags($match[2])), \html_entity_decode(Html\strip_tags($match[3]))],
        );
    }

    private function printIn(string $language): string
    {
        $this->as($this->owner, 'POST', $this->path('who-sits-where'), language: $language);
        self::assertSame(200, $this->statusCode(), $language);

        return self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html');
    }

    /** In reading order rather than laid out, so a name wrapped in its column reads whole. */
    private function pdftotextRaw(string $pdf): string
    {
        $file = Filesystem\create_temporary_file(null, 'seating');
        File\write($file, $pdf);

        try {
            return Shell\execute('pdftotext', [$file, '-']);
        } finally {
            Filesystem\delete_file($file);
        }
    }

    private function roomFeatures(): void
    {
        $this->feature(RoomFeatureKind::Stage, null, FeatureShape::Rectangle, 600, 300, 1200, 200);
        $this->feature(RoomFeatureKind::DanceFloor, null, FeatureShape::Rectangle, 500, 500, 1200, 1100);
        $this->feature(RoomFeatureKind::Bar, 'Champagne bar', FeatureShape::Rectangle, 300, 80, 300, 1600);
        $this->feature(RoomFeatureKind::Exit, null, FeatureShape::Rectangle, 160, 30, 2385, 900, 90);
        $this->feature(RoomFeatureKind::Pillar, '', FeatureShape::Oval, 50, 50, 1900, 400);
        $this->feature(RoomFeatureKind::Area, 'Cake table', FeatureShape::Rectangle, 200, 150, 2000, 1500);
    }

    /** sc-110753's named grid: 120 named tables on its own 12 × 10 grid in a 78 m × 49 m room, with its 20 features named as the demo's densePlan names them. */
    private function namedGrid(): void
    {
        $this->startPlan(7800, 4900);
        foreach (Vec\range(0, 119) as $i) {
            $id = $this->addTable();
            $this->rename($id, 'Table ' . ($i + 1));
            (self::em()->find(SeatingTable::class, $id) ?? self::fail('no table'))->moveTo(400 + 640 * ($i % 12), 500 + 430 * Math\div($i, 12));
            self::em()->flush();
        }
        $this->twentyFeatures();
        self::service(ScriptedRenderMaker::class)->real();
    }

    /** Every check the Letter features plan's test makes, with at least one feature's name in a band 12 pt clear of the paper's edge on a line of at most four bends. */
    private function assertKeyedSheetClear(string $html, float $paperW, float $paperH, string $what): void
    {
        self::assertSame(20, \substr_count($html, '<div class="chip'), $what);
        self::assertCount(120, $this->assertReferencesClear($html), $what . ': every table\'s reference is on its top or on a line to it');
        $this->assertLinesApart($html);
        $this->assertEveryLineReachesItsDot($html);
        $this->assertNothingUnderSevenPoints($html);
        $this->assertKeyBesideThePlan($html);
        $this->assertNoChipOverFurniture($html, $what);
        $this->assertChipsApart($html);
        $this->assertNamesAndReferencesUncrossed($html, $what);
        self::assertGreaterThan(0, $this->assertBandNamesOnThePaper($html, $paperW, $paperH, $what), $what . ': no feature\'s name in a band');
    }

    /** No feature's name covers a reference, and no line runs through a reference, a feature's name or the key other than its own. */
    private function assertNamesAndReferencesUncrossed(string $html, string $what): void
    {
        $pt = 72 / 25.4;
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $chips = Vec\map(
            Regex\every_match($html, '~<div class="chip[^"]*" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;">(.*?)</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string()], true)) ?? [],
            static fn (array $chip): array => [\strip_tags($chip[5]), new Box($f($chip[1]) * $pt, $f($chip[2]) * $pt, ($f($chip[1]) + $f($chip[3])) * $pt, ($f($chip[2]) + $f($chip[4])) * $pt)],
        );
        $refs = Vec\map(
            Regex\every_match($html, '~<span class="ref(?: off)?" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;[^"]*">([^<]*)</span>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string()], true)) ?? [],
            static fn (array $ref): array => [\html_entity_decode($ref[5], \ENT_QUOTES), new Box($f($ref[1]) * $pt, $f($ref[2]) * $pt, ($f($ref[1]) + $f($ref[3])) * $pt, ($f($ref[2]) + $f($ref[4])) * $pt)->grown(-1.0)],
        );
        foreach ($chips as [$text, $box]) {
            foreach ($refs as [$ref, $at]) {
                self::assertFalse($box->crosses($at), Str\format('%s: %s covers reference %s', $what, $text, $ref));
            }
        }
        $room = Regex\first_match($html, '~<div class="room(?: marked)?" style="left: ([-0-9.]+)mm;~', Type\shape([1 => Type\string()], true)) ?? self::fail('no room');
        $key = Regex\first_match($html, '~<div class="key-at" style="left: ([-0-9.]+)pt;~', Type\shape([1 => Type\string()], true)) ?? self::fail('no key');
        $keyLeft = $f($key[1]) - ($f($room[1]) + self::WALL_MM) * $pt;
        $marks = [...$chips, ...$refs];
        foreach (Regex\every_match(\rawurldecode($html), '~<polyline points="([^"]+)"~', Type\shape([1 => Type\string()], true)) ?? [] as $line) {
            $points = Vec\map(Str\split($line[1], ' '), static fn (string $pair): Point => new Point($f(Str\split($pair, ',')[0]), $f(Str\split($pair, ',')[1] ?? '0')));
            foreach ($points as $point) {
                self::assertLessThan($keyLeft, $point->x, $what . ': a line runs into the key');
            }
            foreach ($marks as [$text, $box]) {
                if ($box->grown(2.5)->contains($points[0])) {
                    continue;
                }
                foreach (Segment::path($points) as $segment) {
                    self::assertFalse($segment->cuts($box->grown(-0.5)), Str\format('%s: a line runs through %s', $what, $text));
                }
            }
        }
    }

    /** @return int how many feature names sit in the band above or below the plan, each at least 12 pt from the paper's edge, on a line of at most four bends */
    private function assertBandNamesOnThePaper(string $html, float $paperW, float $paperH, string $what): int
    {
        $pt = 72 / 25.4;
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $room = Regex\first_match($html, '~<div class="room(?: marked)?" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? self::fail('no room');
        $left = 36 + ($f($room[1]) + self::WALL_MM) * $pt;
        $top = 30 + ($f($room[2]) + self::WALL_MM) * $pt;
        $roomH = ($f($room[4]) - 0.8) * $pt;
        $lines = Vec\map(
            Regex\every_match(\rawurldecode($html), '~<polyline points="([^"]+)"~', Type\shape([1 => Type\string()], true)) ?? [],
            static fn (array $line): array => Vec\map(Str\split($line[1], ' '), static fn (string $pair): Point => new Point($f(Str\split($pair, ',')[0]), $f(Str\split($pair, ',')[1] ?? '0'))),
        );
        $banded = 0;
        foreach (Regex\every_match($html, '~<div class="chip[^"]*" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;">(.*?)</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string()], true)) ?? [] as $chip) {
            $box = new Box($f($chip[1]) * $pt, $f($chip[2]) * $pt, ($f($chip[1]) + $f($chip[3])) * $pt, ($f($chip[2]) + $f($chip[4])) * $pt);
            $above = $box->y1 < 0.0;
            if (!$above && $box->y0 <= $roomH) {
                continue;
            }
            $text = \strip_tags($chip[5]);
            ++$banded;
            self::assertGreaterThanOrEqual(12.0, $left + $box->x0, $what . ': ' . $text . ' 12 pt from the paper\'s left edge');
            self::assertLessThanOrEqual($paperW - 12.0, $left + $box->x1, $what . ': ' . $text . ' 12 pt from the paper\'s right edge');
            self::assertGreaterThanOrEqual(12.0, $top + $box->y0, $what . ': ' . $text . ' 12 pt from the paper\'s top edge');
            self::assertLessThanOrEqual($paperH - 12.0, $top + $box->y1, $what . ': ' . $text . ' 12 pt from the paper\'s foot');
            $edge = $above ? $box->y1 : $box->y0;
            $line = Iter\search($lines, static fn (array $one): bool => Math\abs($one[0]->y - $edge) < 0.6 && $one[0]->x > $box->x0 && $one[0]->x < $box->x1) ?? self::fail($what . ': ' . $text . ' has no line');
            self::assertLessThanOrEqual(4, Iter\count($line) - 2, $what . ': ' . $text . '\'s line bends more than four times');
        }

        return $banded;
    }

    private function twentyFeatures(): void
    {
        foreach ([[RoomFeatureKind::Stage, 3900, 230, 1200, 400, 0], [RoomFeatureKind::DanceFloor, 3900, 2400, 1500, 1100, 0], [RoomFeatureKind::Bar, 900, 160, 600, 100, 0], [RoomFeatureKind::Bar, 6900, 160, 600, 100, 0], [RoomFeatureKind::Bar, 50, 2400, 600, 100, 90], [RoomFeatureKind::Bar, 7750, 2400, 600, 100, 90], [RoomFeatureKind::Exit, 15, 1100, 200, 30, 90], [RoomFeatureKind::Exit, 15, 3900, 200, 30, 90], [RoomFeatureKind::Exit, 7785, 1100, 200, 30, 90], [RoomFeatureKind::Exit, 7785, 3900, 200, 30, 90], [RoomFeatureKind::Exit, 2400, 4885, 200, 30, 0], [RoomFeatureKind::Exit, 5400, 4885, 200, 30, 0], [RoomFeatureKind::Pillar, 1800, 1300, 60, 60, 0], [RoomFeatureKind::Pillar, 3600, 1300, 60, 60, 0], [RoomFeatureKind::Pillar, 6000, 1300, 60, 60, 0], [RoomFeatureKind::Pillar, 1800, 3500, 60, 60, 0], [RoomFeatureKind::Pillar, 3600, 3500, 60, 60, 0], [RoomFeatureKind::Pillar, 6000, 3500, 60, 60, 0], [RoomFeatureKind::Area, 2400, 230, 400, 200, 0], [RoomFeatureKind::Area, 5400, 230, 400, 200, 0]] as $i => [$kind, $x, $y, $w, $l, $turn]) {
            $this->feature($kind, [4 => 'West bar', 5 => 'East bar', 18 => 'Cake table', 19 => 'Photo booth'][$i] ?? null, RoomFeatureKind::Pillar === $kind ? FeatureShape::Oval : FeatureShape::Rectangle, $w, $l, $x, $y, $turn);
        }
    }

    private function feature(RoomFeatureKind $kind, ?string $name, FeatureShape $shape, int $widthCm, int $lengthCm, int $xCm, int $yCm, int $rotation = 0): string
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $plan = self::service(SeatingPlanRepository::class)->findOneForEvent($event) ?? self::fail('no plan');
        $feature = new SeatingFeature($plan, $kind, $name, $shape, $widthCm, $lengthCm, $xCm, $yCm, null);
        $feature->setRotation($rotation);
        self::em()->persist($feature);
        self::em()->flush();

        return $feature->getId()->toRfc4122();
    }

    /**
     * sc-145401: the names a part page draws, each chip's lines in order; drawn, so read from the page's layers rather than its text.
     *
     * @return list<string>
     */
    private function partNames(string $section): array
    {
        $drawn = Str\join(Vec\map(Regex\every_match($section, "~url\\('data:image/svg\\+xml,([^']*)'\\)~", Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => \rawurldecode($one[1])), '');

        return Vec\map(Regex\every_match($drawn, '~<text [^>]*font-size="12" font-weight="600"[^>]*>([^<]*)</text>~', Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => \html_entity_decode($one[1], \ENT_QUOTES));
    }

    /** sc-149337: on a part page every reference sits inside its part on each side that meets another part, 1 pt clear of the match line (sc-155551), and the part's own items end at the strip there, short of the key and the scale bar. */
    private function assertKeptToItsPart(string $section, Box $cell, int $roomW, int $roomL, string $what): void
    {
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $width = $f((Regex\first_match($section, '~<div class="room bare" style="left: [-0-9.]+mm; top: [-0-9.]+mm; width: ([0-9.]+)mm;~', Type\shape([1 => Type\string()], true)) ?? self::fail('no part'))[1]);
        $cm = $roomW / $width;
        $pt = 25.4 / 72 * $cm;
        foreach (Regex\every_match($section, '~<span class="ref( off)?" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;[^"]*">([^<]*)</span>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string(), 6 => Type\string()], true)) ?? [] as $ref) {
            $drawn = new Box($f($ref[2]) * $cm, $f($ref[3]) * $cm, ($f($ref[2]) + $f($ref[4])) * $cm, ($f($ref[3]) + $f($ref[5])) * $cm);
            $box = '' === $ref[1] ? $drawn->grown($pt) : $drawn;
            $named = $what . ': ' . \html_entity_decode($ref[6], \ENT_QUOTES);
            self::assertTrue($cell->x0 < 1 || $box->x0 >= $cell->x0 - 0.5, $named . ' within 1 pt of the match line on the left');
            self::assertTrue($cell->y0 < 1 || $box->y0 >= $cell->y0 - 0.5, $named . ' within 1 pt of the match line above');
            self::assertTrue($cell->x1 > $roomW - 1 || $box->x1 <= $cell->x1 + 0.5, $named . ' within 1 pt of the match line on the right');
            self::assertTrue($cell->y1 > $roomL - 1 || $box->y1 <= $cell->y1 + 0.5, $named . ' within 1 pt of the match line below');
        }
        $clips = Regex\every_match($section, '~<div class="clip" style="left: ([-0-9.]+)pt; top: ([-0-9.]+)pt; width: ([0-9.]+)pt; height: ([0-9.]+)pt;">~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? [];
        self::assertCount(2, $clips, $what . ': the grey items\' clip and the part\'s own');
        $own = $clips[1];
        $scale = Regex\first_match($section, '~<p class="scale" style="left: [-0-9.]+mm; top: ([-0-9.]+)mm;~', Type\shape([1 => Type\string()], true)) ?? self::fail('no scale bar');
        $key = Regex\first_match($section, '~<div class="key-at" style="left: ([-0-9.]+)pt;~', Type\shape([1 => Type\string()], true)) ?? self::fail('no key');
        if ($cell->y1 < $roomL - 1) {
            self::assertLessThan($f($scale[1]) * 72 / 25.4, $f($own[2]) + $f($own[4]), $what . ': its own items run onto the scale bar');
        }
        if ($cell->x1 < $roomW - 1) {
            self::assertLessThan($f($key[1]), $f($own[1]) + $f($own[3]), $what . ': its own items run onto the key');
        }
    }

    /** sc-149337: on every part page each match line's name, as drawn, covers no reference, no reference's line and no feature's name. */
    private function assertMatchNamesClear(string $html, string $language): void
    {
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $pt = 72 / 25.4;
        $sections = Vec\map(Regex\every_match($html, '~<section class="sheet"[^>]*>(.*?)</section>~s', Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => $one[1]);
        foreach (Vec\drop($sections, 1) as $at => $section) {
            $what = $language . ' Part ' . Str\chr(65 + $at) . ': ';
            $own = Regex\replace($section, '~<div class="clip".*?(?=<div class="room bare")~s', '');
            $rooms = Regex\every_match($own, '~<div class="room bare" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm;~', Type\shape([1 => Type\string(), 2 => Type\string()], true)) ?? [];
            $room = Iter\last($rooms) ?? self::fail($what . 'no part');
            $ox = $f($room[1]) * $pt + 36;
            $oy = $f($room[2]) * $pt + 30;
            $drawn = Str\join(Vec\map(Regex\every_match($section, "~url\\('data:image/svg\\+xml,([^']*)'\\)~", Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => \rawurldecode($one[1])), '');
            $names = Regex\every_match($drawn, '~<text x="([-0-9.]+)" y="([-0-9.]+)"[^>]* font-size="8.00" font-weight="700" text-anchor="middle"( transform="rotate[^"]*")? fill="#000">([^<]+ [A-I])</text>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? [];
            self::assertNotSame([], $names, $what . 'no match line\'s name');
            $refs = Vec\map(
                Regex\every_match($section, '~<span class="ref( off)?" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string()], true)) ?? [],
                static function (array $ref) use ($f, $pt, $ox, $oy): Box {
                    $box = new Box($ox + $f($ref[2]) * $pt, $oy + $f($ref[3]) * $pt, $ox + ($f($ref[2]) + $f($ref[4])) * $pt, $oy + ($f($ref[3]) + $f($ref[5])) * $pt);

                    return '' === $ref[1] ? $box : $box->grown(-1.0);
                },
            );
            $lines = Vec\flat_map(
                Regex\every_match($drawn, '~<polyline points="([^"]+)" fill="none" stroke="#000" stroke-width="0.75"/><circle cx="[-0-9.]+" cy="[-0-9.]+" r="1.6" fill="#000" stroke="#fff"~', Type\shape([1 => Type\string()], true)) ?? [],
                static fn (array $line): array => Segment::path(Vec\map(Str\split($line[1], ' '), static fn (string $pair): Point => new Point($ox + $f(Str\split($pair, ',')[0]), $oy + $f(Str\split($pair, ',')[1] ?? '0')))),
            );
            $chips = Vec\map(
                Regex\every_match($drawn, '~<rect x="([-0-9.]+)" y="([-0-9.]+)" width="([0-9.]+)" height="([0-9.]+)" rx="3" fill="#fff"~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? [],
                static fn (array $chip): Box => new Box($f($chip[1]), $f($chip[2]), $f($chip[1]) + $f($chip[3]), $f($chip[2]) + $f($chip[4])),
            );
            foreach ($names as [, $x, $y, $turn, $name]) {
                $name = \html_entity_decode($name, \ENT_QUOTES);
                $long = InstrumentSans::width($name, 8.0) * 1.04;
                $middle = $f($y) - 8 * 0.35;
                $box = '' === $turn ? Box::around($f($x), $middle, $long, 8.0) : Box::around($f($x), $middle, 8.0, $long);
                self::assertFalse(Iter\any($refs, $box->crosses(...)), $what . $name . ' covers a reference');
                self::assertFalse(Iter\any($lines, static fn (Segment $line): bool => $line->cuts($box)), $what . $name . ' covers a reference\'s line');
                self::assertFalse(Iter\any($chips, $box->crosses(...)), $what . $name . ' covers a feature\'s name');
            }
        }
    }

    /** @return array{string, Box} the part a part page draws, by its letter and its cell in centimetres, read off its key plan */
    private function partCell(string $section, int $roomWCm): array
    {
        $drawn = Str\join(Vec\map(Regex\every_match($section, "~url\\('data:image/svg\\+xml,([^']*)'\\)~", Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => \rawurldecode($one[1])), '');
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $cells = Regex\every_match($drawn, '~<rect x="([-0-9.]+)" y="([-0-9.]+)" width="([0-9.]+)" height="([0-9.]+)" fill="(#000|#fff)" stroke="#000" stroke-width="0.5"/><text [^>]*>([A-Z]+)</text>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string(), 6 => Type\string()], true)) ?? self::fail('no key plan');
        $x0 = Math\min(Vec\map($cells, static fn (array $one): float => $f($one[1])));
        $y0 = Math\min(Vec\map($cells, static fn (array $one): float => $f($one[2])));
        $x1 = Math\max(Vec\map($cells, static fn (array $one): float => $f($one[1]) + $f($one[3])));
        $k = ($x1 - $x0) / $roomWCm;
        $mine = Iter\first(Vec\filter($cells, static fn (array $one): bool => '#000' === $one[5])) ?? self::fail('no part marked on the key plan');

        return [$mine[6], new Box(($f($mine[1]) - $x0) / $k, ($f($mine[2]) - $y0) / $k, ($f($mine[1]) + $f($mine[3]) - $x0) / $k, ($f($mine[2]) + $f($mine[4]) - $y0) / $k)];
    }

    /** Three rows of round tables wall to wall along a 44 m gallery, as the demo's widePlan. */
    private function longGallery(): void
    {
        foreach ([180, 680] as $y) {
            for ($x = 250; $x + 125 <= 4400; $x += 520) {
                $table = self::em()->find(SeatingTable::class, $this->addTable(8)) ?? self::fail('no table');
                $table->moveTo($x, $y);
                self::em()->flush();
            }
        }
    }

    /** @return list<string> the wall each Exit's name sits beyond, for every Exit named in the margin */
    private function exitsInTheMargin(string $html): array
    {
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $room = Regex\first_match($html, '~<div class="room marked" style="left: [-0-9.]+mm; top: [-0-9.]+mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;~', Type\shape([1 => Type\string(), 2 => Type\string()], true)) ?? self::fail('no room');
        [$w, $h] = [$f($room[1]), $f($room[2])];
        $walls = [];
        foreach (Regex\every_match($html, '~<div class="chip exit" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;">~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? [] as $chip) {
            [$x0, $y0, $x1, $y1] = [$f($chip[1]), $f($chip[2]), $f($chip[1]) + $f($chip[3]), $f($chip[2]) + $f($chip[4])];
            $wall = match (true) {
                $y0 >= $h => 'bottom',
                $y1 <= 0 => 'top',
                $x1 <= 0 => 'left',
                $x0 >= $w => 'right',
                default => null,
            };
            if (null !== $wall) {
                $walls[] = $wall;
            }
        }

        return $walls;
    }

    /** The demo's crowded sample (?state=paperFeaturesCrowded) without its sections, which the build keys: its ten tables where it puts them, named and filled as it fills them, and its features with the bar 500 × 80 cm at 2050, 1200. */
    private function crowdedSample(): void
    {
        $this->startPlan();
        $tables = [[420, 620, 10], [810, 620, 10], [1200, 620, 8], [1590, 620, 8], [1980, 620, 10], [420, 1020, 9], [810, 1020, 7], [1200, 1020, 5], [1590, 1020, 6], [1980, 1020, 0]];
        foreach ($tables as $i => [$x, $y, $taken]) {
            $id = 8 === $i ? $this->addShape('rectangular') : $this->addTable();
            $this->patch($id, ['name' => 'Table ' . ($i + 1), ...(8 === $i ? ['seats' => 8, 'endSeats' => 2, 'widthCm' => 240, 'lengthCm' => 76] : ['widthCm' => 180]), ...(2 === $i ? ['unusableSeats' => [7]] : [])]);
            (self::em()->find(SeatingTable::class, $id) ?? self::fail('no table'))->moveTo($x, $y);
            self::em()->flush();
            foreach (Vec\take(Vec\filter(Vec\range(1, 10), static fn (int $n): bool => 2 !== $i || 7 !== $n), $taken) as $seat) {
                $this->seat($this->guest('Guest ' . ($i + 1) . '-' . $seat), $id, $seat);
            }
        }
        $this->feature(RoomFeatureKind::Stage, null, FeatureShape::Rectangle, 600, 300, 400, 200);
        $this->feature(RoomFeatureKind::DanceFloor, null, FeatureShape::Rectangle, 600, 300, 1350, 1360);
        $this->feature(RoomFeatureKind::Bar, null, FeatureShape::Rectangle, 500, 80, 2050, 1200);
        $this->feature(RoomFeatureKind::Exit, null, FeatureShape::Rectangle, 160, 30, 15, 620, 90);
        $this->feature(RoomFeatureKind::Exit, null, FeatureShape::Rectangle, 160, 30, 2385, 620, 90);
        $this->feature(RoomFeatureKind::Pillar, '', FeatureShape::Oval, 50, 50, 1005, 820);
        $this->feature(RoomFeatureKind::Area, 'Cake table', FeatureShape::Rectangle, 150, 150, 2200, 260);
    }

    /** qa8's plan on sc-130542 (#143586), laid as a grid: 200 four-seat tables of 40 cm in the 40 m × 26 m room, 20 across and 10 down, this far apart edge to edge; at 56 cm nine parts cannot place every reference, at 57 cm they can. */
    private function tablesApart(int $apartCm): void
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $plan = self::service(SeatingPlanRepository::class)->findOneForEvent($event) ?? self::fail('no plan');
        $pitch = SeatingTable::SIZE_MINIMUM_CM + $apartCm;
        $left = Math\div($plan->getWidthCm() - 19 * $pitch, 2);
        $top = Math\div($plan->getLengthCm() - 9 * $pitch, 2);
        foreach (Vec\range(0, 199) as $at) {
            $table = new SeatingTable($plan, 'Table ' . ($at + 1), NameNormaliser::key('Table ' . ($at + 1)), TableShape::Round, $left + ($at % 20) * $pitch, $top + Math\div($at, 20) * $pitch, null);
            $table->lay(TableShape::Round, 4, SeatingTable::SIZE_MINIMUM_CM, SeatingTable::SIZE_MINIMUM_CM, 0, 0, []);
            self::em()->persist($table);
        }
        self::em()->flush();
        self::em()->clear();
    }

    /** The demo's banquetHall (sc-158577): four rows of ten rectangular tables of 1 m by 76 cm with 4 seats, joined end to end in the middle of the room, Table 1 at the top left. */
    private function banquet(): void
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $plan = self::service(SeatingPlanRepository::class)->findOneForEvent($event) ?? self::fail('no plan');
        $left = Math\div($plan->getWidthCm() - 9 * 100, 2);
        $top = Math\div($plan->getLengthCm() - 3 * 260, 2);
        foreach (Vec\range(0, 39) as $at) {
            $table = new SeatingTable($plan, 'Table ' . ($at + 1), NameNormaliser::key('Table ' . ($at + 1)), TableShape::Rectangular, $left + ($at % 10) * 100, $top + Math\div($at, 10) * 260, null);
            $table->lay(TableShape::Rectangular, 4, 100, 76, 0, 0, []);
            self::em()->persist($table);
        }
        self::em()->flush();
        self::em()->clear();
    }

    /** The demo's gridHall: four-seat tables of 40 cm this far apart centre to centre, across the room 70 cm in from its walls and centred in it. */
    private function tablesOnAGrid(int $pitchCm): void
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $plan = self::service(SeatingPlanRepository::class)->findOneForEvent($event) ?? self::fail('no plan');
        $cols = Math\div($plan->getWidthCm() - 140, $pitchCm) + 1;
        $rows = Math\div($plan->getLengthCm() - 140, $pitchCm) + 1;
        $left = Math\div($plan->getWidthCm() - ($cols - 1) * $pitchCm, 2);
        $top = Math\div($plan->getLengthCm() - ($rows - 1) * $pitchCm, 2);
        foreach (Vec\range(0, $cols * $rows - 1) as $at) {
            $table = new SeatingTable($plan, 'Table ' . ($at + 1), NameNormaliser::key('Table ' . ($at + 1)), TableShape::Round, $left + ($at % $cols) * $pitchCm, $top + Math\div($at, $cols) * $pitchCm, null);
            $table->lay(TableShape::Round, 4, SeatingTable::SIZE_MINIMUM_CM, SeatingTable::SIZE_MINIMUM_CM, 0, 0, []);
            self::em()->persist($table);
        }
        self::em()->flush();
        self::em()->clear();
    }

    private function nameTheEvent(string $name): void
    {
        self::service(Connection::class)->executeStatement('UPDATE events SET name = :name WHERE id = :id', ['name' => $name, 'id' => $this->eventId]);
        self::em()->clear();
    }

    /** sc-144352: en, es, fr and pt print the plan on the same grid, each part with the same items, everything at the same scale, as the PDF and as the .zip, each within the time. */
    private function assertTheSamePartsInEveryLanguage(?int $parts): void
    {
        $english = null;
        foreach (['en', 'es', 'fr', 'pt'] as $language) {
            $started = \microtime(true);
            $printed = $this->partsIn($language);
            self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, $language);
            $this->assertPartsClear(self::service(ScriptedRenderMaker::class)->html ?? '', 200);
            if (null !== $parts) {
                self::assertCount($parts, $printed['keys'], $language . ': an overview and Parts A to ' . Str\chr(64 + $parts));
            }
            $printed['made'] = '';
            $english ??= $printed;
            self::assertSame($english, $printed, $language . ': the same grid, the same items on each part and the same scale as in English');

            $started = \microtime(true);
            $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=a4&format=png', language: $language);
            self::assertLessThan(self::PRINT_TIME_LIMIT, \microtime(true) - $started, $language . ' as the Image');
            self::assertSame(200, $this->statusCode(), $language . ' as the Image');
            $file = Filesystem\create_temporary_file(null, 'parts');
            File\write($file, (string) $this->client->getResponse()->getContent());
            $archive = new ZipArchive();
            self::assertTrue($archive->open($file), $language);
            try {
                self::assertSame(1 + Iter\count($printed['keys']), $archive->numFiles, $language . ': a page for the overview and each part in the .zip');
            } finally {
                $archive->close();
                Filesystem\delete_file($file);
            }
        }
    }

    /**
     * A plan in parts as one language prints it on A4.
     *
     * @return array{keys: list<list<string>>, bars: list<string>, edges: list<string>, made: string} each part page's key names, every page's 5 m bar, the overview's dashed part edges, and the as-of line
     */
    private function partsIn(string $language): array
    {
        $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=a4', language: $language);
        self::assertSame(200, $this->statusCode(), $language);
        $html = self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html');
        $sections = Vec\map(Regex\every_match($html, '~<section class="sheet"[^>]*>(.*?)</section>~s', Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => $one[1]);
        self::assertGreaterThan(2, Iter\count($sections), $language . ': a plan in parts');
        $of = /** @param non-empty-string $pattern */ static fn (string $markup, string $pattern): array => Vec\map(Regex\every_match($markup, $pattern, Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => $one[1]);

        return [
            'keys' => Vec\map(Vec\drop($sections, 1), fn (string $section): array => Vec\keys($this->keyNames($section))),
            'bars' => Vec\map($sections, static fn (string $section): string => $of($section, '~<p class="scale"[^>]*><i style="width: ([0-9.]+)mm"~')[0] ?? self::fail($language . ': no scale bar')),
            'edges' => $of($sections[0], '~<line ([^>]*) stroke="#000" stroke-width="1.2" stroke-dasharray="4 3"/>~'),
            'made' => $of($sections[0], '~<p class="as-of">([^<]*)</p>~')[0] ?? self::fail($language . ': no as-of line'),
        ];
    }

    /** qa2's plan on sc-155551 (the demo's cut hall): Tables 201 and 202, 2.4 m and 12 seats, on the 2 × 2 grid's upright and level cuts, then dev2's 200 tables of 40 cm added round them. */
    private function tablesOnTheCuts(): void
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $plan = self::service(SeatingPlanRepository::class)->findOneForEvent($event) ?? self::fail('no plan');
        $tables = [];
        foreach ([201 => [3000, 1000], 202 => [4500, 2000]] as $n => [$x, $y]) {
            $table = new SeatingTable($plan, 'Table ' . $n, NameNormaliser::key('Table ' . $n), TableShape::Round, $x, $y, null);
            $table->lay(TableShape::Round, 12, 240, 240, 0, 0, []);
            self::em()->persist($table);
            $tables[] = $table;
        }
        self::em()->flush();
        $this->addFortyCentimetreTables(200, $tables);
    }

    /**
     * Named "Table {n}" and set where Add table sets a table, at the room's centre or the nearest free floor, but already 40 cm with 4 seats: Add table itself piles a full floor's tables on the centre until sc-126260.
     *
     * @param list<SeatingTable> $tables already on the floor, in the way of those added
     */
    private function addFortyCentimetreTables(int $count, array $tables = []): void
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $plan = self::service(SeatingPlanRepository::class)->findOneForEvent($event) ?? self::fail('no plan');
        for ($n = 1; $n <= $count; ++$n) {
            $table = new SeatingTable($plan, 'Table ' . $n, NameNormaliser::key('Table ' . $n), TableShape::Round, Math\div($plan->getWidthCm(), 2), Math\div($plan->getLengthCm(), 2), null);
            $table->lay(TableShape::Round, 4, SeatingTable::SIZE_MINIMUM_CM, SeatingTable::SIZE_MINIMUM_CM, 0, 0, []);
            [$x, $y] = FloorGeometry::nearestFree($table, $tables, [], $plan, Math\div($plan->getWidthCm(), 2), Math\div($plan->getLengthCm(), 2));
            $table->moveTo($x, $y);
            self::em()->persist($table);
            $tables[] = $table;
        }
        self::em()->flush();
        self::em()->clear();
    }

    /**
     * sc-124567's document: an overview with no reference, then part pages each at one scale, whose references sit clear on their tops or on their lines, each item's on exactly one page and in exactly one key, the page's own.
     *
     * @return int how many pages
     */
    private function assertPartsClear(string $html, int $items): int
    {
        $sections = Vec\map(Regex\every_match($html, '~<section class="sheet"[^>]*>(.*?)</section>~s', Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => $one[1]);
        self::assertGreaterThan(2, Iter\count($sections));
        self::assertStringNotContainsString('<span class="ref', $sections[0], 'the overview carries no reference');
        self::assertStringNotContainsString('<div class="label', $sections[0], 'nor any name or count');
        $placed = [];
        $keyed = [];
        $widths = [];
        foreach (Vec\drop($sections, 1) as $section) {
            $own = Regex\replace($section, '~<div class="clip".*?(?=<div class="room bare")~s', '');
            $refs = Vec\values($this->assertReferencesClear($own));
            $keys = Vec\map(Regex\every_match($section, '~<td class="r">([^<]*)</td>~', Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => \html_entity_decode($one[1], \ENT_QUOTES));
            self::assertSame(Vec\sort($refs), Vec\sort($keys), 'the page keys the references on it');
            $placed = [...$placed, ...$refs];
            $keyed = [...$keyed, ...$keys];
            $widths[] = (Regex\first_match($section, '~<div class="room bare" style="left: [-0-9.]+mm; top: [-0-9.]+mm; width: ([0-9.]+)mm;~', Type\shape([1 => Type\string()], true)) ?? self::fail('no part'))[1];
        }
        self::assertCount($items, $placed);
        self::assertCount($items, Dict\unique($placed), 'each reference on one page');
        self::assertCount($items, Dict\unique($keyed), 'each item in one key');
        self::assertCount(1, Dict\unique($widths), 'every part page at one scale');
        $this->assertNothingUnderSevenPoints($html);

        return Iter\count($sections);
    }

    /**
     * sc-130542: on every page of a plan in parts, the as-of line and the head's rule under it sit above the room's wall, however many lines the head takes.
     *
     * @return list<array{text: string, xMin: float, yMin: float, xMax: float, yMax: float, width: float}> the overview's words
     */
    private function assertHeadsAboveTheRoom(string $language, string $asOf): array
    {
        $this->as($this->owner, 'POST', $this->path('floor-plan') . '?paper=a4', language: $language);
        self::assertSame(200, $this->statusCode(), $language);
        $pdf = (string) $this->client->getResponse()->getContent();
        $html = self::service(ScriptedRenderMaker::class)->html ?? '';
        $sections = Vec\map(Regex\every_match($html, '~<section class="sheet"[^>]*>(.*?)</section>~s', Type\shape([1 => Type\string()], true)) ?? [], static fn (array $one): string => $one[1]);
        $pages = $this->pageWords($pdf);
        self::assertGreaterThan(2, Iter\count($sections), $language . ': a plan in parts');
        self::assertCount(Iter\count($sections), $pages, $language);
        foreach ($sections as $n => $section) {
            $wall = 0 === $n
                ? 30 + $this->verticals($section)[0] / (25.4 / 72)
                : 30 + Type\float()->coerce((Regex\first_match($section, '~<div class="clip" style="left: [-0-9.]+pt; top: ([-0-9.]+)pt;~', Type\shape([1 => Type\string()], true)) ?? self::fail('no part'))[1]);
            $made = Iter\first(Vec\filter($pages[$n], static fn (array $word): bool => $asOf === $word['text'])) ?? self::fail($language . ': no as-of line on page ' . ($n + 1));
            self::assertLessThanOrEqual($wall, $made['yMax'] + 10 + 1.5, $language . ': the as-of line and the head\'s rule above the room on page ' . ($n + 1));
        }

        return $pages[0];
    }

    private function assertZipOfPages(string $zip, int $pages): void
    {
        self::assertSame('application/zip', $this->client->getResponse()->headers->get('Content-Type'));
        self::assertStringContainsString(\rawurlencode('Owambe – Floor plan.zip'), (string) $this->client->getResponse()->headers->get('Content-Disposition'));
        $file = Filesystem\create_temporary_file(null, 'parts');
        File\write($file, $zip);
        $archive = new ZipArchive();
        self::assertTrue($archive->open($file));

        try {
            self::assertSame($pages, $archive->numFiles);
            $names = ['Owambe – Floor plan – Overview.png', ...Vec\map(Vec\range(0, $pages - 2), static fn (int $at): string => 'Owambe – Floor plan – Part ' . Str\chr(65 + $at) . '.png')];
            foreach ($names as $name) {
                $png = $archive->getFromName($name);
                self::assertIsString($png, $name);
                $size = \getimagesizefromstring($png);
                self::assertNotFalse($size, $name);
                self::assertEqualsWithDelta(3508, Math\maxva($size[0], $size[1]), 1, $name . ' at 300 dpi on A4, long');
                self::assertEqualsWithDelta(2480, Math\minva($size[0], $size[1]), 1, $name . ' at 300 dpi on A4, short, to the pixel the PDF page rounds to');
            }
        } finally {
            $archive->close();
            Filesystem\delete_file($file);
        }
    }

    /** QA's room on sc-5032 (#111625): 60 m by 40 m, and Table 1 to Table 120 of 10 seats each added with Add table. */
    private function crowdedHall(int $count = 120, int $seats = 10): void
    {
        $this->startPlan(6000, 4000);
        for ($i = 0; $i < $count; ++$i) {
            $this->addTable($seats);
        }
    }

    /**
     * Each name in the key, as the lines it prints on, after checking that no line is wider in Medium than the name column leaves it before the count.
     *
     * @return array<string, list<string>>
     */
    private function keyNames(string $html): array
    {
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $px = $f((Regex\first_match($html, '~<table class="item-key" style="font-size: ([0-9.]+)pt;~', Type\shape([1 => Type\string()], true)) ?? self::fail('not keyed'))[1]);
        $column = $f((Regex\first_match($html, '~<colgroup><col style="width: [0-9.]+pt;"><col style="width: ([0-9.]+)pt;">~', Type\shape([1 => Type\string()], true)) ?? self::fail('no name column'))[1]);
        $names = [];
        foreach (Regex\every_match($html, '~<td class="n">(.*?)</td>~', Type\shape([1 => Type\string()], true)) ?? [] as $cell) {
            $plain = Regex\replace($cell[1], '~<span class="noto">([^<]*)</span>~', '$1');
            $spans = Regex\every_match($plain, '~<span[^>]*>([^<]*)</span>~', Type\shape([1 => Type\string()], true));
            $lines = Vec\map(null === $spans ? [$plain] : Vec\map($spans, static fn (array $line): string => $line[1]), static fn (string $line): string => \normalizer_normalize(\html_entity_decode($line, \ENT_QUOTES)) ?: $line);
            foreach ($lines as $line) {
                self::assertLessThanOrEqual($column - 3.0 + 0.01, InstrumentSans::medium(Str\trim($line), $px), $line . ' touches its count');
            }
            $names[Str\join($lines, '')] = $lines;
        }

        return $names;
    }

    private function renameDirectly(string $from, string $to): void
    {
        $table = self::em()->getRepository(SeatingTable::class)->findOneBy(['name' => $from]) ?? self::fail('no ' . $from);
        $table->rename($to, NameNormaliser::key($to));
        self::em()->flush();
        self::em()->clear();
    }

    /**
     * Every reference as the markup places it, in points from the room's inside top-left: none crosses another, none covers another item's top or chair, one on a top sits on its own table's middle, and one off its item starts a line ending in a dot on its own table.
     *
     * @return array<string, string> each table's reference by its name
     */
    private function assertReferencesClear(string $html): array
    {
        $pt = 72 / 25.4;
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $tables = [];
        foreach (Regex\every_match($html, '~<div class="item table round" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;"><img class="outline" alt="([^"]*)"(.*?)</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string(), 6 => Type\string()], true)) ?? [] as $table) {
            $x = $f($table[1]) * $pt;
            $y = $f($table[2]) * $pt;
            $chairs = Vec\map(
                $this->seatMarks($table[6]),
                static fn (array $chair): array => [new Point($x + ($chair[1] + $chair[3] / 2) * $pt, $y + ($chair[2] + $chair[3] / 2) * $pt), $chair[3] / 2 * $pt],
            );
            $tables[] = [\html_entity_decode($table[5], \ENT_QUOTES), new Point($x + $f($table[3]) / 2 * $pt, $y + $f($table[4]) / 2 * $pt), $f($table[3]) / 2 * $pt, $chairs];
        }
        self::assertNotSame([], $tables, 'no table');
        $refs = Vec\map(
            Regex\every_match($html, '~<span class="ref( off)?" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;[^"]*">([^<]*)</span>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string(), 6 => Type\string()], true)) ?? [],
            static function (array $ref) use ($f, $pt): array {
                $box = new Box($f($ref[2]) * $pt, $f($ref[3]) * $pt, ($f($ref[2]) + $f($ref[4])) * $pt, ($f($ref[3]) + $f($ref[5])) * $pt);

                return [\html_entity_decode($ref[6], \ENT_QUOTES), '' !== $ref[1] ? $box->grown(-1.0) : $box, '' !== $ref[1]];
            },
        );
        $lines = Vec\map(
            Regex\every_match(\rawurldecode($html), '~<polyline points="([^"]+)" fill="none" stroke="#000" stroke-width="0.75"/><circle cx="([-0-9.]+)" cy="([-0-9.]+)" r="1.6" fill="#000" stroke="#fff"~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string()], true)) ?? [],
            static fn (array $line): array => [Vec\map(Str\split($line[1], ' '), static fn (string $pair): Point => new Point($f(Str\split($pair, ',')[0]), $f(Str\split($pair, ',')[1] ?? '0'))), new Point($f($line[2]), $f($line[3]))],
        );
        $at = static function (Point $p) use ($tables): ?int {
            foreach ($tables as $k => $table) {
                if (Math\abs($table[1]->x - $p->x) < 0.6 && Math\abs($table[1]->y - $p->y) < 0.6) {
                    return $k;
                }
            }

            return null;
        };
        $clear = static fn (Box $box, Point $c, float $r): bool => Math\sqrt(Math\maxva($box->x0 - $c->x, 0.0, $c->x - $box->x1) ** 2 + Math\maxva($box->y0 - $c->y, 0.0, $c->y - $box->y1) ** 2) >= $r;
        $this->assertReferencesApart($html);
        $named = [];

        foreach ($refs as $i => [$text, $box, $off]) {
            foreach ($refs as $j => [$other, $next]) {
                self::assertFalse($j > $i && $box->crosses($next), Str\format('%s crosses %s', $text, $other));
            }
            if ($off) {
                $line = Iter\search($lines, static fn (array $one): bool => $box->grown(2.5)->contains($one[0][0])) ?? self::fail($text . ' has no line');
                $own = $at($line[1]) ?? self::fail($text . '\'s line ends on no table\'s middle');
            } else {
                $own = $at($box->centre()) ?? self::fail($text . ' sits on no table\'s middle');
            }
            $named[$tables[$own][0]] = $text;
            foreach ($tables as $k => [$name, $centre, $r, $chairs]) {
                if ($k === $own && !$off) {
                    continue;
                }
                self::assertTrue($k === $own || $clear($box, $centre, $r), Str\format('%s covers %s\'s top', $text, $name));
                foreach ($chairs as [$chair, $cr]) {
                    self::assertTrue($clear($box, $chair, $cr), Str\format('%s covers a chair of %s', $text, $name));
                }
            }
        }

        return $named;
    }

    /** sc-158577: two references whose heights overlap keep half the reference size apart, measured between their boxes; one wholly above or below another may end 1 pt from it. */
    private function assertReferencesApart(string $html): void
    {
        $pt = 72 / 25.4;
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $refs = Vec\map(
            Regex\every_match($html, '~<span class="ref( off)?" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;[^"]*font-size: ([0-9.]+)pt;">([^<]*)</span>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string(), 6 => Type\string(), 7 => Type\string()], true)) ?? [],
            static function (array $ref) use ($f, $pt): array {
                $box = new Box($f($ref[2]) * $pt, $f($ref[3]) * $pt, ($f($ref[2]) + $f($ref[4])) * $pt, ($f($ref[3]) + $f($ref[5])) * $pt);

                return [\html_entity_decode($ref[7], \ENT_QUOTES), '' !== $ref[1] ? $box->grown(-1.0) : $box, $f($ref[6])];
            },
        );
        self::assertNotSame([], $refs, 'no reference');
        foreach ($refs as $i => [$text, $box, $px]) {
            foreach (Vec\drop($refs, $i + 1) as [$other, $next]) {
                $share = $box->y0 < $next->y1 - 0.05 && $next->y0 < $box->y1 - 0.05;
                $gap = Math\maxva($next->x0 - $box->x1, $box->x0 - $next->x1);
                self::assertFalse($share && $gap < $px / 2 - 0.05, Str\format('%s and %s share a line %.2f pt apart, under half of %.1f pt', $text, $other, $gap, $px));
            }
        }
    }

    /** A feature's name in the band above the plan, joined by a line from the name's foot to a dot on its own area, in a 60 m room. */
    private function assertNamedAboveThePlan(string $html, string $name, int $xCm, int $yCm, int $wCm, int $lCm, string $paper): void
    {
        $pt = 72 / 25.4;
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $room = Regex\first_match($html, '~<div class="room marked" style="left: [-0-9.]+mm; top: [-0-9.]+mm; width: ([0-9.]+)mm;~', Type\shape([1 => Type\string()], true)) ?? self::fail('no room');
        $s = $f($room[1]) * $pt / 6000;
        $chip = Regex\first_match($html, '~<div class="chip" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;">' . $name . '</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? self::fail($paper . ': no ' . $name);
        $box = new Box($f($chip[1]) * $pt, $f($chip[2]) * $pt, ($f($chip[1]) + $f($chip[3])) * $pt, ($f($chip[2]) + $f($chip[4])) * $pt);
        self::assertLessThan(0.0, $box->y1, $paper . ': ' . $name . ' sits above the plan');
        $area = new Box(($xCm - $wCm / 2) * $s, ($yCm - $lCm / 2) * $s, ($xCm + $wCm / 2) * $s, ($yCm + $lCm / 2) * $s);
        $lines = Regex\every_match(\rawurldecode($html), '~<polyline points="([^"]+)" fill="none" stroke="#000" stroke-width="0.75"/><circle cx="([-0-9.]+)" cy="([-0-9.]+)" r="1.6" fill="#000"/>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string()], true)) ?? [];
        $joined = Iter\any($lines, static function (array $line) use ($f, $box, $area): bool {
            $first = Str\split(Str\split($line[1], ' ')[0], ',');

            return Math\abs($f($first[1] ?? '0') - $box->y1) < 0.6 && $f($first[0]) > $box->x0 && $f($first[0]) < $box->x1 && $area->contains(new Point($f($line[2]), $f($line[3])));
        });
        self::assertTrue($joined, $paper . ': ' . $name . '\'s line runs from its foot to a dot on its area');
    }

    private function assertNothingUnderSevenPoints(string $html): void
    {
        foreach (Regex\every_match($html, '~font-size: ([0-9.]+)pt~', Type\shape([1 => Type\string()], true)) ?? [] as $size) {
            self::assertGreaterThanOrEqual(7.0, Type\float()->coerce($size[1]));
        }
    }

    private function assertKeyBesideThePlan(string $html): void
    {
        $pt = 72 / 25.4;
        $key = Regex\first_match($html, '~<div class="key-at" style="left: ([-0-9.]+)pt;~', Type\shape([1 => Type\string()], true)) ?? self::fail('no key');
        $room = Regex\first_match($html, '~<div class="room(?: marked)?" style="left: ([-0-9.]+)mm; top: [-0-9.]+mm; width: ([0-9.]+)mm;~', Type\shape([1 => Type\string(), 2 => Type\string()], true)) ?? self::fail('no room');

        self::assertGreaterThan((Type\float()->coerce($room[1]) + Type\float()->coerce($room[2]) + 0.8) * $pt, Type\float()->coerce($key[1]));
    }

    private function veraPdf(string $pdf): string
    {
        $file = Filesystem\create_temporary_file(null, 'seating') . '.pdf';
        File\write($file, $pdf);

        try {
            return Shell\execute('verapdf', ['--flavour', 'ua1', '--format', 'xml', $file]);
        } catch (Shell\Exception\FailedExecutionException $failed) {
            return $failed->getOutput();
        } finally {
            Filesystem\delete_file($file);
        }
    }

    private function pdf(string $document, string $query = ''): string
    {
        $this->as($this->owner, 'POST', $this->path($document) . $query);
        self::assertSame(200, $this->statusCode(), (string) $this->client->getResponse()->getContent());

        return (string) $this->client->getResponse()->getContent();
    }

    /** @return array{float, float} the top and height of the first box drawn in the markup, in millimetres */
    private function verticals(string $markup): array
    {
        $box = Regex\first_match($markup, '/top: (?<top>[-\d.]+)mm; width: [\d.]+mm; height: (?<height>[\d.]+)mm/', Type\shape(['top' => Type\string(), 'height' => Type\string()], true)) ?? self::fail('no box');

        return [Type\float()->coerce($box['top']), Type\float()->coerce($box['height'])];
    }

    private function printAtVenue(string $venue): string
    {
        self::service(Connection::class)->executeStatement('UPDATE events SET venue_name = :venue WHERE id = :id', ['venue' => $venue, 'id' => $this->eventId]);
        self::em()->clear();

        return $this->print('floor-plan', '?paper=a4');
    }

    private function leftOf(string $markup): float
    {
        return $this->measure($markup, '/left: (?<v>[-\d.]+)mm/');
    }

    private function widthOf(string $markup): float
    {
        return $this->measure($markup, '/width: (?<v>[-\d.]+)mm/');
    }

    /** @param non-empty-string $pattern */
    private function measure(string $markup, string $pattern): float
    {
        $found = Regex\first_match($markup, $pattern, Type\shape(['v' => Type\string()], true)) ?? self::fail('no ' . $pattern);

        return Type\float()->coerce($found['v']);
    }

    private function assertDemoSizes(string $html, string $paper): void
    {
        self::assertStringContainsString('.legend { position: absolute; left: 0; right: 0; font-size: 12pt; font-weight: 500; line-height: 1.3; }', $html, $paper . ': the legend at 12 pt, Medium');
        self::assertStringContainsString('.scale { position: absolute; margin: 0; font-size: 12pt; font-weight: 600;', $html, $paper . ': the scale\'s label at 12 pt, Semi-Bold');
        self::assertStringContainsString('font-size: 12pt; font-weight: 500; line-height: 1.3; color: #333; }', Str\split($html, '.foot {', 2)[1], $paper . ': the foot at 12 pt, Medium, in #333');
        self::assertStringContainsString('.room { position: absolute; border: 3pt solid #000;', $html, $paper . ': the wall at 3 pt');
        self::assertStringContainsString('<footer class="legend" style="bottom: 24.00pt;', $html, $paper . ': the legend 24 pt above a one-line foot');
        self::assertStringContainsString('<span class="number">Page 1 of 1</span></div>', $html, $paper);
        foreach (Regex\every_match(self::readable($html), '~<img class="outline"[^>]*? src="data:image/svg\+xml,<svg[^>]*><(?:ellipse|rect)[^>]*? stroke-width="([0-9.]+)"~', Type\shape([1 => Type\string()], true)) ?? [] as $outline) {
            self::assertLessThan(3.0, Type\float()->coerce($outline[1]) * 72 / 25.4, $paper . ': a table\'s outline is lighter than the wall');
        }
        $room = Str\split($html, '<div class="room', 2)[1];
        self::assertEqualsWithDelta($this->leftOf($room) + self::WALL_MM, $this->leftOf(Str\split($html, '<p class="scale"', 2)[1]), 0.02, $paper . ': the wall is drawn outside the room, so the room keeps its place');
    }

    private function roomTop(string $html): float
    {
        return $this->topOf($html, '<div class="room"') + self::WALL_MM;
    }

    private function roomBottom(string $html): float
    {
        return $this->roomTop($html) + $this->roomHeight($html);
    }

    private function roomHeight(string $html): float
    {
        return $this->verticals(Str\split($html, '<div class="room"', 2)[1])[1];
    }

    private function topOf(string $html, string $element): float
    {
        $found = Regex\first_match(Str\split($html, $element, 2)[1], '/top: (?<top>[-\d.]+)mm/', Type\shape(['top' => Type\string()], true)) ?? self::fail('no ' . $element);

        return Type\float()->coerce($found['top']);
    }

    private function assertPdfUa(string $pdf, string $what): void
    {
        $file = Filesystem\create_temporary_file(null, 'seating') . '.pdf';
        File\write($file, $pdf);

        try {
            $report = Shell\execute('verapdf', ['--flavour', 'ua1', '--format', 'xml', $file]);
        } catch (Shell\Exception\FailedExecutionException $failed) {
            $report = $failed->getOutput();
        } finally {
            Filesystem\delete_file($file);
        }

        self::assertStringContainsString('isCompliant="true"', $report, $what . ': ' . $report);
    }

    private function firstTable(): string
    {
        $plan = Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->plan())['seating'] ?? null)['plan'] ?? null);

        return Type\string()->coerce(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($plan['tables'])[0]['id'] ?? null);
    }

    private function pdfText(string $document): string
    {
        return $this->pdftotext($this->pdf($document));
    }

    private function pdftotext(string $pdf): string
    {
        $file = Filesystem\create_temporary_file(null, 'seating');
        File\write($file, $pdf);

        try {
            return Shell\execute('pdftotext', ['-layout', $file, '-']);
        } finally {
            Filesystem\delete_file($file);
        }
    }

    private function fonts(string $pdf): string
    {
        $file = Filesystem\create_temporary_file(null, 'seating');
        File\write($file, $pdf);

        try {
            return Shell\execute('pdffonts', [$file]);
        } finally {
            Filesystem\delete_file($file);
        }
    }

    private function pageCount(string $pdf): int
    {
        $file = Filesystem\create_temporary_file(null, 'seating');
        File\write($file, $pdf);

        try {
            return Type\int()->coerce(Str\trim(Str\before(Str\after(Shell\execute('pdfinfo', [$file]), 'Pages:') ?? '', "\n") ?? ''));
        } finally {
            Filesystem\delete_file($file);
        }
    }

    private function structText(string $pdf): string
    {
        $file = Filesystem\create_temporary_file(null, 'seating');
        File\write($file, $pdf);

        try {
            return Shell\execute('pdfinfo', ['-struct-text', $file]);
        } finally {
            Filesystem\delete_file($file);
        }
    }

    private function assertOneHeadInTheTags(string $pdf, string $title, string $paper): void
    {
        $file = Filesystem\create_temporary_file(null, 'seating');
        File\write($file, $pdf);

        try {
            $tags = Shell\execute('pdfinfo', ['-struct-text', $file]);
        } finally {
            Filesystem\delete_file($file);
        }

        self::assertCount(1, Regex\every_match($tags, '~^\s*H1\b~m') ?? [], $paper . ': the title is tagged once, not on every page: ' . $tags);
        self::assertCount(1, Regex\every_match($tags, '~' . $title . '~') ?? [], $paper . ': the head is read once: ' . $tags);
        $objects = Str\join(Vec\map(Regex\every_match($pdf, '~stream\r?\n(.*?)\r?\nendstream~s') ?? [], static fn (array $stream): string => \gzuncompress($stream[1]) ?: ''), "\n") . $pdf;
        self::assertCount(1, Regex\every_match($objects, '~/S\s*/H1\b~') ?? [], $paper . ': no H1 left outside the tree for a reader to find through the parent tree');
    }

    private function assertColumnHeadUnderTheHeadOnEveryPage(string $pdf, string $paper): void
    {
        $gaps = Vec\map($this->pageWords($pdf), static function (array $words): float {
            $top = static fn (string $text): float => (Iter\first(Vec\filter($words, static fn (array $word): bool => $text === $word['text'])) ?? self::fail('no ' . $text))['yMin'];

            return $top('Name') - $top('Who');
        });
        self::assertGreaterThan(2, Iter\count($gaps), $paper);
        foreach ($gaps as $index => $gap) {
            self::assertEqualsWithDelta($gaps[0], $gap, 0.5, $paper . ' page ' . ($index + 1) . ': the column head sits under the head as on page 1');
        }
    }

    /** @return list<list<array{text: string, xMin: float, yMin: float, xMax: float, yMax: float, width: float}>> the words on each page, in the order pdftotext reads them, with their boxes and the page's width in points */
    private function pageWords(string $pdf): array
    {
        $file = Filesystem\create_temporary_file(null, 'seating');
        File\write($file, $pdf);

        try {
            $html = Shell\execute('pdftotext', ['-bbox', $file, '-']);
        } finally {
            Filesystem\delete_file($file);
        }

        return Vec\map(
            Vec\values(Vec\filter(Str\split($html, '</page>'), static fn (string $page): bool => Str\contains($page, '<page '))),
            static function (string $page): array {
                $width = Type\float()->coerce((Regex\first_match($page, '~<page width="([0-9.]+)"~', Type\shape([1 => Type\string()], true)) ?? self::fail('no page'))[1]);

                return Vec\map(
                    Regex\every_match($page, '~<word xMin="([0-9.]+)" yMin="([0-9.]+)" xMax="([0-9.]+)" yMax="([0-9.]+)">([^<]*)</word>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string()], true)) ?? [],
                    static fn (array $match): array => ['text' => \html_entity_decode($match[5], \ENT_QUOTES | \ENT_XML1), 'xMin' => Type\float()->coerce($match[1]), 'yMin' => Type\float()->coerce($match[2]), 'xMax' => Type\float()->coerce($match[3]), 'yMax' => Type\float()->coerce($match[4]), 'width' => $width],
                );
            },
        );
    }

    private function pages(string $pdf): int
    {
        return Iter\count(Str\split($this->pdftotext($pdf), "\f")) - 1;
    }

    /** @return float the edge's side in points, once its drawing has shown a 1 pt ink line of a whole number of equal dashes on equal gaps, 4 to 3, filling the space's box */
    private function assertEvenDashes(string $svg, float $boxMm, string $what): float
    {
        $drawn = Regex\first_match($svg, '~viewBox="0 0 ([0-9.]+) [0-9.]+".*stroke="#000" stroke-width="1\\.0000" stroke-dasharray="([0-9.]+) ([0-9.]+)"~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string()], true)) ?? self::fail($what . ': no 1 pt dashed line');
        [$side, $dash, $gap] = [Type\float()->coerce($drawn[1]), Type\float()->coerce($drawn[2]), Type\float()->coerce($drawn[3])];
        $round = SpaceEdge::length($side) / ($dash + $gap);

        self::assertStringContainsString('A' . Str\format_number(0.175 * $side - 0.5, 4, '.', '') . ' ', $svg, $what . ': the line rounds the 17.5% corner');
        self::assertEqualsWithDelta(4 * ($side - 1 - 2 * (0.175 * $side - 0.5)) + 2 * Math\PI * (0.175 * $side - 0.5), $round * ($dash + $gap), 1e-2, $what . ': the dashes are worked from the 17.5% perimeter');

        self::assertEqualsWithDelta(Math\round($round), $round, 1e-3, $what . ': a whole number of dashes goes round');
        self::assertEqualsWithDelta(2.0 / 1.5, $dash / $gap, 1e-3, $what . ': dash and gap stretched alike');
        self::assertEqualsWithDelta($boxMm, $side * 25.4 / 72, 0.01, $what . ': the drawing is the space\'s own size');

        return $side;
    }

    private function print(string $document, string $query = '', string $language = 'en'): string
    {
        $this->as($this->owner, 'POST', $this->path($document) . $query, language: $language);

        return self::service(ScriptedRenderMaker::class)->html ?? self::fail('no html');
    }

    private function path(string $document): string
    {
        return '/api/events/' . $this->eventId . '/seating/print/' . $document;
    }

    private function plan(): string
    {
        return '/api/events/' . $this->eventId . '/seating-plan';
    }

    private function startPlan(int $width = 2400, int $length = 1800): void
    {
        $this->as($this->owner, 'POST', $this->plan(), ['roomName' => 'Main hall', 'widthCm' => $width, 'lengthCm' => $length]);
        self::assertSame(201, $this->statusCode());
    }

    /**
     * @param list<string>     $pages
     * @param non-empty-string $pattern
     */
    private static function pageOf(array $pages, string $pattern): int
    {
        $found = Vec\keys(Dict\filter($pages, static fn (string $page): bool => Regex\matches($page, $pattern)));
        self::assertCount(1, $found, $pattern . ' is on exactly one page');

        return $found[0];
    }

    private function seatFiveHundred(): void
    {
        $this->startPlan();
        $tables = Vec\map(Vec\range(1, 50), fn (int $_): string => $this->addTable());
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $seat = 0;
        foreach ($tables as $id) {
            $table = self::em()->find(SeatingTable::class, $id) ?? self::fail('no table');
            foreach (Vec\range(1, 10) as $chair) {
                $name = 'Guest ' . ++$seat . ' ' . self::NAMES[$seat % Iter\count(self::NAMES)];
                $guest = Guest::listed($event, $name, NameNormaliser::key($name), null, null, null, 'link-' . $seat, 'C' . $seat);
                self::em()->persist($guest);
                self::em()->persist(new SeatAssignment($guest, $table, $chair));
            }
        }
        self::em()->flush();
        self::em()->clear();
    }

    private function addTable(int $seats = 10): string
    {
        $body = $this->as($this->owner, 'POST', $this->plan() . '/tables', ['shape' => 'round']);
        $id = Type\string()->coerce($body['tableId'] ?? null);

        if (10 !== $seats) {
            $this->patch($id, ['seats' => $seats]);
        }

        return $id;
    }

    private function addShape(string $shape): string
    {
        $body = $this->as($this->owner, 'POST', $this->plan() . '/tables', ['shape' => $shape]);

        return Type\string()->coerce($body['tableId'] ?? null);
    }

    private function addPlace(string $kind, string $key, ?int $seats = null): void
    {
        $body = $this->as($this->owner, 'POST', $this->plan() . '/' . $kind);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        if (null !== $seats) {
            $this->patchKind($kind, Type\string()->coerce($body[$key] ?? null), ['seats' => $seats]);
        }
    }

    /** @param array<string, mixed> $fields */
    private function patchKind(string $kind, string $id, array $fields): void
    {
        $plan = Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->plan())['seating'] ?? null)['plan'] ?? null);
        $version = 1;
        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($plan['seats' === $kind ? 'singleSeats' : $kind]) as $item) {
            if ($item['id'] === $id) {
                $version = Type\int()->coerce($item['version']);
            }
        }
        $this->as($this->owner, 'PATCH', $this->plan() . '/' . $kind . '/' . $id, $fields, '"' . $version . '"');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function planVersion(): int
    {
        $plan = Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->plan())['seating'] ?? null)['plan'] ?? null);

        return Type\int()->coerce($plan['version']);
    }

    private function assertHeadTableChairsShareOneSide(string $html): void
    {
        $found = false;
        foreach (Regex\every_match($html, '~<div class="item table long" style="[^"]*">(.*?)</div>~s') ?? [] as $table) {
            $tops = Vec\map(Vec\filter($this->seatMarks($table[1]), static fn (array $seat): bool => Str\starts_with($seat[0], 'chair ')), static fn (array $seat): string => Str\format_number($seat[2], 2));

            if (4 === Iter\count($tops) && 1 === Iter\count(Vec\unique($tops))) {
                $found = true;
            }
        }
        self::assertTrue($found, 'the head table of four has its four chairs on one side');
    }

    private function rename(string $table, string $name): void
    {
        $this->patch($table, ['name' => $name]);
    }

    /** @param array<string, mixed> $fields */
    private function patch(string $table, array $fields): void
    {
        $plan = Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->plan())['seating'] ?? null)['plan'] ?? null);
        $version = 1;
        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($plan['tables']) as $item) {
            if ($item['id'] === $table) {
                $version = Type\int()->coerce($item['version']);
            }
        }
        $this->as($this->owner, 'PATCH', $this->plan() . '/tables/' . $table, $fields, '"' . $version . '"');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function guest(string $name, ?string $email = null): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email, 'companions' => []]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['guest' => Type\shape(['id' => Type\string()], true)], true)->coerce($body)['guest']['id'];
    }

    private function seat(string $guest, string $table, int $seat): void
    {
        $this->as($this->owner, 'POST', $this->plan() . '/guests/seat', ['guestId' => $guest, 'kind' => 'table', 'placeId' => $table, 'seat' => $seat, 'justGuest' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function newEvent(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2030-06-12T16:00',
            'endsAt' => '2030-06-13T02:00',
            'timeZone' => 'Africa/Lagos',
            'currency' => 'NGN',
        ]);
        self::assertSame(201, $this->statusCode());
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, EventRole $on): User
    {
        $user = $this->account($address);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($user, $this->eventId, $on);

        return $user;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null, ?string $ifMatch = null, string $language = 'en'): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => $language,
            ...null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch],
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw || !Str\starts_with($raw, '{') ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }

    private function assertRoomOnThePaper(string $html, float $paperMm, string $paper): void
    {
        $room = Regex\first_match($html, '~<div class="room(?: marked)?" style="left: ([-0-9.]+)mm; top: [-0-9.]+mm; width: ([0-9.]+)mm;~', Type\shape([1 => Type\string(), 2 => Type\string()], true)) ?? self::fail('no room');
        $left = 36 * 25.4 / 72 + Type\float()->coerce($room[1]);
        $printable = 12 * 25.4 / 72;

        self::assertGreaterThanOrEqual($printable - 0.5, $left, $paper . ': the room\'s left wall on the paper');
        self::assertLessThanOrEqual($paperMm - $printable + 0.5, $left + Type\float()->coerce($room[2]), $paper . ': the room\'s right wall on the paper');
    }

    /** Each margin name's drawn line, its last run, ends on its dot. */
    private function assertEveryLineReachesItsDot(string $html): void
    {
        $last = null;
        $dots = 0;
        foreach (Regex\every_match(\rawurldecode($html), '~<polyline points="([^"]+)"|<circle cx="([-0-9.]+)" cy="([-0-9.]+)" r="1.6"~', Type\shape([1 => Type\string()], true)) ?? [] as $mark) {
            if ('' !== $mark[1]) {
                $last = Iter\last(Str\split($mark[1], ' '));
                continue;
            }
            self::assertNotNull($last, 'a dot with no line');
            [$x, $y] = Str\split($last, ',');
            $dot = Type\shape([2 => Type\string(), 3 => Type\string()], true)->coerce($mark);
            self::assertEqualsWithDelta(Type\float()->coerce($dot[2]), Type\float()->coerce($x), 0.01, 'the line stops short of its dot');
            self::assertEqualsWithDelta(Type\float()->coerce($dot[3]), Type\float()->coerce($y), 0.01, 'the line stops short of its dot');
            $last = null;
            ++$dots;
        }
        self::assertGreaterThan(0, $dots, 'no dot drawn');
    }

    /** No line comes within MarginLine::APART of another line or its dot. */
    private function assertLinesApart(string $html): void
    {
        $lines = [[]];
        foreach (Regex\every_match(\rawurldecode($html), '~<polyline points="([^"]+)"|<circle cx="([-0-9.]+)" cy="([-0-9.]+)" r="1.6"~', Type\shape([1 => Type\string()], true)) ?? [] as $mark) {
            if ('' !== $mark[1]) {
                $points = Vec\map(Str\split($mark[1], ' '), static function (string $pair): Point {
                    [$x, $y] = Str\split($pair, ',');

                    return new Point(Type\float()->coerce($x), Type\float()->coerce($y));
                });
                $lines[Iter\count($lines) - 1] = [...$lines[Iter\count($lines) - 1], ...Segment::path($points)];
            } else {
                $lines[] = [];
            }
        }
        self::assertGreaterThan(1, Iter\count($lines), 'no line drawn');
        $dots = Vec\map(Regex\every_match(\rawurldecode($html), '~<circle cx="([-0-9.]+)" cy="([-0-9.]+)" r="1.6"~', Type\shape([1 => Type\string(), 2 => Type\string()], true)) ?? [], static function (array $dot): Segment {
            $at = new Point(Type\float()->coerce($dot[1]), Type\float()->coerce($dot[2]));

            return new Segment($at, $at);
        });
        foreach ($dots as $j => $dot) {
            foreach ($lines as $i => $one) {
                foreach ($i === $j ? [] : $one as $segment) {
                    self::assertFalse($segment->near($dot, MarginLine::APART), Str\format('line %d runs within %s pt of dot %d', $i, (string) MarginLine::APART, $j));
                }
            }
        }
        foreach ($lines as $i => $one) {
            foreach ($lines as $j => $other) {
                foreach ($j > $i ? $one : [] as $segment) {
                    foreach ($other as $near) {
                        self::assertFalse($segment->near($near, MarginLine::APART), Str\format('line %d runs within %s pt of line %d', $i, (string) MarginLine::APART, $j));
                    }
                }
            }
        }
    }

    /** Two lines either keep MarginLine::APART from each other, or cross straight over at a right angle, further than APART from either one's dot and bends; no line comes within APART of another's dot. */
    private function assertLinesApartOrCrossingStraightOver(string $html): void
    {
        $lines = $this->lines($html);
        $dots = Vec\map(Regex\every_match(\rawurldecode($html), '~<circle cx="([-0-9.]+)" cy="([-0-9.]+)" r="1.6"~', Type\shape([1 => Type\string(), 2 => Type\string()], true)) ?? [], static fn (array $dot): Point => new Point(Type\float()->coerce($dot[1]), Type\float()->coerce($dot[2])));
        foreach ($lines as $i => $one) {
            foreach ($dots as $j => $dot) {
                foreach ($i === $j ? [] : $one as $segment) {
                    self::assertFalse($segment->near(new Segment($dot, $dot), MarginLine::APART), Str\format('line %d runs within %s pt of dot %d', $i, (string) MarginLine::APART, $j));
                }
            }
            foreach ($lines as $j => $other) {
                foreach ($j > $i ? $one : [] as $segment) {
                    foreach ($other as $near) {
                        if (!$segment->meets($near)) {
                            self::assertFalse($segment->near($near, MarginLine::APART), Str\format('line %d runs within %s pt of line %d', $i, (string) MarginLine::APART, $j));
                            continue;
                        }
                        $upright = static fn (Segment $s): bool => Math\abs($s->from->x - $s->to->x) < 1e-6;
                        $level = static fn (Segment $s): bool => Math\abs($s->from->y - $s->to->y) < 1e-6;
                        self::assertTrue(($upright($segment) && $level($near)) || ($level($segment) && $upright($near)), Str\format('line %d crosses line %d at a slant', $i, $j));
                        $at = $upright($segment) ? new Point($segment->from->x, $near->from->y) : new Point($near->from->x, $segment->from->y);
                        foreach ([$segment->from, $segment->to, $near->from, $near->to] as $end) {
                            self::assertGreaterThanOrEqual(MarginLine::APART, Math\sqrt(($end->x - $at->x) ** 2 + ($end->y - $at->y) ** 2), Str\format('line %d crosses line %d within %s pt of a bend or dot', $i, $j, (string) MarginLine::APART));
                        }
                    }
                }
            }
        }
    }

    /** @return list<list<Segment>> each margin name's line, its runs from the margin to its dot */
    private function lines(string $html): array
    {
        $lines = [[]];
        foreach (Regex\every_match(\rawurldecode($html), '~<polyline points="([^"]+)"|<circle cx="([-0-9.]+)" cy="([-0-9.]+)" r="1.6"~', Type\shape([1 => Type\string()], true)) ?? [] as $mark) {
            if ('' !== $mark[1]) {
                $points = Vec\map(Str\split($mark[1], ' '), static function (string $pair): Point {
                    [$x, $y] = Str\split($pair, ',');

                    return new Point(Type\float()->coerce($x), Type\float()->coerce($y));
                });
                $lines[Iter\count($lines) - 1] = [...$lines[Iter\count($lines) - 1], ...Segment::path($points)];
            } else {
                $lines[] = [];
            }
        }

        return Vec\filter($lines, static fn (array $one): bool => [] !== $one);
    }

    /** Every table's name and count as the font sets it, in points from the room's inside top-left: no chip covers one, and no drawn line runs through one. */
    /** On a keyed sheet no feature's name covers a table's top or a chair (sc-111738, 'Decided, 4 Dec (a feature's name over a chair)'). */
    private function assertNoChipOverFurniture(string $html, string $what): void
    {
        $pt = 72 / 25.4;
        $f = static fn (string $v): float => Type\float()->coerce($v);
        $clear = static fn (Box $box, Point $c, float $r): bool => Math\sqrt(Math\maxva($box->x0 - $c->x, 0.0, $c->x - $box->x1) ** 2 + Math\maxva($box->y0 - $c->y, 0.0, $c->y - $box->y1) ** 2) >= $r;
        $tables = Regex\every_match($html, '~<div class="item table round" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;"><img class="outline" alt="([^"]*)"(.*?)</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string(), 6 => Type\string()], true)) ?? [];
        self::assertNotSame([], $tables, $what . ': no table');
        $chips = Regex\every_match($html, '~<div class="chip[^"]*" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;">(.*?)</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string()], true)) ?? [];
        self::assertNotSame([], $chips, $what . ': no feature\'s name');

        foreach ($chips as $chip) {
            $box = new Box($f($chip[1]) * $pt, $f($chip[2]) * $pt, ($f($chip[1]) + $f($chip[3])) * $pt, ($f($chip[2]) + $f($chip[4])) * $pt);
            $text = \strip_tags($chip[5]);
            foreach ($tables as $table) {
                $x = $f($table[1]) * $pt;
                $y = $f($table[2]) * $pt;
                $name = \html_entity_decode($table[5], \ENT_QUOTES);
                self::assertTrue($clear($box, new Point($x + $f($table[3]) / 2 * $pt, $y + $f($table[4]) / 2 * $pt), $f($table[3]) / 2 * $pt), Str\format('%s: %s covers %s\'s top', $what, $text, $name));
                foreach ($this->seatMarks($table[6]) as [, $left, $top, $width]) {
                    $centre = new Point($x + ($left + $width / 2) * $pt, $y + ($top + $width / 2) * $pt);
                    self::assertTrue($clear($box, $centre, $width / 2 * $pt), Str\format('%s: %s covers a chair of %s', $what, $text, $name));
                }
            }
        }
    }

    private function assertNoNameUnderAChipOrALine(string $html): void
    {
        $pt = 72 / 25.4;
        $names = [];
        foreach (Regex\every_match($html, '~<div class="label( beside)?" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm;[^"]*"><b>([^<]*)</b>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string()], true)) ?? [] as $label) {
            $text = \html_entity_decode($label[5], \ENT_QUOTES);
            $wide = InstrumentSans::width($text, 12.0);
            $x = Type\float()->coerce($label[2]) * $pt;
            $y = Type\float()->coerce($label[3]) * $pt;
            $x0 = '' === $label[1] ? $x + Type\float()->coerce($label[4]) * $pt / 2 - $wide / 2 : $x;
            $names[] = [$text, new Box($x0, $y, $x0 + $wide, $y + 13.8)];
        }
        self::assertNotSame([], $names, 'no table\'s name');

        foreach (Regex\every_match($html, '~<div class="chip[^"]*" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;">(.*?)</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string()], true)) ?? [] as $chip) {
            $box = new Box(Type\float()->coerce($chip[1]) * $pt, Type\float()->coerce($chip[2]) * $pt, (Type\float()->coerce($chip[1]) + Type\float()->coerce($chip[3])) * $pt, (Type\float()->coerce($chip[2]) + Type\float()->coerce($chip[4])) * $pt);
            foreach ($names as [$text, $name]) {
                self::assertFalse($box->crosses($name), Str\format('%s\'s chip covers %s', \strip_tags($chip[5]), $text));
            }
        }

        foreach (Regex\every_match(\rawurldecode($html), '~<polyline points="([^"]+)"~', Type\shape([1 => Type\string()], true)) ?? [] as $line) {
            $points = Vec\map(Str\split($line[1], ' '), static function (string $pair): Point {
                [$x, $y] = Str\split($pair, ',');

                return new Point(Type\float()->coerce($x), Type\float()->coerce($y));
            });
            foreach (Segment::path($points) as $segment) {
                foreach ($names as [$text, $name]) {
                    self::assertFalse($segment->cuts($name), Str\format('a line runs through %s', $text));
                }
            }
        }
    }

    private function assertChipsApart(string $html): void
    {
        $chips = Vec\map(
            Regex\every_match($html, '~<div class="chip[^"]*" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm; height: ([0-9.]+)mm;">(.*?)</div>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string(), 5 => Type\string()], true)) ?? [],
            static fn (array $chip): array => [\strip_tags($chip[5]), new Box(Type\float()->coerce($chip[1]), Type\float()->coerce($chip[2]), Type\float()->coerce($chip[1]) + Type\float()->coerce($chip[3]), Type\float()->coerce($chip[2]) + Type\float()->coerce($chip[4]))],
        );
        foreach ($chips as $i => [$text, $box]) {
            foreach ($chips as $j => [$other, $next]) {
                if ($j > $i) {
                    self::assertFalse($box->crosses($next), Str\format('%s\'s chip covers %s\'s', $text, $other));
                }
            }
        }
    }

    /** The check above reads where the markup puts each name; this holds the renderer to it, word by word in the PDF. */
    private function assertNamesPrintWhereTheMarkupPutsThem(string $html, string $pdf): void
    {
        $pt = 72 / 25.4;
        $room = Regex\first_match($html, '~<div class="room marked" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm;~', Type\shape([1 => Type\string(), 2 => Type\string()], true)) ?? self::fail('no room');
        $left = 36 + (Type\float()->coerce($room[1]) + self::WALL_MM) * $pt;
        $top = 30 + (Type\float()->coerce($room[2]) + self::WALL_MM) * $pt;
        $words = Vec\map($this->pageWords($pdf)[0] ?? self::fail('no page'), static fn (array $word): array => [$word['text'], $word['xMin'], $word['yMin'], $word['xMax']]);

        $labels = Regex\every_match($html, '~<div class="label" style="left: ([-0-9.]+)mm; top: ([-0-9.]+)mm; width: ([0-9.]+)mm;[^"]*"><b>([^<]*)</b>~', Type\shape([1 => Type\string(), 2 => Type\string(), 3 => Type\string(), 4 => Type\string()], true)) ?? [];
        self::assertNotSame([], $labels, 'no table\'s name');
        foreach ($labels as $label) {
            $text = \html_entity_decode($label[4], \ENT_QUOTES);
            $middle = $left + (Type\float()->coerce($label[1]) + Type\float()->coerce($label[3]) / 2) * $pt;
            $y = $top + Type\float()->coerce($label[2]) * $pt;
            $parts = Str\split($text, ' ');
            $off = \INF;
            foreach ($words as [$first, $x0, $y0]) {
                if ($first !== $parts[0] || Math\abs($y0 - $y) > 2.0) {
                    continue;
                }
                foreach ($words as [$last, , $y1, $x1]) {
                    if ($last === Iter\last($parts) && Math\abs($y1 - $y0) < 0.5 && $x1 > $x0) {
                        $off = Math\minva($off, Math\abs(($x0 + $x1) / 2 - $middle));
                    }
                }
            }
            self::assertLessThan(2.0, $off, Str\format('%s prints %.1f pt off the middle the markup gives it', $text, $off));
        }
    }
}
