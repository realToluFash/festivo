<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Meter\Exception\Unpriced;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Enum\PriceGap;
use App\Enum\UsageKind;
use App\Enum\WhatsAppCategory;
use App\Tests\FunctionalTestCase;
use App\Tests\Traits\LoadsRateCards;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Type;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** sc-149052: a WhatsApp message to a market the unit costs leave out is priced from Meta's rate card in force. */
final class WhatsAppToAnUnlistedMarketTest extends FunctionalTestCase
{
    use ClockSensitiveTrait;
    use LoadsRateCards;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private Uuid $organisation;

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2026-11-24T10:00:00Z'));
        $owner = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake Adeyemi', self::PASSWORD)->user;
        $this->organisation = self::service(OrganisationFounder::class)->found($owner, 'Ire Events', 'NG', 'Africa/Lagos')->getId();
        self::em()->flush();
        self::service(Connection::class)->executeStatement('UPDATE billing_accounts SET credit_balance = 1000 WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)', [$this->organisation->toRfc4122()]);
    }

    #[Test]
    #[TestWith(['AU', WhatsAppCategory::Utility, 2])]
    #[TestWith(['AU', WhatsAppCategory::Marketing, 14])]
    #[TestWith(['AU', WhatsAppCategory::Service, 2])]
    #[TestWith(['JP', WhatsAppCategory::Utility, 2])]
    #[TestWith(['JP', WhatsAppCategory::Marketing, 14])]
    #[TestWith(['US', WhatsAppCategory::Marketing, 4])]
    #[TestWith(['CA', WhatsAppCategory::Utility, 1])]
    #[TestWith(['DE', WhatsAppCategory::Marketing, 22])]
    #[TestWith(['IE', WhatsAppCategory::Utility, 5])]
    #[TestWith(['IE', WhatsAppCategory::Marketing, 10])]
    #[TestWith(['IS', WhatsAppCategory::Utility, 2])]
    #[TestWith(['IS', WhatsAppCategory::Marketing, 10])]
    public function theForecastTheHoldAndTheChargeAreTheCardsCredits(string $country, WhatsAppCategory $category, int $credits): void
    {
        self::putStandIn();
        $use = self::message($country, $category);

        $forecast = $this->meter()->forecast($this->organisation, [$use]);
        self::assertSame([$credits, 1000 - $credits, []], [$forecast->credits, $forecast->creditsAfter, $forecast->unpriced]);
        $hold = $this->meter()->reserve($this->organisation, $use);
        self::assertSame($credits, $this->held());
        $this->meter()->settle($hold->reservationId, 'message-1', $use);

        self::assertSame(
            ['kind' => 'whatsapp', 'country' => $country, 'category' => $category->value, 'credits_per_unit' => $credits, 'credits_taken' => $credits, 'version' => self::service(Catalogue::class)->unitCosts()->name],
            self::service(Connection::class)->fetchAssociative('SELECT r.kind, r.country, r.whats_app_category AS category, r.credits_per_unit, r.credits_taken, v.name AS version FROM usage_records r JOIN catalogue_versions v ON v.id = r.unit_cost_version_id'),
        );
        self::assertSame(0, $this->held());
    }

    #[Test]
    #[TestWith(['DE', WhatsAppCategory::Utility, 9])]
    #[TestWith(['US', WhatsAppCategory::Utility, 1])]
    #[TestWith(['NG', WhatsAppCategory::Marketing, 10])]
    public function aCellTheUnitCostsListKeepsItsFigureWhateverTheCardSays(string $country, WhatsAppCategory $category, int $credits): void
    {
        $before = $this->price($country, $category);
        self::putStandIn();

        self::assertSame([$credits, $credits], [$before, $this->price($country, $category)]);
    }

    #[Test]
    public function aCardThatComesIntoForceAfterTheReserveRepricesNothingHeld(): void
    {
        self::putStandIn();
        self::load(self::cardAt(2), '2026-11-25');
        $same = $this->meter()->reserve($this->organisation, self::message('AU', WhatsAppCategory::Marketing));
        $other = $this->meter()->reserve($this->organisation, self::message('AU', WhatsAppCategory::Marketing));
        $this->at('2026-11-25T08:00:00Z');
        self::assertSame(27, $this->price('AU', WhatsAppCategory::Marketing));

        $billedAsHeld = $this->meter()->settle($same->reservationId, 'message-1', self::message('AU', WhatsAppCategory::Marketing));
        $billedApart = $this->meter()->settle($other->reservationId, 'message-2', self::message('AU', WhatsAppCategory::Utility));

        self::assertSame([14, 2], [$billedAsHeld->getCreditsTaken(), $billedApart->getCreditsTaken()], 'another category takes the card in force at the reserve');
    }

    #[Test]
    public function theNextCardTakesOverAtMidnightUtcOnItsDate(): void
    {
        self::putStandIn();
        self::load(self::cardAt(2), '2027-01-01');

        $this->at('2026-12-31T23:59:59Z');
        self::assertSame(14, $this->price('AU', WhatsAppCategory::Marketing));
        $this->at('2027-01-01T00:00:00Z');
        self::assertSame(27, $this->price('AU', WhatsAppCategory::Marketing));
        $this->at('2029-01-01T00:00:00Z');
        self::assertSame(27, $this->price('AU', WhatsAppCategory::Marketing), 'a card has no end of its own');
    }

    #[Test]
    public function aCardLoadedAfterItsDateAppliesFromItsLoad(): void
    {
        self::putStandIn();
        self::assertSame(14, $this->price('AU', WhatsAppCategory::Marketing));
        $hold = $this->meter()->reserve($this->organisation, self::message('AU', WhatsAppCategory::Utility));
        $this->at('2026-11-24T10:00:01Z');

        self::load(self::cardAt(2), '2026-11-01');

        self::assertSame(27, $this->price('AU', WhatsAppCategory::Marketing));
        self::assertSame(14, $this->meter()->settle($hold->reservationId, 'message-1', self::message('AU', WhatsAppCategory::Marketing))->getCreditsPerUnit(), 'held before the load');
    }

    #[Test]
    public function withNoCardInForceAnUnlistedCellHoldsNothingAndIsNamedInTheForecast(): void
    {
        self::load(self::STAND_IN, '2026-11-25');

        $forecast = $this->meter()->forecast($this->organisation, [self::message('AU'), self::message('NG')]);
        self::assertSame([[0 => PriceGap::Unread], 2, 1, 0], [$forecast->unpriced, $forecast->credits, $forecast->paid(), $forecast->short()]);

        try {
            $this->meter()->reserve($this->organisation, self::message('AU'));
            self::fail('AU was priced');
        } catch (Unpriced) {
            self::assertSame(0, $this->held());
        }
    }

    #[Test]
    public function aNumberOfNoCountryIsNeverPricedAsOther(): void
    {
        self::putStandIn();

        self::assertSame([0 => PriceGap::Unread], $this->meter()->forecast($this->organisation, [self::message('001')])->unpriced);
    }

    private static function message(string $country, WhatsAppCategory $category = WhatsAppCategory::Utility): MeteredUse
    {
        return new MeteredUse(UsageKind::WhatsApp, 1, $country, $category);
    }

    private function meter(): UsageMeter
    {
        return self::service(UsageMeter::class);
    }

    private function price(string $country, WhatsAppCategory $category): int
    {
        return $this->meter()->forecast($this->organisation, [self::message($country, $category)])->credits;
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
