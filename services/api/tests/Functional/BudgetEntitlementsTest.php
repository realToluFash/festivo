<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\CataloguePart;
use App\Enum\ErrorCode;
use App\Enum\Plan;
use App\Repository\CatalogueVersionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\File;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The three budget entitlements against a test plan that lacks them, since no real plan does (sc-97). */
final class BudgetEntitlementsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    private string $vendorId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $user = self::service(UserRegistrar::class)->register('owner@bloom.events', 'Harriet Cole', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);
        $this->owner = $user;
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Bloom Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->eventId = $this->newEvent();
        $vendor = $this->as('POST', $this->vendors(), ['name' => 'Bloom & Co', 'category' => 'flowers']);
        self::assertSame(201, $this->statusCode(), Json\encode($vendor));
        $this->vendorId = Type\shape(['id' => Type\string()], true)->coerce($vendor['vendor'] ?? null)['id'];
    }

    #[Test]
    public function withoutBudgetTheBudgetStaysReadableAndNothingChanges(): void
    {
        $line = $this->line('Flowers', '800');
        [, $token] = $this->shareLink();

        $this->movedOntoFreeWithout('budget', 'vendors', 'margin');

        self::assertSame([$line], Vec\map(Type\vec(Type\shape(['id' => Type\string()], true))->coerce($this->as('GET', $this->budget('/lines'))['lines'] ?? null), static fn (array $one): string => $one['id']));
        self::assertSame(200, $this->statusCode());

        foreach ([
            ['POST', $this->budget('/lines'), ['label' => 'Cake', 'category' => 'other', 'basis' => 'fixed', 'amount' => '300', 'currency' => 'GBP']],
            ['PUT', $this->budget('/lines/' . $line), ['label' => 'Flowers', 'category' => 'flowers', 'basis' => 'fixed', 'amount' => '900', 'currency' => 'GBP']],
            ['DELETE', $this->budget('/lines/' . $line), null],
            ['PUT', $this->budget('/ceiling'), ['amount' => '5000', 'currency' => 'GBP']],
            ['POST', $this->budget('/payers'), ['name' => 'The bride’s parents']],
            ['POST', $this->budget('/share-links'), ['scope' => 'whole']],
        ] as [$method, $path, $body]) {
            $this->refusedForThePlan($method, $path, $body, 'budget');
        }

        $this->openShare($token);
        self::assertSame(200, $this->statusCode(), 'a link made under the entitlement keeps working');
    }

    #[Test]
    public function withoutMarginEveryShareOfTheEventKeepsTheClientPricesStored(): void
    {
        $this->plan(Plan::Enterprise);
        $flowers = $this->line('Flowers', '800');
        $this->line('Marquee', '1000');
        $this->as('PUT', $this->budget('/lines/' . $flowers . '/charge'), ['price' => '4321.77', 'currency' => 'GBP']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as('PUT', $this->budget('/markup'), ['markup' => '25']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        [, $before] = $this->shareLink();
        $withMargin = $this->share($before);

        $this->plan(Plan::Free);
        $this->refusedForThePlan('GET', $this->budget('/margin'), null, 'margin');
        self::assertSame('solo', $this->last()['availableOn'] ?? null);
        $translator = self::service(TranslatorInterface::class);
        self::assertStringContainsString(Plan::Solo->label($translator, 'en'), Type\string()->coerce($this->last()['detail'] ?? null));
        [, $after] = $this->shareLink();

        self::assertSame(['confirmed' => '5571.77', 'potential' => '5571.77'], $withMargin['total'] ?? null);
        self::assertNull($withMargin['payments'] ?? null);
        self::assertSame($withMargin, $this->share($before), 'a link made before the move');
        self::assertSame($withMargin, $this->share($after), 'a link made after the move');
    }

    #[Test]
    public function withoutVendorsTheDirectoryAndQuotesStayReadableAndNothingIsAddedOrPaid(): void
    {
        $quote = $this->quote();
        $payment = $this->payment($quote, '2027-03-10');

        $this->movedOntoFreeWithout('vendors');

        self::assertSame([$quote], Vec\map(Type\vec(Type\shape(['id' => Type\string()], true))->coerce($this->as('GET', $this->budget('/quotes'))['quotes'] ?? null), static fn (array $one): string => $one['id']));
        self::assertFalse($this->last()['entitled'] ?? null);

        $this->refusedForThePlan('POST', $this->vendors(), ['name' => 'Cake Co', 'category' => 'cake'], 'vendors');
        $this->refusedForThePlan('POST', $this->budget('/quotes'), ['vendorId' => $this->vendorId, 'covers' => 'Buttonholes', 'amount' => '100', 'currency' => 'GBP', 'quotedOn' => '2027-02-20'], 'vendors');
        $this->refusedForThePlan('POST', $this->budget('/payments/' . $payment . '/paid'), ['amount' => '1000', 'currency' => 'GBP', 'paidOn' => '2027-03-01'], 'vendors');
        $this->as('POST', $this->budget('/lines'), ['label' => 'Cake', 'category' => 'other', 'basis' => 'fixed', 'amount' => '300', 'currency' => 'GBP']);
        self::assertSame(201, $this->statusCode(), 'planning stays with budget');
    }

    #[Test]
    public function aLiveEventKeepsWhatItBeganWithUntilItEnds(): void
    {
        $payment = $this->payment($this->quote(), '2027-06-12');
        $draft = $this->newEvent('Autumn gala');
        $draftPayment = $this->payment($this->quote($draft), '2027-06-12', $draft);
        $this->as('POST', '/api/events/' . $this->eventId . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::mockTime(new DateTimeImmutable('2027-06-12T15:00:00Z'));
        $this->movedOntoFreeWithout('vendors');

        $this->as('POST', $this->budget('/payments/' . $payment . '/paid'), ['amount' => '1000', 'currency' => 'GBP', 'paidOn' => '2027-06-12']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertTrue($this->as('GET', $this->budget('/quotes'))['entitled'] ?? null);
        $this->refusedForThePlan('POST', $this->budget('/payments/' . $draftPayment . '/paid', $draft), ['amount' => '1000', 'currency' => 'GBP', 'paidOn' => '2027-06-12'], 'vendors');
        $this->as('POST', $this->vendors(), ['name' => 'Late Blooms', 'category' => 'flowers']);
        self::assertSame(201, $this->statusCode(), 'the directory a live event quotes from stays open: ' . Json\encode($this->last()));
        $this->as('PUT', $this->paymentReminders(), ['days' => 5]);
        self::assertSame(200, $this->statusCode(), 'the reminder day a live event sends by stays open: ' . Json\encode($this->last()));

        self::mockTime(new DateTimeImmutable('2027-06-13T00:30:00Z'));
        $this->refusedForThePlan('DELETE', $this->budget('/payments/' . $payment . '/paid'), null, 'vendors');
        $this->refusedForThePlan('POST', $this->vendors(), ['name' => 'After Hours', 'category' => 'flowers'], 'vendors');
        $this->refusedForThePlan('PUT', $this->paymentReminders(), ['days' => 7], 'vendors');
    }

    /** sc-189541 */
    #[Test]
    public function aMarginRefusalNamesSoloInTheReadersLanguage(): void
    {
        $this->plan(Plan::Free);
        $worded = ['en' => 'Available on Solo.', 'es' => 'Disponible con el plan Solo.', 'fr' => 'Disponible avec le forfait Solo.', 'pt' => 'Disponível no plano Solo.'];

        foreach ($worded as $locale => $detail) {
            $answer = $this->as('GET', $this->budget('/margin'), locale: $locale);

            self::assertSame(403, $this->statusCode(), $locale);
            self::assertSame(
                [ErrorCode::PlanRequired->type(), 'margin', 'solo', $detail],
                [$answer['type'] ?? null, $answer['feature'] ?? null, $answer['availableOn'] ?? null, $answer['detail'] ?? null],
                $locale,
            );
        }
    }

    #[Test]
    public function aPlanRefusalIsNeverAPermissionRefusal(): void
    {
        self::assertNotSame(ErrorCode::PlanRequired->type(), ErrorCode::PermissionRequired->type());
        self::assertSame(403, ErrorCode::PlanRequired->status());

        foreach (['en', 'es', 'fr', 'pt'] as $locale) {
            $errors = Type\dict(Type\string(), Type\string())->coerce(Json\decode(File\read(self::translations('errors.' . $locale . '.json'))));
            $messages = Type\dict(Type\string(), Type\string())->coerce(Json\decode(File\read(self::translations('messages.' . $locale . '.json'))));

            self::assertNotSame($errors['plan_required'] ?? null, $errors['permission_required'] ?? null, $locale);
            self::assertNotSame($messages['access.plan_required'] ?? null, $messages['access.permission_required'] ?? null, $locale);
            self::assertTrue(Iter\all(['plan_required', 'permission_required'], static fn (string $key): bool => Iter\contains_key($errors, $key)), $locale);
        }
    }

    /** @param array<string, mixed>|null $body */
    private function refusedForThePlan(string $method, string $path, ?array $body, string $feature): void
    {
        $answer = $this->as($method, $path, $body);
        $where = $method . ' ' . $path;

        self::assertSame(403, $this->statusCode(), $where . ' ' . Json\encode($answer));
        self::assertSame([ErrorCode::PlanRequired->type(), $feature], [$answer['type'] ?? null, $answer['feature'] ?? null], $where);
    }

    private function plan(Plan $plan): void
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::service(PlanChanger::class)->change($organisation, $plan, 'Ada at Soirely', 'A test moves the plan.');
        self::em()->flush();
    }

    private function movedOntoFreeWithout(string ...$features): void
    {
        $first = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-10-19') ?? self::fail('no catalogue');
        $terms = Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))->coerce($first->getTerms());
        $terms['free']['features'] = Vec\values(Vec\filter(Type\vec(Type\string())->coerce($terms['free']['features']), static fn (string $held): bool => !Iter\contains($features, $held)));
        $keeper = self::service(CatalogueKeeper::class);
        $keeper->moveSubscribers($keeper->publish(CataloguePart::Plans, '2027-03-01', $terms, 'Free without some features, for a test', 'Ada at Soirely'), null, 'A downgrade, for a test', 'Ada at Soirely');
        self::em()->clear();
    }

    private function line(string $label, string $amount): string
    {
        $body = $this->as('POST', $this->budget('/lines'), ['label' => $label, 'category' => 'flowers', 'basis' => 'fixed', 'amount' => $amount, 'currency' => 'GBP']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['line'] ?? null)['id'];
    }

    /** @return array{string, string} the link's id and its token */
    private function shareLink(): array
    {
        $made = $this->as('POST', $this->budget('/share-links'), ['scope' => 'whole']);
        self::assertSame(201, $this->statusCode(), Json\encode($made));
        $read = Type\shape(['link' => Type\shape(['id' => Type\string()], true), 'token' => Type\string()])->coerce($made);

        return [$read['link']['id'], $read['token']];
    }

    private function openShare(#[SensitiveParameter] string $token): void
    {
        $this->client->request('POST', '/api/budget-shares/page', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode(['token' => $token]));
    }

    /** @return array<string, mixed> */
    private function share(#[SensitiveParameter] string $token): array
    {
        $this->openShare($token);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return Type\dict(Type\string(), Type\mixed())->coerce($this->last()['share'] ?? null);
    }

    private function quote(?string $eventId = null): string
    {
        $quote = $this->as('POST', $this->budget('/quotes', $eventId), [
            'vendorId' => $this->vendorId,
            'covers' => 'Bouquets',
            'amount' => '1000',
            'currency' => 'GBP',
            'quotedOn' => '2027-02-20',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($quote));

        return Type\shape(['id' => Type\string()], true)->coerce($quote['quote'] ?? null)['id'];
    }

    private function payment(string $quoteId, string $dueOn, ?string $eventId = null): string
    {
        $answer = $this->as('POST', $this->budget('/quotes/' . $quoteId . '/payments', $eventId), ['description' => 'Deposit', 'amount' => '1000', 'currency' => 'GBP', 'dueOn' => $dueOn]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\vec(Type\shape(['id' => Type\string()], true))->coerce(Type\shape(['payments' => Type\mixed()], true)->coerce($answer['quote'] ?? null)['payments'])[0]['id'] ?? self::fail('no payment');
    }

    private function newEvent(string $name = 'Summer wedding'): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => $name,
            'type' => 'wedding',
            'startsAt' => '2027-06-12T14:00',
            'endsAt' => '2027-06-13T01:00',
            'timeZone' => 'Europe/London',
            'currency' => 'GBP',
            'hosts' => ['Funmi', 'Tayo'],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function budget(string $path, ?string $eventId = null): string
    {
        return '/api/events/' . ($eventId ?? $this->eventId) . '/budget' . $path;
    }

    private function vendors(): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/vendors';
    }

    private function paymentReminders(): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/payment-reminders';
    }

    /** @return non-empty-string */
    private static function translations(string $file): string
    {
        return \dirname(__DIR__, 2) . '/translations/' . $file;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null, string $locale = 'en'): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => $locale,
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
