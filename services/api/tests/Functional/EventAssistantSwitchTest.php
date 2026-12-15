<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\User;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Type;

/** sc-169463: somebody holding an event from outside reads the switch through the event, and the organisation's own route stays closed to them. */
final class EventAssistantSwitchTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $owambe;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = $this->account('owner@ire.events', 'Ìrè Owner');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->owambe = $this->create('Owambe');
    }

    /** @return iterable<string, array{string}> */
    public static function heldFromOutside(): iterable
    {
        yield 'can view' => ['can_view'];
        yield 'a service level' => ['can_work_floor'];
    }

    #[Test]
    #[DataProvider('heldFromOutside')]
    public function anOutsideHolderReadsTheSwitchOnAndThenOffThroughTheEvent(string $role): void
    {
        $holder = $this->account('bisi@lagoslights.example', 'Bisi');
        $this->as($this->owner, 'POST', '/api/events/' . $this->owambe . '/people', ['address' => 'bisi@lagoslights.example', 'role' => $role, 'jobLabel' => null]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        self::assertSame(['on' => true], $this->as($holder, 'GET', $this->switch($this->owambe)));

        $this->as($this->owner, 'PUT', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/assistant', ['on' => false]);
        self::assertSame(200, $this->statusCode());

        self::assertSame(['on' => false], $this->as($holder, 'GET', $this->switch($this->owambe)));

        $this->as($holder, 'GET', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/assistant');
        self::assertSame(404, $this->statusCode(), "the organisation's route is still for its members");
    }

    #[Test]
    public function aMemberReadsTheSameSwitchThroughTheEvent(): void
    {
        $this->as($this->owner, 'PUT', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/assistant', ['on' => false]);

        self::assertSame(['on' => false], $this->as($this->owner, 'GET', $this->switch($this->owambe)));
    }

    #[Test]
    public function someoneWhoDoesNotHoldTheEventFindsNothing(): void
    {
        $stranger = $this->account('stranger@example.com', 'Stranger');
        $naming = $this->create('Naming');
        $holder = $this->account('bisi@lagoslights.example', 'Bisi');
        $this->as($this->owner, 'POST', '/api/events/' . $this->owambe . '/people', ['address' => 'bisi@lagoslights.example', 'role' => 'can_view', 'jobLabel' => null]);

        $this->as($stranger, 'GET', $this->switch($this->owambe));
        self::assertSame(404, $this->statusCode());

        $this->as($holder, 'GET', $this->switch($naming));
        self::assertSame(404, $this->statusCode(), 'a sibling event in the same organisation');
    }

    private function switch(string $eventId): string
    {
        return '/api/assistant/events/' . $eventId . '/switch';
    }

    private function create(string $name): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => $name, 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-14T16:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'])['id'];
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null): array
    {
        $token = self::service(JWTTokenManagerInterface::class)->create(self::em()->find(User::class, $user->getId()) ?? self::fail('no user'));
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . $token,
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
