<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\CataloguePart;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Repository\CatalogueVersionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

final class BudgetTemplatesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $target;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $this->owner = $this->account('owner@bloom.events', 'Harriet Cole');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Bloom Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->target = $this->newEvent('Autumn wedding', 'wedding', '2027-10-09');
    }

    #[Test]
    public function theSameTypeIsListedFirstAndAnEventWithNoCostIsNotListed(): void
    {
        $birthday = $this->newEvent('Chidi’s 30th', 'birthday', '2027-05-01');
        $this->line($birthday, 'Cake', 'catering', 'fixed', amount: '150');
        $earlier = $this->newEvent('Spring wedding', 'wedding', '2027-04-10');
        $this->line($earlier, 'Dinner', 'catering', 'per_head', rate: '48');
        $later = $this->newEvent('Summer wedding', 'wedding', '2027-06-12');
        $this->line($later, 'Dinner', 'catering', 'per_head', rate: '52');
        $this->newEvent('Empty wedding', 'wedding', '2027-07-01');

        $list = $this->sources();

        self::assertTrue($list['typed']);
        self::assertSame(
            [['same_type', ['Summer wedding', 'Spring wedding']], ['other_types', ['Chidi’s 30th']]],
            Vec\map(self::listed($list), static fn (array $group): array => [$group['kind'], Vec\map($group['sources'], static fn (array $source): string => $source['name'])]),
        );
        self::assertSame(['kind' => 'event', 'startsOn' => '2027-06-12', 'costs' => 1, 'currency' => 'GBP', 'type' => 'wedding'], [
            'kind' => self::listed($list)[0]['sources'][0]['kind'],
            'startsOn' => self::listed($list)[0]['sources'][0]['startsOn'],
            'costs' => self::listed($list)[0]['sources'][0]['costs'],
            'currency' => self::listed($list)[0]['sources'][0]['currency'],
            'type' => self::listed($list)[0]['sources'][0]['type'],
        ]);
    }

    #[Test]
    public function anEventOfTypeOtherListsEveryEventMostRecentFirstThenTheTemplates(): void
    {
        $other = $this->newEvent('Launch', 'other', '2027-11-01');
        $wedding = $this->newEvent('Summer wedding', 'wedding', '2027-06-12');
        $this->line($wedding, 'Dinner', 'catering', 'per_head', rate: '52');
        $this->saveTemplate($wedding, 'Wedding, London');
        $birthday = $this->newEvent('Chidi’s 30th', 'birthday', '2027-07-01');
        $this->line($birthday, 'Cake', 'catering', 'fixed', amount: '150');

        $list = $this->sources($other);

        self::assertFalse($list['typed']);
        self::assertSame(
            [['events', ['Chidi’s 30th', 'Summer wedding']], ['templates', ['Wedding, London']]],
            Vec\map(self::listed($list), static fn (array $group): array => [$group['kind'], Vec\map($group['sources'], static fn (array $source): string => $source['name'])]),
        );
    }

    #[Test]
    public function anEventNotOverComesAcrossAtItsPlannedRatesAndTheQuantitiesComeFromTheNewEvent(): void
    {
        $source = $this->newEvent('Summer wedding', 'wedding', '2027-06-12');
        $this->line($source, 'Dinner', 'catering', 'per_head', rate: '48.50');
        $this->line($source, 'Venue hire', 'venue', 'fixed', amount: '2000');

        $preview = $this->preview('event', $source);

        self::assertFalse($preview['concluded'] ?? null);
        self::assertSame(
            [['Dinner', 'per_head', '48.50', false, 'not_over'], ['Venue hire', 'fixed', '2000.00', false, 'not_over']],
            Vec\map(self::lines($preview), static fn (array $line): array => [$line['label'], $line['basis'], $line['rate'], $line['actual'], $line['fallback']]),
        );

        $budget = $this->start('event', $source);

        self::assertSame(200, $this->statusCode(), Json\encode($budget));
        self::assertSame(
            [['Dinner', '48.50', null, 0], ['Venue hire', null, '2000.00', 1]],
            Vec\map(self::budgetLines($budget), static fn (array $line): array => [$line['label'], $line['rate'], $line['amount'], $line['quantity']['count']]),
        );
    }

    #[Test]
    public function aConcludedEventBringsWhatItCameToOnlyWhereOnePaidQuoteCoversTheCostAlone(): void
    {
        $source = $this->concludedWedding();

        $preview = $this->preview('event', $source);

        self::assertTrue($preview['concluded'] ?? null);
        self::assertSame(
            [
                ['Cake', '170.00', '150.00', true, null],
                ['Flowers', '400.00', '400.00', false, 'shared_quote'],
                ['Arch', '100.00', '100.00', false, 'shared_quote'],
                ['DJ', '850.00', '850.00', false, 'no_quote'],
                ['Cars', '300.00', '300.00', false, 'nothing_paid'],
            ],
            Vec\map(self::lines($preview), static fn (array $line): array => [$line['label'], $line['rate'], $line['planned'], $line['actual'], $line['fallback']]),
        );

        $budget = $this->start('event', $source);
        self::assertSame(
            ['Cake' => '170.00', 'Flowers' => '400.00', 'Arch' => '100.00', 'DJ' => '850.00', 'Cars' => '300.00'],
            self::amounts($budget),
        );
    }

    #[Test]
    public function withoutVendorsACopyCarriesPlannedRatesAndNoActualsAndCalibrationIsLocked(): void
    {
        $source = $this->concludedWedding();
        $this->dropVendorsFromThePlan();

        $preview = $this->preview('event', $source);

        self::assertSame([true, null], [Iter\contains_key($preview, 'concluded'), $preview['concluded'] ?? null]);
        self::assertSame(
            [['Cake', '150.00', false, null], ['Flowers', '400.00', false, null], ['Arch', '100.00', false, null], ['DJ', '850.00', false, null], ['Cars', '300.00', false, null]],
            Vec\map(self::lines($preview), static fn (array $line): array => [$line['label'], $line['rate'], $line['actual'], $line['fallback']]),
        );
        self::assertSame('150.00', self::amounts($this->start('event', $source))['Cake']);

        $refused = $this->as($this->owner, 'GET', $this->budget($this->target) . '/calibration');
        self::assertSame([403, ErrorCode::PlanRequired->type()], [$this->statusCode(), $refused['type'] ?? null]);
    }

    #[Test]
    public function aSourceInAnotherCurrencyComesAcrossUnpricedAndNeverConverted(): void
    {
        $lisbon = $this->newEvent('Lisbon wedding', 'wedding', '2027-05-15', 'EUR');
        $this->line($lisbon, 'Dinner', 'catering', 'per_head', rate: '60', currency: 'EUR');

        $preview = $this->preview('event', $lisbon);

        self::assertSame('EUR', Type\shape(['currency' => Type\string()], true)->coerce($preview['source'] ?? null)['currency']);
        self::assertSame([['Dinner', '0.00', null, false, 'other_currency']], Vec\map(self::lines($preview), static fn (array $line): array => [$line['label'], $line['rate'], $line['planned'], $line['actual'], $line['fallback']]));
        self::assertSame([['Dinner', '0.00', true]], Vec\map(self::budgetLines($this->start('event', $lisbon)), static fn (array $line): array => [$line['label'], $line['rate'], $line['notPriced']]));
    }

    #[Test]
    public function aMenuLineComesAcrossWithNoRateFromATemplateAndFromAConcludedEventAndSaysWhy(): void
    {
        $source = $this->newEvent('Summer wedding', 'wedding', '2027-06-12');
        $this->line($source, 'Wedding menu', 'catering', 'from_menu');
        $template = $this->saveTemplate($source, 'Wedding, London');
        $this->conclude($source);

        $preview = $this->preview('event', $source);

        self::assertSame([['Wedding menu', 'from_menu', false, 'from_menu']], Vec\map(self::lines($preview), static fn (array $line): array => [$line['label'], $line['basis'], $line['actual'], $line['fallback']]));
        self::assertSame([['Wedding menu', null, null]], Vec\map(self::budgetLines($this->start('event', $source)), static fn (array $line): array => [$line['label'], $line['rate'], $line['amount']]));
        $winter = $this->newEvent('Winter wedding', 'wedding', '2027-12-12');
        self::assertSame([['Wedding menu', null, null]], Vec\map(self::budgetLines($this->start('template', $template, $winter)), static fn (array $line): array => [$line['label'], $line['rate'], $line['amount']]));
    }

    #[Test]
    public function aBudgetWithACostIsNotStartedFromAnotherAndNothingIsAdded(): void
    {
        $source = $this->newEvent('Summer wedding', 'wedding', '2027-06-12');
        $this->line($source, 'Dinner', 'catering', 'per_head', rate: '48');
        $this->line($this->target, 'Cake', 'catering', 'fixed', amount: '150');

        $refused = $this->start('event', $source);

        self::assertSame([409, ErrorCode::BudgetHasCosts->type()], [$this->statusCode(), $refused['type'] ?? null]);
        self::assertSame(['Cake' => '150.00'], self::amounts($this->as($this->owner, 'GET', $this->budget($this->target))));
    }

    #[Test]
    public function aTemplateNameIsRequiredAtMost80CharactersAndUniqueIgnoringCase(): void
    {
        $this->line($this->target, 'Dinner', 'catering', 'per_head', rate: '48');

        foreach (['   ' => 'Enter a name for the template.', Str\repeat('é', 81) => 'Shorten the name to 80 characters or fewer.'] as $name => $message) {
            $refused = $this->as($this->owner, 'POST', $this->budget($this->target) . '/templates', ['name' => $name]);
            self::assertSame([422, 'name', $message], [$this->statusCode(), $refused['violations'][0]['propertyPath'] ?? null, $refused['violations'][0]['message'] ?? null], Json\encode($refused));
        }

        $saved = $this->as($this->owner, 'POST', $this->budget($this->target) . '/templates', ['name' => ' Wedding ']);
        self::assertSame([201, 'Wedding'], [$this->statusCode(), $saved['template']['name'] ?? null]);

        $taken = $this->as($this->owner, 'POST', $this->budget($this->target) . '/templates', ['name' => 'wedding']);
        self::assertSame([422, 'name', 'A template with that name already exists. Choose another name.'], [$this->statusCode(), $taken['violations'][0]['propertyPath'] ?? null, $taken['violations'][0]['message'] ?? null]);
        self::assertSame(80, Str\length(Str\repeat('é', 80)));
        $this->as($this->owner, 'POST', $this->budget($this->target) . '/templates', ['name' => Str\repeat('é', 80)]);
        self::assertSame(201, $this->statusCode());
    }

    #[Test]
    public function aBudgetWithNoCostIsNotSavedAsATemplate(): void
    {
        $refused = $this->as($this->owner, 'POST', $this->budget($this->target) . '/templates', ['name' => 'Wedding']);

        self::assertSame([409, ErrorCode::BudgetHasNoCosts->type()], [$this->statusCode(), $refused['type'] ?? null]);
    }

    #[Test]
    public function aTemplateKeepsRatesNotQuantitiesAndIsNotChangedByItsEvent(): void
    {
        $source = $this->newEvent('Summer wedding', 'wedding', '2027-06-12');
        $dinner = $this->line($source, 'Dinner', 'catering', 'per_head', rate: '48');
        $templateId = $this->saveTemplate($source, 'Wedding, London');
        $this->as($this->owner, 'PUT', $this->budget($source) . '/lines/' . $dinner, ['label' => 'Dinner', 'category' => 'catering', 'basis' => 'per_head', 'rate' => '99', 'currency' => 'GBP']);
        self::assertSame(200, $this->statusCode());

        $preview = $this->preview('template', $templateId);

        self::assertSame([true, null], [Iter\contains_key($preview, 'concluded'), $preview['concluded'] ?? null]);
        self::assertSame([['Dinner', '48.00', false, null]], Vec\map(self::lines($preview), static fn (array $line): array => [$line['label'], $line['rate'], $line['actual'], $line['fallback']]));
        self::assertSame([['Dinner', '48.00', 0]], Vec\map(self::budgetLines($this->start('template', $templateId)), static fn (array $line): array => [$line['label'], $line['rate'], $line['quantity']['count']]));
    }

    #[Test]
    public function aChargeIsPreviewedAsTheMarginPageWorksItOutAndMarkupsComeAcrossAsMarkups(): void
    {
        $this->plan(Plan::Enterprise);
        $source = $this->newEvent('Summer wedding', 'wedding', '2027-06-12');
        $this->line($source, 'Venue hire', 'venue', 'fixed', amount: '2000');
        $this->line($source, 'Dinner', 'catering', 'per_head', rate: '40.12');
        $cake = $this->line($source, 'Cake', 'catering', 'fixed', amount: '150');
        $this->as($this->owner, 'PUT', $this->budget($source) . '/markup', ['markup' => '25']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'PUT', $this->budget($source) . '/markups/catering', ['markup' => '12.5']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'PUT', $this->budget($source) . '/lines/' . $cake . '/charge', ['price' => '180', 'currency' => 'GBP']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $charges = [
            ['source' => 'event', 'markup' => '25', 'price' => null, 'charged' => '2500.00'],
            ['source' => 'category', 'markup' => '12.5', 'price' => null, 'charged' => '45.14'],
            ['source' => 'price', 'markup' => null, 'price' => '180.00', 'charged' => '180.00'],
        ];
        self::assertSame($charges, Vec\map(self::lines($this->preview('event', $source)), static fn (array $line): mixed => $line['charge']));

        $this->start('event', $source);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $margin = $this->margin($this->target);
        self::assertSame(['event' => '25', 'categories' => ['catering' => '12.5']], $margin['markups']);
        self::assertSame([['event', null], ['category', null], ['price', '180.00']], Vec\map($margin['lines'], static fn (array $line): array => [$line['source'], $line['price']]));

        $template = $this->saveTemplate($source, 'Wedding, marked up');
        self::assertSame($charges, Vec\map(self::lines($this->preview('template', $template)), static fn (array $line): mixed => $line['charge']));
        $winter = $this->newEvent('Winter wedding', 'wedding', '2027-12-12');
        $this->start('template', $template, $winter);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['event' => '25', 'categories' => ['catering' => '12.5']], $this->margin($winter)['markups']);
    }

    #[Test]
    public function withoutMarginOrBudgetMarginNoChargeComesAcrossOrIsCopied(): void
    {
        $this->plan(Plan::Enterprise);
        $source = $this->newEvent('Summer wedding', 'wedding', '2027-06-12');
        $this->line($source, 'Venue hire', 'venue', 'fixed', amount: '2000');
        $this->as($this->owner, 'PUT', $this->budget($source) . '/markup', ['markup' => '25']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $template = $this->saveTemplate($source, 'Wedding, marked up');

        $this->plan(Plan::Free);

        self::assertSame([null], Vec\map(self::lines($this->preview('event', $source)), static fn (array $line): mixed => $line['charge']));
        self::assertSame([null], Vec\map(self::lines($this->preview('template', $template)), static fn (array $line): mixed => $line['charge']));
        $this->start('event', $source);
        self::assertSame(200, $this->statusCode());
        $this->plan(Plan::Enterprise);
        $margin = $this->margin($this->target);
        self::assertSame(['event' => null, 'categories' => []], $margin['markups']);
        self::assertSame(['none'], Vec\map($margin['lines'], static fn (array $line): string => $line['source']));
    }

    #[Test]
    public function aPerHeadCostComesAcrossAtWhatWasPaidPerAcceptedGuestAndAtItsPlannedRateWithNoGuests(): void
    {
        $source = $this->newEvent('Adeyemi wedding', 'wedding', '2027-06-12');
        $this->live($source);
        foreach (['Ada', 'Bisi', 'Chidi'] as $name) {
            $this->answer($source, $this->guest($source, $name), 'coming');
        }

        $dinner = $this->line($source, 'Dinner', 'catering', 'per_head', rate: '48');
        $savour = $this->quote($source, $this->vendor('Savour Kitchen', 'catering'), '154', [$dinner]);
        $this->paid($source, $this->payment($source, $savour, '154'), '154');
        $empty = $this->newEvent('Garden party', 'wedding', '2027-06-20');
        $canapes = $this->line($empty, 'Canapés', 'catering', 'per_head', rate: '12');
        $bites = $this->quote($empty, $this->vendor('Bites', 'catering'), '100', [$canapes]);
        $this->paid($empty, $this->payment($empty, $bites, '100'), '100');
        $this->conclude($source);
        $this->conclude($empty);

        self::assertSame(
            [['Dinner', '51.33', '48.00', true, null]],
            Vec\map(self::lines($this->preview('event', $source)), static fn (array $line): array => [$line['label'], $line['rate'], $line['planned'], $line['actual'], $line['fallback']]),
        );
        self::assertSame(
            [['Canapés', '12.00', '12.00', false, 'no_quantity']],
            Vec\map(self::lines($this->preview('event', $empty)), static fn (array $line): array => [$line['label'], $line['rate'], $line['planned'], $line['actual'], $line['fallback']]),
        );
        self::assertSame(['Dinner' => '51.33'], self::amounts($this->start('event', $source)));
    }

    #[Test]
    public function onlyAnOwnerAdminOrTheLeadStartsFromAnotherAndALeadSeesOnlyTheEventsTheyLead(): void
    {
        $source = $this->newEvent('Summer wedding', 'wedding', '2027-06-12');
        $this->line($source, 'Dinner', 'catering', 'per_head', rate: '48');
        $editor = $this->member('editor@bloom.events', 'Ed Ito', EventRole::CanEdit);
        $stranger = $this->member('member@bloom.events', 'Mo Ember', null);
        $lead = $this->member('lead@bloom.events', 'Lee Ade', EventRole::Lead);
        $outsider = $this->account('owner@other.events', 'Ola Other');
        self::service(OrganisationFounder::class)->found($outsider, 'Other Events', 'GB', 'Europe/London');
        self::em()->flush();

        $refused = $this->as($editor, 'GET', $this->budget($this->target) . '/sources');
        self::assertSame([403, ErrorCode::PermissionRequired->type()], [$this->statusCode(), $refused['type'] ?? null]);
        $this->as($stranger, 'GET', $this->budget($this->target) . '/sources');
        self::assertSame(404, $this->statusCode());
        $this->as($outsider, 'GET', $this->budget($this->target) . '/sources');
        self::assertSame(404, $this->statusCode());

        self::assertSame([], self::listed($this->sources(as: $lead)));
        $this->as($lead, 'GET', $this->budget($this->target) . '/sources/event/' . $source);
        self::assertSame(404, $this->statusCode());

        self::onEvent($lead, $source, EventRole::Lead);
        self::assertCount(1, self::listed($this->sources(as: $lead)));
    }

    #[Test]
    public function calibrationIsPlannedAgainstPaidByCategoryAndPaidByVendorFromConcludedEventsOnly(): void
    {
        self::assertSame(['currencies' => []], $this->calibration());

        $this->concludedWedding();
        $open = $this->newEvent('Open wedding', 'wedding', '2027-12-01');
        $this->line($open, 'Late cake', 'catering', 'fixed', amount: '90');

        self::assertSame(['currencies' => [[
            'currency' => 'GBP',
            'categories' => [['category' => 'catering', 'planned' => '150.00', 'actual' => '170.00', 'variance' => ['amount' => '20.00', 'percent' => '13.3'], 'events' => 1]],
            'vendors' => [
                ['name' => 'Bloom & Co', 'paid' => [['amount' => '500.00', 'currency' => 'GBP']], 'events' => 1],
                ['name' => 'Savour Kitchen', 'paid' => [['amount' => '170.00', 'currency' => 'GBP']], 'events' => 1],
            ],
        ]]], self::withoutIds($this->calibration()));
    }

    #[Test]
    public function calibrationIsEmptyWhenEveryPaidQuoteCoversSeveralCosts(): void
    {
        $source = $this->newEvent('Summer wedding', 'wedding', '2027-06-12');
        $flowers = $this->line($source, 'Flowers', 'flowers', 'fixed', amount: '400');
        $arch = $this->line($source, 'Arch', 'flowers', 'fixed', amount: '100');
        $quote = $this->quote($source, $this->vendor('Bloom & Co', 'flowers'), '500', [$flowers, $arch]);
        $this->paid($source, $this->payment($source, $quote, '500'), '500');
        $this->conclude($source);

        self::assertSame(['currencies' => []], $this->calibration());
    }

    #[Test]
    public function calibrationKeepsEachCurrencyApartAndLeavesOutCancelledPayments(): void
    {
        $this->concludedWedding();
        $lisbon = $this->newEvent('Lisbon wedding', 'wedding', '2027-05-15', 'EUR');
        $cake = $this->line($lisbon, 'Cake', 'catering', 'fixed', amount: '100', currency: 'EUR');
        $doces = $this->quote($lisbon, $this->vendor('Doces', 'catering'), '170', [$cake], 'EUR');
        $this->paid($lisbon, $this->payment($lisbon, $doces, '120', 'EUR'), '120', 'EUR');
        $this->as($this->owner, 'POST', $this->budget($lisbon) . '/payments/' . $this->payment($lisbon, $doces, '50', 'EUR', 'Balance') . '/cancellation', ['reason' => 'Not owed']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->conclude($lisbon);

        $figures = self::byCurrency($this->calibration());

        self::assertSame(['EUR', 'GBP'], Vec\sort(Vec\keys($figures)));
        self::assertSame([['category' => 'catering', 'planned' => '100.00', 'actual' => '120.00', 'variance' => ['amount' => '20.00', 'percent' => '20.0'], 'events' => 1]], $figures['EUR']['categories']);
        self::assertSame([['category' => 'catering', 'planned' => '150.00', 'actual' => '170.00', 'variance' => ['amount' => '20.00', 'percent' => '13.3'], 'events' => 1]], $figures['GBP']['categories']);
        self::assertSame([['Doces', [['amount' => '120.00', 'currency' => 'EUR']]]], Vec\map($figures['EUR']['vendors'], static fn (array $vendor): array => [$vendor['name'], $vendor['paid']]));
    }

    #[Test]
    public function calibrationNeverCountsAnotherOrganisationsEventsEvenForTheirOwner(): void
    {
        $this->concludedWedding();
        $other = self::service(OrganisationFounder::class)->found(self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), 'Bloom Abroad', 'GB', 'Europe/London');
        self::em()->flush();
        $abroad = $this->newEvent('Paris wedding', 'wedding', '2027-06-20', in: $other->getId()->toRfc4122());
        $cake = $this->line($abroad, 'Cake', 'catering', 'fixed', amount: '900');
        $quote = $this->quote($abroad, $this->vendor('Pâtisserie', 'catering', $other->getId()->toRfc4122()), '990', [$cake]);
        $this->paid($abroad, $this->payment($abroad, $quote, '990'), '990');
        $this->conclude($abroad);

        $figures = self::byCurrency($this->calibration());

        self::assertSame([['category' => 'catering', 'planned' => '150.00', 'actual' => '170.00', 'variance' => ['amount' => '20.00', 'percent' => '13.3'], 'events' => 1]], $figures['GBP']['categories']);
        self::assertSame(['Bloom & Co', 'Savour Kitchen'], Vec\map($figures['GBP']['vendors'], static fn (array $vendor): mixed => $vendor['name']));
    }

    #[Test]
    public function aLeadsCalibrationCountsOnlyTheEventsTheyLead(): void
    {
        $this->concludedWedding();
        $led = $this->newEvent('Led wedding', 'wedding', '2027-07-03');
        $cake = $this->line($led, 'Cake', 'catering', 'fixed', amount: '200');
        $quote = $this->quote($led, $this->vendor('Crumbs', 'catering'), '230', [$cake]);
        $this->paid($led, $this->payment($led, $quote, '230'), '230');
        $this->conclude($led);
        $lead = $this->member('lead@bloom.events', 'Lee Ade', EventRole::Lead);
        self::onEvent($lead, $led, EventRole::Lead);

        $figures = self::byCurrency($this->calibration($lead));

        self::assertSame([['category' => 'catering', 'planned' => '200.00', 'actual' => '230.00', 'variance' => ['amount' => '30.00', 'percent' => '15.0'], 'events' => 1]], $figures['GBP']['categories']);
        self::assertSame(['Crumbs'], Vec\map($figures['GBP']['vendors'], static fn (array $vendor): mixed => $vendor['name']));
        self::assertSame([['category' => 'catering', 'planned' => '350.00', 'actual' => '400.00', 'variance' => ['amount' => '50.00', 'percent' => '14.3'], 'events' => 2]], self::byCurrency($this->calibration())['GBP']['categories']);
    }

    /** @return array<string, array{categories: list<array<string, mixed>>, vendors: list<array<string, mixed>>}> */
    private static function byCurrency(mixed $read): array
    {
        $figures = [];

        foreach (Type\shape(['currencies' => Type\vec(Type\shape(['currency' => Type\string(), 'categories' => Type\vec(Type\dict(Type\string(), Type\mixed())), 'vendors' => Type\vec(Type\dict(Type\string(), Type\mixed()))]))])->coerce($read)['currencies'] as $one) {
            $figures[$one['currency']] = ['categories' => $one['categories'], 'vendors' => $one['vendors']];
        }

        return $figures;
    }

    /** @return array{markups: array{event: ?string, categories: array<string, string>}, lines: list<array{source: string, price: ?string}>} */
    private function margin(string $eventId): array
    {
        $read = $this->as($this->owner, 'GET', $this->budget($eventId) . '/margin');
        self::assertSame(200, $this->statusCode(), Json\encode($read));
        $shape = Type\shape([
            'markups' => Type\shape(['event' => Type\nullable(Type\string()), 'categories' => Type\dict(Type\string(), Type\string())]),
            'lines' => Type\vec(Type\shape(['source' => Type\string(), 'price' => Type\nullable(Type\string())], true)),
        ], true)->coerce($read);

        return ['markups' => $shape['markups'], 'lines' => Vec\map($shape['lines'], static fn (array $line): array => ['source' => $line['source'], 'price' => $line['price']])];
    }

    private function live(string $eventId): void
    {
        self::em()->getConnection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Ada and Obi"]', 'id' => $eventId]);
        $this->as($this->owner, 'POST', '/api/events/' . $eventId . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function guest(string $eventId, string $name): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $eventId . '/guests', ['fullName' => $name, 'companions' => []]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    private function answer(string $eventId, string $guest, string $answer): void
    {
        $body = $this->as($this->owner, 'GET', '/api/events/' . $eventId . '/guests/' . $guest . '/link');
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        $token = Str\after(Type\string()->coerce($body['url'] ?? null), '/i/') ?? self::fail('no token');
        $this->client->request('POST', '/api/guest-links/reply', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode(['token' => $token, 'answer' => $answer]));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function concludedWedding(): string
    {
        $source = $this->newEvent('Summer wedding', 'wedding', '2027-06-12');
        $cake = $this->line($source, 'Cake', 'catering', 'fixed', amount: '150');
        $flowers = $this->line($source, 'Flowers', 'flowers', 'fixed', amount: '400');
        $arch = $this->line($source, 'Arch', 'flowers', 'fixed', amount: '100');
        $this->line($source, 'DJ', 'music', 'fixed', amount: '850');
        $cars = $this->line($source, 'Cars', 'transport', 'fixed', amount: '300');

        $savour = $this->quote($source, $this->vendor('Savour Kitchen', 'catering'), '170', [$cake]);
        $this->paid($source, $this->payment($source, $savour, '170'), '170');
        $bloom = $this->quote($source, $this->vendor('Bloom & Co', 'flowers'), '500', [$flowers, $arch]);
        $this->paid($source, $this->payment($source, $bloom, '500'), '500');
        $this->quote($source, $this->vendor('Rolls Cars', 'transport'), '300', [$cars]);
        $this->conclude($source);

        return $source;
    }

    private function conclude(string $eventId): void
    {
        $event = self::em()->find(Event::class, $eventId) ?? self::fail('no event');
        $event->end($event->getEndsAt());
        self::em()->flush();
        self::mockTime(new DateTimeImmutable('2027-09-01T10:00:00Z'));
    }

    /** @return list<array{kind: string, sources: list<array{kind: string, id: string, name: string, type: string, startsOn: ?string, costs: int, currency: string, ...}>}> */
    private static function listed(mixed $read): array
    {
        return Type\shape(['groups' => Type\vec(Type\shape([
            'kind' => Type\string(),
            'sources' => Type\vec(Type\shape(['kind' => Type\string(), 'id' => Type\string(), 'name' => Type\string(), 'type' => Type\string(), 'startsOn' => Type\nullable(Type\string()), 'costs' => Type\int(), 'currency' => Type\string()], true)),
        ]))], true)->coerce($read)['groups'];
    }

    /** @return list<array{label: string, basis: string, rate: ?string, planned: ?string, actual: bool, fallback: ?string, charge: ?array{source: string, markup: ?string, price: ?string, charged: ?string}, ...}> */
    private static function lines(mixed $read): array
    {
        return Type\shape(['lines' => Type\vec(Type\shape([
            'label' => Type\string(),
            'basis' => Type\string(),
            'rate' => Type\nullable(Type\string()),
            'planned' => Type\nullable(Type\string()),
            'actual' => Type\bool(),
            'fallback' => Type\nullable(Type\string()),
            'charge' => Type\nullable(Type\shape(['source' => Type\string(), 'markup' => Type\nullable(Type\string()), 'price' => Type\nullable(Type\string()), 'charged' => Type\nullable(Type\string())])),
        ], true))], true)->coerce($read)['lines'];
    }

    /** @return list<array{label: string, rate: ?string, amount: ?string, notPriced: bool, quantity: array{count: int, ...}, ...}> */
    private static function budgetLines(mixed $budget): array
    {
        return Type\shape(['lines' => Type\vec(Type\shape([
            'label' => Type\string(),
            'rate' => Type\nullable(Type\string()),
            'amount' => Type\nullable(Type\string()),
            'notPriced' => Type\bool(),
            'quantity' => Type\shape(['count' => Type\int()], true),
        ], true))], true)->coerce($budget)['lines'];
    }

    /** @return array<string, ?string> */
    private static function amounts(mixed $budget): array
    {
        $amounts = [];

        foreach (self::budgetLines($budget) as $line) {
            $amounts[$line['label']] = $line['amount'] ?? $line['rate'];
        }

        return $amounts;
    }

    /** @return array<string, mixed> */
    private static function withoutIds(mixed $read): array
    {
        $currencies = Type\shape(['currencies' => Type\vec(Type\shape(['currency' => Type\string(), 'categories' => Type\mixed(), 'vendors' => Type\vec(Type\dict(Type\string(), Type\mixed()))]))])->coerce($read)['currencies'];

        return ['currencies' => Vec\map($currencies, static fn (array $one): array => [
            'currency' => $one['currency'],
            'categories' => $one['categories'],
            'vendors' => Vec\map($one['vendors'], static fn (array $vendor): array => ['name' => $vendor['name'] ?? null, 'paid' => $vendor['paid'] ?? null, 'events' => $vendor['events'] ?? null]),
        ])];
    }

    /** @return array<string, mixed> */
    private function sources(?string $eventId = null, ?User $as = null): array
    {
        $read = $this->as($as ?? $this->owner, 'GET', $this->budget($eventId ?? $this->target) . '/sources');
        self::assertSame(200, $this->statusCode(), Json\encode($read));

        return $read;
    }

    /** @return array<string, mixed> */
    private function preview(string $kind, string $id): array
    {
        $read = $this->as($this->owner, 'GET', $this->budget($this->target) . '/sources/' . $kind . '/' . $id);
        self::assertSame(200, $this->statusCode(), Json\encode($read));

        return $read;
    }

    /** @return array<string, mixed> */
    private function start(string $kind, string $id, ?string $into = null): array
    {
        return $this->as($this->owner, 'POST', $this->budget($into ?? $this->target) . '/sources/' . $kind . '/' . $id . '/start');
    }

    /** @return array<string, mixed> */
    private function calibration(?User $as = null): array
    {
        $read = $this->as($as ?? $this->owner, 'GET', $this->budget($this->target) . '/calibration');
        self::assertSame(200, $this->statusCode(), Json\encode($read));

        return $read;
    }

    private function saveTemplate(string $eventId, string $name): string
    {
        $saved = $this->as($this->owner, 'POST', $this->budget($eventId) . '/templates', ['name' => $name]);
        self::assertSame(201, $this->statusCode(), Json\encode($saved));

        return Type\shape(['template' => Type\shape(['id' => Type\string()], true)], true)->coerce($saved)['template']['id'];
    }

    private function line(string $eventId, string $label, string $category, string $basis, ?string $rate = null, ?string $amount = null, string $currency = 'GBP'): string
    {
        $body = ['label' => $label, 'category' => $category, 'basis' => $basis, 'currency' => $currency, ...null === $rate ? [] : ['rate' => $rate], ...null === $amount ? [] : ['amount' => $amount]];
        $answer = $this->as($this->owner, 'POST', $this->budget($eventId) . '/lines', $body);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['line' => Type\shape(['id' => Type\string()], true)], true)->coerce($answer)['line']['id'];
    }

    private function vendor(string $name, string $category, ?string $in = null): string
    {
        $answer = $this->as($this->owner, 'POST', '/api/orgs/' . ($in ?? $this->organisation->getId()->toRfc4122()) . '/vendors', ['name' => $name, 'category' => $category]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['id' => Type\string()], true)->coerce($answer['vendor'] ?? null)['id'];
    }

    /** @param list<string> $lineIds */
    private function quote(string $eventId, string $vendorId, string $amount, array $lineIds, string $currency = 'GBP'): string
    {
        $answer = $this->as($this->owner, 'POST', $this->budget($eventId) . '/quotes', ['vendorId' => $vendorId, 'covers' => 'Everything agreed', 'amount' => $amount, 'currency' => $currency, 'quotedOn' => '2027-02-20', 'lineIds' => $lineIds]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['quote' => Type\shape(['id' => Type\string()], true)], true)->coerce($answer)['quote']['id'];
    }

    private function payment(string $eventId, string $quoteId, string $amount, string $currency = 'GBP', string $description = 'Deposit'): string
    {
        $answer = $this->as($this->owner, 'POST', $this->budget($eventId) . '/quotes/' . $quoteId . '/payments', ['description' => $description, 'amount' => $amount, 'currency' => $currency, 'dueOn' => '2027-03-10']);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));
        $payments = Type\shape(['quote' => Type\shape(['payments' => Type\vec(Type\shape(['id' => Type\string(), 'description' => Type\string()], true))], true)], true)->coerce($answer)['quote']['payments'];

        return (Iter\search($payments, static fn (array $payment): bool => $payment['description'] === $description) ?? self::fail('no payment'))['id'];
    }

    private function paid(string $eventId, string $paymentId, string $amount, string $currency = 'GBP'): void
    {
        $this->as($this->owner, 'POST', $this->budget($eventId) . '/payments/' . $paymentId . '/paid', ['amount' => $amount, 'currency' => $currency, 'paidOn' => '2027-03-01']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function dropVendorsFromThePlan(): void
    {
        $first = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-10-19') ?? self::fail('no catalogue');
        $terms = Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))->coerce($first->getTerms());
        $terms['free']['features'] = Vec\values(Vec\filter(Type\vec(Type\string())->coerce($terms['free']['features']), static fn (string $feature): bool => 'vendors' !== $feature));
        $keeper = self::service(CatalogueKeeper::class);
        $version = $keeper->publish(CataloguePart::Plans, '2027-03-01', $terms, 'Vendors off Free, for a test', 'Ada at Soirely');
        $keeper->moveSubscribers($version, null, 'A downgrade, for a test', 'Ada at Soirely');
        self::em()->clear();
    }

    private function plan(Plan $plan): void
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::service(PlanChanger::class)->change($organisation, $plan, 'Ada at Soirely', 'A test moves the plan.');
        self::em()->flush();
    }

    private function newEvent(string $name, string $type, string $on, string $currency = 'GBP', ?string $in = null): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . ($in ?? $this->organisation->getId()->toRfc4122()) . '/events', [
            'name' => $name,
            'type' => $type,
            'startsAt' => $on . 'T14:00',
            'endsAt' => $on . 'T23:00',
            'timeZone' => 'Europe/London',
            'currency' => $currency,
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function budget(string $eventId): string
    {
        return '/api/events/' . $eventId . '/budget';
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, string $name, ?EventRole $on): User
    {
        $user = $this->account($address, $name);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        if (null !== $on) {
            self::onEvent($user, $this->target, $on);
        }

        return $user;
    }

    /** @return array<string, mixed> */
    private function as(User $user, string $method, string $path, mixed $body = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
