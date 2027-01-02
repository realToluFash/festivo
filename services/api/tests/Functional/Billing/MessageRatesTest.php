<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UnitPricer;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\CataloguePart;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\UsageKind;
use App\Enum\WhatsAppCategory;
use App\Repository\CatalogueVersionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\LoadsRateCards;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\File;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-149077: Message rates shows what one message to each country costs now, and every change loaded or published for it, before it applies. */
final class MessageRatesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use LoadsRateCards;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;
    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2026-12-11T10:00:00Z'));
        $this->owner = $this->account('folake@ire.events');
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->signIn($this->owner);
    }

    #[Test]
    public function itOpensOnTheOrganisationsCountryWithTheVersionsCellsTheCardsAndTheRule(): void
    {
        self::putStandIn();
        $read = $this->read();

        self::assertSame(['GB', 'Europe/London', 6300, null], [$read['country'], $read['timeZone'], $read['providerMicroDollarsPerCredit'], $read['whatsAppRise']]);
        self::assertSame(['sms' => [9, []], 'utility' => [5, []], 'marketing' => [12, []]], self::of($read, 'GB'), 'every cell from the version of 19 Oct 2026');
        self::assertSame(['sms' => [18, []], 'utility' => [9, []], 'marketing' => [22, []]], self::of($read, 'DE'), "the version's utility, the card's marketing");
        self::assertSame(['sms' => [null, []], 'utility' => [2, []], 'marketing' => [14, []]], self::of($read, 'AU'), 'an unlisted text by the rule');
        self::assertSame(['sms' => [null, []], 'utility' => [2, []], 'marketing' => [10, []]], self::of($read, 'IS'), "the card's Other market");
    }

    #[Test]
    public function withNoCardInForceAnUnlistedWhatsAppCellHasNoFigure(): void
    {
        self::assertSame(['sms' => [18, []], 'utility' => [9, []], 'marketing' => [null, []]], self::of($this->read(), 'DE'));
    }

    #[Test]
    public function eachFigureIsThePreviewsForTheSameCountryAtTheSameMoment(): void
    {
        self::putStandIn();
        $read = $this->read();
        $pricer = self::service(UnitPricer::class);
        $version = self::service(Catalogue::class)->unitCosts();

        foreach ([['AU', WhatsAppCategory::Utility, 'utility'], ['AU', WhatsAppCategory::Marketing, 'marketing'], ['DE', WhatsAppCategory::Marketing, 'marketing'], ['IS', WhatsAppCategory::Marketing, 'marketing'], ['GB', WhatsAppCategory::Utility, 'utility']] as [$country, $category, $key]) {
            $preview = $pricer->in($version, new MeteredUse(UsageKind::WhatsApp, 1, $country, $category));
            self::assertSame($preview, self::of($read, $country)[$key][0], $country . ' ' . $key);
        }

        $preview = $pricer->in($version, new MeteredUse(UsageKind::Sms, 1, 'DE'));
        self::assertSame($preview, self::of($read, 'DE')['sms'][0]);
    }

    #[Test]
    public function aCardThatRaisesARateShowsItsDayUnderTheRateAndOnTheCreditsCard(): void
    {
        self::putStandIn();
        self::load(self::cardAt(2), '2026-12-13');
        $read = $this->read();

        self::assertSame([14, [['2026-12-13T00:00:00+00:00', 27]]], self::of($read, 'AU')['marketing']);
        self::assertSame([9, []], self::of($read, 'DE')['utility'], 'a listed cell keeps the version figure');
        self::assertSame('2026-12-13T00:00:00+00:00', $read['whatsAppRise']);
        self::assertSame('2026-12-13T00:00:00+00:00', $this->read('credits')['whatsAppRise']);
    }

    #[Test]
    public function aCardThatOnlyLowersRatesShowsTheFallAndNoCreditsLine(): void
    {
        self::load(self::cardAt(2), '2026-11-01');
        self::load(self::STAND_IN, '2026-12-20');
        $read = $this->read();

        self::assertSame([27, [['2026-12-20T00:00:00+00:00', 14]]], self::of($read, 'AU')['marketing']);
        self::assertNull($read['whatsAppRise']);
    }

    #[Test]
    public function aCardThatChangesOnlyListedCellsShowsNoLineAnywhere(): void
    {
        self::putStandIn();
        $card = self::standIn();

        foreach ($card['markets'] as &$market) {
            if ('Germany' === $market['name']) {
                $market['utility'] *= 3;
            }
        }

        self::load(self::cardFile($card), '2026-12-13');
        $read = $this->read();

        self::assertNull($read['whatsAppRise']);
        self::assertSame([], self::changesIn($read));
    }

    #[Test]
    public function aFirstCardPricingACellThatHadNoFigureShowsItsDayButIsNoRise(): void
    {
        self::load(self::STAND_IN, '2026-12-13');
        $read = $this->read();

        self::assertSame([null, [['2026-12-13T00:00:00+00:00', 14]]], self::of($read, 'AU')['marketing']);
        self::assertNull($read['whatsAppRise']);
    }

    #[Test]
    public function twoComingChangesToOneRateShowEarliestFirstAndTheCreditsLineTheEarliestRise(): void
    {
        self::putStandIn();
        self::load(self::cardAt(2), '2027-01-01');
        self::load(self::cardAt(3), '2026-12-20');
        $read = $this->read();

        self::assertSame([14, [['2026-12-20T00:00:00+00:00', 41], ['2027-01-01T00:00:00+00:00', 27]]], self::of($read, 'AU')['marketing']);
        self::assertSame('2026-12-20T00:00:00+00:00', $read['whatsAppRise']);
    }

    #[Test]
    public function aPendingVersionShowsItsDayAndACellItDropsIsPricedByTheRule(): void
    {
        $terms = (self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::UnitCosts, '2026-10-19') ?? self::fail('missing'))->getTerms();
        $sms = Type\dict(Type\string(), Type\int())->coerce($terms['sms_per_segment'] ?? []);
        $sms['GB'] = 10;
        unset($sms['DE']);
        $terms['sms_per_segment'] = $sms;
        $version = self::service(CatalogueKeeper::class)->publish(CataloguePart::UnitCosts, '2026-12-25', $terms, 'Twilio repriced', 'Ada at Soirely');
        $day = new DateTimeImmutable('@' . $version->getEffectiveFrom()->getTimestamp())->format(\DATE_ATOM);
        $read = $this->read();

        self::assertSame([9, [[$day, 10]]], self::of($read, 'GB')['sms']);
        self::assertSame([18, [[$day, null]]], self::of($read, 'DE')['sms']);
        self::assertNull($read['whatsAppRise'], 'a version is sc-3934\'s note, not the WhatsApp line');
    }

    #[Test]
    public function aCardLoadedLateShowsItsFiguresFromThatMoment(): void
    {
        self::putStandIn();
        self::load(self::cardAt(2), '2026-11-01');

        self::assertSame([27, []], self::of($this->read(), 'AU')['marketing']);
    }

    #[Test]
    public function anAdminReadsTheRatesAndAMemberIsRefused(): void
    {
        $admin = $this->member('admin@ire.events', SeededRole::Admin);
        $member = $this->member('member@ire.events', SeededRole::Member);

        $this->signIn($admin);
        $this->read();

        $this->signIn($member);
        $this->client->request('GET', $this->path('message-rates'));
        self::assertResponseStatusCodeSame(403);
        self::assertSame(ErrorCode::PermissionRequired->type(), Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['type' => Type\string()], true))['type']);
    }

    /** @return array{markets: list<array{name: string, utility: float|int, marketing: float|int, countries?: list<string>}>} */
    private static function standIn(): array
    {
        return Json\typed(File\read(self::STAND_IN), Type\shape(['markets' => Type\vec(Type\shape([
            'name' => Type\string(),
            'utility' => Type\num(),
            'marketing' => Type\num(),
            'countries' => Type\optional(Type\vec(Type\string())),
        ]))]));
    }

    /**
     * @param array<string, mixed> $read
     *
     * @return array<string, array{?int, list<array{string, ?int}>}> each rate's credits and its changes
     */
    private static function of(array $read, string $country): array
    {
        $rates = Type\dict(Type\string(), Type\dict(Type\string(), Type\shape([
            'credits' => Type\nullable(Type\int()),
            'changes' => Type\vec(Type\shape(['from' => Type\string(), 'credits' => Type\nullable(Type\int())])),
        ])))->coerce($read['rates']);
        $shown = [];

        foreach ($rates[$country] ?? self::fail('No rates for ' . $country) as $key => $rate) {
            $shown[$key] = [$rate['credits'], Vec\map($rate['changes'], static fn (array $change): array => [$change['from'], $change['credits']])];
        }

        return $shown;
    }

    /**
     * @param array<string, mixed> $read
     *
     * @return list<string> each country and rate with a coming change
     */
    private static function changesIn(array $read): array
    {
        $changed = [];

        foreach (Type\dict(Type\string(), Type\dict(Type\string(), Type\shape(['changes' => Type\vec(Type\mixed())], true)))->coerce($read['rates']) as $country => $rates) {
            foreach ($rates as $key => $rate) {
                if ([] !== $rate['changes']) {
                    $changed[] = $country . ' ' . $key;
                }
            }
        }

        return $changed;
    }

    /** @return array<string, mixed> */
    private function read(string $card = 'message-rates'): array
    {
        $this->client->request('GET', $this->path($card));
        self::assertResponseIsSuccessful($card);

        return Json\typed((string) $this->client->getResponse()->getContent(), Type\dict(Type\string(), Type\mixed()));
    }

    private function path(string $card): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/billing/' . $card;
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Folake', self::PASSWORD)->user;
        self::em()->flush();

        return $user;
    }

    private function member(string $address, SeededRole $as): User
    {
        $user = $this->account($address);
        self::onboard($user, withOrganisation: false);
        $role = Type\instance_of(Role::class)->coerce(self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation->getId(), 'seededAs' => $as]));
        self::service(MembershipMachine::class)->join($this->organisation, $user, $role, MembershipStatus::Active, MembershipChannel::Invitation, $user);
        self::em()->flush();

        return $user;
    }

    private function signIn(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }
}
