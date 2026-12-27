<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Enquiry\EnquiryEditor;
use App\Domain\Enquiry\EnquiryRetention;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\File;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;

/** sc-31235: a Lost or a quiet Open enquiry keeps its client's details for 12 months, and an Owner or an Admin deletes one whenever the client asks. */
final class EnquiryRetentionTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string START = '2027-01-10T09:00:00Z';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::START));
        $this->owner = $this->registered('folake@ire.events', 'Folake Ade');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'UTC');
        self::service(EntityManagerInterface::class)->flush();
        $this->moveTo(Plan::Enterprise);
        $this->signIn($this->owner);
    }

    #[Test]
    public function aLostEnquiryIsKeptAtTwelveMonthsLessADayAndErasedAtTwelveMonths(): void
    {
        $id = $this->lost();

        $this->at('2028-01-09T09:00:00Z');
        self::assertSame(0, $this->runTheJob());
        self::assertSame('Bisi Adeyemi', $this->show($id)['clientName']);

        $this->at('2028-01-10T09:00:00Z');
        self::assertSame(1, $this->runTheJob());
        $shown = $this->show($id);
        self::assertNull($shown['clientName']);
        self::assertSame('2028-01-10T09:00:00+00:00', $shown['erasedAt']);
    }

    #[Test]
    public function anErasedEnquiryKeepsOnlyWhatTheCountsRead(): void
    {
        $id = $this->lost();
        $this->at('2028-02-01T09:00:00Z');
        $this->runTheJob();

        $shown = $this->show($id);
        self::assertSame(
            [
                'status' => 'lost',
                'clientName' => null,
                'eventType' => 'wedding',
                'date' => null,
                'month' => '2027-06',
                'phone' => null,
                'email' => null,
                'bestWay' => null,
                'guests' => 250,
                'where' => null,
                'budget' => ['amount' => '15000000.00', 'currency' => 'NGN'],
                'foundVia' => 'instagram',
                'lost' => ['reason' => 'budget', 'line' => null],
                'createdAt' => '2027-01-10T09:00:00+00:00',
                'closedAt' => '2027-01-10T09:00:00+00:00',
                'notes' => [],
                'may' => ['edit' => false, 'assign' => false, 'delete' => true, 'book' => false, 'chooseLeader' => false, 'createEvent' => false],
            ],
            Dict\from_keys(
                ['status', 'clientName', 'eventType', 'date', 'month', 'phone', 'email', 'bestWay', 'guests', 'where', 'budget', 'foundVia', 'lost', 'createdAt', 'closedAt', 'notes', 'may'],
                static fn (string $key): mixed => $shown[$key],
            ),
        );
        self::assertSame('Folake Ade', Type\shape(['name' => Type\string()], true)->coerce($shown['assignedTo'])['name']);

        $stored = Json\encode(self::service(EntityManagerInterface::class)->getConnection()->fetchAllAssociative('SELECT * FROM enquiries'));
        foreach (['Bisi', '8031234567', 'bisi@example.com', 'Lekki', 'cheaper', '2027-06-14'] as $erased) {
            self::assertFalse(Str\contains_ci($stored, $erased), 'the row still holds ' . $erased);
        }
        self::assertSame(0, $this->counted('SELECT COUNT(*) FROM enquiry_notes'));

        foreach (['PATCH' => ['guests' => 90], 'POST /notes' => ['text' => 'Called back.'], 'POST /reopen' => null] as $call => $body) {
            [$method, $tail] = [...Str\split($call, ' '), ''];
            $refused = $this->send($method, $this->path() . '/' . $id . $tail, $body);
            self::assertResponseStatusCodeSame(409, $call);
            self::assertSame(ErrorCode::Conflict->type(), $refused['type']);
        }
    }

    #[Test]
    public function anOpenEnquiryIsKeptByANoteAndOtherwiseErasedIntoLostWithNoReason(): void
    {
        $noted = $this->create(['clientName' => 'Bisi Adeyemi', 'email' => 'bisi@example.com'])['id'];
        $edited = $this->create(['clientName' => 'Ada Obi', 'email' => 'ada@example.com'])['id'];
        $quiet = $this->create(['clientName' => 'Chidi Okafor', 'email' => 'chidi@example.com'])['id'];

        $this->at('2027-12-01T09:00:00Z');
        $this->send('POST', $this->path() . '/' . $noted . '/notes', ['text' => 'Still thinking.']);
        $this->send('PATCH', $this->path() . '/' . $edited, ['guests' => 40]);
        $this->send('GET', $this->path() . '/' . $quiet);

        $this->at('2028-01-10T09:00:00Z');
        self::assertSame(1, $this->runTheJob());
        self::assertSame(['open', 'Bisi Adeyemi'], [$this->show($noted)['status'], $this->show($noted)['clientName']]);
        self::assertSame(['open', 'Ada Obi'], [$this->show($edited)['status'], $this->show($edited)['clientName']]);
        $erased = $this->show($quiet);
        self::assertSame(['lost', null, null, '2028-01-10T09:00:00+00:00'], [$erased['status'], $erased['clientName'], $erased['lost'], $erased['closedAt']]);

        $lost = $this->send('GET', $this->path() . '?status=lost');
        self::assertSame([$quiet], Vec\map(Type\vec(Type\shape(['id' => Type\string()], true))->coerce($lost['enquiries']), static fn (array $row): string => $row['id']));
    }

    #[Test]
    public function anOpenEnquiryWarnsThirtyDaysBeforeItIsErasedAndALostOneNever(): void
    {
        $open = $this->create(['clientName' => 'Bisi Adeyemi', 'email' => 'bisi@example.com'])['id'];
        $quiet = $this->create(['clientName' => 'Chidi Okafor', 'email' => 'chidi@example.com'])['id'];
        $lost = $this->lost();

        $this->at('2027-12-10T08:59:59Z');
        self::assertNull($this->show($open)['erasesOn']);

        $this->at('2027-12-11T09:00:00Z');
        self::assertSame('2028-01-11', $this->show($open)['erasesOn']);
        self::assertNull($this->show($lost)['erasesOn']);
        $rows = Type\vec(Type\shape(['id' => Type\string(), 'erasesOn' => Type\nullable(Type\string())], true))->coerce($this->send('GET', $this->path())['enquiries']);
        self::assertSame([[$open, '2028-01-11']], Vec\map(Vec\filter($rows, static fn (array $row): bool => $open === $row['id']), static fn (array $row): array => [$row['id'], $row['erasesOn']]));

        $this->send('PATCH', $this->path() . '/' . $open, ['guests' => 40]);
        self::assertNull($this->show($open)['erasesOn']);

        $this->at('2028-01-10T03:54:00Z');
        self::assertSame(0, $this->runTheJob());
        $this->at('2028-01-11T03:54:00Z');
        self::assertSame(2, $this->runTheJob());
        self::assertSame('2028-01-11T03:54:00+00:00', $this->show($quiet)['erasedAt']);
    }

    #[Test]
    public function aConsultationKeepsAnOpenEnquiryAsAChangeDoesAndOneStillToComeKeepsItWithNoWarning(): void
    {
        $started = $this->create(['clientName' => 'Bisi Adeyemi', 'email' => 'bisi@example.com'])['id'];
        $cancelled = $this->create(['clientName' => 'Ada Obi', 'email' => 'ada@example.com'])['id'];
        $ahead = $this->create(['clientName' => 'Chidi Okafor', 'email' => 'chidi@example.com'])['id'];
        $this->consult($started, '2027-03-01');
        $toCancel = $this->consult($cancelled, '2027-02-01');
        $this->consult($ahead, '2029-06-01');

        $this->at('2027-01-20T09:00:00Z');
        $this->send('POST', $this->path() . '/' . $cancelled . '/consultations/' . $toCancel . '/cancel');
        self::assertResponseIsSuccessful();

        $this->at('2028-01-15T09:00:00Z');
        self::assertSame(0, $this->runTheJob(), 'booked in the last 12 months');
        self::assertSame(['2028-01-21', null, null], [$this->show($cancelled)['erasesOn'], $this->show($started)['erasesOn'], $this->show($ahead)['erasesOn']]);

        $this->at('2028-01-21T03:54:00Z');
        self::assertSame(1, $this->runTheJob(), 'cancelled 12 months ago, and nothing since');
        self::assertNotNull($this->show($cancelled)['erasedAt']);

        $this->at('2028-02-15T09:00:00Z');
        self::assertSame('2028-03-02', $this->show($started)['erasesOn'], 'counted from its start');
        $this->at('2028-03-01T03:54:00Z');
        self::assertSame(0, $this->runTheJob(), 'started in the last 12 months');
        $this->at('2028-03-02T03:54:00Z');
        self::assertSame(1, $this->runTheJob());
        self::assertNotNull($this->show($started)['erasedAt']);

        $this->at('2029-05-01T09:00:00Z');
        self::assertSame(0, $this->runTheJob(), 'one still to come');
        self::assertNull($this->show($ahead)['erasesOn']);
        $rows = Type\vec(Type\shape(['id' => Type\string(), 'erasesOn' => Type\nullable(Type\string()), 'nextConsultation' => Type\mixed()], true))->coerce($this->send('GET', $this->path())['enquiries']);
        $row = Vec\filter($rows, static fn (array $one): bool => $ahead === $one['id'])[0] ?? self::fail('not listed');
        self::assertNull($row['erasesOn']);
        self::assertNotNull($row['nextConsultation']);
    }

    #[Test]
    public function anOrganisationOnFreeHasItsEnquiriesErasedOnTheSameClockAndShownErasedBackOnEnterprise(): void
    {
        $id = $this->lost();
        $this->moveTo(Plan::Free);

        $this->at('2028-01-10T09:00:00Z');
        self::assertSame(1, $this->runTheJob());

        $this->moveTo(Plan::Enterprise);
        self::assertNull($this->show($id)['clientName']);
    }

    #[Test]
    public function aWonEnquiryIsNeverErasedNorDeleted(): void
    {
        $id = $this->create(['clientName' => 'Bisi Adeyemi', 'email' => 'bisi@example.com'])['id'];
        self::service(EntityManagerInterface::class)->getConnection()->executeStatement("UPDATE enquiries SET status = 'won' WHERE id = :id", ['id' => $id]);

        $this->at('2030-01-10T09:00:00Z');
        self::assertSame(0, $this->runTheJob());
        $shown = $this->show($id);
        self::assertSame(['Bisi Adeyemi', false], [$shown['clientName'], Type\shape(['delete' => Type\bool()], true)->coerce($shown['may'])['delete']]);

        $refused = $this->send('DELETE', $this->path() . '/' . $id);
        self::assertResponseStatusCodeSame(409);
        self::assertSame(ErrorCode::EnquiryHasEvent->type(), $refused['type']);
        self::assertSame(1, $this->counted('SELECT COUNT(*) FROM enquiries'));
    }

    #[Test]
    public function anErasedPhoneIsNoLongerTheSameClient(): void
    {
        $this->create(['clientName' => 'Bisi Adeyemi', 'phoneNumber' => '0803 123 4567', 'phoneCountryCode' => 'NG']);
        self::assertNotNull($this->send('POST', $this->path() . '/same-client', ['phoneNumber' => '08031234567', 'phoneCountryCode' => 'NG'])['match']);

        $this->at('2028-01-10T09:00:00Z');
        $this->runTheJob();
        self::assertNull($this->send('POST', $this->path() . '/same-client', ['phoneNumber' => '08031234567', 'phoneCountryCode' => 'NG'])['match']);
    }

    #[Test]
    public function anAdminDeletesAnEnquiryForGoodAndAMemberIsRefused(): void
    {
        $admin = $this->joined('tunde@ire.events', 'Tunde Afolabi', SeededRole::Admin);
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $this->signIn($member);
        $id = $this->create(['clientName' => 'Bisi Adeyemi', 'email' => 'bisi@example.com', 'note' => 'A garden wedding.'])['id'];
        self::assertFalse(Type\shape(['delete' => Type\bool()], true)->coerce($this->show($id)['may'])['delete']);

        $refused = $this->send('DELETE', $this->path() . '/' . $id);
        self::assertResponseStatusCodeSame(403);
        self::assertSame(ErrorCode::Forbidden->type(), $refused['type']);

        $this->signIn($admin);
        self::assertTrue(Type\shape(['delete' => Type\bool()], true)->coerce($this->show($id)['may'])['delete']);
        $this->send('DELETE', $this->path() . '/' . $id);
        self::assertResponseStatusCodeSame(204);
        self::assertSame([0, 0], [$this->counted('SELECT COUNT(*) FROM enquiries'), $this->counted('SELECT COUNT(*) FROM enquiry_notes')]);
        $this->send('GET', $this->path() . '/' . $id);
        self::assertResponseStatusCodeSame(404);

        $deleted = $this->audited(EnquiryEditor::DELETED, $id);
        self::assertSame([$admin->getId()->toRfc4122(), $this->organisation->getId()->toRfc4122()], [$deleted->getActorId()?->toRfc4122(), $deleted->getOrganisationId()?->toRfc4122()]);
    }

    #[Test]
    public function anErasedEnquiryCanStillBeDeleted(): void
    {
        $id = $this->lost();
        $this->at('2028-01-10T09:00:00Z');
        $this->runTheJob();

        $this->send('DELETE', $this->path() . '/' . $id);
        self::assertResponseStatusCodeSame(204);
        self::assertSame(0, $this->counted('SELECT COUNT(*) FROM enquiries'));
    }

    #[Test]
    public function eachErasureAndDeletionIsAuditedWithNoErasedValue(): void
    {
        $erased = $this->lost();
        $deleted = $this->create(['clientName' => 'Chidi Okafor', 'phoneNumber' => '0803 999 1111', 'phoneCountryCode' => 'NG'])['id'];
        $this->send('DELETE', $this->path() . '/' . $deleted);

        $this->at('2028-01-10T09:00:00Z');
        $this->runTheJob();

        $entry = $this->audited(EnquiryRetention::ERASED, $erased);
        self::assertSame([Actor::System, 'Retention: 12 months', '2028-01-10T09:00:00+00:00'], [$entry->getActorType(), $entry->getActorLabel(), $entry->getOccurredAt()->format(\DATE_ATOM)]);
        self::assertSame($this->organisation->getId()->toRfc4122(), $entry->getOrganisationId()?->toRfc4122());

        foreach ([$entry, $this->audited(EnquiryEditor::DELETED, $deleted)] as $one) {
            self::assertSame([], $one->getChanges());
            $written = Json\encode([$one->getChanges(), $one->getTarget(), $one->getActorLabel()]);

            foreach (['Bisi', 'Chidi', '8031234567', '8039991111', 'bisi@example.com', 'Lekki', 'cheaper'] as $value) {
                self::assertFalse(Str\contains_ci($written, $value), $one->getAction() . ' holds ' . $value);
            }
        }
    }

    #[Test]
    public function runningTwiceErasesNothingTwice(): void
    {
        $id = $this->lost();
        $this->at('2028-01-10T09:00:00Z');
        self::assertSame(1, $this->runTheJob());

        $this->at('2028-01-10T15:00:00Z');
        self::assertSame(0, $this->runTheJob());
        self::assertSame('2028-01-10T09:00:00+00:00', $this->show($id)['erasedAt']);
        self::assertSame(1, $this->counted("SELECT COUNT(*) FROM audit_entries WHERE action = 'enquiry.erased'"));
    }

    #[Test]
    public function enquiriesNewerThanTwelveMonthsAreUntouched(): void
    {
        $open = $this->create(['clientName' => 'Ada Obi', 'email' => 'ada@example.com', 'note' => 'Spring.'])['id'];
        $lost = $this->lost();
        $won = $this->create(['clientName' => 'Bisi Adeyemi', 'email' => 'bisi.won@example.com'])['id'];
        self::service(EntityManagerInterface::class)->getConnection()->executeStatement("UPDATE enquiries SET status = 'won' WHERE id = :id", ['id' => $won]);
        $before = Vec\map([$open, $lost, $won], $this->show(...));

        $this->at('2027-12-31T09:00:00Z');
        self::assertSame(0, $this->runTheJob());
        self::assertSame($before, Vec\map([$open, $lost, $won], fn (string $id): array => [...$this->show($id), 'erasesOn' => null]));
    }

    #[Test]
    public function theJobRunsEveryDay(): void
    {
        self::assertContains(
            '54 3 * * * php /app/bin/console app:erase-lapsed-enquiries --no-interaction',
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
        );
    }

    /** A Lost one, with every field, assigned to its creator, closed at the start. */
    private function lost(): string
    {
        $id = Type\string()->coerce($this->create([
            'clientName' => 'Bisi Adeyemi',
            'phoneNumber' => '0803 123 4567',
            'phoneCountryCode' => 'NG',
            'email' => 'bisi@example.com',
            'bestWay' => 'whatsapp',
            'eventType' => 'wedding',
            'date' => '2027-06-14',
            'guests' => 250,
            'where' => 'Lekki',
            'budgetAmount' => '15000000',
            'budgetCurrency' => 'NGN',
            'foundVia' => 'instagram',
            'note' => 'A garden wedding.',
        ])['id']);
        $this->send('POST', $this->path() . '/' . $id . '/close', ['reason' => 'budget', 'line' => 'Went with a cheaper planner.']);
        self::assertResponseIsSuccessful();

        return $id;
    }

    /** @return string the consultation's id, booked at 10:00 UTC on `$day` */
    private function consult(string $enquiry, string $day): string
    {
        $page = $this->send('POST', $this->path() . '/' . $enquiry . '/consultations', ['date' => $day, 'time' => '10:00', 'timeZone' => 'UTC']);
        self::assertResponseStatusCodeSame(201, Json\encode($page));
        $rows = Type\shape(['consultations' => Type\vec(Type\shape(['id' => Type\string(), 'startsAt' => Type\string()], true))], true)->coerce($page)['consultations'];

        return Vec\filter($rows, static fn (array $row): bool => Str\starts_with($row['startsAt'], $day))[0]['id'] ?? self::fail('not booked');
    }

    private function at(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        $this->signIn($this->owner);
    }

    private function runTheJob(): int
    {
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find('app:erase-lapsed-enquiries'));
        $tester->execute([]);
        $tester->assertCommandIsSuccessful();
        self::service(EntityManagerInterface::class)->clear();

        return Type\int()->coerce(Str\to_int(Regex\first_match($tester->getDisplay(), '/from (\d+) /')[1] ?? ''));
    }

    /** @return array<string, mixed> */
    private function show(string $id): array
    {
        $shown = $this->send('GET', $this->path() . '/' . $id);
        self::assertResponseIsSuccessful();

        return $shown;
    }

    /**
     * @param array<string, mixed> $fields
     *
     * @return array<string, mixed>
     */
    private function create(array $fields): array
    {
        $body = $this->send('POST', $this->path(), $fields);
        self::assertResponseStatusCodeSame(201, Json\encode($body));

        return $body;
    }

    private function audited(string $action, string $id): AuditEntry
    {
        return Type\instance_of(AuditEntry::class)->coerce(
            self::service(EntityManagerInterface::class)->getRepository(AuditEntry::class)->findOneBy(['action' => $action, 'subjectType' => 'Enquiry', 'subjectId' => $id]),
        );
    }

    private function counted(string $sql): int
    {
        return Type\int()->coerce(self::service(EntityManagerInterface::class)->getConnection()->fetchOne($sql));
    }

    private function moveTo(Plan $plan): void
    {
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone');
        self::service(PlanChanger::class)->change($organisation, $plan, 'Ada at Soirely', 'A test needs it.');
        $entityManager->flush();
    }

    private function registered(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function joined(string $address, string $name, SeededRole $as): User
    {
        $user = $this->registered($address, $name);
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone');
        $role = Type\instance_of(Role::class)->coerce($entityManager->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => $as]));
        self::service(MembershipMachine::class)->join($organisation, $user, $role, MembershipStatus::Active, MembershipChannel::Invitation, $user);
        $entityManager->flush();

        return $user;
    }

    private function path(): string
    {
        return Str\format('/api/orgs/%s/enquiries', $this->organisation->getId()->toRfc4122());
    }

    private function signIn(User $user): void
    {
        self::service(EntityManagerInterface::class)->flush();
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function send(string $method, string $uri, ?array $body = null): array
    {
        $this->client->request($method, $uri, server: ['CONTENT_TYPE' => 'application/json'], content: null === $body ? null : Json\encode($body));
        $content = (string) $this->client->getResponse()->getContent();

        return '' === $content ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($content));
    }
}
