<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Double\ScriptedPdfMaker;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** The plan on paper (sc-4024): Table lists and Table cards, with nothing private on them. */
final class SeatingPrintTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array NAMES = ['Ada Obi', 'Zoë Łukasz', 'Ñandú Çelik', 'Йосип Петров', 'Γιώργος', 'علي', '李娜', '佐藤', '김민수', 'Yorùbá Ọlá'];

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
        self::service(ScriptedPdfMaker::class)->answer('%PDF-1.7');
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
        self::assertStringContainsString('As of Wednesday, November 11, 16:05', $html);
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
    public function aLongNameDropsToSeventyTwoPointsAndNeverSmaller(): void
    {
        $this->startPlan();
        $this->rename($this->addTable(), 'The Adeyemi-Okonkwo family table');

        self::assertStringContainsString('font-size: 72pt', $this->print('table-cards'));
    }

    #[Test]
    public function everyNameIsPrintedAsTypedAndNothingPrivateReachesThePaper(): void
    {
        $this->startPlan();
        $table = $this->addTable(12);
        foreach (self::NAMES as $number => $name) {
            $this->seat($this->guest($name, 'secret@private.example'), $table, $number + 1);
        }

        foreach (['table-lists', 'table-cards'] as $document) {
            $html = $this->print($document);
            self::assertStringNotContainsString('secret@private.example', $html);
            self::assertStringNotContainsString('private.example', $html);
        }
        $html = $this->print('table-lists');
        foreach (self::NAMES as $name) {
            self::assertStringContainsString($name, $html);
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

        $html = self::service(ScriptedPdfMaker::class)->html ?? self::fail('no html');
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
    public function aPdfThatCannotBeMadeIs503AndSaysNothingChanged(): void
    {
        $this->startPlan();
        $this->addTable();
        self::service(ScriptedPdfMaker::class)->takeDown();

        $this->as($this->owner, 'POST', $this->path('table-lists'));

        self::assertSame(503, $this->statusCode());
    }

    private function print(string $document, string $query = ''): string
    {
        $this->as($this->owner, 'POST', $this->path($document) . $query);

        return self::service(ScriptedPdfMaker::class)->html ?? self::fail('no html');
    }

    private function path(string $document): string
    {
        return '/api/events/' . $this->eventId . '/seating/print/' . $document;
    }

    private function plan(): string
    {
        return '/api/events/' . $this->eventId . '/seating-plan';
    }

    private function startPlan(): void
    {
        $this->as($this->owner, 'POST', $this->plan(), ['roomName' => 'Main hall', 'widthCm' => 2400, 'lengthCm' => 1800]);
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
