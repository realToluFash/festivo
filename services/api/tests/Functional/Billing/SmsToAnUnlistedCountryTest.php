<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Billing\Meter\CheckedRateSealer;
use App\Domain\Billing\Meter\Exception\Unpriced;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Enum\CataloguePart;
use App\Enum\PriceGap;
use App\Enum\UsageKind;
use App\Repository\CatalogueVersionRepository;
use App\Tests\Double\Billing\ScriptedSmsPriceList;
use App\Tests\FunctionalTestCase;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** sc-148721: a text to a country the unit costs leave out is priced from Twilio's list price, kept for 24 hours. */
final class SmsToAnUnlistedCountryTest extends FunctionalTestCase
{
    use ClockSensitiveTrait;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private ScriptedSmsPriceList $twilio;
    private Uuid $organisation;

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2026-11-24T10:00:00Z'));
        $this->twilio = self::service(ScriptedSmsPriceList::class);
        $owner = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake Adeyemi', self::PASSWORD)->user;
        $this->organisation = self::service(OrganisationFounder::class)->found($owner, 'Ire Events', 'NG', 'Africa/Lagos')->getId();
        self::em()->flush();
        self::service(Connection::class)->executeStatement('UPDATE billing_accounts SET credit_balance = 1000 WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)', [$this->organisation->toRfc4122()]);
    }

    #[Test]
    #[TestWith(['AU', 1, 10])]
    #[TestWith(['AU', 2, 20])]
    #[TestWith(['JP', 1, 12])]
    public function theForecastTheHoldAndTheChargeAreTheSameCredits(string $country, int $segments, int $credits): void
    {
        $use = self::sms($country, $segments);

        $forecast = $this->meter()->forecast($this->organisation, [$use]);
        self::assertSame([$credits, 1000 - $credits], [$forecast->credits, $forecast->creditsAfter]);
        $hold = $this->meter()->reserve($this->organisation, $use);
        self::assertSame($credits, $this->held());
        $this->meter()->settle($hold->reservationId, 'text-1', $use);

        self::assertSame(
            ['kind' => 'sms', 'country' => $country, 'quantity' => $segments, 'credits_per_unit' => Math\div($credits, $segments), 'credits_taken' => $credits, 'version' => self::service(Catalogue::class)->unitCosts()->name],
            self::service(Connection::class)->fetchAssociative('SELECT r.kind, r.country, r.quantity, r.credits_per_unit, r.credits_taken, v.name AS version FROM usage_records r JOIN catalogue_versions v ON v.id = r.unit_cost_version_id'),
        );
        self::assertSame(0, $this->held());
    }

    #[Test]
    public function aPriceThatChangedAfterTheHoldIsChargedAtWhatWasHeld(): void
    {
        $hold = $this->meter()->reserve($this->organisation, self::sms('AU'));
        $this->twilio->prices['AU'] = 126_000;
        $this->at('2026-11-25T11:00:00Z');

        $record = $this->meter()->settle($hold->reservationId, 'text-1', self::sms('AU'));

        self::assertSame(10, $record->getCreditsTaken());
    }

    #[Test]
    public function aPriceIsReadOnceInTwentyFourHoursAndAgainAfterThem(): void
    {
        self::assertSame(10, $this->price('AU'));
        $this->twilio->prices['AU'] = 126_000;
        $this->at('2026-11-25T09:59:59Z');
        self::assertSame(10, $this->price('AU'));
        self::assertSame(['AU'], $this->twilio->reads);

        $this->at('2026-11-25T10:00:00Z');
        self::assertSame(20, $this->price('AU'));
        self::assertSame(['AU', 'AU'], $this->twilio->reads);
    }

    #[Test]
    public function aFailedReadUsesTheLastPriceReadHoweverOldAndIsNotTriedAgainForSixtySeconds(): void
    {
        $this->price('AU');
        $this->twilio->down = true;
        $this->at('2027-02-24T10:00:00Z');
        self::assertSame(10, $this->price('AU'));
        self::assertCount(2, $this->twilio->reads);

        $this->twilio->down = false;
        $this->twilio->prices['AU'] = 126_000;
        $this->at('2027-02-24T10:00:59Z');
        self::assertSame(10, $this->price('AU'));
        self::assertSame(10, $this->meter()->reserve($this->organisation, self::sms('AU'))->creditsPerUnit);
        self::assertCount(2, $this->twilio->reads, 'neither a check nor a hold reads within the minute');

        $this->at('2027-02-24T10:01:00Z');
        self::assertSame(20, $this->price('AU'));
        self::assertSame([3, 1, 1], $this->twilio->waits, 'a kept price is worth little waiting');
    }

    #[Test]
    public function aFailedReadPausesItsOwnCountryAlone(): void
    {
        $this->price('AU');
        $this->price('JP');
        $this->twilio->down = true;
        $this->at('2027-02-24T10:00:00Z');
        $this->price('AU');

        $this->twilio->down = false;
        $this->twilio->prices['JP'] = 126_000;
        self::assertSame(20, $this->price('JP'));
    }

    #[Test]
    public function aFirstReadThatFailsLeavesNoPriceAndTheNextTextIsPriced(): void
    {
        $this->twilio->down = true;
        self::assertSame(PriceGap::Unread, $this->gap('AU'));
        self::assertSame(0, $this->held());

        $this->twilio->down = false;
        self::assertSame(10, $this->price('AU'));
    }

    #[Test]
    public function aCountryWithNoPublishedPriceReservesNothingAndIsToldApartFromOneNotRead(): void
    {
        self::assertSame(PriceGap::NonePublished, $this->gap('CU'));
        self::assertSame(PriceGap::Unread, $this->gap('IS'));
        self::assertSame(0, $this->held());

        $forecast = $this->meter()->forecast($this->organisation, [self::sms('CU'), self::sms('AU'), self::sms('IS')]);
        self::assertSame([0 => PriceGap::NonePublished, 2 => PriceGap::Unread], $forecast->unpriced);
        self::assertSame(10, $forecast->credits);
    }

    #[Test]
    public function aCountryTheUnitCostsListKeepsItsFigureAndTwilioIsNeverAsked(): void
    {
        $this->twilio->prices['NG'] = 6_300;

        self::assertSame(62, $this->price('NG'));
        self::assertSame([], $this->twilio->reads);
    }

    #[Test]
    public function aLaterVersionThatListsTheCountryPricesItFromThenOn(): void
    {
        self::assertSame(10, $this->price('AU'));
        $terms = (self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::UnitCosts, self::service(Catalogue::class)->unitCosts()->name) ?? self::fail('The version in force is missing.'))->getTerms();
        $terms['sms_per_segment'] = ['AU' => 15] + Type\dict(Type\string(), Type\int())->coerce($terms['sms_per_segment'] ?? null);
        self::service(CatalogueKeeper::class)->publish(CataloguePart::UnitCosts, '2027-01-01', $terms, 'Australia listed', 'Ada at Soirely');

        self::assertSame(10, $this->price('AU'), 'not yet in force');
        $this->at('2027-03-01T10:00:00Z');
        self::assertSame(15, $this->price('AU'));
    }

    #[Test]
    public function aSealOpensOnlyForItsOwnEventAndUnaltered(): void
    {
        $sealer = self::service(CheckedRateSealer::class);
        [$event, $other] = [Uuid::v7(), Uuid::v7()];
        $seal = $sealer->seal($event, ['AU' => 10]);

        self::assertSame(['AU' => 10], $sealer->open($event, $seal));
        self::assertSame([], $sealer->open($other, $seal));
        self::assertSame([], $sealer->open($event, 'eyJBVSI6MX0.' . (Str\after((string) $seal, '.') ?? '')), 'one credit in place of ten');
        self::assertSame([], $sealer->open($event, 'cut'));
        self::assertSame([], $sealer->open($event, null));
    }

    private static function sms(string $country, int $segments = 1): MeteredUse
    {
        return new MeteredUse(UsageKind::Sms, $segments, country: $country);
    }

    private function meter(): UsageMeter
    {
        return self::service(UsageMeter::class);
    }

    private function price(string $country): int
    {
        return $this->meter()->forecast($this->organisation, [self::sms($country)])->credits;
    }

    private function gap(string $country): PriceGap
    {
        try {
            $this->meter()->reserve($this->organisation, self::sms($country));
        } catch (Unpriced $unpriced) {
            return $unpriced->gap;
        }

        self::fail($country . ' was priced');
    }

    private function held(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)', [$this->organisation->toRfc4122()]));
    }

    private function at(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
    }
}
