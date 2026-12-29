<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\CreditLedgerKind;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** sc-99054: the Credits card's last 10 ledger lines and All credit entries, 50 at a time, for billing.read only. */
final class CreditLinesTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;
    private Organisation $organisation;
    private Uuid $account;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = $this->account('folake@ire.events');
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->account = Uuid::fromString(Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?', [$this->organisation->getId()->toRfc4122()])));
        $this->ledger(CreditLedgerKind::Granted, 10_000, '2026-11-01T08:00:00Z');
    }

    #[Test]
    public function aDaysUseOfAChannelIsOneLineWhereItsLatestEntrySitsAndNothingElseIsSummed(): void
    {
        $this->used('whatsapp', 1, 0, -3, '2026-11-26T08:00:00Z');
        $this->ledger(CreditLedgerKind::Bought, 5000, '2026-11-26T11:00:00Z');
        $this->used('whatsapp', 1, 0, -3, '2026-11-26T14:00:00Z');
        $this->used('sms', 10, 4, -54, '2026-11-25T10:00:00Z');
        $this->used('ai_request', 2, 0, -4, '2026-11-25T09:00:00Z');
        $this->used('whatsapp', 80, 0, -240, '2026-11-24T23:30:00Z');
        $this->used('whatsapp', 40, 0, -120, '2026-11-24T09:00:00Z');
        $this->used('email', 1, 0, -1, '2026-11-24T10:00:00Z');
        $this->ledger(CreditLedgerKind::Lapsed, 0, '2026-11-01T07:00:00Z');
        $this->ledger(CreditLedgerKind::Moved, 300, '2026-11-20T09:00:00Z');
        $this->ledger(CreditLedgerKind::Moved, 40, '2026-11-20T09:00:01Z');
        $this->ledger(CreditLedgerKind::Moved, -25, '2026-11-02T09:00:00Z');
        $this->signIn($this->owner);

        $credits = $this->read('');
        self::assertSame([
            ['used:whatsapp:2026-11-26', 'used', -6, '2026-11-26T14:00:00+00:00', 'whatsapp', 2],
            [null, 'bought', 5000, '2026-11-26T11:00:00+00:00', null, null],
            ['used:sms:2026-11-25', 'used', -54, '2026-11-25T10:00:00+00:00', 'sms', 6],
            ['used:ai_request:2026-11-25', 'used', -4, '2026-11-25T09:00:00+00:00', 'ai_request', 2],
            ['used:whatsapp:2026-11-25', 'used', -240, '2026-11-24T23:30:00+00:00', 'whatsapp', 80],
            ['used:whatsapp:2026-11-24', 'used', -120, '2026-11-24T09:00:00+00:00', 'whatsapp', 40],
            [null, 'moved', 40, '2026-11-20T09:00:01+00:00', null, null],
            [null, 'moved', 300, '2026-11-20T09:00:00+00:00', null, null],
            [null, 'moved', -25, '2026-11-02T09:00:00+00:00', null, null],
            [null, 'granted', 10_000, '2026-11-01T08:00:00+00:00', null, null],
        ], self::lines($credits['lines']), 'the 23:30 UTC sends are 25 Nov in Lagos; email and the 0-credit lapse make no line; each move is its own line, in and out');
        self::assertFalse($credits['more']);
    }

    #[Test]
    public function aDaysFloorPlansAreALineOfTheirOwnBesideItsAiRequests(): void
    {
        $this->used('ai_request', 2, 0, -4, '2026-11-25T09:00:00Z');
        $this->used('floor_plan', 1, 0, -40, '2026-11-25T08:30:00Z');
        $this->used('floor_plan', 1, 0, -40, '2026-11-25T08:00:00Z');
        $this->signIn($this->owner);

        self::assertSame([
            ['used:ai_request:2026-11-25', 'used', -4, '2026-11-25T09:00:00+00:00', 'ai_request', 2],
            ['used:floor_plan:2026-11-25', 'used', -80, '2026-11-25T08:30:00+00:00', 'floor_plan', 2],
            [null, 'granted', 10_000, '2026-11-01T08:00:00+00:00', null, null],
        ], self::lines($this->read('')['lines']));
    }

    #[Test]
    public function theCardHasTenLinesAndThePageFiftyAtATimeEachAfterTheLastShown(): void
    {
        foreach (Vec\range(1, 60) as $day) {
            $this->ledger(CreditLedgerKind::Bought, $day, new DateTimeImmutable('2026-11-01T12:00:00Z')->modify('+' . $day . ' days')->format(\DATE_ATOM));
        }
        $this->signIn($this->owner);

        $card = $this->read('');
        self::assertSame(Vec\range(60, 51), Vec\map(self::lines($card['lines']), static fn (array $line): mixed => $line[2]));
        self::assertTrue($card['more']);

        $first = $this->read('/entries');
        self::assertSame(Vec\range(60, 11), Vec\map(self::lines($first['lines']), static fn (array $line): mixed => $line[2]));
        $next = Type\string()->coerce($first['next']);

        $last = $this->read('/entries?before=' . \rawurlencode($next));
        self::assertSame([...Vec\range(10, 1), 10_000], Vec\map(self::lines($last['lines']), static fn (array $line): mixed => $line[2]));
        self::assertNull($last['next']);
    }

    #[Test]
    public function aBeforeThatNamesNoLineIsRefused(): void
    {
        $this->signIn($this->owner);
        $this->client->request('GET', $this->path('/entries?before=yesterday'));

        self::assertResponseStatusCodeSame(422);
    }

    #[Test]
    public function aMemberIsRefusedThePage(): void
    {
        $this->signIn($this->member('member@ire.events'));
        $this->client->request('GET', $this->path('/entries'));

        self::assertResponseStatusCodeSame(403);
        self::assertSame(ErrorCode::PermissionRequired->type(), Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['type' => Type\string()], true))['type']);
    }

    private function ledger(CreditLedgerKind $kind, int $credits, string $at): void
    {
        self::service(CreditLedger::class)->write($this->account, $this->organisation->getId(), $kind, $credits, $kind->value . '/' . Uuid::v4()->toRfc4122(), new DateTimeImmutable($at));
    }

    private function used(string $kind, int $quantity, int $included, int $credits, string $at): void
    {
        $id = Uuid::v7()->toRfc4122();
        self::em()->getConnection()->executeStatement(
            <<<'SQL'
                INSERT INTO usage_records (id, organisation_id, billing_account_id, kind, key_scope, idempotency_key, quantity, occurred_at, period_start, paid_by, included_quantity, credits_taken, credits_per_unit, line)
                VALUES (:id, :organisation, :account, :kind, :scope, :id, :quantity, :at, :at, 'credits', :included, :taken, 1, 'other')
                SQL,
            [
                'id' => $id,
                'organisation' => $this->organisation->getId()->toRfc4122(),
                'account' => $this->account->toRfc4122(),
                'kind' => $kind,
                'scope' => Iter\contains(['ai_request', 'floor_plan'], $kind) ? $kind : 'message',
                'quantity' => $quantity,
                'at' => new DateTimeImmutable($at)->format('Y-m-d H:i:s'),
                'included' => $included,
                'taken' => -$credits,
            ],
        );
        self::service(CreditLedger::class)->write($this->account, $this->organisation->getId(), CreditLedgerKind::Used, $credits, 'usage/' . $id, new DateTimeImmutable($at));
    }

    /** @return list<array{0: ?string, 1: mixed, 2: mixed, 3: mixed, 4: mixed, 5: mixed}> each line, its key kept only where it names a day's use */
    private static function lines(mixed $lines): array
    {
        return Vec\map(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($lines),
            static function (array $line): array {
                $key = Type\string()->coerce($line['key'] ?? '');

                return [Str\starts_with($key, 'used:') ? $key : null, $line['kind'] ?? null, $line['credits'] ?? null, $line['at'] ?? null, $line['channel'] ?? null, $line['units'] ?? null];
            },
        );
    }

    /** @return array<string, mixed> */
    private function read(string $path): array
    {
        $this->client->request('GET', $this->path($path));
        self::assertResponseIsSuccessful();

        return Json\typed((string) $this->client->getResponse()->getContent(), Type\dict(Type\string(), Type\mixed()));
    }

    private function path(string $rest): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/billing/credits' . $rest;
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Folake', self::PASSWORD)->user;
        self::em()->flush();

        return $user;
    }

    private function member(string $address): User
    {
        $user = $this->account($address);
        self::onboard($user, withOrganisation: false);
        $role = Type\instance_of(Role::class)->coerce(self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation->getId(), 'seededAs' => SeededRole::Member]));
        self::service(MembershipMachine::class)->join($this->organisation, $user, $role, MembershipStatus::Active, MembershipChannel::Invitation, $user);
        self::em()->flush();

        return $user;
    }

    private function signIn(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }
}
