<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Address\Model\Address;
use App\Domain\Event\EventCreator;
use App\Domain\Event\EventEditor;
use App\Domain\Event\EventLifecycle;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\EventType;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Repository\EventRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\ScriptedAddressProvider;
use App\Tests\Double\ScriptedEventAmounts;
use App\Tests\Double\ScriptedHardLimits;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

final class EventsTest extends ApiTestCase
{
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string FORMATTED = 'Ozumba Mbadiwe Avenue, Victoria Island, Lagos, Nigeria';

    /** Far enough ahead that its end has not passed. */
    private const string AHEAD = '2030-11-14T16:00';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = $this->account('owner@ire.events');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
    }

    #[Test]
    public function anOrganiserCreatesADraftServedInItsZone(): void
    {
        $body = $this->as($this->owner, 'POST', $this->path('events'), [
            'name' => '  Adé at 40  ',
            'type' => 'birthday',
            'startsAt' => '2026-11-14T16:00',
            'endsAt' => '2026-11-15T02:00',
            'timeZone' => 'Africa/Lagos',
            'currency' => 'NGN',
        ]);

        self::assertSame(201, $this->statusCode());
        $event = $this->event($body);
        self::assertSame('Adé at 40', $event['name']);
        self::assertSame('birthday', $event['type']);
        self::assertSame('draft', $event['status']);
        self::assertSame('2026-11-14T16:00:00+01:00', $event['startsAt']);
        self::assertSame('2026-11-15T02:00:00+01:00', $event['endsAt']);
        self::assertSame('Africa/Lagos', $event['timeZone']);
        self::assertSame('NGN', $event['currency']);
        self::assertSame(2, $event['dayCount']);
        self::assertSame($this->organisation->getId()->toRfc4122(), $event['organisationId']);
        self::assertSame($this->organisation->getCountryCode(), $event['organisationCountry']);

        self::assertSame($event, $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id'])));
    }

    #[Test]
    public function theZoneAndCurrencyDefaultToTheOrganisations(): void
    {
        $event = $this->event($this->as($this->owner, 'POST', $this->path('events'), [
            'name' => 'Owambe',
            'type' => 'party',
            'startsAt' => '2026-11-14T16:00',
            'endsAt' => '2026-11-14T16:00',
        ]));

        self::assertSame(201, $this->statusCode());
        self::assertSame([$this->organisation->getTimezone(), $this->organisation->getCurrency()], [$event['timeZone'], $event['currency']]);
    }

    /** @return iterable<string, array{array<string, string>, string, string}> */
    public static function refusals(): iterable
    {
        yield 'a blank name' => [['name' => '   '], 'name', 'Give the event a name.'];
        yield 'a type outside the list' => [['type' => 'burial'], 'type', 'Choose what kind of event it is.'];
        yield 'a type by its label' => [['type' => 'Wedding'], 'type', 'Choose what kind of event it is.'];
        yield 'a name past 120' => [['name' => Str\repeat('a', 121)], 'name', 'Shorten the name to 120 characters or fewer.'];
        yield 'a name past 120 marked letters' => [['name' => Str\repeat("e\u{0323}\u{0300}", 121)], 'name', 'Shorten the name to 120 characters or fewer.'];
        yield 'a name of one letter of many marks' => [['name' => 'a' . Str\repeat("\u{0301}", 480)], 'name', 'Shorten the name to 120 characters or fewer.'];
        yield 'no start' => [['startsAt' => ''], 'startsAt', 'Choose when the event starts.'];
        yield 'no end' => [['endsAt' => ''], 'endsAt', 'Choose when the event ends.'];
        yield 'an end before the start' => [['endsAt' => '2026-11-14T15:59'], 'endsAt', 'The end is before the start. Choose a later end.'];
        yield 'a start with an offset' => [['startsAt' => '2026-11-14T16:00+01:00'], 'startsAt', 'Enter a date and a time with no time zone offset.'];
        yield 'a start in UTC with a zone supplied' => [['startsAt' => '2026-11-14T16:00:00Z', 'timeZone' => 'Africa/Lagos'], 'startsAt', 'Enter a date and a time with no time zone offset.'];
        yield 'a date that does not exist' => [['startsAt' => '2026-02-30T16:00'], 'startsAt', 'Enter a date and a time with no time zone offset.'];
        yield 'a zone that is not IANA' => [['timeZone' => 'Lagos Time'], 'timeZone', 'Choose a time zone.'];
        yield 'a currency that is not ISO 4217' => [['currency' => 'NAI'], 'currency', 'Choose a currency.'];
    }

    /** @param array<string, string> $change */
    #[Test]
    #[DataProvider('refusals')]
    public function theServerRefusesWhatTheFormRefuses(array $change, string $field, string $message): void
    {
        $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), ...$change]);

        self::assertSame(422, $this->statusCode());
        self::assertSame([$field => $message], $this->violations());
        self::assertSame([], $this->listed());
    }

    #[Test]
    public function everyProblemIsReportedAtOnce(): void
    {
        $this->as($this->owner, 'POST', $this->path('events'), ['name' => '', 'startsAt' => null, 'endsAt' => null]);

        self::assertSame(422, $this->statusCode());
        self::assertSame(['name', 'type', 'startsAt', 'endsAt'], Vec\keys($this->violations()));
    }

    /** @return iterable<string, array{array<string, ?string>}> */
    public static function untyped(): iterable
    {
        yield 'type left out' => [[]];
        yield 'type null' => [['type' => null]];
        yield 'type blank' => [['type' => '']];
    }

    /** @param array<string, ?string> $type */
    #[Test]
    #[DataProvider('untyped')]
    public function aNewEventWithNoTypeIsRefusedUnderTheField(array $type): void
    {
        $body = Dict\filter_keys(self::valid(), static fn (string $field): bool => 'type' !== $field);
        $this->as($this->owner, 'POST', $this->path('events'), [...$body, ...$type]);

        self::assertSame(422, $this->statusCode());
        self::assertSame(['type' => 'Choose what kind of event it is.'], $this->violations());
        self::assertSame([], $this->listed());
    }

    #[Test]
    public function everyTypeOnTheListIsTaken(): void
    {
        foreach (EventType::cases() as $type) {
            $event = $this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'type' => $type->value]));

            self::assertSame($type->value, $event['type']);
        }
    }

    #[Test]
    public function anEndEqualToTheStartIsAccepted(): void
    {
        $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'endsAt' => '2026-11-14T16:00']);

        self::assertSame(201, $this->statusCode());
    }

    #[Test]
    public function aSkippedTimeIsSavedLaterByTheGap(): void
    {
        $event = $this->event($this->as($this->owner, 'POST', $this->path('events'), [
            ...self::valid(),
            'startsAt' => '2026-03-29T02:30',
            'endsAt' => '2026-03-29T05:00',
            'timeZone' => 'Europe/Madrid',
        ]));

        self::assertSame('2026-03-29T03:30:00+02:00', $event['startsAt']);
        self::assertSame('2026-03-29T03:30:00+02:00', $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id']))['startsAt']);
    }

    #[Test]
    public function aRepeatedTimeTakesTheEarlierOffset(): void
    {
        $event = $this->event($this->as($this->owner, 'POST', $this->path('events'), [
            ...self::valid(),
            'startsAt' => '2026-10-25T02:30',
            'endsAt' => '2026-10-25T05:00',
            'timeZone' => 'Europe/Madrid',
        ]));

        self::assertSame('2026-10-25T02:30:00+02:00', $event['startsAt']);
    }

    /** The wall-clock time is the source: a stale UTC copy, as after a tzdata change, moves nothing that is served. */
    #[Test]
    public function aChangeInTheZonesRulesKeepsTheLocalTime(): void
    {
        $event = $this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'timeZone' => 'Europe/Madrid']));
        self::service(Connection::class)->executeStatement(
            "UPDATE events SET starts_at_utc = starts_at - INTERVAL '3 hours', ends_at_utc = ends_at - INTERVAL '3 hours' WHERE id = :id",
            ['id' => $event['id']],
        );
        self::em()->clear();

        $served = $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id']));

        self::assertSame('2026-11-14T16:00:00+01:00', $served['startsAt']);
        self::assertSame('2026-11-15T02:00:00+01:00', $served['endsAt']);
    }

    #[Test]
    public function theUtcColumnsAreTheInstantsOfTheLocalTimes(): void
    {
        $event = $this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'timeZone' => 'Europe/Madrid']));

        self::assertSame(
            ['starts_at' => '2026-11-14 16:00:00', 'starts_at_utc' => '2026-11-14 15:00:00', 'ends_at_utc' => '2026-11-15 01:00:00', 'closes_at' => '2026-11-15 01:00:00'],
            self::service(Connection::class)->fetchAssociative('SELECT starts_at, starts_at_utc, ends_at_utc, closes_at FROM events WHERE id = :id', ['id' => $event['id']]),
        );
    }

    #[Test]
    public function everyResponseCountsTheDatesTheEventTouches(): void
    {
        $overnight = $this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'name' => 'Overnight', 'startsAt' => '2026-11-14T19:00', 'endsAt' => '2026-11-15T02:00']));
        $daytime = $this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'name' => 'Daytime', 'startsAt' => '2026-11-14T10:00', 'endsAt' => '2026-11-14T23:00']));

        self::assertSame([2, 1], [$overnight['dayCount'], $daytime['dayCount']]);
        self::assertSame(2, $this->event($this->as($this->owner, 'GET', '/api/events/' . $overnight['id']))['dayCount']);

        $listed = Type\vec(Type\shape(['name' => Type\string(), 'dayCount' => Type\int()], true))->coerce($this->as($this->owner, 'GET', $this->path('events'))['events']);
        self::assertSame(['Daytime' => 1, 'Overnight' => 2], Dict\from_entries(Vec\map($listed, static fn (array $event): array => [$event['name'], $event['dayCount']])));
    }

    #[Test]
    public function theListIsSoonestFirstThenByName(): void
    {
        $this->create('Later', '2026-12-01T10:00');
        $this->create('Bravo', '2026-11-14T16:00');
        $this->create('Alpha', '2026-11-14T16:00');
        $this->create('In Madrid, an hour earlier', '2026-11-14T16:00', 'Europe/Madrid');

        self::assertSame(['Alpha', 'Bravo', 'In Madrid, an hour earlier', 'Later'], $this->listed());
    }

    #[Test]
    public function twoEventsMayShareAName(): void
    {
        $this->create('Owambe', '2026-11-14T16:00');
        $this->create('Owambe', '2026-11-14T16:00');

        self::assertSame(['Owambe', 'Owambe'], $this->listed());
    }

    #[Test]
    public function theListLeavesOutTheFinishedWhichAreListedMostRecentlyClosedFirst(): void
    {
        $this->create('A draft long past', '2020-11-14T16:00');
        $ahead = $this->live(self::AHEAD, '2030-11-15T02:00')['id'];
        $happening = $this->live('2020-11-14T16:00', '2030-11-15T02:00')['id'];
        $older = $this->live('2020-11-14T16:00', '2020-11-15T02:00')['id'];
        $newer = $this->live('2021-11-14T16:00', '2021-11-15T02:00')['id'];
        $calledOff = $this->live(self::AHEAD, '2030-11-15T02:00')['id'];
        $this->as($this->owner, 'POST', '/api/events/' . $calledOff . '/end');

        $unfinished = $this->as($this->owner, 'GET', $this->path('events'));
        $finished = $this->as($this->owner, 'GET', $this->path('events?finished=true'));

        self::assertSame(['A draft long past', $happening, $ahead], Vec\map(self::page($unfinished)['events'], static fn (array $event): string => 'draft' === $event['status'] ? $event['name'] : $event['id']));
        self::assertSame([$calledOff, $newer, $older], Vec\map(self::page($finished)['events'], static fn (array $event): string => $event['id']));
        self::assertSame([3, 1, 50], [self::page($finished)['total'], self::page($finished)['page'], self::page($finished)['itemsPerPage']]);
    }

    #[Test]
    public function aPageSaysHowManyThereAreInAll(): void
    {
        foreach (['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'] as $name) {
            $this->create($name, self::AHEAD);
        }

        $second = self::page($this->as($this->owner, 'GET', $this->path('events?page=2&itemsPerPage=2')));
        $last = self::page($this->as($this->owner, 'GET', $this->path('events?page=3&itemsPerPage=2')));

        self::assertSame([['Charlie', 'Delta'], 5, 2, 2], [Vec\map($second['events'], static fn (array $event): string => $event['name']), $second['total'], $second['page'], $second['itemsPerPage']]);
        self::assertSame(['Echo'], Vec\map($last['events'], static fn (array $event): string => $event['name']));
        self::assertSame(200, self::page($this->as($this->owner, 'GET', $this->path('events?itemsPerPage=500')))['itemsPerPage']);
    }

    /** @return iterable<string, array{string}> */
    public static function unreadablePages(): iterable
    {
        yield 'page zero' => ['page=0'];
        yield 'a page that is not a number' => ['page=two'];
        yield 'finished that is not true or false' => ['finished=yes'];
        yield 'a type there is no such kind of' => ['type=wedding,dinner'];
        yield 'a from that is not a day' => ['from=2026-13-01'];
        yield 'a to written another way' => ['to=14/11/2026'];
    }

    #[Test]
    #[DataProvider('unreadablePages')]
    public function aPageItCannotReadIsRefused(string $query): void
    {
        $this->as($this->owner, 'GET', $this->path('events?' . $query));

        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(ErrorCode::ValidationFailed->type(), $this->last()['type'] ?? null);
    }

    #[Test]
    public function aSearchFindsTheNameOrTheVenueWhateverItsCaseAndAccents(): void
    {
        $this->create('Lucía at 30', '2026-11-14T16:00');
        $atTheVenue = $this->create('Adé at 40', '2026-11-21T16:00');
        $this->create('Owambe', '2026-11-28T16:00');
        self::service(Connection::class)->executeStatement("UPDATE events SET venue_name = 'Casa LUCIA' WHERE id = :id", ['id' => $atTheVenue]);

        self::assertSame(['Lucía at 30', 'Adé at 40'], $this->listed('q=lucia'));
        self::assertSame(['Lucía at 30', 'Adé at 40'], $this->listed('q=' . \rawurlencode('UCÍ')));
        self::assertSame(['Adé at 40'], $this->listed('q=ade'));
        self::assertSame(2, self::page($this->as($this->owner, 'GET', $this->path('events?q=lucia')))['total']);
    }

    #[Test]
    public function aSearchIgnoresTheMarksOnYorubaLettersAndTheirTones(): void
    {
        $atTheVenue = $this->create('Owambe', '2026-11-14T16:00');
        $this->create('Ọlọ́run Thanksgiving', '2026-11-21T16:00');
        $this->create('Øre', '2026-11-28T16:00');
        self::service(Connection::class)->executeStatement("UPDATE events SET venue_name = 'Ẹ̀kọ́ Hall' WHERE id = :id", ['id' => $atTheVenue]);

        self::assertSame(['Ọlọ́run Thanksgiving'], $this->listed('q=olorun'));
        self::assertSame(['Owambe'], $this->listed('q=eko'));
        self::assertSame(['Owambe'], $this->listed('q=' . \rawurlencode('Ẹkọ')));
        self::assertSame(['Øre'], $this->listed('q=ore'));
    }

    #[Test]
    public function aSearchUnderTwoLettersIsIgnoredAndItsWildcardsAreLetters(): void
    {
        $this->create('Owambe', '2026-11-14T16:00');
        $this->create('100% Owambe', '2026-11-21T16:00');

        self::assertSame(['Owambe', '100% Owambe'], $this->listed('q=o'));
        self::assertSame(['100% Owambe'], $this->listed('q=' . \rawurlencode('0% o')));
        self::assertSame([], $this->listed('q=' . \rawurlencode('%a')));
        self::assertSame([], $this->listed('q=o_a'));
    }

    #[Test]
    public function choicesWithinAFilterWidenAndDifferentFiltersNarrow(): void
    {
        $this->hosted($this->create('Wedding with Funmi', '2026-11-14T16:00'), ['Funmi Adeyemi']);
        $this->hosted($this->create('Wedding with Tunde', '2026-11-15T16:00'), ['Tunde Bakare', 'Ìyábọ̀ Ojo']);
        $birthday = $this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'name' => 'Birthday with Funmi', 'type' => 'birthday', 'startsAt' => '2026-11-16T16:00', 'endsAt' => '2026-11-16T16:00']))['id'];
        $this->hosted($birthday, ['Funmi Adeyemi']);
        $this->create('A gala', '2026-11-17T16:00');

        self::assertSame(['Wedding with Funmi', 'Wedding with Tunde', 'Birthday with Funmi', 'A gala'], $this->listed('type=wedding,birthday'));
        self::assertSame(['Wedding with Funmi', 'Birthday with Funmi'], $this->listed('host=' . \rawurlencode('Funmi Adeyemi')));
        self::assertSame(['Wedding with Funmi', 'Wedding with Tunde', 'Birthday with Funmi'], $this->listed('host[]=' . \rawurlencode('Funmi Adeyemi') . '&host[]=' . \rawurlencode('Ìyábọ̀ Ojo')));
        self::assertSame(['Birthday with Funmi'], $this->listed('type=birthday&host=' . \rawurlencode('Funmi Adeyemi')));
    }

    #[Test]
    public function aHostIsFoundUnderTheSpellingTheFilterOffers(): void
    {
        $this->hosted($this->create('One', self::AHEAD), ['funmi adeyemi']);
        $this->hosted($this->create('Two', self::AHEAD), ['Funmi Adeyemi']);
        $this->hosted($this->create('Three', self::AHEAD), ['Funmilayo Adeyemi']);

        self::assertSame(['hosts' => ['funmi adeyemi', 'Funmilayo Adeyemi']], $this->as($this->owner, 'GET', $this->path('events/hosts')));
        self::assertSame(['One', 'Two'], $this->listed('host=' . \rawurlencode('funmi adeyemi')));
    }

    #[Test]
    public function anEventIsInARangeWhenAnyOfItsDaysIs(): void
    {
        $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'name' => 'Three days', 'startsAt' => '2026-11-14T16:00', 'endsAt' => '2026-11-16T23:00']);
        self::assertSame(201, $this->statusCode());

        self::assertSame(['Three days'], $this->listed('from=2026-11-16&to=2026-11-20'));
        self::assertSame(['Three days'], $this->listed('from=2026-11-01&to=2026-11-14'));
        self::assertSame(['Three days'], $this->listed('from=2026-11-15&to=2026-11-15'));
        self::assertSame([], $this->listed('from=2026-11-17'));
        self::assertSame([], $this->listed('to=2026-11-13'));
    }

    #[Test]
    public function pagesAreOfTheMatches(): void
    {
        foreach (['Gala one', 'Owambe', 'Gala two', 'Gala three'] as $at => $name) {
            $this->create($name, '2026-11-1' . $at . 'T16:00');
        }

        $second = self::page($this->as($this->owner, 'GET', $this->path('events?q=gala&page=2&itemsPerPage=2')));

        self::assertSame([['Gala three'], 3], [Vec\map($second['events'], static fn (array $event): string => $event['name']), $second['total']]);
    }

    #[Test]
    public function aMemberSearchesAndSeesTheHostsOfOnlyTheEventsTheyHaveARoleOn(): void
    {
        $theirs = $this->hosted($this->create('Gala of theirs', self::AHEAD), ['Tunde Bakare']);
        $this->hosted($this->create('Gala of others', self::AHEAD), ['Funmi Adeyemi']);
        $member = $this->member('member@ire.events', SeededRole::Member, $theirs, EventRole::CanView);

        $found = self::page($this->as($member, 'GET', $this->path('events?q=gala')));
        $hosts = $this->as($member, 'GET', $this->path('events/hosts'));

        self::assertSame([['Gala of theirs'], 1], [Vec\map($found['events'], static fn (array $event): string => $event['name']), $found['total']]);
        self::assertSame(['hosts' => ['Tunde Bakare']], $hosts);
    }

    #[Test]
    public function theHostsAreEachNameOnceAlphabetically(): void
    {
        $this->hosted($this->create('One', self::AHEAD), ['Tunde Bakare', 'funmi adeyemi']);
        $this->hosted($this->create('Two', self::AHEAD), ['Funmi Adeyemi', 'Ade Ojo']);
        $this->create('None', self::AHEAD);

        self::assertSame(['hosts' => ['Ade Ojo', 'funmi adeyemi', 'Tunde Bakare']], $this->as($this->owner, 'GET', $this->path('events/hosts')));
    }

    #[Test]
    public function eachListedEventCarriesItsTimeline(): void
    {
        $this->create('Owambe', self::AHEAD);

        $listed = self::page($this->as($this->owner, 'GET', $this->path('events')))['events'];

        self::assertSame([['at' => '2030-11-14T16:00:00+01:00', 'title' => 'Owambe starts', 'note' => null, 'owner' => 'event', 'area' => 'events', 'action' => null, 'done' => false]], $listed[0]['milestones']);
    }

    /** @return iterable<string, array{SeededRole, ?EventRole, bool}> */
    public static function creators(): iterable
    {
        yield 'an administrator' => [SeededRole::Admin, null, true];
        yield 'a lead' => [SeededRole::Member, EventRole::Lead, false];
        yield 'can edit' => [SeededRole::Member, EventRole::CanEdit, false];
        yield 'can view' => [SeededRole::Member, EventRole::CanView, false];
    }

    #[Test]
    #[DataProvider('creators')]
    public function onlyCreateEventsCreates(SeededRole $seeded, ?EventRole $on, bool $creates): void
    {
        $id = $this->create('Naming', '2026-11-21T16:00');
        $member = $this->member('member@ire.events', $seeded, $id, $on);

        $this->as($member, 'POST', $this->path('events'), self::valid());

        self::assertSame($creates ? 201 : 403, $this->statusCode());

        if (!$creates) {
            self::assertSame(ErrorCode::PermissionRequired->type(), $this->last()['type'] ?? null);
        }
    }

    #[Test]
    public function aMemberSeesAndOpensTheEventsTheyHaveARoleOn(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $this->create('Naming', '2026-11-21T16:00');
        $reader = $this->member('reader@ire.events', SeededRole::Member, $id, EventRole::CanView);

        self::assertSame(['Owambe'], Vec\map(Type\vec(Type\shape(['name' => Type\string()], true))->coerce($this->as($reader, 'GET', $this->path('events'))['events']), static fn (array $event): string => $event['name']));
        $this->as($reader, 'GET', '/api/events/' . $id);
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function anotherOrganisationsEventReadsAsOneThatDoesNotExist(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $stranger = $this->account('stranger@elsewhere.events');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();

        $this->as($stranger, 'GET', '/api/events/' . $id);
        $theirs = [$this->statusCode(), $this->last()];
        $this->as($stranger, 'GET', '/api/events/0193f5a8-0000-7000-8000-000000000000');
        $none = [$this->statusCode(), $this->last()];

        self::assertSame(404, $theirs[0]);
        self::assertSame(Vec\map([$theirs[1], $none[1]], static fn (array $body): array => [$body['code'] ?? null, $body['detail'] ?? null]), Vec\map([$none[1], $none[1]], static fn (array $body): array => [$body['code'] ?? null, $body['detail'] ?? null]));
        self::assertSame(404, $none[0]);

        $this->as($stranger, 'GET', $this->path('events'));
        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function aCreateIsAuditedWithWhoAndWhen(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventCreator::CREATED, 'subjectType' => 'Event']);

        self::assertInstanceOf(AuditEntry::class, $entry);
        self::assertSame($id, $entry->getSubjectId()->toRfc4122());
        self::assertSame($this->owner->getId()->toRfc4122(), $entry->getActorId()?->toRfc4122());
        self::assertSame([null, $this->organisation->getId()->toRfc4122()], $entry->getChanges()['organisation'] ?? null);
        self::assertEqualsWithDelta(new DateTimeImmutable()->getTimestamp(), $entry->getOccurredAt()->getTimestamp(), 5);
    }

    #[Test]
    public function anOrganiserEditsWithTheTagTheyRead(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $read = $this->tagOf($id);

        $edited = $this->event($this->edit($id, ['name' => '  Adé at 40  ', 'startsAt' => '2026-11-14T18:00', 'endsAt' => '2026-11-15T01:00', 'currency' => 'GHS'], $read));

        self::assertSame(200, $this->statusCode());
        self::assertSame(['Adé at 40', '2026-11-14T18:00:00+01:00', '2026-11-15T01:00:00+01:00', 'Africa/Lagos', 'GHS'], [$edited['name'], $edited['startsAt'], $edited['endsAt'], $edited['timeZone'], $edited['currency']]);
        $tag = $this->tag();
        self::assertNotSame($read, $tag);
        self::assertSame($edited, $this->event($this->as($this->owner, 'GET', '/api/events/' . $id)));
        self::assertSame($tag, $this->tag());
    }

    #[Test]
    public function aFieldLeftOutKeepsItsValue(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');

        $edited = $this->event($this->edit($id, ['name' => 'Owambe at night'], $this->tagOf($id)));

        self::assertSame(['Owambe at night', '2026-11-14T16:00:00+01:00', 'NGN'], [$edited['name'], $edited['startsAt'], $edited['currency']]);
    }

    #[Test]
    public function utcDatesKeepTheSavedZoneAndTheInstantOfAnOmittedEndpoint(): void
    {
        $id = $this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'startsAt' => '2027-11-06T23:00', 'endsAt' => '2027-11-07T03:00', 'timeZone' => 'America/New_York']))['id'];

        $this->edit($id, ['startsAt' => '2027-11-07T06:30:27Z', 'endsAt' => '2027-11-07T09:00:00Z'], $this->tagOf($id));
        self::assertSame(200, $this->statusCode());

        $this->edit($id, ['endsAt' => '2027-11-07T10:00Z', 'replyBy' => '2027-11-06'], $this->tagOf($id));
        self::assertSame(200, $this->statusCode());

        $stored = $this->event($this->as($this->owner, 'GET', '/api/events/' . $id));
        self::assertSame(['2027-11-07T01:30:27-05:00', '2027-11-07T05:00:00-05:00', 'America/New_York'], [$stored['startsAt'], $stored['endsAt'], $stored['timeZone']]);
        self::assertSame('2027-11-06T23:59:59-04:00', $stored['repliesCloseAt']);
    }

    /** @param array<string, string> $change */
    #[Test]
    #[DataProvider('refusals')]
    public function anEditIsRefusedWhatTheFormRefuses(array $change, string $field, string $message): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $read = $this->tagOf($id);
        $before = $this->event($this->as($this->owner, 'GET', '/api/events/' . $id));

        $this->edit($id, $change, $read);

        self::assertSame(422, $this->statusCode());
        self::assertSame([$field => $message], $this->violations());
        self::assertSame($before, $this->event($this->as($this->owner, 'GET', '/api/events/' . $id)));
        self::assertSame($read, $this->tag());
    }

    #[Test]
    public function anEditChangesTheType(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');

        $edited = $this->event($this->edit($id, ['type' => 'anniversary'], $this->tagOf($id)));

        self::assertSame(200, $this->statusCode());
        self::assertSame('anniversary', $edited['type']);
        self::assertSame('anniversary', $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['type']);
    }

    #[Test]
    public function anEditCannotTakeTheTypeAway(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $read = $this->tagOf($id);

        $this->edit($id, ['type' => null], $read);

        self::assertSame(422, $this->statusCode());
        self::assertSame(['type' => 'Choose what kind of event it is.'], $this->violations());
        self::assertSame('wedding', $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['type']);
        self::assertSame($read, $this->tag());
    }

    /** London's clocks go forward on 29 March 2026, Paris's the same night: both times stay as typed, each at its own offset. */
    #[Test]
    public function aNewZoneKeepsTheTimesAsTypedAcrossAChangeOfClocks(): void
    {
        $id = $this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'startsAt' => '2026-03-28T19:00', 'endsAt' => '2026-03-29T19:00', 'timeZone' => 'Europe/London']))['id'];

        $edited = $this->event($this->edit($id, ['timeZone' => 'Europe/Paris'], $this->tagOf($id)));

        self::assertSame(['2026-03-28T19:00:00+01:00', '2026-03-29T19:00:00+02:00', 'Europe/Paris'], [$edited['startsAt'], $edited['endsAt'], $edited['timeZone']]);
        self::assertSame(
            ['starts_at' => '2026-03-28 19:00:00', 'starts_at_utc' => '2026-03-28 18:00:00', 'ends_at_utc' => '2026-03-29 17:00:00'],
            self::service(Connection::class)->fetchAssociative('SELECT starts_at, starts_at_utc, ends_at_utc FROM events WHERE id = :id', ['id' => $id]),
        );
    }

    /** @return iterable<string, array{?string}> */
    public static function unnamedVersions(): iterable
    {
        yield 'no If-Match' => [null];
        yield 'If-Match: *' => ['*'];
    }

    #[Test]
    #[DataProvider('unnamedVersions')]
    public function anEditWithoutIfMatchIsRefusedAndSavesNothing(?string $ifMatch): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');

        $this->edit($id, ['name' => 'Changed'], $ifMatch);

        self::assertSame(428, $this->statusCode());
        self::assertSame(ErrorCode::PreconditionRequired->type(), $this->last()['type'] ?? null);
        self::assertSame('Send the version you are changing, as If-Match.', $this->last()['detail'] ?? null);
        self::assertSame('Owambe', $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['name']);
    }

    /** @return iterable<string, array{string}> */
    public static function staleTags(): iterable
    {
        yield 'the tag before a colleague saved' => ['stale'];
        yield 'the current tag, weak' => ['weak'];
    }

    #[Test]
    #[DataProvider('staleTags')]
    public function anEditFromAnOlderVersionIsRefusedAndKeepsTheColleaguesChange(string $which): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $read = $this->tagOf($id);
        $this->edit($id, ['name' => 'Colleague’s name'], $read);
        $current = $this->tag();

        $this->edit($id, ['name' => 'Mine'], 'stale' === $which ? $read : 'W/' . $current);

        self::assertSame(412, $this->statusCode());
        self::assertSame(ErrorCode::PreconditionFailed->type(), $this->last()['type'] ?? null);
        self::assertSame('Somebody else changed this event since you opened it.', $this->last()['detail'] ?? null);
        self::assertSame('Colleague’s name', $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['name']);
    }

    /** @return iterable<string, array{string}> */
    public static function codings(): iterable
    {
        yield 'zstd' => ['zstd'];
        yield 'br' => ['br'];
        yield 'gzip' => ['gzip'];
    }

    #[Test]
    #[DataProvider('codings')]
    public function theTagOfACompressedReadStillMatches(string $coding): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');

        self::assertSame('"1"', $this->tagOf($id));

        $this->edit($id, ['name' => 'Renamed'], '"1-' . $coding . '"');

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('Renamed', $this->event($this->last())['name']);
    }

    #[Test]
    public function aCurrencyNoLongerOfferedStaysThroughAnEditThatLeavesItOut(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        self::service(Connection::class)->executeStatement("UPDATE events SET currency = 'ZWL' WHERE id = :id", ['id' => $id]);

        $this->edit($id, ['name' => 'Renamed'], $this->tagOf($id));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['ZWL', 'Renamed'], [$this->event($this->last())['currency'], $this->event($this->last())['name']]);
    }

    #[Test]
    public function theCurrencyCannotChangeOnceAnAmountIsRecorded(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        self::service(ScriptedEventAmounts::class)->record($id);

        $this->edit($id, ['currency' => 'GHS', 'name' => 'Renamed'], $this->tagOf($id));

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::EventCurrencyInUse->type(), $this->last()['type'] ?? null);
        self::assertSame('application/problem+json', $this->client->getResponse()->headers->get('Content-Type'));
        $kept = $this->event($this->as($this->owner, 'GET', '/api/events/' . $id));
        self::assertSame(['NGN', 'Owambe'], [$kept['currency'], $kept['name']]);

        $this->edit($id, ['currency' => 'NGN', 'name' => 'Renamed'], $this->tagOf($id));
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function aDraftIsMadeLiveAndAudited(): void
    {
        $id = $this->hosted($this->create('Owambe', self::AHEAD));
        $limit = self::service(ScriptedHardLimits::class);
        $asked = $limit->asked('requireLiveRoom');

        $event = $this->event($this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live'));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('live', $event['status']);
        self::assertNotNull($event['madeLiveAt']);
        self::assertEqualsWithDelta(new DateTimeImmutable()->getTimestamp(), new DateTimeImmutable($event['madeLiveAt'])->getTimestamp(), 5);
        self::assertNotSame('', $this->tag());
        self::assertSame($asked + 1, $limit->asked('requireLiveRoom'), 'the plan limit was not consulted');
        self::assertSame($event, $this->event($this->as($this->owner, 'GET', '/api/events/' . $id)));

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventLifecycle::MADE_LIVE, 'subjectType' => 'Event']);
        self::assertInstanceOf(AuditEntry::class, $entry);
        self::assertSame($id, $entry->getSubjectId()->toRfc4122());
        self::assertSame($this->owner->getId()->toRfc4122(), $entry->getActorId()?->toRfc4122());
        self::assertSame(['status' => ['draft', 'live']], $entry->getChanges());
    }

    #[Test]
    public function aDraftIsMadeLiveWithNoVenue(): void
    {
        $id = $this->hosted($this->create('Owambe', self::AHEAD));

        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNull($this->event($this->last())['venue']);
    }

    /** Two tabs: the second Make live finds it Live already, and nothing changes. */
    #[Test]
    public function anEventAlreadyLiveIsRefusedAndKept(): void
    {
        $id = $this->hosted($this->create('Owambe', self::AHEAD));
        $first = $this->event($this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live'));

        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::EventStateInvalid->type(), $this->last()['type'] ?? null);
        self::assertSame('application/problem+json', $this->client->getResponse()->headers->get('Content-Type'));
        self::assertSame($first, $this->event($this->as($this->owner, 'GET', '/api/events/' . $id)));
        self::assertCount(1, self::em()->getRepository(AuditEntry::class)->findBy(['action' => EventLifecycle::MADE_LIVE]));
    }

    /** @return iterable<string, array{string, string}> */
    public static function notDrafts(): iterable
    {
        yield 'paused' => ['paused', 'paused'];
        yield 'ended' => ['ended', 'finished'];
    }

    #[Test]
    #[DataProvider('notDrafts')]
    public function onlyADraftIsMadeLive(string $status, string $phase): void
    {
        $id = $this->hosted($this->create('Owambe', self::AHEAD));
        self::service(Connection::class)->executeStatement('UPDATE events SET status = :status WHERE id = :id', ['status' => $status, 'id' => $id]);

        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');

        self::assertSame(409, $this->statusCode());
        self::assertSame([ErrorCode::EventStateInvalid->type(), $phase], [$this->last()['type'] ?? null, $this->last()['phase'] ?? null]);
        self::assertSame($status, $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['status']);
    }

    #[Test]
    public function aDraftWhoseEndHasPassedStaysADraft(): void
    {
        $id = $this->create('Owambe', '2020-11-14T16:00');

        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::EventConcluded->type(), $this->last()['type'] ?? null);
        self::assertSame('This event’s end has passed, so it cannot be made live. Change its dates first.', $this->last()['detail'] ?? null);
        $kept = $this->event($this->as($this->owner, 'GET', '/api/events/' . $id));
        self::assertSame(['draft', null], [$kept['status'], $kept['madeLiveAt']]);
    }

    #[Test]
    public function overThePlansLimitItStaysADraftAndSaysWhichLimitAndWhichEventEndsFirst(): void
    {
        $this->live(self::AHEAD, '2030-11-16T02:00');
        $first = $this->live(self::AHEAD, '2030-11-15T23:00');
        $id = $this->hosted($this->create('Owambe', self::AHEAD));
        self::service(ScriptedHardLimits::class)->enforce();

        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');

        self::assertSame(403, $this->statusCode());
        self::assertSame(ErrorCode::PlanLimitReached->type(), $this->last()['type'] ?? null);
        self::assertSame(['live_events', 'free', 2, 2], [$this->last()['limit'] ?? null, $this->last()['plan'] ?? null, $this->last()['used'] ?? null, $this->last()['allowed'] ?? null]);
        self::assertSame(['id' => $first['id'], 'name' => $first['name'], 'endsAt' => $first['endsAt'], 'timeZone' => $first['timeZone']], $this->last()['event'] ?? null);
        self::assertSame('Not made live. Your Free plan allows 2 events to be live or paused at a time.', $this->last()['detail'] ?? null);
        self::assertSame('draft', $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['status']);
        self::assertNull(self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventLifecycle::MADE_LIVE, 'subjectId' => Uuid::fromString($id)]));
    }

    #[Test]
    #[DataProvider('editors')]
    public function onlyEventsManageMakesLive(SeededRole $seeded, ?EventRole $on, bool $manages): void
    {
        $id = $this->hosted($this->create('Owambe', self::AHEAD));
        $member = $this->member('member@ire.events', $seeded, $id, $on);

        $this->as($member, 'POST', '/api/events/' . $id . '/make-live');

        self::assertSame($manages ? 200 : 403, $this->statusCode());
    }

    #[Test]
    public function anotherOrganisationsEventIsNotFound(): void
    {
        $id = $this->hosted($this->create('Owambe', self::AHEAD));
        $stranger = $this->account('stranger@elsewhere.events');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();

        $this->as($stranger, 'POST', '/api/events/' . $id . '/make-live');

        self::assertSame(404, $this->statusCode());
        self::assertSame('draft', $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['status']);
    }

    /** @return iterable<string, array{array<string, string>}> */
    public static function editsOfEachKind(): iterable
    {
        yield 'edit alone' => [['name' => 'Renamed']];
        yield 'edit_schedule alone' => [['endsAt' => '2030-11-14T23:00']];
        yield 'both' => [['name' => 'Renamed', 'timeZone' => 'Europe/London']];
    }

    /** @param array<string, string> $change */
    #[Test]
    #[DataProvider('editsOfEachKind')]
    public function aPausedEventIsEditedAndStaysPaused(array $change): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');
        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/pause');

        $this->edit($event['id'], $change, $this->tagOf($event['id']));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('paused', $this->event($this->last())['status']);
    }

    /** @param array<string, string> $change */
    #[Test]
    #[DataProvider('editsOfEachKind')]
    public function aLiveEventIsEditedAsADraftIs(array $change): void
    {
        $id = $this->hosted($this->create('Owambe', self::AHEAD));
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');

        $this->edit($id, $change, $this->tagOf($id));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('live', $this->event($this->last())['status']);
    }

    #[Test]
    public function theResourceSaysItsPhaseAndWhenItFinished(): void
    {
        $draft = $this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'startsAt' => '2020-11-14T16:00', 'endsAt' => '2020-11-15T02:00']));
        self::assertSame(['draft', null], [$draft['phase'], $draft['concludedAt']]);

        $over = $this->live('2020-11-14T16:00', '2020-11-15T02:00');
        self::assertSame(['finished', '2020-11-15T02:00:00+01:00'], [$over['phase'], $over['concludedAt']]);

        $now = $this->live('2020-11-14T16:00', '2030-11-15T02:00');
        self::assertSame(['happening_now', null], [$now['phase'], $now['concludedAt']]);

        $ahead = $this->live(self::AHEAD, '2030-11-15T02:00');
        self::assertSame(['live', 'live', null], [$ahead['status'], $ahead['phase'], $ahead['concludedAt']]);
    }

    #[Test]
    public function anEventCalledOffBeforeItsStartIsFinishedThen(): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');

        $ended = $this->event($this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/end'));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['ended', 'finished'], [$ended['status'], $ended['phase']]);
        self::assertNotNull($ended['concludedAt']);
        self::assertSame('+01:00', new DateTimeImmutable($ended['concludedAt'])->format('P'));
        self::assertEqualsWithDelta(new DateTimeImmutable()->getTimestamp(), new DateTimeImmutable($ended['concludedAt'])->getTimestamp(), 5);
        self::assertNotSame('', $this->tag());
        self::assertSame($ended, $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id'])));

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventLifecycle::ENDED, 'subjectType' => 'Event']);
        self::assertInstanceOf(AuditEntry::class, $entry);
        self::assertSame($this->owner->getId()->toRfc4122(), $entry->getActorId()?->toRfc4122());
        self::assertSame(['status' => ['live', 'ended']], $entry->getChanges());
    }

    #[Test]
    public function anEventEndedWhileItIsHappeningIsFinishedThenAndClosesThen(): void
    {
        $event = $this->live('2020-11-14T16:00', '2030-11-15T02:00');

        $ended = $this->event($this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/end'));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['ended', 'finished'], [$ended['status'], $ended['phase']]);
        self::assertEqualsWithDelta(new DateTimeImmutable()->getTimestamp(), new DateTimeImmutable((string) $ended['concludedAt'])->getTimestamp(), 5);
        $closes = self::service(Connection::class)->fetchOne('SELECT closes_at FROM events WHERE id = :id', ['id' => $event['id']]);
        self::assertEqualsWithDelta(new DateTimeImmutable((string) $ended['concludedAt'])->getTimestamp(), new DateTimeImmutable(Type\string()->coerce($closes) . 'Z')->getTimestamp(), 1);
    }

    #[Test]
    public function aPausedEventIsEnded(): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');
        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'paused' WHERE id = :id", ['id' => $event['id']]);

        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/end');

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('ended', $this->event($this->last())['status']);
    }

    /** @return iterable<string, array{string, string}> */
    public static function notLive(): iterable
    {
        yield 'a draft' => ['draft', 'draft'];
        yield 'an ended event' => ['ended', 'finished'];
    }

    #[Test]
    #[DataProvider('notLive')]
    public function onlyALiveOrPausedEventIsEnded(string $status, string $phase): void
    {
        $id = $this->create('Owambe', self::AHEAD);
        self::service(Connection::class)->executeStatement('UPDATE events SET status = :status WHERE id = :id', ['status' => $status, 'id' => $id]);

        $this->as($this->owner, 'POST', '/api/events/' . $id . '/end');

        self::assertSame(409, $this->statusCode());
        self::assertSame([ErrorCode::EventStateInvalid->type(), $phase], [$this->last()['type'] ?? null, $this->last()['phase'] ?? null]);
        $kept = $this->event($this->as($this->owner, 'GET', '/api/events/' . $id));
        self::assertSame($status, $kept['status']);
        self::assertNull(self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventLifecycle::ENDED]));
    }

    #[Test]
    public function anEventPastItsEndIsNotEndedAgain(): void
    {
        $event = $this->live('2020-11-14T16:00', '2020-11-15T02:00');

        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/end');

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::EventConcluded->type(), $this->last()['type'] ?? null);
        self::assertSame('This event is already over, so it cannot be ended.', $this->last()['detail'] ?? null);
        $kept = $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id']));
        self::assertSame(['live', 'finished', '2020-11-15T02:00:00+01:00'], [$kept['status'], $kept['phase'], $kept['concludedAt']]);
    }

    #[Test]
    #[DataProvider('editors')]
    public function onlyEventsManageEnds(SeededRole $seeded, ?EventRole $on, bool $manages): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');
        $member = $this->member('member@ire.events', $seeded, $event['id'], $on);

        $this->as($member, 'POST', '/api/events/' . $event['id'] . '/end');

        self::assertSame($manages ? 200 : 403, $this->statusCode());
    }

    #[Test]
    public function anotherOrganisationsEventIsNotEnded(): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');
        $stranger = $this->account('stranger@elsewhere.events');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();

        $this->as($stranger, 'POST', '/api/events/' . $event['id'] . '/end');

        self::assertSame(404, $this->statusCode());
        self::assertSame('live', $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id']))['status']);
    }

    /** @return iterable<string, array{string, string, string}> */
    public static function pausablePhases(): iterable
    {
        yield 'live' => [self::AHEAD, '2030-11-15T02:00', 'live'];
        yield 'happening now' => ['2020-11-14T16:00', '2030-11-15T02:00', 'happening_now'];
    }

    #[Test]
    #[DataProvider('pausablePhases')]
    public function aLiveEventIsPausedAndResumedAndAudited(string $startsAt, string $endsAt, string $phase): void
    {
        $event = $this->live($startsAt, $endsAt);
        self::assertSame([$phase, null], [$event['phase'], $event['pausedAt']]);

        $paused = $this->event($this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/pause'));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['paused', 'paused', null], [$paused['status'], $paused['phase'], $paused['concludedAt']]);
        self::assertEqualsWithDelta(new DateTimeImmutable()->getTimestamp(), new DateTimeImmutable((string) $paused['pausedAt'])->getTimestamp(), 5);
        self::assertNotSame('', $this->tag());
        self::assertSame($paused, $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id'])));

        $resumed = $this->event($this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/resume'));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['live', $phase, null], [$resumed['status'], $resumed['phase'], $resumed['pausedAt']]);
        self::assertSame($event['madeLiveAt'], $resumed['madeLiveAt']);

        $audited = static fn (string $action): array => Vec\map(
            self::em()->getRepository(AuditEntry::class)->findBy(['action' => $action, 'subjectType' => 'Event']),
            static fn (AuditEntry $entry): array => [$entry->getSubjectId()->toRfc4122(), $entry->getActorId()?->toRfc4122(), $entry->getChanges()],
        );
        $by = $this->owner->getId()->toRfc4122();
        self::assertSame([[$event['id'], $by, ['status' => ['live', 'paused']]]], $audited(EventLifecycle::PAUSED));
        self::assertSame([[$event['id'], $by, ['status' => ['paused', 'live']]]], $audited(EventLifecycle::RESUMED));
    }

    #[Test]
    public function aPauseRunningPastTheEndIsFinishedThenAndIsNotResumed(): void
    {
        $event = $this->live('2020-11-14T16:00', '2030-11-15T02:00');
        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/pause');
        $this->edit($event['id'], ['endsAt' => '2020-11-15T02:00'], $this->tagOf($event['id']));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();

        $over = $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id']));
        self::assertSame(['paused', 'finished', '2020-11-15T02:00:00+01:00', null], [$over['status'], $over['phase'], $over['concludedAt'], $over['pausedAt']]);

        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/resume');

        self::assertSame(409, $this->statusCode());
        self::assertSame([ErrorCode::EventStateInvalid->type(), 'finished'], [$this->last()['type'] ?? null, $this->last()['phase'] ?? null]);
        self::assertSame('paused', $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id']))['status']);
        self::assertNull(self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventLifecycle::RESUMED]));
    }

    /** @return iterable<string, array{string, string, string}> */
    public static function notPausable(): iterable
    {
        yield 'a draft' => ['draft', self::AHEAD, 'draft'];
        yield 'a paused event' => ['paused', self::AHEAD, 'paused'];
        yield 'an ended event' => ['ended', self::AHEAD, 'finished'];
        yield 'a live event past its end' => ['live', '2020-11-14T16:00', 'finished'];
    }

    #[Test]
    #[DataProvider('notPausable')]
    public function onlyALiveEventNotYetFinishedIsPaused(string $status, string $startsAt, string $phase): void
    {
        $id = $this->create('Owambe', $startsAt);
        self::service(Connection::class)->executeStatement('UPDATE events SET status = :status WHERE id = :id', ['status' => $status, 'id' => $id]);
        self::em()->clear();
        $before = $this->event($this->as($this->owner, 'GET', '/api/events/' . $id));

        $this->as($this->owner, 'POST', '/api/events/' . $id . '/pause');

        self::assertSame(409, $this->statusCode());
        self::assertSame([ErrorCode::EventStateInvalid->type(), $phase], [$this->last()['type'] ?? null, $this->last()['phase'] ?? null]);
        self::assertSame($before, $this->event($this->as($this->owner, 'GET', '/api/events/' . $id)));
        self::assertNull(self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventLifecycle::PAUSED]));
    }

    /** @return iterable<string, array{string, string, string}> */
    public static function notResumable(): iterable
    {
        yield 'a draft' => ['draft', self::AHEAD, 'draft'];
        yield 'a live event' => ['live', self::AHEAD, 'live'];
        yield 'a live event past its end' => ['live', '2020-11-14T16:00', 'finished'];
        yield 'an ended event' => ['ended', self::AHEAD, 'finished'];
    }

    #[Test]
    #[DataProvider('notResumable')]
    public function onlyAPausedEventIsResumed(string $status, string $startsAt, string $phase): void
    {
        $id = $this->create('Owambe', $startsAt);
        self::service(Connection::class)->executeStatement('UPDATE events SET status = :status WHERE id = :id', ['status' => $status, 'id' => $id]);
        self::em()->clear();
        $before = $this->event($this->as($this->owner, 'GET', '/api/events/' . $id));

        $this->as($this->owner, 'POST', '/api/events/' . $id . '/resume');

        self::assertSame(409, $this->statusCode());
        self::assertSame([ErrorCode::EventStateInvalid->type(), $phase], [$this->last()['type'] ?? null, $this->last()['phase'] ?? null]);
        self::assertSame($before, $this->event($this->as($this->owner, 'GET', '/api/events/' . $id)));
    }

    #[Test]
    #[DataProvider('editors')]
    public function onlyEventsManagePausesAndResumes(SeededRole $seeded, ?EventRole $on, bool $manages): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');
        $member = $this->member('member@ire.events', $seeded, $event['id'], $on);

        $this->as($member, 'POST', '/api/events/' . $event['id'] . '/pause');
        self::assertSame($manages ? 200 : 403, $this->statusCode());

        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'paused' WHERE id = :id", ['id' => $event['id']]);
        $this->as($member, 'POST', '/api/events/' . $event['id'] . '/resume');
        self::assertSame($manages ? 200 : 403, $this->statusCode());
    }

    #[Test]
    public function anotherOrganisationsEventIsNotPausedOrResumed(): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');
        $stranger = $this->account('stranger@elsewhere.events');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();

        $this->as($stranger, 'POST', '/api/events/' . $event['id'] . '/pause');
        self::assertSame(404, $this->statusCode());
        self::assertSame('live', $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id']))['status']);

        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/pause');
        $this->as($stranger, 'POST', '/api/events/' . $event['id'] . '/resume');
        self::assertSame(404, $this->statusCode());
        self::assertSame('paused', $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id']))['status']);
    }

    #[Test]
    public function aPausedEventCountsTowardTheActiveEventsLimitAsALiveOneDoes(): void
    {
        $live = $this->live(self::AHEAD, '2030-11-15T02:00');
        $paused = $this->live(self::AHEAD, '2030-11-15T02:00');
        $this->as($this->owner, 'POST', '/api/events/' . $paused['id'] . '/pause');
        $this->live('2020-11-14T16:00', '2020-11-15T02:00');
        $this->create('Draft', self::AHEAD);
        $organisation = self::em()->getRepository(Organisation::class)->find($live['organisationId']);
        self::assertInstanceOf(Organisation::class, $organisation);

        self::assertSame(2, self::service(EventRepository::class)->countActiveIn($organisation, new DateTimeImmutable()));

        $this->as($this->owner, 'POST', '/api/events/' . $paused['id'] . '/resume');
        self::assertSame(2, self::service(EventRepository::class)->countActiveIn($organisation, new DateTimeImmutable()));
    }

    #[Test]
    public function anOrganisationAtItsActiveEventsLimitStillResumes(): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');
        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/pause');
        $this->live(self::AHEAD, '2030-11-15T02:00');
        $limit = self::service(ScriptedHardLimits::class);
        $limit->enforce();
        $asked = $limit->asked('requireLiveRoom');

        $resumed = $this->event($this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/resume'));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('live', $resumed['status']);
        self::assertSame($asked, $limit->asked('requireLiveRoom'), 'Resume consulted the plan limit');
    }

    /** Make live and End now work as before around a pause, and the guest list, seating and replies are another table's: nothing here touches them. */
    #[Test]
    public function aPausedAndResumedEventIsEndedAsAnyLiveOneIs(): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');
        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/pause');
        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/resume');

        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/make-live');
        self::assertSame([409, 'live'], [$this->statusCode(), $this->last()['phase'] ?? null]);

        $ended = $this->event($this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/end'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['ended', 'finished', null], [$ended['status'], $ended['phase'], $ended['pausedAt']]);
    }

    #[Test]
    public function endingAPausedEventClearsWhenItWasPaused(): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');
        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/pause');

        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/end');

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNull(self::service(Connection::class)->fetchOne('SELECT paused_at FROM events WHERE id = :id', ['id' => $event['id']]));
    }

    /** @return iterable<string, array{array<string, string>}> */
    public static function scheduleChanges(): iterable
    {
        yield 'the start' => [['startsAt' => '2020-11-14T17:00']];
        yield 'the end' => [['endsAt' => '2020-11-15T03:00']];
        yield 'the zone' => [['timeZone' => 'Europe/London']];
        yield 'the end and the name' => [['endsAt' => '2020-11-15T03:00', 'name' => 'Renamed']];
    }

    /** @param array<string, string> $change */
    #[Test]
    #[DataProvider('scheduleChanges')]
    public function aFinishedEventsScheduleDoesNotChange(array $change): void
    {
        $event = $this->live('2020-11-14T16:00', '2020-11-15T02:00');

        $this->edit($event['id'], $change, $this->tagOf($event['id']));

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::EventConcluded->type(), $this->last()['type'] ?? null);
        self::assertSame('This event is over, so its start, end and time zone cannot be changed.', $this->last()['detail'] ?? null);
        self::assertSame($event, $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id'])));
        self::assertCount(1, self::em()->getRepository(AuditEntry::class)->findBy(['action' => EventEditor::UPDATED]), 'only the move into the past was recorded');
    }

    /** @return iterable<string, array{array<string, string>}> */
    public static function calledOffScheduleChanges(): iterable
    {
        yield 'the start' => [['startsAt' => '2030-11-14T17:00']];
        yield 'the end' => [['endsAt' => '2030-11-15T03:00']];
        yield 'the zone' => [['timeZone' => 'Europe/London']];
    }

    /** @param array<string, string> $change */
    #[Test]
    #[DataProvider('calledOffScheduleChanges')]
    public function aCalledOffEventsScheduleSaysItWasCalledOff(array $change): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');
        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/end');
        $ended = $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id']));

        $this->edit($event['id'], $change, $this->tagOf($event['id']));

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::EventConcluded->type(), $this->last()['type'] ?? null);
        self::assertSame('This event was called off, so its start, end and time zone cannot be changed.', $this->last()['detail'] ?? null);
        self::assertSame($ended, $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id'])));
    }

    #[Test]
    public function aScheduleSavedFromBeforeTheCallOffIsStale(): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');
        $read = $this->tagOf($event['id']);
        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/end');
        $ended = $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id']));

        $this->edit($event['id'], ['startsAt' => '2030-11-14T17:00'], $read);

        self::assertSame(412, $this->statusCode());
        self::assertSame($ended, $this->event($this->as($this->owner, 'GET', '/api/events/' . $event['id'])));
    }

    /** @return iterable<string, array{string, ?string, string}> */
    public static function calledOffLanguages(): iterable
    {
        yield 'en by Accept-Language' => ['', 'en', 'en'];
        yield 'es by ?locale=' => ['?locale=es', null, 'es'];
        yield 'fr by Accept-Language' => ['', 'fr', 'fr'];
        yield 'pt by ?locale=' => ['?locale=pt', null, 'pt'];
    }

    #[Test]
    #[DataProvider('calledOffLanguages')]
    public function aCalledOffEventsScheduleSaysItWasCalledOffInEachLanguage(string $query, ?string $language, string $locale): void
    {
        $event = $this->live(self::AHEAD, '2030-11-15T02:00');
        $this->as($this->owner, 'POST', '/api/events/' . $event['id'] . '/end');

        $this->as($this->owner, 'PATCH', '/api/events/' . $event['id'] . $query, ['timeZone' => 'Europe/London'], $this->tagOf($event['id']), $language);

        self::assertSame(409, $this->statusCode());
        self::assertSame(self::service(TranslatorInterface::class)->trans('event.schedule_called_off', [], null, $locale), $this->last()['detail'] ?? null);
    }

    #[Test]
    public function aFinishedEventIsRenamedWithItsScheduleSentUnchanged(): void
    {
        $event = $this->live('2020-11-14T16:00', '2020-11-15T02:00');

        $this->edit($event['id'], ['name' => 'Renamed', 'startsAt' => '2020-11-14T16:00', 'endsAt' => '2020-11-15T02:00', 'timeZone' => 'Africa/Lagos'], $this->tagOf($event['id']));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['Renamed', 'finished'], [$this->event($this->last())['name'], $this->event($this->last())['phase']]);
    }

    #[Test]
    public function aFinishedEventIsRenamed(): void
    {
        $event = $this->live('2020-11-14T16:00', '2020-11-15T02:00');
        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'ended', ended_at = '2020-11-14 18:00:00' WHERE id = :id", ['id' => $event['id']]);

        $this->edit($event['id'], ['name' => 'Renamed'], $this->tagOf($event['id']));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['Renamed', '2020-11-14T19:00:00+01:00'], [$this->event($this->last())['name'], $this->event($this->last())['concludedAt']]);
    }

    /** @return iterable<string, array{SeededRole, ?EventRole, bool}> */
    public static function editors(): iterable
    {
        yield 'an administrator' => [SeededRole::Admin, null, true];
        yield 'a lead' => [SeededRole::Member, EventRole::Lead, true];
        yield 'can edit' => [SeededRole::Member, EventRole::CanEdit, true];
        yield 'can view' => [SeededRole::Member, EventRole::CanView, false];
        yield 'can check guests in' => [SeededRole::Member, EventRole::CanCheckIn, false];
    }

    #[Test]
    #[DataProvider('editors')]
    public function onlyEventsManageEdits(SeededRole $seeded, ?EventRole $on, bool $edits): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $tag = $this->tagOf($id);
        $member = $this->member('member@ire.events', $seeded, $id, $on);

        $this->as($member, 'PATCH', '/api/events/' . $id, ['name' => 'Theirs'], $tag);

        self::assertSame($edits ? 200 : 403, $this->statusCode());

        if (!$edits) {
            self::assertSame(ErrorCode::PermissionRequired->type(), $this->last()['type'] ?? null);
        }
    }

    #[Test]
    public function anotherOrganisationsEventCannotBeEdited(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $tag = $this->tagOf($id);
        $stranger = $this->account('stranger@elsewhere.events');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();

        $this->as($stranger, 'PATCH', '/api/events/' . $id, ['name' => 'Theirs'], $tag);

        self::assertSame(404, $this->statusCode());
    }

    /** @return iterable<string, array{string, string, string, string, string}> */
    public static function savedZones(): iterable
    {
        yield 'New York' => ['America/New_York', '2027-03-20T14:00', '2027-03-20T22:00', '2027-03-20T18:00:00+00:00', '2027-03-21T03:00:00+00:00'];
        yield 'UTC' => ['UTC', '2027-03-20T14:00', '2027-03-20T22:00', '2027-03-20T14:00:00+00:00', '2027-03-20T23:00:00+00:00'];
    }

    /** The saved zone is served as saved, and an end-only edit is read in it (sc-189553). */
    #[Test]
    #[DataProvider('savedZones')]
    public function aSavedZoneIsServedOnReadAndThroughAnEndOnlyEdit(string $zone, string $startsAt, string $endsAt, string $startInstant, string $endInstant): void
    {
        $id = $this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'startsAt' => $startsAt, 'endsAt' => $endsAt, 'timeZone' => $zone]))['id'];
        self::em()->clear();

        $read = $this->event($this->as($this->owner, 'GET', '/api/events/' . $id));
        self::assertSame(200, $this->statusCode());
        self::assertSame($zone, $read['timeZone']);
        self::assertSame($startInstant, self::instant($read['startsAt']));

        $edited = $this->event($this->edit($id, ['endsAt' => '2027-03-20T23:00:00'], $this->tag()));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();
        $reread = $this->event($this->as($this->owner, 'GET', '/api/events/' . $id));
        self::assertSame(200, $this->statusCode());

        foreach (['PATCH' => $edited, 'GET after the edit' => $reread] as $which => $served) {
            self::assertSame([$zone, $startInstant, $endInstant], [$served['timeZone'], self::instant($served['startsAt']), self::instant($served['endsAt'])], $which);
        }
    }

    #[Test]
    public function aSavedZoneIsServedOnlyToThoseTheEventIsOpenTo(): void
    {
        $id = $this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'startsAt' => '2027-03-20T14:00', 'endsAt' => '2027-03-20T22:00', 'timeZone' => 'America/New_York']))['id'];
        $viewer = $this->member('viewer@ire.events', SeededRole::Member, $id, EventRole::CanView);
        $stranger = $this->account('stranger@elsewhere.events');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $tag = $this->tagOf($id);

        $this->as($stranger, 'GET', '/api/events/' . $id);
        self::assertSame(404, $this->statusCode());
        $this->as($stranger, 'PATCH', '/api/events/' . $id, ['endsAt' => '2027-03-20T23:00:00'], $tag);
        self::assertSame(404, $this->statusCode());

        self::assertSame('America/New_York', $this->event($this->as($viewer, 'GET', '/api/events/' . $id))['timeZone']);
        self::assertSame(200, $this->statusCode());
        $this->as($viewer, 'PATCH', '/api/events/' . $id, ['endsAt' => '2027-03-20T23:00:00'], $this->tag());
        self::assertSame(403, $this->statusCode());
        self::assertSame(ErrorCode::PermissionRequired->type(), $this->last()['type'] ?? null);
        self::assertSame($tag, $this->tagOf($id));
    }

    #[Test]
    public function anEditIsAuditedWithWhatChangedFromWhatToWhat(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');

        $this->edit($id, ['name' => 'Owambe', 'endsAt' => '2026-11-14T23:00'], $this->tagOf($id));

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventEditor::UPDATED, 'subjectType' => 'Event']);
        self::assertInstanceOf(AuditEntry::class, $entry);
        self::assertSame($id, $entry->getSubjectId()->toRfc4122());
        self::assertSame($this->owner->getId()->toRfc4122(), $entry->getActorId()?->toRfc4122());
        self::assertSame(['endsAt' => ['2026-11-14T16:00:00+01:00', '2026-11-14T23:00:00+01:00']], $entry->getChanges());
        self::assertEqualsWithDelta(new DateTimeImmutable()->getTimestamp(), $entry->getOccurredAt()->getTimestamp(), 5);
    }

    #[Test]
    public function anEditThatChangesNothingRecordsNothing(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $read = $this->tagOf($id);

        $this->edit($id, ['name' => 'Owambe', 'timeZone' => 'Africa/Lagos'], $read);

        self::assertSame(200, $this->statusCode());
        self::assertSame($read, $this->tag());
        self::assertNull(self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventEditor::UPDATED]));
    }

    #[Test]
    public function aPickedAddressIsSavedWithItsPartsAndPlaceIdAndNoCoordinatesAsTheClientsReadIt(): void
    {
        $id = $this->pick();

        $body = $this->as($this->owner, 'POST', $this->path('events'), [
            ...self::valid(),
            'venue' => ['name' => '  The Civic Centre  ', 'address' => self::FORMATTED, 'addressId' => $id],
        ]);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame(self::pickedAs($id), $this->event($body)['venue']);
        self::assertSame(self::pickedAs($id), $this->event($this->as($this->owner, 'GET', '/api/events/' . $this->event($body)['id']))['venue']);
        self::assertSame([null, null], self::em()->getConnection()->fetchNumeric('SELECT venue_latitude, venue_longitude FROM events WHERE id = ?', [$this->event($body)['id']]));
    }

    /** The planner's confirmed wording is kept, not Google's text (sc-141233). */
    #[Test]
    public function aPickedAddressKeepsTheWordsAsTheyReadAtTheSave(): void
    {
        $id = $this->pick();

        $body = $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'venue' => ['name' => null, 'address' => 'Ozumba Mbadiwe Ave, VI', 'addressId' => $id]]);

        $address = Type\shape(['formatted' => Type\string(), 'city' => Type\nullable(Type\string()), 'placeId' => Type\nullable(Type\string())], true)->coerce(Type\shape(['address' => Type\mixed()], true)->coerce($this->event($body)['venue'])['address']);
        self::assertSame(['Ozumba Mbadiwe Ave, VI', 'Lagos', $id], [$address['formatted'], $address['city'], $address['placeId']]);
    }

    /** A pick is held for the planner who made it and their save alone (sc-141233). */
    #[Test]
    public function aPlaceIdAnotherPlannerPickedIsSavedAsTyped(): void
    {
        $id = $this->pick();
        $other = $this->member('admin@ire.events', SeededRole::Admin);

        $body = $this->as($other, 'POST', $this->path('events'), [...self::valid(), 'venue' => ['name' => null, 'address' => self::FORMATTED, 'addressId' => $id]]);

        self::assertSame(201, $this->statusCode());
        self::assertSame(['name' => null, 'address' => self::typed(self::FORMATTED)], $this->event($body)['venue']);
    }

    #[Test]
    public function theSaveSpendsThePickButARefusedSaveKeepsIt(): void
    {
        $id = $this->pick();
        $venue = ['name' => null, 'address' => self::FORMATTED, 'addressId' => $id];

        $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'name' => '', 'venue' => $venue]);
        self::assertSame(422, $this->statusCode());

        $saved = $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'venue' => $venue]);
        self::assertSame(self::pickedAs($id)['address'], Type\shape(['address' => Type\mixed()], true)->coerce($this->event($saved)['venue'])['address']);

        $again = $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'venue' => $venue]);
        self::assertSame(['name' => null, 'address' => self::typed(self::FORMATTED)], $this->event($again)['venue']);
    }

    /** A form still open after its first save sends the same pick again. */
    #[Test]
    public function savingTheSamePickAgainKeepsWhatTheFirstSaveStored(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $venue = ['name' => 'The Civic Centre', 'address' => self::FORMATTED, 'addressId' => $this->pick()];
        $this->edit($id, ['venue' => $venue], $this->tagOf($id));
        $first = $this->event($this->last())['venue'];

        $this->edit($id, ['name' => 'Owambe night', 'venue' => $venue], $this->tagOf($id));

        self::assertSame(200, $this->statusCode());
        self::assertSame($first, $this->event($this->last())['venue']);
        self::assertSame(self::pickedAs($venue['addressId']), $first);
    }

    /** The saved place ID sent back with new words is not the place it was picked as: the words are kept as typed (sc-141233). */
    #[Test]
    public function theSavedPlaceIdWithNewWordsIsSavedAsTyped(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $picked = $this->pick();
        $this->edit($id, ['venue' => ['name' => null, 'address' => self::FORMATTED, 'addressId' => $picked]], $this->tagOf($id));

        $this->edit($id, ['venue' => ['name' => null, 'address' => '12 Bode Thomas Street, Surulere', 'addressId' => $picked]], $this->tagOf($id));

        self::assertSame(200, $this->statusCode());
        self::assertSame(['name' => null, 'address' => self::typed('12 Bode Thomas Street, Surulere')], $this->event($this->last())['venue']);
    }

    /** An event saved before Google keeps its coordinates and has no place ID (sc-141233). */
    #[Test]
    public function anEventSavedBeforeGoogleKeepsWhatItHas(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        self::em()->getConnection()->executeStatement("UPDATE events SET venue_address = 'Victoria Island, Lagos', venue_city = 'Lagos', venue_latitude = 6.43, venue_longitude = 3.42 WHERE id = ?", [$id]);

        $this->edit($id, ['name' => 'Renamed', 'venue' => ['name' => null, 'address' => 'Victoria Island, Lagos']], $this->tagOf($id));

        $address = Type\shape(['address' => Type\shape(['city' => Type\nullable(Type\string()), 'latitude' => Type\nullable(Type\float()), 'longitude' => Type\nullable(Type\float()), 'placeId' => Type\nullable(Type\string())])], true)->coerce($this->event($this->last())['venue'])['address'];
        self::assertSame(['city' => 'Lagos', 'latitude' => 6.43, 'longitude' => 3.42, 'placeId' => null], $address);
    }

    #[Test]
    public function aTypedAddressIsSavedAsTyped(): void
    {
        $body = $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'venue' => ['address' => ' 12 Bode Thomas Street, Surulere ']]);

        self::assertSame(201, $this->statusCode());
        self::assertSame(['name' => null, 'address' => self::typed('12 Bode Thomas Street, Surulere')], $this->event($body)['venue']);
    }

    #[Test]
    public function anAddressTheLookupNeverResolvedIsSavedAsTypedWithoutAskingTheProvider(): void
    {
        $id = $this->publishPicked();

        $body = $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'venue' => ['name' => null, 'address' => 'Ozumba Mbadiwe Avenue', 'addressId' => $id]]);
        self::assertSame([], self::service(ScriptedAddressProvider::class)->asked);

        self::assertSame(201, $this->statusCode());
        self::assertSame(['name' => null, 'address' => self::typed('Ozumba Mbadiwe Avenue')], $this->event($body)['venue']);
    }

    #[Test]
    public function anEventWithNoVenueServesNull(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');

        self::assertNull($this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['venue']);
    }

    /** @return iterable<string, array{array<string, string>, string, string}> */
    public static function venueRefusals(): iterable
    {
        yield 'a venue name past 120' => [['name' => Str\repeat('a', 121)], 'venueName', 'Shorten the venue name to 120 characters or fewer.'];
        yield 'an address past 300' => [['address' => Str\repeat('a', 301)], 'venueAddress', 'Shorten the address to 300 characters or fewer.'];
        yield 'a venue name past 120 marked letters' => [['name' => Str\repeat("e\u{0323}\u{0300}", 121)], 'venueName', 'Shorten the venue name to 120 characters or fewer.'];
        yield 'a venue name of one letter of many marks' => [['name' => 'a' . Str\repeat("\u{0301}", 480)], 'venueName', 'Shorten the venue name to 120 characters or fewer.'];
        yield 'an address past 300 marked letters' => [['address' => Str\repeat("e\u{0323}\u{0300}", 301)], 'venueAddress', 'Shorten the address to 300 characters or fewer.'];
        yield 'an address of one letter of many marks' => [['address' => 'a' . Str\repeat("\u{0301}", 1200)], 'venueAddress', 'Shorten the address to 300 characters or fewer.'];
    }

    /** @param array<string, string> $venue */
    #[Test]
    #[DataProvider('venueRefusals')]
    public function aVenueTooLongIsRefusedOnCreateAndOnEdit(array $venue, string $field, string $message): void
    {
        $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'venue' => $venue]);

        self::assertSame(422, $this->statusCode());
        self::assertSame([$field => $message], $this->violations());

        $id = $this->create('Owambe', '2026-11-14T16:00');
        $this->edit($id, ['venue' => $venue], $this->tagOf($id));

        self::assertSame(422, $this->statusCode());
        self::assertSame([$field => $message], $this->violations());
    }

    #[Test]
    public function theLimitInLettersWithADotAndAToneEachIsSavedAndReadBack(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');

        foreach (["\u{1EB9}\u{0300}", "e\u{0323}\u{0300}"] as $letter) {
            $this->edit($id, ['name' => Str\repeat($letter, 120), 'venue' => ['name' => Str\repeat($letter, 120), 'address' => Str\repeat($letter, 300)], 'arrivalNote' => Str\repeat($letter, 500)], $this->tagOf($id));
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

            $event = $this->event($this->as($this->owner, 'GET', '/api/events/' . $id));
            $venue = Type\shape(['name' => Type\string(), 'address' => Type\shape(['formatted' => Type\string()], true)])->coerce($event['venue']);
            self::assertSame([Str\repeat($letter, 120), Str\repeat($letter, 120), Str\repeat($letter, 300)], [$event['name'], $venue['name'], $venue['address']['formatted']]);
            self::assertSame(Str\repeat($letter, 500), $event['arrivalNote']);
        }
    }

    #[Test]
    public function aVenueNameOf120AfterTrimmingIsAccepted(): void
    {
        $body = $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'venue' => ['name' => '  ' . Str\repeat('a', 120) . '  ']]);

        self::assertSame(201, $this->statusCode());
        self::assertSame(['name' => Str\repeat('a', 120), 'address' => null], $this->event($body)['venue']);
    }

    /** @return iterable<string, array{array<string, string>|null}> */
    public static function clearings(): iterable
    {
        yield 'both fields blank' => [['name' => '  ', 'address' => '']];
        yield 'null' => [null];
    }

    /** @param array<string, string>|null $venue */
    #[Test]
    #[DataProvider('clearings')]
    public function clearingBothFieldsRemovesTheVenue(?array $venue): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $this->edit($id, ['venue' => ['name' => 'The Civic Centre', 'address' => 'Victoria Island']], $this->tagOf($id));

        $this->edit($id, ['venue' => $venue], $this->tagOf($id));

        self::assertSame(200, $this->statusCode());
        self::assertNull($this->event($this->last())['venue']);
    }

    #[Test]
    public function anAddressSentBackUnchangedKeepsItsParts(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $picked = $this->pick();
        $this->edit($id, ['venue' => ['address' => self::FORMATTED, 'addressId' => $picked]], $this->tagOf($id));

        $this->edit($id, ['venue' => ['name' => 'The Civic Centre', 'address' => self::FORMATTED]], $this->tagOf($id));

        self::assertSame(200, $this->statusCode());
        self::assertSame(self::pickedAs($picked), $this->event($this->last())['venue']);

        $this->edit($id, ['venue' => ['name' => 'The Civic Centre', 'address' => 'Victoria Island']], $this->tagOf($id));
        self::assertSame(['name' => 'The Civic Centre', 'address' => self::typed('Victoria Island')], $this->event($this->last())['venue']);
    }

    #[Test]
    public function anEditLeavingTheVenueOutKeepsIt(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $this->edit($id, ['venue' => ['name' => 'The Civic Centre']], $this->tagOf($id));

        $this->edit($id, ['name' => 'Renamed'], $this->tagOf($id));

        self::assertSame(['name' => 'The Civic Centre', 'address' => null], $this->event($this->last())['venue']);
    }

    #[Test]
    public function aVenueIsAuditedAsPartOfTheEventsEdit(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');

        $this->edit($id, ['venue' => ['name' => 'The Civic Centre', 'address' => self::FORMATTED, 'addressId' => $this->pick()]], $this->tagOf($id));

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventEditor::UPDATED, 'subjectType' => 'Event']);
        self::assertInstanceOf(AuditEntry::class, $entry);
        self::assertSame([
            'venueName' => [null, 'The Civic Centre'],
            'venueAddress' => [null, self::FORMATTED],
            'venueCountryCode' => [null, 'NG'],
        ], $entry->getChanges());
    }

    #[Test]
    public function aVenueOnANewEventIsInItsCreateEntry(): void
    {
        $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'venue' => ['address' => 'Victoria Island']]);

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventCreator::CREATED, 'subjectType' => 'Event']);
        self::assertInstanceOf(AuditEntry::class, $entry);
        self::assertSame([null, 'Victoria Island'], $entry->getChanges()['venueAddress'] ?? null);
        self::assertArrayNotHasKey('venueName', $entry->getChanges());
    }

    #[Test]
    public function anArrivalNoteIsSavedTrimmedWithItsLineBreaks(): void
    {
        $body = $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'arrivalNote' => "\n  Side gate on Marylebone Road.\n\nDoors at 17:30.  \n "]);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame("Side gate on Marylebone Road.\n\nDoors at 17:30.", $this->event($body)['arrivalNote']);
    }

    #[Test]
    public function anArrivalNoteStaysWithNeitherVenueNameNorAddress(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');

        $this->edit($id, ['venue' => null, 'arrivalNote' => 'Address to follow; doors at 8'], $this->tagOf($id));

        self::assertSame(200, $this->statusCode());
        self::assertSame([null, 'Address to follow; doors at 8'], [$this->event($this->last())['venue'], $this->event($this->last())['arrivalNote']]);
    }

    /** @return iterable<string, array{string}> */
    public static function noNotes(): iterable
    {
        yield 'emptied' => [''];
        yield 'only spaces and blank lines' => ["  \n\n \t "];
    }

    #[Test]
    #[DataProvider('noNotes')]
    public function anArrivalNoteEmptiedIsRemoved(string $typed): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $this->edit($id, ['arrivalNote' => 'Gate 2'], $this->tagOf($id));

        $this->edit($id, ['arrivalNote' => $typed], $this->tagOf($id));

        self::assertSame(200, $this->statusCode());
        self::assertNull($this->event($this->last())['arrivalNote']);
    }

    #[Test]
    public function anArrivalNoteOf500DecomposedLettersIsSavedAsTyped(): void
    {
        $note = Str\repeat("o\u{0323}\u{0301}", 500);
        $id = $this->create('Owambe', '2026-11-14T16:00');

        $this->edit($id, ['arrivalNote' => " {$note}\n"], $this->tagOf($id));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($note, $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['arrivalNote']);
    }

    #[Test]
    public function anEditLeavingTheArrivalNoteOutKeepsIt(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $this->edit($id, ['arrivalNote' => 'Gate 2'], $this->tagOf($id));

        $this->edit($id, ['venue' => null, 'name' => 'Renamed'], $this->tagOf($id));

        self::assertSame('Gate 2', $this->event($this->last())['arrivalNote']);
    }

    #[Test]
    public function anArrivalNoteOf500CodePointsWithAccentsAndAnEmojiIsSavedAnd501IsRefused(): void
    {
        $note = Str\repeat('a', 494) . 'éñç🚗 b';
        self::assertSame(500, Str\length($note));

        $body = $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'arrivalNote' => $note . '  ']);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame($note, $this->event($body)['arrivalNote']);

        $id = $this->event($body)['id'];
        $this->edit($id, ['arrivalNote' => $note . 'c'], $this->tagOf($id));

        self::assertSame(422, $this->statusCode());
        self::assertSame(['arrivalNote' => 'Shorten the arrival note to 500 characters or fewer.'], $this->violations());

        $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'arrivalNote' => $note . 'c']);
        self::assertSame(422, $this->statusCode());
    }

    /** @return iterable<string, array{string}> */
    public static function arrivalNotesPast500Letters(): iterable
    {
        yield 'marked letters' => [Str\repeat("e\u{0323}\u{0300}", 501)];
        yield 'one letter of many marks' => ['a' . Str\repeat("\u{0301}", 2001)];
    }

    #[Test]
    #[DataProvider('arrivalNotesPast500Letters')]
    public function anArrivalNotePast500LettersIsRefused(string $note): void
    {
        $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'arrivalNote' => $note]);

        self::assertSame(422, $this->statusCode());
        self::assertSame(['arrivalNote' => 'Shorten the arrival note to 500 characters or fewer.'], $this->violations());
    }

    #[Test]
    public function aNoteOf500EndingInSpacesTheClientsTrimIsSaved(): void
    {
        $note = Str\repeat('a', 500);

        $body = $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'arrivalNote' => "\u{3000}" . $note . "\u{2028}\u{202F}\u{3000}"]);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame($note, $this->event($body)['arrivalNote']);
    }

    #[Test]
    public function anAccentTypedAsTwoCodePointsCountsAsOne(): void
    {
        $note = Str\repeat("e\u{301}", 500);

        $body = $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'arrivalNote' => $note]);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame($note, $this->event($body)['arrivalNote']);
    }

    #[Test]
    public function aMemberWhoCannotChangeTheVenueCannotChangeTheArrivalNote(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');
        $tag = $this->tagOf($id);
        $member = $this->member('member@ire.events', SeededRole::Member, $id, EventRole::CanView);

        $this->as($member, 'PATCH', '/api/events/' . $id, ['arrivalNote' => 'Theirs'], $tag);

        self::assertSame(403, $this->statusCode());
        self::assertSame(ErrorCode::PermissionRequired->type(), $this->last()['type'] ?? null);
        self::assertNull($this->event($this->as($member, 'GET', '/api/events/' . $id))['arrivalNote']);
    }

    #[Test]
    public function anArrivalNoteIsAuditedAsPartOfTheEventsEdit(): void
    {
        $id = $this->create('Owambe', '2026-11-14T16:00');

        $this->edit($id, ['arrivalNote' => 'Gate 2'], $this->tagOf($id));

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventEditor::UPDATED, 'subjectType' => 'Event']);
        self::assertInstanceOf(AuditEntry::class, $entry);
        self::assertSame(['arrivalNote' => [null, 'Gate 2']], $entry->getChanges());
    }

    #[Test]
    public function aNewEventHasNoHosts(): void
    {
        self::assertSame([], $this->event($this->as($this->owner, 'POST', $this->path('events'), self::valid()))['hosts']);
    }

    #[Test]
    public function aNewEventIsCreatedWithItsHostsInOneRequest(): void
    {
        $created = $this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'hosts' => ['  Tayo Adeyemi ', "The Okafor\r\nfamily"]]));

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['Tayo Adeyemi', 'The Okafor family'], $created['hosts']);

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventCreator::CREATED, 'subjectType' => 'Event']);
        self::assertInstanceOf(AuditEntry::class, $entry);
        self::assertSame([null, ['Tayo Adeyemi', 'The Okafor family']], $entry->getChanges()['hosts'] ?? null);
    }

    #[Test]
    public function aNewEventWithNoHostsHasNoneInItsCreateEntry(): void
    {
        $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'hosts' => []]);

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventCreator::CREATED, 'subjectType' => 'Event']);
        self::assertSame(201, $this->statusCode());
        self::assertInstanceOf(AuditEntry::class, $entry);
        self::assertArrayNotHasKey('hosts', $entry->getChanges());
    }

    /** @param list<string> $hosts */
    #[Test]
    #[DataProvider('hostRefusals')]
    public function aCreateWithARefusedHostCreatesNothing(array $hosts, string $path, string $message): void
    {
        $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'name' => '', 'hosts' => $hosts]);

        self::assertSame(422, $this->statusCode());
        self::assertSame($message, $this->violations()[$path] ?? null, Json\encode($this->last()));
        self::assertArrayHasKey('name', $this->violations(), 'the hosts were not reported with the rest');
        self::assertSame([], $this->listed());
    }

    #[Test]
    public function theHostsAreSavedAsTypedInTheirOrder(): void
    {
        $id = $this->create('Owambe', self::AHEAD);

        $this->edit($id, ['hosts' => ['  Tayo Adeyemi ', "The Okafor\r\n\nfamily", 'Funmi Adeyemi']], $this->tagOf($id));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['Tayo Adeyemi', 'The Okafor family', 'Funmi Adeyemi'], $this->event($this->last())['hosts']);
        self::assertSame(['Tayo Adeyemi', 'The Okafor family', 'Funmi Adeyemi'], $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['hosts']);
    }

    #[Test]
    public function anEditLeavingTheHostsOutKeepsThem(): void
    {
        $id = $this->hosted($this->create('Owambe', self::AHEAD), ['Funmi Adeyemi', 'Tayo Adeyemi']);

        $this->edit($id, ['name' => 'Renamed'], $this->tagOf($id));

        self::assertSame(['Funmi Adeyemi', 'Tayo Adeyemi'], $this->event($this->last())['hosts']);
    }

    /** @return iterable<string, array{list<string>, string, string}> */
    public static function hostRefusals(): iterable
    {
        yield 'blank' => [['Funmi Adeyemi', " \n "], 'hosts[1]', 'Enter a name or remove this host.'];
        yield 'over 60 characters' => [[Str\repeat('é', 61)], 'hosts[0]', 'A host’s name can be at most 60 characters. This one has 61.'];
        yield 'over 60 marked letters' => [[Str\repeat("e\u{0323}\u{0300}", 61)], 'hosts[0]', 'A host’s name can be at most 60 characters. This one has 61.'];
        yield 'one letter of many marks' => [['a' . Str\repeat("\u{0301}", 240)], 'hosts[0]', 'A host’s name can be at most 60 characters. This one has 1.'];
        yield 'a repeat, regardless of case' => [['Funmi Adeyemi', 'Tayo', ' funmi ADEYEMI'], 'hosts[2]', 'Funmi Adeyemi is already a host.'];
        yield 'a seventh' => [['A', 'B', 'C', 'D', 'E', 'F', 'G'], 'hosts', 'An event can have at most 6 hosts.'];
    }

    /** @param list<string> $hosts */
    #[Test]
    #[DataProvider('hostRefusals')]
    public function theServerRefusesTheHostsTheFormRefuses(array $hosts, string $path, string $message): void
    {
        $id = $this->create('Owambe', self::AHEAD);

        $this->edit($id, ['hosts' => $hosts, 'name' => ''], $this->tagOf($id));

        self::assertSame(422, $this->statusCode());
        self::assertSame($message, $this->violations()[$path] ?? null, Json\encode($this->last()));
        self::assertArrayHasKey('name', $this->violations(), 'the hosts were not reported with the rest');
        self::assertSame([], $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['hosts']);
    }

    #[Test]
    public function sixHostsOf60CharactersEachAreTaken(): void
    {
        $hosts = Vec\map(['a', 'b', 'c', 'd', 'e', 'f'], static fn (string $letter): string => Str\repeat('é', 59) . $letter);
        $id = $this->create('Owambe', self::AHEAD);

        $this->edit($id, ['hosts' => $hosts], $this->tagOf($id));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($hosts, $this->event($this->last())['hosts']);
    }

    #[Test]
    public function hostsOf60LettersWithADotAndAToneOrOfEmojiAreTaken(): void
    {
        $hosts = [Str\repeat("\u{1EB9}\u{0300}", 60), Str\repeat("e\u{0323}\u{0300}", 59) . 'a', Str\repeat('a', 57) . "👨\u{200D}👩\u{200D}👧 🇳🇬"];
        $id = $this->create('Owambe', self::AHEAD);

        $this->edit($id, ['hosts' => $hosts], $this->tagOf($id));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($hosts, $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['hosts']);
    }

    #[Test]
    public function aDraftWithNoHostIsNotMadeLive(): void
    {
        $id = $this->create('Owambe', self::AHEAD);

        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::EventHostRequired->type(), $this->last()['type'] ?? null);
        self::assertSame('Add who is hosting before guests are invited.', $this->last()['detail'] ?? null);
        self::assertSame('draft', $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['status']);
        self::assertNull(self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventLifecycle::MADE_LIVE]));
    }

    #[Test]
    public function aDraftMayRemoveEveryHost(): void
    {
        $id = $this->hosted($this->create('Owambe', self::AHEAD));

        $this->edit($id, ['hosts' => []], $this->tagOf($id));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([], $this->event($this->last())['hosts']);
    }

    /** @return iterable<string, array{bool, bool}> */
    public static function afterDraft(): iterable
    {
        yield 'a live event' => [false, false];
        yield 'a live event past its end' => [true, false];
        yield 'an ended event' => [true, true];
    }

    #[Test]
    #[DataProvider('afterDraft')]
    public function anEventAfterDraftKeepsItsLastHost(bool $past, bool $ended): void
    {
        $id = ($past ? $this->live('2020-11-14T16:00', '2020-11-15T02:00') : $this->live(self::AHEAD, self::AHEAD))['id'];
        if ($ended) {
            self::service(Connection::class)->executeStatement("UPDATE events SET status = 'ended', ended_at = '2020-11-14 18:00:00' WHERE id = :id", ['id' => $id]);
        }

        $this->edit($id, ['hosts' => []], $this->tagOf($id));

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::EventHostRequired->type(), $this->last()['type'] ?? null);
        self::assertSame(['Funmi Adeyemi'], $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['hosts']);
    }

    #[Test]
    public function aLiveEventWithNoHostSavedEditsAsBefore(): void
    {
        $id = $this->hosted($this->live(self::AHEAD, self::AHEAD)['id'], []);

        $this->edit($id, ['name' => 'Renamed', 'hosts' => []], $this->tagOf($id));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->edit($id, ['hosts' => ['Tayo Adeyemi']], $this->tagOf($id));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['Renamed', ['Tayo Adeyemi']], [$this->event($this->last())['name'], $this->event($this->last())['hosts']]);
    }

    #[Test]
    public function aLiveEventsLastHostIsRenamed(): void
    {
        $id = $this->live(self::AHEAD, self::AHEAD)['id'];

        $this->edit($id, ['hosts' => ['Tayo Adeyemi']], $this->tagOf($id));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['Tayo Adeyemi'], $this->event($this->last())['hosts']);
    }

    #[Test]
    #[DataProvider('editors')]
    public function onlyEventsManageNamesTheHosts(SeededRole $seeded, ?EventRole $on, bool $edits): void
    {
        $id = $this->create('Owambe', self::AHEAD);
        $tag = $this->tagOf($id);
        $member = $this->member('member@ire.events', $seeded, $id, $on);

        $this->as($member, 'PATCH', '/api/events/' . $id, ['hosts' => ['Theirs']], $tag);

        self::assertSame($edits ? 200 : 403, $this->statusCode());
    }

    #[Test]
    public function anotherOrganisationCannotNameTheHosts(): void
    {
        $id = $this->create('Owambe', self::AHEAD);
        $tag = $this->tagOf($id);
        $stranger = $this->account('stranger@elsewhere.events');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();

        $this->as($stranger, 'PATCH', '/api/events/' . $id, ['hosts' => ['Theirs']], $tag);

        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function aChangeToTheHostsIsAuditedWithTheOldAndNewList(): void
    {
        $id = $this->hosted($this->create('Owambe', self::AHEAD), ['Funmi Adeyemi', 'Tayo Adeyemi']);

        $this->edit($id, ['hosts' => ['Tayo Adeyemi', 'Funmi Adeyemi']], $this->tagOf($id));

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => EventEditor::UPDATED, 'subjectType' => 'Event']);
        self::assertInstanceOf(AuditEntry::class, $entry);
        self::assertSame(['hosts' => [['Funmi Adeyemi', 'Tayo Adeyemi'], ['Tayo Adeyemi', 'Funmi Adeyemi']]], $entry->getChanges());
    }

    #[Test]
    public function theHostsFollowTheEditsVersionRules(): void
    {
        $id = $this->create('Owambe', self::AHEAD);

        $this->edit($id, ['hosts' => ['Funmi Adeyemi']], null);
        self::assertSame(428, $this->statusCode());

        $this->edit($id, ['hosts' => ['Funmi Adeyemi']], '"0"');
        self::assertSame(412, $this->statusCode());
        self::assertSame([], $this->event($this->as($this->owner, 'GET', '/api/events/' . $id))['hosts']);
    }

    /**
     * The venue the clients' tests read too (packages/api-client), so the two sides cannot drift.
     *
     * @return array{name: string, address: array{formatted: string, ...}, ...}
     */
    private static function picked(): array
    {
        return Type\shape([
            'name' => Type\string(),
            'address' => Type\shape(['formatted' => Type\string()], true),
        ], true)->coerce(Json\decode((string) \file_get_contents(__DIR__ . '/../Fixtures/Venue/picked-venue.json')));
    }

    /** @return array<string, string|null> */
    private static function typed(string $formatted): array
    {
        return ['formatted' => $formatted, 'line1' => null, 'line2' => null, 'city' => null, 'region' => null, 'postalCode' => null, 'countryCode' => null, 'latitude' => null, 'longitude' => null, 'placeId' => null];
    }

    /** @return array{name: string, address: array<string, mixed>} the fixture, picked from the place `$id` */
    private static function pickedAs(string $id): array
    {
        $picked = self::picked();

        return ['name' => $picked['name'], 'address' => [...$picked['address'], 'placeId' => $id]];
    }

    /** Picked as the clients pick it: the save reads the address their lookup resolved. */
    private function pick(): string
    {
        $id = $this->publishPicked();
        $this->as($this->owner, 'GET', '/api/addresses/' . $id);
        self::assertSame(200, $this->statusCode());

        return $id;
    }

    /** A fresh id each time: a held pick outlives a test. Google answers with coordinates, which the event never keeps. */
    private function publishPicked(): string
    {
        $address = Type\shape([
            'formatted' => Type\string(),
            'line1' => Type\string(),
            'line2' => Type\string(),
            'city' => Type\string(),
            'region' => Type\string(),
            'postalCode' => Type\string(),
            'countryCode' => Type\string(),
        ])->coerce(self::picked()['address']);
        $id = 'ChIJ' . SecureRandom\string(16, 'abcdefghijklmnopqrstuvwxyz0123456789');

        self::service(ScriptedAddressProvider::class)->publish($id, new Address(...$address, latitude: 6.4316, longitude: 3.4246, placeId: $id));

        return $id;
    }

    /** @return array{name: string, type: string, startsAt: string, endsAt: string, timeZone: string, currency: string} */
    private static function valid(): array
    {
        return ['name' => 'Owambe', 'type' => 'wedding', 'startsAt' => '2026-11-14T16:00', 'endsAt' => '2026-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN'];
    }

    private function create(string $name, string $startsAt, string $timeZone = 'Africa/Lagos'): string
    {
        $body = $this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'name' => $name, 'startsAt' => $startsAt, 'endsAt' => $startsAt, 'timeZone' => $timeZone]);
        self::assertSame(201, $this->statusCode());

        return $this->event($body)['id'];
    }

    /**
     * Made live while its end is ahead, then moved to `$startsAt` and `$endsAt` in the database, as time would.
     *
     * @return array{id: string, organisationId: string, organisationCountry: string, name: string, type: string, status: string, startsAt: string, endsAt: string, timeZone: string, dayCount: int, currency: string, cover: null, venue: mixed, arrivalNote: ?string, guestsCanWrite: bool, replyBy: ?string, repliesCloseAt: ?string, repliesClosedOn: ?string, hosts: list<string>, thankYou: ?string, madeLiveAt: ?string, pausedAt: ?string, phase: string, concludedAt: ?string, deleteRefusedBecause: ?string, createdAt: string, permissions: list<string>, roleOnEvent: ?string}
     */
    private function live(string $startsAt, string $endsAt): array
    {
        $id = $this->hosted($this->event($this->as($this->owner, 'POST', $this->path('events'), [...self::valid(), 'startsAt' => self::AHEAD, 'endsAt' => self::AHEAD]))['id']);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->edit($id, ['startsAt' => $startsAt, 'endsAt' => $endsAt], $this->tagOf($id));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();

        return $this->event($this->as($this->owner, 'GET', '/api/events/' . $id));
    }

    /** @param list<string> $hosts */
    private function hosted(string $id, array $hosts = ['Funmi Adeyemi']): string
    {
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => Json\encode($hosts), 'id' => $id]);

        return $id;
    }

    private function tagOf(string $id): string
    {
        $this->as($this->owner, 'GET', '/api/events/' . $id);

        return $this->tag();
    }

    private function tag(): string
    {
        return (string) $this->client->getResponse()->headers->get('ETag');
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function edit(string $id, array $body, ?string $ifMatch): array
    {
        return $this->as($this->owner, 'PATCH', '/api/events/' . $id, $body, $ifMatch);
    }

    /** @return list<string> */
    private function listed(string $query = ''): array
    {
        $body = $this->as($this->owner, 'GET', $this->path('events' . ('' === $query ? '' : '?' . $query)));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return Vec\map(Type\vec(Type\shape(['name' => Type\string()], true))->coerce($body['events']), static fn (array $event): string => $event['name']);
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array{id: string, organisationId: string, organisationCountry: string, name: string, type: string, status: string, startsAt: string, endsAt: string, timeZone: string, dayCount: int, currency: string, cover: null, venue: mixed, arrivalNote: ?string, guestsCanWrite: bool, replyBy: ?string, repliesCloseAt: ?string, repliesClosedOn: ?string, hosts: list<string>, thankYou: ?string, madeLiveAt: ?string, pausedAt: ?string, phase: string, concludedAt: ?string, deleteRefusedBecause: ?string, createdAt: string, permissions: list<string>, roleOnEvent: ?string}
     */
    private function event(array $body): array
    {
        return Type\shape([
            'id' => Type\string(),
            'organisationId' => Type\string(),
            'organisationCountry' => Type\string(),
            'name' => Type\string(),
            'type' => Type\string(),
            'status' => Type\string(),
            'startsAt' => Type\string(),
            'endsAt' => Type\string(),
            'timeZone' => Type\string(),
            'dayCount' => Type\int(),
            'currency' => Type\string(),
            'cover' => Type\null(),
            'venue' => Type\mixed(),
            'arrivalNote' => Type\nullable(Type\string()),
            'guestsCanWrite' => Type\bool(),
            'replyBy' => Type\nullable(Type\string()),
            'repliesCloseAt' => Type\nullable(Type\string()),
            'repliesClosedOn' => Type\nullable(Type\string()),
            'hosts' => Type\vec(Type\string()),
            'thankYou' => Type\nullable(Type\string()),
            'madeLiveAt' => Type\nullable(Type\string()),
            'pausedAt' => Type\nullable(Type\string()),
            'phase' => Type\string(),
            'concludedAt' => Type\nullable(Type\string()),
            'deleteRefusedBecause' => Type\nullable(Type\string()),
            'createdAt' => Type\string(),
            'permissions' => Type\vec(Type\string()),
            'roleOnEvent' => Type\nullable(Type\string()),
        ])->assert($body['event'] ?? null);
    }

    /** @return array<string, string> */
    private function violations(): array
    {
        $found = [];

        foreach (Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($this->last()['violations'] ?? []) as $violation) {
            $found[$violation['propertyPath']] = $violation['message'];
        }

        return $found;
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, SeededRole $seeded, ?string $eventId = null, ?EventRole $on = null): User
    {
        $user = $this->account($address);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        if (null !== $eventId && null !== $on) {
            self::onEvent($user, $eventId, $on);
        }

        return $user;
    }

    /** @return array{events: list<array<string, mixed>>, total: int, page: int, itemsPerPage: int} */
    private static function page(array $body): array
    {
        return Type\shape([
            'events' => Type\vec(Type\dict(Type\string(), Type\mixed())),
            'total' => Type\int(),
            'page' => Type\int(),
            'itemsPerPage' => Type\int(),
        ])->coerce($body);
    }

    private function path(string $rest): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/' . $rest;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null, ?string $ifMatch = null, ?string $language = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            ...null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch],
            ...null === $language ? [] : ['HTTP_ACCEPT_LANGUAGE' => $language],
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private static function instant(string $served): string
    {
        return new DateTimeImmutable($served)->setTimezone(new DateTimeZone('UTC'))->format(\DATE_ATOM);
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
