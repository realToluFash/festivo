<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\Export\OrganisationArchive;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Filesystem;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use ZipArchive;

/** Renaming and deleting a saved template from an event's Budget (sc-2016). */
final class BudgetTemplateChangesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $event;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $this->owner = $this->account('owner@bloom.events', 'Harriet Cole');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Bloom Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->event = $this->newEvent('Summer wedding', 'wedding', '2027-06-12');
        $this->line($this->event, 'Dinner', 'catering', 'per_head', rate: '48');
        $this->line($this->event, 'Venue hire', 'venue', 'fixed', amount: '2000');
    }

    #[Test]
    public function theListIsEveryTemplateMostRecentFirstWithItsCountAndCurrencyAndNoRate(): void
    {
        $london = $this->saveTemplate('Wedding, London');
        self::mockTime(new DateTimeImmutable('2027-03-02T10:00:00Z'));
        $summer = $this->saveTemplate('Summer party');

        self::assertSame([
            'administers' => true,
            'templates' => [
                ['id' => $summer, 'name' => 'Summer party', 'costs' => 2, 'currency' => 'GBP', 'changes' => true],
                ['id' => $london, 'name' => 'Wedding, London', 'costs' => 2, 'currency' => 'GBP', 'changes' => true],
            ],
        ], $this->templates());
    }

    #[Test]
    public function anOwnerRenamesAnyTemplateAndOnlyItsNameChanges(): void
    {
        $id = $this->saveTemplate('Wedding, London');

        $renamed = $this->as($this->owner, 'PATCH', $this->path($id), ['name' => '  Wedding in London  ']);

        self::assertSame(200, $this->statusCode(), Json\encode($renamed));
        self::assertSame(['template' => ['id' => $id, 'name' => 'Wedding in London']], $renamed);
        $preview = $this->as($this->owner, 'GET', $this->budget($this->newEvent('Autumn wedding', 'wedding', '2027-10-09')) . '/sources/template/' . $id);
        self::assertSame(200, $this->statusCode(), Json\encode($preview));
        self::assertSame(
            [['Dinner', 'per_head', '48.00'], ['Venue hire', 'fixed', '2000.00']],
            Vec\map(self::lines($preview), static fn (array $line): array => [$line['label'], $line['basis'], $line['rate']]),
        );
        self::assertSame(['Wedding in London', 'GBP', 'wedding'], [self::source($preview)['name'], self::source($preview)['currency'], self::source($preview)['type']]);
    }

    #[Test]
    public function aTemplatesOwnNameIsNeverTakenByItselfAndAnothersIs(): void
    {
        $id = $this->saveTemplate('wedding');
        $this->saveTemplate('Summer party');

        self::assertSame(['template' => ['id' => $id, 'name' => 'Wedding']], $this->as($this->owner, 'PATCH', $this->path($id), ['name' => 'Wedding']));
        self::assertSame(['template' => ['id' => $id, 'name' => 'Wedding']], $this->as($this->owner, 'PATCH', $this->path($id), ['name' => 'Wedding']));

        $taken = $this->as($this->owner, 'PATCH', $this->path($id), ['name' => 'SUMMER PARTY']);
        self::assertSame([422, 'name', 'A template with that name already exists. Choose another name.'], [$this->statusCode(), ...self::fieldError($taken)]);
        $blank = $this->as($this->owner, 'PATCH', $this->path($id), ['name' => '   ']);
        self::assertSame([422, 'name'], [$this->statusCode(), self::fieldError($blank)[0]]);
        $this->as($this->owner, 'PATCH', $this->path($id), ['name' => Str\repeat('a', 81)]);
        self::assertSame(422, $this->statusCode());
        self::assertSame(['Summer party', 'Wedding'], Vec\sort(Vec\map(self::rows($this->templates()), static fn (array $row): mixed => $row['name'])));
    }

    #[Test]
    public function deletingIsPermanentFreesTheNameAndLeavesTheExportAndEveryStartFromList(): void
    {
        $id = $this->saveTemplate('Wedding, London');
        $target = $this->newEvent('Autumn wedding', 'wedding', '2027-10-09');

        $this->as($this->owner, 'DELETE', $this->path($id));

        self::assertSame(204, $this->statusCode());
        self::assertSame([], self::rows($this->templates()));
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM budget_template_lines WHERE template_id = ?', [$id])));
        $sources = $this->as($this->owner, 'GET', $this->budget($target) . '/sources');
        self::assertStringNotContainsString('Wedding, London', Json\encode($sources));
        $this->as($this->owner, 'GET', $this->budget($target) . '/sources/template/' . $id);
        self::assertSame(404, $this->statusCode());
        $this->as($this->owner, 'POST', $this->budget($target) . '/sources/template/' . $id . '/start');
        self::assertSame(404, $this->statusCode());
        self::assertSame([], $this->exported());

        $this->as($this->owner, 'DELETE', $this->path($id));
        self::assertSame(404, $this->statusCode());
        $this->as($this->owner, 'PATCH', $this->path($id), ['name' => 'Again']);
        self::assertSame(404, $this->statusCode());
        self::assertSame(201, $this->saveStatus('wedding, london'));
    }

    #[Test]
    public function aBudgetStartedFromATemplateKeepsItsCostsWhenTheTemplateIsRenamedOrDeleted(): void
    {
        $id = $this->saveTemplate('Wedding, London');
        $target = $this->newEvent('Autumn wedding', 'wedding', '2027-10-09');
        $this->as($this->owner, 'POST', $this->budget($target) . '/sources/template/' . $id . '/start');
        self::assertSame(200, $this->statusCode());
        $before = $this->costs($target);

        $this->as($this->owner, 'PATCH', $this->path($id), ['name' => 'Wedding in London']);
        self::assertSame($before, $this->costs($target));
        $this->as($this->owner, 'DELETE', $this->path($id));
        self::assertSame(204, $this->statusCode());

        self::assertSame([['Dinner', '48.00', null], ['Venue hire', null, '2000.00']], $before);
        self::assertSame($before, $this->costs($target));
    }

    #[Test]
    public function anAdminChangesAnyTemplate(): void
    {
        $admin = $this->member('admin@bloom.events', 'Ada Min', SeededRole::Admin, null);
        $id = $this->saveTemplate('Wedding, London');

        self::assertSame(['administers' => true, 'changes' => [true]], self::changes($this->templates($admin)));
        $this->as($admin, 'PATCH', $this->path($id), ['name' => 'Wedding in London']);
        self::assertSame(200, $this->statusCode());
        $this->as($admin, 'DELETE', $this->path($id));
        self::assertSame(204, $this->statusCode());
    }

    #[Test]
    public function aLeadChangesOnlyTheTemplatesTheySavedFromAnyEventTheyLead(): void
    {
        $lead = $this->member('lead@bloom.events', 'Lee Ade', SeededRole::Member, EventRole::Lead);
        $theirs = $this->saveTemplate('Lee’s wedding', $lead);
        self::mockTime(new DateTimeImmutable('2027-03-02T10:00:00Z'));
        $owners = $this->saveTemplate('Summer party');
        $other = $this->newEvent('Autumn wedding', 'wedding', '2027-10-09');
        self::onEvent($lead, $other, EventRole::Lead);

        self::assertSame(['administers' => false, 'changes' => [false, true]], self::changes($this->templates($lead, $other)));

        $refused = $this->as($lead, 'PATCH', $this->path($owners, $other), ['name' => 'Mine now']);
        self::assertSame([403, ErrorCode::PermissionRequired->type()], [$this->statusCode(), $refused['type'] ?? null]);
        $this->as($lead, 'DELETE', $this->path($owners, $other));
        self::assertSame(403, $this->statusCode());
        self::assertContains('Summer party', Vec\map(self::rows($this->templates()), static fn (array $row): mixed => $row['name']));

        $this->as($lead, 'PATCH', $this->path($theirs, $other), ['name' => 'Lee’s big wedding']);
        self::assertSame(200, $this->statusCode());
        $this->as($lead, 'DELETE', $this->path($theirs, $other));
        self::assertSame(204, $this->statusCode());
    }

    #[Test]
    public function aTemplateSavedBeforeThisStoryIsChangedByOwnersAndAdminsOnly(): void
    {
        $lead = $this->member('lead@bloom.events', 'Lee Ade', SeededRole::Member, EventRole::Lead);
        $id = $this->saveTemplate('Lee’s wedding', $lead);
        self::em()->getConnection()->executeStatement('UPDATE budget_templates SET saved_by_id = NULL WHERE id = ?', [$id]);

        self::assertSame(['administers' => false, 'changes' => [false]], self::changes($this->templates($lead)));
        $this->as($lead, 'PATCH', $this->path($id), ['name' => 'Mine']);
        self::assertSame(403, $this->statusCode());
        $this->as($this->owner, 'PATCH', $this->path($id), ['name' => 'Ours']);
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function canEditIsRefusedAndAMemberWithNoRoleOrAnOutsiderIsNotFound(): void
    {
        $id = $this->saveTemplate('Wedding, London');
        $editor = $this->member('editor@bloom.events', 'Ed Ito', SeededRole::Member, EventRole::CanEdit);
        $stranger = $this->member('member@bloom.events', 'Mo Ember', SeededRole::Member, null);
        $outsider = $this->account('owner@other.events', 'Ola Other');
        self::service(OrganisationFounder::class)->found($outsider, 'Other Events', 'GB', 'Europe/London');
        self::em()->flush();

        foreach ([['GET', $this->budget($this->event) . '/templates'], ['PATCH', $this->path($id)], ['DELETE', $this->path($id)]] as [$method, $path]) {
            $refused = $this->as($editor, $method, $path, 'PATCH' === $method ? ['name' => 'Edited'] : null);
            self::assertSame([403, ErrorCode::PermissionRequired->type()], [$this->statusCode(), $refused['type'] ?? null], $method);
            $this->as($stranger, $method, $path, 'PATCH' === $method ? ['name' => 'Edited'] : null);
            self::assertSame(404, $this->statusCode(), $method);
            $this->as($outsider, $method, $path, 'PATCH' === $method ? ['name' => 'Edited'] : null);
            self::assertSame(404, $this->statusCode(), $method);
        }

        self::assertSame(['Wedding, London'], Vec\map(self::rows($this->templates()), static fn (array $row): mixed => $row['name']));
    }

    #[Test]
    public function anotherOrganisationsTemplateIsNotFoundEvenForTheOwnerOfBoth(): void
    {
        $abroad = self::service(OrganisationFounder::class)->found(self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), 'Bloom Abroad', 'GB', 'Europe/London');
        self::em()->flush();
        $paris = $this->newEvent('Paris wedding', 'wedding', '2027-06-20', $abroad->getId()->toRfc4122());
        $this->line($paris, 'Cake', 'catering', 'fixed', amount: '900');
        $theirs = $this->saveTemplate('Paris', from: $paris);

        self::assertSame([], self::rows($this->templates()));
        $this->as($this->owner, 'PATCH', $this->path($theirs), ['name' => 'Ours']);
        self::assertSame(404, $this->statusCode());
        $this->as($this->owner, 'DELETE', $this->path($theirs));
        self::assertSame(404, $this->statusCode());
        self::assertSame(['Paris'], Vec\map(self::rows($this->templates(event: $paris)), static fn (array $row): mixed => $row['name']));
    }

    /** @return list<array<string, mixed>> */
    private static function rows(mixed $read): array
    {
        return Type\shape(['templates' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce($read)['templates'];
    }

    /** @return array{administers: mixed, changes: list<mixed>} */
    private static function changes(mixed $read): array
    {
        $shaped = Type\shape(['administers' => Type\bool()], true)->coerce($read);

        return ['administers' => $shaped['administers'], 'changes' => Vec\map(self::rows($read), static fn (array $row): mixed => $row['changes'])];
    }

    /** @return list<array<string, mixed>> */
    private static function lines(mixed $read): array
    {
        return Type\shape(['lines' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce($read)['lines'];
    }

    /** @return array<string, mixed> */
    private static function source(mixed $read): array
    {
        return Type\shape(['source' => Type\dict(Type\string(), Type\mixed())], true)->coerce($read)['source'];
    }

    /** @return array{0: string, 1: string} */
    private static function fieldError(mixed $read): array
    {
        $first = Type\shape(['violations' => Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))], true)->coerce($read)['violations'][0] ?? self::fail('no field error');

        return [$first['propertyPath'], $first['message']];
    }

    /** @return array<string, mixed> */
    private function templates(?User $as = null, ?string $event = null): array
    {
        $read = $this->as($as ?? $this->owner, 'GET', $this->budget($event ?? $this->event) . '/templates');
        self::assertSame(200, $this->statusCode(), Json\encode($read));

        return $read;
    }

    /** @return list<list<mixed>> each cost's label, rate and amount */
    private function costs(string $eventId): array
    {
        $read = $this->as($this->owner, 'GET', $this->budget($eventId));
        self::assertSame(200, $this->statusCode(), Json\encode($read));

        return Vec\map(
            Type\shape(['lines' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce($read)['lines'],
            static fn (array $line): array => [$line['label'], $line['rate'], $line['amount']],
        );
    }

    /** @return list<mixed> the names of the templates in the organisation's data export */
    private function exported(): array
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $path = Filesystem\create_temporary_file(prefix: 'template-export-test-');

        try {
            self::service(OrganisationArchive::class)->write($organisation, $path);
            $zip = new ZipArchive();
            self::assertTrue($zip->open($path));
            $json = Type\shape(['budget_templates' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce(Json\decode(Type\string()->coerce($zip->getFromName('archive.json'))));
            $zip->close();
        } finally {
            Filesystem\delete_file($path);
        }

        return Vec\map($json['budget_templates'], static fn (array $row): mixed => $row['name']);
    }

    private function saveTemplate(string $name, ?User $as = null, ?string $from = null): string
    {
        $saved = $this->as($as ?? $this->owner, 'POST', $this->budget($from ?? $this->event) . '/templates', ['name' => $name]);
        self::assertSame(201, $this->statusCode(), Json\encode($saved));

        return Type\shape(['template' => Type\shape(['id' => Type\string()], true)], true)->coerce($saved)['template']['id'];
    }

    private function saveStatus(string $name): int
    {
        $this->as($this->owner, 'POST', $this->budget($this->event) . '/templates', ['name' => $name]);

        return $this->statusCode();
    }

    private function line(string $eventId, string $label, string $category, string $basis, ?string $rate = null, ?string $amount = null): void
    {
        $body = ['label' => $label, 'category' => $category, 'basis' => $basis, 'currency' => 'GBP', ...null === $rate ? [] : ['rate' => $rate], ...null === $amount ? [] : ['amount' => $amount]];
        $answer = $this->as($this->owner, 'POST', $this->budget($eventId) . '/lines', $body);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));
    }

    private function newEvent(string $name, string $type, string $on, ?string $in = null): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . ($in ?? $this->organisation->getId()->toRfc4122()) . '/events', [
            'name' => $name,
            'type' => $type,
            'startsAt' => $on . 'T14:00',
            'endsAt' => $on . 'T23:00',
            'timeZone' => 'Europe/London',
            'currency' => 'GBP',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function path(string $templateId, ?string $event = null): string
    {
        return $this->budget($event ?? $this->event) . '/templates/' . $templateId;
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

    private function member(string $address, string $name, SeededRole $seeded, ?EventRole $on): User
    {
        $user = $this->account($address, $name);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        if (null !== $on) {
            self::onEvent($user, $this->event, $on);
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

        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
