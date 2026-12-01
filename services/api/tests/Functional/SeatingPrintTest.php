<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\SeatAssignment;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Locale\NameNormaliser;
use App\Pdf\RenderService;
use App\Tests\ApiTestCase;
use App\Tests\Double\ScriptedRenderMaker;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\File;
use Psl\Filesystem;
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

/** The plan on paper (sc-4024): Table lists and Table cards, with nothing private on them. */
final class SeatingPrintTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array NAMES = ['Ada Obi', 'Zoë Łukasz', 'Ñandú Çelik', 'Йосип Петров', 'Γιώργος', 'علي', '李娜', '佐藤', '김민수', 'Yorùbá Ọlá'];

    private const array PRIVATE = ['secret@private.example', 'ada.private@example.test', '+447700900123', 'Allergic to sesame', 'Wheelchair user', 'Replying from the airport'];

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
        self::assertStringContainsString('<td>Empty</td>', $html);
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
        self::assertStringContainsString('<span class="file">Owambe – Table cards.pdf · As of Wednesday 11 November, 16:05</span><span>Page 1 of 1</span>', $html);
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
        $this->seat($private['companion'], $second, 2);
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['table-lists', 'table-cards'] as $document) {
            $text = $this->pdfText($document);
            self::assertStringNotContainsString("\u{FFFD}", $text, $document . ' has a replacement character');
            foreach (self::PRIVATE as $secret) {
                self::assertStringNotContainsString($secret, $text, $document . ' prints ' . $secret);
            }
        }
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
    public function fiveHundredSeatedGuestsMakeEachDocumentInUnderTenSeconds(): void
    {
        $this->startPlan();
        $tables = [];
        for ($i = 1; $i <= 50; ++$i) {
            $tables[] = $this->addTable();
        }
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $seat = 0;
        foreach ($tables as $id) {
            $table = self::em()->find(SeatingTable::class, $id) ?? self::fail('no table');
            for ($chair = 1; $chair <= 10; ++$chair) {
                $name = 'Guest ' . ++$seat . ' ' . self::NAMES[$seat % Iter\count(self::NAMES)];
                $guest = Guest::listed($event, $name, NameNormaliser::key($name), null, null, null, 'link-' . $seat, 'C' . $seat);
                self::em()->persist($guest);
                self::em()->persist(new SeatAssignment($guest, $table, $chair));
            }
        }
        self::em()->flush();
        self::em()->clear();
        self::service(ScriptedRenderMaker::class)->real();

        foreach (['table-lists', 'table-cards'] as $document) {
            $started = \microtime(true);
            $bytes = $this->pdf($document);
            self::assertLessThan(10.0, \microtime(true) - $started, $document . ' took too long');
            self::assertStringStartsWith('%PDF-', $bytes);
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
        self::assertSame(4, \substr_count($html, 'class="chair '));
        self::assertSame(1, \substr_count($html, 'class="chair taken'));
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
        $this->seat($private['companion'], $table, 2);

        $html = $this->print('floor-plan');

        self::assertSame(1, \substr_count($html, 'class="chair taken'));
        self::assertSame(1, \substr_count($html, 'class="chair held'));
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

        self::assertSame(4 + 6 + 4 + 3 + 5 + 1, \substr_count($html, 'class="chair '));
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
    public function aTablesOwnLabelStartsBelowItsLowestChair(): void
    {
        $this->startPlan();
        $this->addTable();
        $this->addShape('rectangular');
        $this->addShape('head');
        $this->addShape('cocktail');

        $html = $this->print('floor-plan');

        $tables = Vec\slice(Str\split($html, '<div class="item table '), 1);
        self::assertCount(4, $tables);
        foreach ($tables as $table) {
            [$drawn, $label] = Str\split($table, '<div class="label"', 2);
            [$top] = $this->verticals($drawn);
            $chairs = Str\split($drawn, '<span class="chair ');
            $lowest = Math\max(Vec\map(Vec\slice($chairs, 1), fn (string $chair): float => Math\sum_floats($this->verticals($chair))));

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

        self::assertStringContainsString('stroke-dasharray="1.8 1"', $html);
        self::assertStringContainsString('<li><svg class="dash"', $html);
        self::assertStringNotContainsString('data:', $html, 'the renderer refuses every URL, so a mark drawn from one never prints');
        self::assertStringContainsString('Garden side</li>', $html);
        self::assertStringContainsString('5 m</p>', $html);
        self::assertStringContainsString('Seats proposed by Auto-seat and not yet accepted print as Empty.', $html);
        self::assertStringContainsString('<div class="label"', $html);
        self::assertStringContainsString('<br>Garden side</div>', $html);
        self::assertStringContainsString('<span>Owambe – Floor plan.pdf</span><span>Page 1 of 1</span>', $html);
    }

    #[Test]
    public function aHundredAndTwentyTablesFitOnePageInUnderTenSeconds(): void
    {
        $this->startPlan(6000, 4000);
        for ($i = 0; $i < 120; ++$i) {
            $this->addTable();
        }
        self::service(ScriptedRenderMaker::class)->real();

        $started = \microtime(true);
        $bytes = $this->pdf('floor-plan');

        self::assertLessThan(10.0, \microtime(true) - $started);
        self::assertSame(1, $this->pageCount($bytes));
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
    public function theFloorPlanIsSetInInstrumentSansWithNotoForWhatItLacksAndTheTableListsKeepNoto(): void
    {
        $this->startPlan();
        $this->rename($this->addTable(), 'Table 李娜');
        self::service(ScriptedRenderMaker::class)->real();

        $floor = $this->pdf('floor-plan');
        $lists = $this->pdf('table-lists');

        self::assertStringContainsString('Instrument-Sans', $this->fonts($floor));
        self::assertStringContainsString('Noto-Sans-CJK', $this->fonts($floor));
        self::assertStringContainsString('Table 李娜', $this->pdftotext($floor));
        self::assertStringNotContainsString('Instrument-Sans', $this->fonts($lists));
        self::assertStringContainsString('Noto-Sans', $this->fonts($lists));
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

    private function roomTop(string $html): float
    {
        return $this->topOf($html, '<div class="room"') + 0.4;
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

    private function pages(string $pdf): int
    {
        return Iter\count(Str\split($this->pdftotext($pdf), "\f")) - 1;
    }

    private function print(string $document, string $query = ''): string
    {
        $this->as($this->owner, 'POST', $this->path($document) . $query);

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
        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($plan[$kind]) as $item) {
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
            $tops = Vec\map(Regex\every_match($table[1], '~class="chair [a-z]+" style="left: [-0-9.]+mm; top: ([-0-9.]+)mm~') ?? [], static fn (array $match): string => $match[1]);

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
}
