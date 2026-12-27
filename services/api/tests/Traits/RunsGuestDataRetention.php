<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/**
 * An organisation, its events and guests, and the reads Delete guest data after an event's tests share (sc-30194, sc-150569).
 *
 * @phpstan-require-extends \App\Tests\ApiTestCase
 */
trait RunsGuestDataRetention
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string NOTICE = 'mail.retention_notice';

    private User $owner;

    private Organisation $organisation;

    /** @return list<string> */
    private function nextRunIds(array $page): array
    {
        if (null === $page['nextRun']) {
            return [];
        }

        $events = Type\shape(['events' => Type\vec(Type\shape(['id' => Type\string()], true))], true)->coerce($page['nextRun'])['events'];

        return Vec\map($events, static fn (array $event): string => $event['id']);
    }

    /** @return list<array{address: string, subject: string, body: string}> oldest first */
    private function notices(): array
    {
        $rows = self::service(Connection::class)->fetchAllAssociative(
            "SELECT audience->'conditions'->>'address' AS address, payload->>'subject' AS subject, payload->>'body' AS body FROM scheduled_notifications WHERE type = :type ORDER BY due_at, id",
            ['type' => self::NOTICE],
        );

        return Vec\map($rows, static fn (array $row): array => Type\shape(['address' => Type\string(), 'subject' => Type\string(), 'body' => Type\string()])->coerce($row));
    }

    private function ended(string $name, string $at): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->guest($id, 'Kemi Adebayo', null);
        self::service(Connection::class)->executeStatement('UPDATE events SET ended_at = :at WHERE id = :id', ['at' => new DateTimeImmutable($at)->format('Y-m-d H:i:s'), 'id' => $id]);

        return $id;
    }

    private function guest(string $event, string $name, ?string $email): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $event . '/guests', [
            'fullName' => $name,
            'email' => $email ?? '',
            'mobile' => ['countryCode' => 'NG', 'number' => ''],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    /** @return array<string, mixed> */
    private function guestRow(string $id): array
    {
        $row = self::service(Connection::class)->fetchAssociative('SELECT full_name, email, erased_at FROM guests WHERE id = :id', ['id' => $id]);

        return false === $row ? self::fail('no guest') : $row;
    }

    private function audited(string $action): AuditEntry
    {
        self::em()->clear();

        return Type\instance_of(AuditEntry::class)->coerce(self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => $action, 'subjectId' => $this->organisation->getId()], ['occurredAt' => 'DESC', 'id' => 'DESC']));
    }

    private function moveTo(Plan $plan): void
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone');
        self::service(PlanChanger::class)->change($organisation, $plan, 'Ada at Soirely', 'A test needs it.');
        self::em()->flush();
    }

    private function path(string $tail = ''): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/guest-data-retention' . $tail;
    }

    private function account(string $address, ?string $zone): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person at ' . $address, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);
        $user->setTimezone($zone);
        self::em()->flush();

        return $user;
    }

    private function member(string $address, SeededRole $seeded, ?string $zone): User
    {
        $user = $this->account($address, $zone);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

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

    /** @return list<array{string, string}> */
    private function violations(): array
    {
        $violations = Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($this->last()['violations'] ?? null);

        return Vec\map($violations, static fn (array $violation): array => [$violation['propertyPath'], $violation['message']]);
    }

    private function code(): ?string
    {
        $type = $this->last()['type'] ?? null;

        return \is_string($type) ? Str\after_last($type, '/') : null;
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
