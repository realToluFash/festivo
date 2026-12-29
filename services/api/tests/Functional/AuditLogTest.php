<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Audit\Auditor;
use App\Deletion\Pruner;
use App\Domain\Organisation\AuditLog\AuditEntryView;
use App\Domain\Organisation\AuditLog\AuditExportMailer;
use App\Domain\Organisation\AuditLog\AuditExports;
use App\Domain\Organisation\AuditLog\AuditFilters;
use App\Domain\Organisation\EmailDomains\ManagedAccounts;
use App\Domain\Organisation\Export\PreparedFiles;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\AuditExport;
use App\Entity\BudgetMarkup;
use App\Entity\Dish;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\Organisation;
use App\Entity\Payer;
use App\Entity\Quote;
use App\Entity\Role;
use App\Entity\ScheduledPayment;
use App\Entity\User;
use App\Entity\Vendor;
use App\Entity\VendorEngagement;
use App\Enum\Actor;
use App\Enum\AuditExportStatus;
use App\Enum\AuditType;
use App\Enum\ErrorCode;
use App\Enum\EventType;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Enum\VendorCategory;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Interfaces\PlanFeaturesInterface;
use App\Http\AfterResponse;
use App\Repository\AuditEntryRepository;
use App\Repository\AuditExportRepository;
use App\Storage\ObjectStore;
use App\Tests\ApiTestCase;
use App\Tests\Double\RecordingLogger;
use App\Tests\Double\SteppingClock;
use App\Tests\Traits\InvitesPeople;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\DBAL\Types\Types;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\EventDispatcher\EventDispatcherInterface;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Component\Mime\Email;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

final class AuditLogTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use InvitesPeople;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    #[Test]
    public function anOwnerAndAnAdminReadTheLogAndAMemberIsRefused(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $admin = $this->member('julien@ire.events', 'Julien Moreau');
        $this->join($organisation, $admin, SeededRole::Admin);
        $member = $this->member('ada@ire.events', 'Ada Obi');
        $this->join($organisation, $member, SeededRole::Member);
        $this->entry($organisation, 'membership.role_changed', $owner, '-1 hour');

        foreach ([$owner, $admin] as $reader) {
            $this->signIn($reader);
            $body = $this->send('GET', $this->path($organisation));
            self::assertResponseStatusCodeSame(200);
            self::assertSame('Ìrè Events', $body['organisation']);
            self::assertContains('membership.role_changed', $this->actions($body));
        }

        $this->signIn($member);
        $refused = $this->send('GET', $this->path($organisation));
        self::assertResponseStatusCodeSame(403);
        self::assertSame(ErrorCode::PermissionRequired->type(), $refused['type']);
        $this->send('POST', $this->path($organisation, 'exports'), ['format' => 'csv']);
        self::assertResponseStatusCodeSame(403);
    }

    #[Test]
    public function aFreeOrganisationIsRefusedTheLogAndTheExportAndKeepsRecording(): void
    {
        [$owner, $organisation] = $this->organisation('folake@ire.events', 'Ìrè Events');
        $this->signIn($owner);

        $read = $this->send('GET', $this->path($organisation));
        self::assertResponseStatusCodeSame(403);
        self::assertSame(ErrorCode::PlanRequired->type(), $read['type']);
        $this->send('POST', $this->path($organisation, 'exports'), ['format' => 'jsonl']);
        self::assertResponseStatusCodeSame(403);

        $this->entry($organisation, 'organisation.ownership_transferred', $owner, '-10 days');
        $this->moveTo($organisation, Plan::Enterprise);
        $this->signIn($owner);
        self::assertContains('organisation.ownership_transferred', $this->actions($this->send('GET', $this->path($organisation))), 'entries from before Enterprise show');
    }

    #[Test]
    public function eachFilterNarrowsTheListAndTheyCombine(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $admin = $this->member('julien@ire.events', 'Julien Moreau');
        $this->join($organisation, $admin, SeededRole::Admin);
        $wedding = Uuid::v7();
        $this->entry($organisation, 'event.made_live', $owner, '-2 days', $wedding, 'Ada’s Wedding');
        $this->entry($organisation, 'event_person.removed', $admin, '-3 days', $wedding, 'Ada’s Wedding', 'Ada Obi');
        $this->entry($organisation, 'sign_in_rules.changed', $admin, '-20 days');
        $this->entry($organisation, 'event.created', $admin, '-40 days', Uuid::v7(), 'Ireti at 40');
        $this->signIn($owner);

        self::assertSame(['sign_in_rules.changed'], $this->actions($this->list($organisation, ['type' => 'security'])));
        self::assertSame(['event_person.removed', 'event.made_live'], Vec\reverse($this->actions($this->list($organisation, ['event' => $wedding->toRfc4122()]))));
        self::assertSame(['event_person.removed', 'sign_in_rules.changed', 'event.created'], $this->actions($this->list($organisation, ['person' => $admin->getId()->toRfc4122()])));
        self::assertSame(['event_person.removed'], $this->actions($this->list($organisation, ['person' => $admin->getId()->toRfc4122(), 'event' => $wedding->toRfc4122()])));
        self::assertSame(['event.made_live'], $this->actions($this->list($organisation, [
            'type' => 'events',
            'from' => new DateTimeImmutable('-5 days')->format('Y-m-d'),
            'to' => new DateTimeImmutable('-1 day')->format('Y-m-d'),
        ])), 'the date range keeps only what falls inside it');
        self::assertSame([], $this->actions($this->list($organisation, ['person' => $owner->getId()->toRfc4122(), 'type' => 'security'])));

        $removed = Iter\first(Vec\filter(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->list($organisation, ['event' => $wedding->toRfc4122()])['entries']), static fn (array $entry): bool => 'event_person.removed' === $entry['action'])) ?? self::fail('no entry');
        self::assertSame('Removed Ada Obi from Ada’s Wedding', $removed['what']);
        self::assertSame(['name' => 'Ada’s Wedding', 'eventId' => null, 'gone' => true, 'kind' => 'event', 'section' => null, 'guestId' => null], $removed['on']);
        self::assertSame(['kind' => 'person', 'name' => 'Julien Moreau', 'email' => 'julien@ire.events'], $removed['who']);
        self::assertSame('event_access', $removed['type']);
    }

    #[Test]
    public function theDownloadIsNamedForTheOrganisationWithAnySlashOrQuoteTakenOut(): void
    {
        self::mockTime(new DateTimeImmutable('2026-10-19T10:00:00Z'));
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè / Events "Lagos"');
        $this->signIn($owner);

        $this->export($organisation, 'csv');

        self::assertSame("attachment; filename=audit-log.csv; filename*=utf-8''%C3%8Cr%C3%A8%20-%20Events%20Lagos%20audit%20log%202026-10-19.csv", $this->client->getResponse()->headers->get('Content-Disposition'));
    }

    #[Test]
    public function aPreparedExportDownloadedOnALaterDayKeepsTheDayItWasAskedFor(): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-20T23:30:00Z'));
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Soirée à Lisboa');
        $entityManager = self::service(EntityManagerInterface::class);
        $export = new AuditExport($entityManager->find(Organisation::class, $organisation->getId()) ?? self::fail('gone'), $entityManager->find(User::class, $owner->getId()) ?? self::fail('gone'), new DateTimeImmutable('2026-11-20T23:30:00Z'), 'jsonl', [], 0, 'en', 'Africa/Lagos');
        $entityManager->persist($export);
        $entityManager->flush();
        self::service(AuditExports::class)->prepare($export);

        self::mockTime(new DateTimeImmutable('2026-11-21T09:00:00Z'));
        $this->signIn($owner);
        $this->client->request('POST', $this->path($organisation, 'exports/' . $export->getId()->toRfc4122() . '/download'));

        self::assertResponseStatusCodeSame(200);
        self::assertSame("attachment; filename=audit-log.jsonl; filename*=utf-8''Soir%C3%A9e%20%C3%A0%20Lisboa%20audit%20log%202026-11-20.jsonl", $this->client->getResponse()->headers->get('Content-Disposition'));
    }

    #[Test]
    public function aStartAfterTheEndIsRefusedOnTheEndDate(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->signIn($owner);

        $body = $this->send('GET', $this->path($organisation) . '?from=2026-10-19&to=2026-10-01');

        self::assertResponseStatusCodeSame(422);
        self::assertSame('to', Type\shape(['violations' => Type\vec(Type\shape(['propertyPath' => Type\string()], true))], true)->coerce($body)['violations'][0]['propertyPath']);
    }

    #[Test]
    public function aDayThatDoesNotExistIsRefusedRatherThanRolledOver(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->signIn($owner);

        foreach (['2026-13-40', '2026-02-30'] as $day) {
            $body = $this->send('GET', $this->path($organisation) . '?from=' . $day);

            self::assertResponseStatusCodeSame(422, $day);
            $violation = Type\shape(['violations' => Type\vec(Type\shape(['propertyPath' => Type\string(), 'code' => Type\string()], true))], true)->coerce($body)['violations'][0] ?? self::fail('no violation for ' . $day);
            self::assertSame(['from', 'invalid_date'], [$violation['propertyPath'], $violation['code']], $day);
        }
    }

    #[Test]
    public function theLogNeverShowsAnotherOrganisationsEntriesAPersonsOwnAccountOrAnythingOlderThanAYear(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        [$other, $elsewhere] = $this->enterprise('ada@lumen.pt', 'Lumen');
        $this->entry($elsewhere, 'sign_in_rules.changed', $other, '-1 day');
        $this->entry($organisation, 'event.created', $owner, '-366 days', Uuid::v7(), 'Long ago');
        $this->entry($organisation, 'event.created', $owner, '-364 days', Uuid::v7(), 'Within the year');
        self::service(Auditor::class)->record('name.changed', 'Account', $owner->getId(), Actor::User, $owner->getId(), $owner->getName(), ['name' => ['Folake', 'Folake A.']]);
        self::service(EntityManagerInterface::class)->flush();
        $this->signIn($owner);

        $body = $this->send('GET', $this->path($organisation));
        $actions = $this->actions($body);
        self::assertNotContains('sign_in_rules.changed', $actions);
        self::assertNotContains('name.changed', $actions);
        $names = Vec\filter_nulls(Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($body['entries']), static fn (array $entry): mixed => Type\nullable(Type\shape(['name' => Type\string()], true))->coerce($entry['on'])['name'] ?? null));
        self::assertContains('Within the year', $names);
        self::assertNotContains('Long ago', $names);

        $csv = $this->export($organisation, 'csv');
        self::assertStringContainsString('Within the year', $csv);
        self::assertStringNotContainsString('Long ago', $csv);
        self::assertStringNotContainsString('name.changed', $csv);
    }

    #[Test]
    public function anInvitationRefusedBecauseAnotherOrganisationManagesTheAddressShowsInTheInvitingOrganisationsLog(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        [$invitation] = self::invitationTo('bayo@acme.com', self::service(EntityManagerInterface::class)->find(Organisation::class, $organisation->getId()));
        self::service(Auditor::class)->record(ManagedAccounts::REFUSED, 'Invitation', $invitation->getId(), Actor::User, null, 'Bayo', ['path' => [null, MembershipChannel::Invitation->value], 'domain' => [null, 'acme.com']]);
        self::service(EntityManagerInterface::class)->flush();
        $this->signIn($owner);

        self::assertContains(ManagedAccounts::REFUSED, $this->actions($this->list($organisation, ['type' => AuditType::Members->value])));
        self::assertStringContainsString('The invitation to bayo@acme.com was refused', $this->export($organisation, 'csv'));
    }

    #[Test]
    public function eachOfTheEightSectionTypesFiltersToExactlyItsCodesAndNoneShowsUnderEvents(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $eventId = Uuid::v7();
        $this->entry($organisation, 'event.created', $owner, '-2 hours', $eventId, 'Ada’s Wedding');
        $byType = [
            'guests' => ['guests.exported', 'guests.marked_invited', 'guest.removed', 'guests.removed_together', 'guest.needs_changed', 'guest_group.made'],
            'menu' => ['menu.dish_added', 'dish.added'],
            'seating' => ['seating.table_added', 'seating.guest_moved', 'seating.note_added', 'seating.note_removed'],
            'messages' => ['guest_message.sent'],
            'service' => ['service.started', 'service.fired', 'service.next_course', 'service.suggest_at', 'service.not_yet', 'service.not_now', 'service.ended'],
            'schedule' => ['run_of_show.item_started', 'run_of_show.item_finished', 'run_of_show.item_skipped'],
            'staff' => ['staff.added', 'staff.contacts_erased', 'stations.floor_lead_set', 'stations.walk_ordered', 'stations.item_dished_at'],
            'budget' => ['budget_line.added', 'budget_markup.set', 'quote.added', 'scheduled_payment.marked_paid', 'payer.added', 'payer.changed', 'payer.removed', 'payer.put_back', 'staff_rate.set', 'staff_rate.removed'],
        ];

        foreach (Vec\flatten(Vec\values($byType)) as $action) {
            $dish = 'dish.added' === $action;
            $this->entry($organisation, $action, $owner, '-1 hour', $dish ? null : $eventId, $dish ? null : 'Ada’s Wedding');
        }

        $this->signIn($owner);

        foreach ($byType as $type => $actions) {
            self::assertEqualsCanonicalizing($actions, $this->actions($this->list($organisation, ['type' => $type])), $type);
        }

        self::assertSame(['event.created'], $this->actions($this->list($organisation, ['type' => 'events'])));
        $onTheEvent = $this->actions($this->list($organisation, ['event' => $eventId->toRfc4122()]));
        self::assertContains('menu.dish_added', $onTheEvent);
        self::assertNotContains('dish.added', $onTheEvent, 'an organisation’s dish belongs to no event');
    }

    #[Test]
    public function anEntryReadsInWordsAndLinksToTheGuestTheDishOrTheSectionAndARemovedOrErasedGuestIsNeverNamedOrRecorded(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $organisation->getId()) ?? self::fail('no organisation');
        $event = new Event($organisation, 'Ada’s Wedding', EventType::Wedding, new DateTimeImmutable('+30 days'), new DateTimeImmutable('+30 days 6 hours'), 'NGN');
        $kept = Guest::listed($event, 'Emeka Nwosu', 'emeka nwosu', null, null, null, Uuid::v4()->toRfc4122(), Uuid::v4()->toRfc4122());
        $removed = Guest::listed($event, 'Bisi Adeleke', 'bisi adeleke', null, null, null, Uuid::v4()->toRfc4122(), Uuid::v4()->toRfc4122());
        $erased = Guest::listed($event, 'Kemi Ojo', 'kemi ojo', null, null, null, Uuid::v4()->toRfc4122(), Uuid::v4()->toRfc4122());
        $dish = new Dish($organisation, 'Jollof rice', null, null, []);
        $entityManager->persist($event);
        $entityManager->persist($kept);
        $entityManager->persist($removed);
        $entityManager->persist($erased);
        $entityManager->persist($dish);
        $auditor = self::service(Auditor::class);

        foreach ([[$kept, 'Guest'], [$removed, 'Guest'], [$erased, 'Guest'], [$dish, 'Dish']] as [$subject, $type]) {
            $auditor->record('Dish' === $type ? 'dish.added' : 'guest.needs_changed', $type, $subject->getId(), Actor::User, $owner->getId(), $owner->getName());
        }

        $auditor->record('stations.floor_lead_set', 'Event', $event->getId(), Actor::User, $owner->getId(), $owner->getName());
        $auditor->record('seating.note_added', 'Event', $event->getId(), Actor::User, $owner->getId(), $owner->getName());
        $auditor->record('guest_message.sent', 'Event', $event->getId(), Actor::User, $owner->getId(), $owner->getName());
        $auditor->record('service.fired', 'Event', $event->getId(), Actor::User, $owner->getId(), $owner->getName());
        $entityManager->flush();
        $entityManager->getConnection()->executeStatement('UPDATE guests SET removed_at = NOW() WHERE id = :id', ['id' => $removed->getId()->toRfc4122()]);
        $entityManager->getConnection()->executeStatement('DELETE FROM guests WHERE id = :id', ['id' => $erased->getId()->toRfc4122()]);
        self::assertSame([null], Vec\unique($entityManager->getConnection()->fetchFirstColumn("SELECT target FROM audit_entries WHERE subject_type = 'Guest'")), 'a guest’s name is never recorded');
        $eventId = $event->getId()->toRfc4122();
        $this->signIn($owner);

        $shown = Dict\pull(
            Type\vec(Type\shape(['what' => Type\string(), 'on' => Type\mixed(), 'address' => Type\nullable(Type\string())], true))->coerce($this->list($organisation, [])['entries']),
            static fn (array $entry): mixed => $entry['on'],
            static fn (array $entry): string => $entry['what'],
        );
        self::assertSame(['name' => 'Emeka Nwosu', 'eventId' => $eventId, 'gone' => false, 'kind' => 'guest', 'section' => null, 'guestId' => $kept->getId()->toRfc4122()], $shown['Changed Emeka Nwosu’s needs'] ?? null);
        self::assertSame(['name' => 'A guest', 'eventId' => null, 'gone' => true, 'kind' => 'guest', 'section' => null, 'guestId' => null], $shown['Changed a guest’s needs'] ?? null);
        self::assertSame(['name' => 'Jollof rice', 'eventId' => null, 'gone' => false, 'kind' => 'dish', 'section' => null, 'guestId' => null], $shown['Added Jollof rice to Ìrè Events’s dishes'] ?? null);
        self::assertSame(['name' => 'Ada’s Wedding · Staff', 'eventId' => $eventId, 'gone' => false, 'kind' => 'section', 'section' => 'staff', 'guestId' => null], $shown['Chose the floor lead'] ?? null);
        self::assertSame('seating', Type\shape(['section' => Type\string()], true)->coerce($shown['A seating note was added.'] ?? null)['section']);
        self::assertSame(['name' => 'Ada’s Wedding · Messages', 'eventId' => $eventId, 'gone' => false, 'kind' => 'section', 'section' => 'messages', 'guestId' => null], $shown['Sent a message to the guests'] ?? null);
        self::assertSame(['name' => 'Ada’s Wedding · Service', 'eventId' => $eventId, 'gone' => false, 'kind' => 'section', 'section' => 'service', 'guestId' => null], $shown['Fired a course'] ?? null);
        self::assertCount(2, Vec\filter(Type\vec(Type\shape(['what' => Type\string()], true))->coerce($this->list($organisation, [])['entries']), static fn (array $entry): bool => 'Changed a guest’s needs' === $entry['what']), 'the removed guest and the erased one');

        foreach (['csv', 'jsonl'] as $format) {
            $export = $this->export($organisation, $format);
            self::assertStringNotContainsString('Bisi', $export, $format);
            self::assertStringNotContainsString('Kemi', $export, $format);
            self::assertSame(2, \substr_count($export, 'A guest · no longer exists'), $format);
        }
    }

    #[Test]
    public function aGuestInADeletedEventIsNeitherNamedNorLinkedUntilTheEventIsRestored(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $organisation->getId()) ?? self::fail('no organisation');
        $event = new Event($organisation, 'Ada’s Wedding', EventType::Wedding, new DateTimeImmutable('+30 days'), new DateTimeImmutable('+30 days 6 hours'), 'NGN');
        $guest = Guest::listed($event, 'Bisi Lawal', 'bisi lawal', null, null, null, Uuid::v4()->toRfc4122(), Uuid::v4()->toRfc4122());
        $entityManager->persist($event);
        $entityManager->persist($guest);
        $auditor = self::service(Auditor::class);
        $auditor->record('guest.added', 'Guest', $guest->getId(), Actor::User, $owner->getId(), $owner->getName());
        $auditor->record('seating.guest_moved', 'Guest', $guest->getId(), Actor::User, $owner->getId(), $owner->getName());
        $entityManager->flush();
        $eventId = $event->getId()->toRfc4122();
        $guestId = $guest->getId()->toRfc4122();
        $connection = $entityManager->getConnection();
        $this->signIn($owner);
        $shown = fn (): array => Dict\pull(
            Type\vec(Type\shape(['what' => Type\string(), 'on' => Type\mixed()], true))->coerce($this->list($organisation, [])['entries']),
            static fn (array $entry): mixed => $entry['on'],
            static fn (array $entry): string => $entry['what'],
        );
        $gone = ['name' => 'A guest', 'eventId' => null, 'gone' => true, 'kind' => 'guest', 'section' => null, 'guestId' => null];

        $connection->executeStatement('UPDATE events SET deleted_at = NOW() WHERE id = :id', ['id' => $eventId]);
        $deleted = $shown();
        self::assertSame($gone, $deleted['Added a guest to the guest list'] ?? null);
        self::assertSame($gone, $deleted['Moved a guest on the seating plan'] ?? null);

        foreach (['csv', 'jsonl'] as $format) {
            $export = $this->export($organisation, $format);
            self::assertStringNotContainsString('Bisi', $export, $format);
            self::assertSame(2, \substr_count($export, 'A guest · no longer exists'), $format);
        }

        $connection->executeStatement('UPDATE events SET deleted_at = NULL WHERE id = :id', ['id' => $eventId]);
        $restored = $shown();
        self::assertSame(['name' => 'Bisi Lawal', 'eventId' => $eventId, 'gone' => false, 'kind' => 'guest', 'section' => null, 'guestId' => $guestId], $restored['Added Bisi Lawal to the guest list'] ?? null);
        self::assertSame(['name' => 'Bisi Lawal', 'eventId' => $eventId, 'gone' => false, 'kind' => 'guest', 'section' => null, 'guestId' => $guestId], $restored['Moved Bisi Lawal on the seating plan'] ?? null);
    }

    #[Test]
    public function anEntryWhoseEventIsDeletedForGoodStillShowsInItsOrganisationsLogAndBothExportsNamingNoGuest(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $organisation->getId()) ?? self::fail('no organisation');
        $event = new Event($organisation, 'Ada’s Wedding', EventType::Wedding, new DateTimeImmutable('+30 days'), new DateTimeImmutable('+30 days 6 hours'), 'NGN');
        $guest = Guest::listed($event, 'Bisi Lawal', 'bisi lawal', null, null, null, Uuid::v4()->toRfc4122(), Uuid::v4()->toRfc4122());
        $entityManager->persist($event);
        $entityManager->persist($guest);
        self::service(Auditor::class)->record('guest.added', 'Guest', $guest->getId(), Actor::User, $owner->getId(), $owner->getName());
        $entityManager->flush();
        $eventId = $event->getId()->toRfc4122();
        $connection = $entityManager->getConnection();
        $connection->executeStatement("UPDATE events SET deleted_at = NOW() - INTERVAL '31 days' WHERE id = :id", ['id' => $eventId]);
        $entityManager->clear();

        self::assertSame(1, self::service(Pruner::class)->prune());
        self::assertSame(0, Type\int()->coerce($connection->fetchOne('SELECT COUNT(*) FROM events WHERE id = :id', ['id' => $eventId])), 'the event is gone for good');

        $this->signIn($owner);
        $entries = Type\vec(Type\shape(['action' => Type\string(), 'what' => Type\string()], true))->coerce($this->list($organisation, [])['entries']);
        $added = Iter\first(Vec\filter($entries, static fn (array $entry): bool => 'guest.added' === $entry['action'])) ?? self::fail('the entry left the log with its event');
        self::assertSame('Added a guest to the guest list', $added['what']);
        self::assertStringNotContainsString('Bisi', Json\encode($entries));

        foreach (['csv', 'jsonl'] as $format) {
            $export = $this->export($organisation, $format);
            self::assertStringContainsString('guest.added', $export, $format);
            self::assertStringNotContainsString('Bisi', $export, $format);
        }
    }

    #[Test]
    public function anEarlierEntryAboutABudgetsQuotePaymentMarkupOrPayerShowsUnderBudgetOnceScopedAndAGuestsStaysUnnamed(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $organisation->getId()) ?? self::fail('no organisation');
        $event = new Event($organisation, 'Ada’s Wedding', EventType::Wedding, new DateTimeImmutable('+30 days'), new DateTimeImmutable('+30 days 6 hours'), 'NGN');
        $vendor = new Vendor($organisation, 'Lens & Light', VendorCategory::Photography);
        $engagement = new VendorEngagement($event, $vendor);
        $guest = Guest::listed($event, 'Bisi Adeleke', 'bisi adeleke', null, null, null, Uuid::v4()->toRfc4122(), Uuid::v4()->toRfc4122());
        $subjects = [
            'quote.added' => ['Quote', new Quote($engagement, 'Photos', 5_000_000, new DateTimeImmutable('today'), null)],
            'scheduled_payment.added' => ['ScheduledPayment', new ScheduledPayment($engagement, 'Deposit', 2_500_000, new DateTimeImmutable('+10 days'))],
            'budget_markup.set' => ['BudgetMarkup', new BudgetMarkup($event, null, 100)],
            'payer.added' => ['Payer', new Payer($event, 'The bride’s parents', null)],
        ];

        foreach ([$event, $vendor, $engagement, $guest, ...Vec\map(Vec\values($subjects), static fn (array $subject): object => $subject[1])] as $made) {
            $entityManager->persist($made);
        }

        $entityManager->flush();

        foreach ([...$subjects, 'guest.updated' => ['Guest', $guest]] as $action => [$type, $subject]) {
            $entityManager->persist(new AuditEntry(Actor::User, $owner->getId(), $owner->getName(), $type, $subject->getId(), $action, [], null, null, new DateTimeImmutable('-1 hour'), null, null, null, null));
        }

        $entityManager->flush();
        $this->signIn($owner);
        self::assertSame([], $this->actions($this->list($organisation, ['type' => 'budget'])), 'unscoped, nothing shows yet');

        $migration = self::serviceById('doctrine.migrations.dependency_factory', DependencyFactory::class)->getMigrationRepository()->getMigration(new Version('DoctrineMigrations\Version20261201090000'))->getMigration();
        $migration->up(new Schema());

        foreach ($migration->getSql() as $query) {
            $entityManager->getConnection()->executeStatement($query->getStatement());
        }

        $entityManager->clear();

        self::assertEqualsCanonicalizing(Vec\keys($subjects), $this->actions($this->list($organisation, ['type' => 'budget'])));
        self::assertSame(['guest.updated'], $this->actions($this->list($organisation, ['type' => 'guests'])));
        self::assertSame([null], $entityManager->getConnection()->fetchFirstColumn("SELECT target FROM audit_entries WHERE subject_type = 'Guest'"), 'the backfill records no guest’s name');
    }

    #[Test]
    public function anEntryNoOrganisationCanBeFoundForShowsInNoLogOrExport(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $entityManager = self::service(EntityManagerInterface::class);
        $entityManager->persist(new AuditEntry(Actor::User, $owner->getId(), $owner->getName(), 'Guest', Uuid::v7(), 'guest.updated', [], null, null, new DateTimeImmutable('-1 hour'), null, null, null, 'Tolu Bankole'));
        $entityManager->flush();
        $this->signIn($owner);

        self::assertNotContains('guest.updated', $this->actions($this->list($organisation, ['type' => 'guests'])));

        foreach (['csv', 'jsonl'] as $format) {
            self::assertStringNotContainsString('Tolu Bankole', $this->export($organisation, $format), $format);
        }
    }

    #[Test]
    public function bothFormatsCarryTheCodeTheWordsAndTheInstantInUtcAndOnlySecurityEntriesSayWhereFrom(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->signIn($owner);
        $this->client->request('PATCH', Str\format('/api/orgs/%s/sign-in-rules', $organisation->getId()->toRfc4122()), server: ['CONTENT_TYPE' => 'application/json', 'HTTP_USER_AGENT' => 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', 'REMOTE_ADDR' => '203.0.113.17'], content: Json\encode(['inactivityTimeoutDays' => 30]));
        self::assertResponseIsSuccessful();
        $changed = $this->audited('sign_in_rules.changed', $organisation);
        self::assertNotNull($changed->getUserAgent(), 'the device is recorded with a new entry');

        $lines = Vec\filter(Str\split(Str\trim($this->export($organisation, 'jsonl')), "\n"), static fn (string $line): bool => '' !== $line);
        $rows = Vec\map($lines, static fn (string $line): array => Type\dict(Type\string(), Type\nullable(Type\string()))->coerce(Json\decode($line)));
        $security = Iter\first(Vec\filter($rows, static fn (array $row): bool => 'sign_in_rules.changed' === $row['action'])) ?? self::fail('no row');
        self::assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/', (string) $security['occurred_at']);
        self::assertSame('Changed the sign-in rules', $security['what']);
        self::assertSame('Sign-in and security', $security['type_name']);
        self::assertSame('203.0.113.17', $security['network_address']);
        self::assertSame('Safari on macOS', $security['device']);
        $other = Iter\first(Vec\filter($rows, static fn (array $row): bool => 'sign_in_rules.changed' !== $row['action'] && 'audit_log.exported' !== $row['action'])) ?? self::fail('no other row');
        self::assertNull($other['network_address']);
        self::assertNull($other['device']);

        $csv = $this->export($organisation, 'csv');
        self::assertStringStartsWith("\u{FEFF}occurred_at,type,type_name,action,what,who,who_email,on,changes,network_address,device,reference,assistant_proposed_in\r\n", $csv);
        self::assertStringContainsString('sign_in_rules.changed', $csv);
    }

    #[Test]
    public function theChangesSayRolesStatusesAndTimesInWordsAndLeaveOutIdsAndWhatDidNotChange(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $admin = Type\instance_of(Role::class)->coerce(self::service(EntityManagerInterface::class)->getRepository(Role::class)->findOneBy(['organisation' => $organisation->getId(), 'seededAs' => SeededRole::Admin]));
        $eventId = Uuid::v7();
        $this->entry($organisation, 'invitation.sent', $owner, '-4 hours', changes: ['email' => [null, 'ada@ire.events'], 'role' => [null, $admin->getId()->toRfc4122()]]);
        $this->entry($organisation, 'event_person.granted', $owner, '-3 hours', $eventId, 'Gala', changes: ['role' => [null, 'can_edit'], 'jobLabel' => [null, null], 'addressKind' => [null, null], 'eventId' => [null, $eventId->toRfc4122()], 'userId' => [null, $owner->getId()->toRfc4122()]]);
        $this->entry($organisation, 'event_person.changed', $owner, '-150 minutes', $eventId, 'Gala', changes: ['role' => ['can_view', 'can_edit']]);
        $this->entry($organisation, 'organisation_domain.removed', $owner, '-140 minutes', changes: ['domain' => ['ire.events', null]]);
        $this->entry($organisation, 'membership.removed', $owner, '-2 hours', changes: ['status' => ['active', 'left_or_removed'], 'user' => [null, $owner->getId()->toRfc4122()]]);
        $this->entry($organisation, 'event.created', $owner, '-90 minutes', $eventId, 'Gala', changes: ['name' => [null, 'Gala'], 'startsAt' => [null, '2026-12-19T19:00:00+00:00']]);
        $this->entry($organisation, 'event.deleted', $owner, '-1 hour', $eventId, 'Gala', changes: ['deletedAt' => [null, '2026-11-19T19:35:47+00:00']]);
        $this->entry($organisation, 'membership.role_changed', $owner, '-30 minutes', changes: ['roleId' => [Uuid::v7()->toRfc4122(), $admin->getId()->toRfc4122()]]);
        $this->entry($organisation, 'organisation.plan_changed', $owner, '-15 minutes', changes: ['plan' => ['free', 'enterprise']]);
        $this->entry($organisation, 'organisation.subscription_status_changed', $owner, '-14 minutes', changes: ['status' => ['active', 'past_due']]);
        $this->entry($organisation, 'event.updated', $owner, '-12 minutes', Uuid::v7(), 'Gala', changes: ['name' => ['Gala', 'Gala night'], 'type' => ['party', 'gala'], 'timeZone' => ['Africa/Lagos', 'Europe/Paris'], 'venueCoordinates' => [[6.45, 3.39], [48.85, 2.35]], 'notYetNamed' => ['a', 'b']]);
        [, $elsewhere] = $this->enterprise('kemi@elsewhere.events', 'Elsewhere');
        $theirAdmin = Type\instance_of(Role::class)->coerce(self::service(EntityManagerInterface::class)->getRepository(Role::class)->findOneBy(['organisation' => $elsewhere->getId(), 'seededAs' => SeededRole::Admin]));
        $this->entry($organisation, 'membership.approved', $owner, '-10 minutes', changes: ['status' => ['pending_approval', 'active'], 'roleId' => [Uuid::v7()->toRfc4122(), $theirAdmin->getId()->toRfc4122()]]);

        $this->signIn($owner);
        $entries = Type\vec(Type\shape(['action' => Type\string(), 'changes' => Type\vec(Type\string())], true))->coerce($this->send('GET', $this->path($organisation))['entries']);
        $changes = Dict\pull($entries, static fn (array $entry): array => $entry['changes'], static fn (array $entry): string => $entry['action']);

        self::assertSame([], $changes['invitation.sent'], 'a creation has no Changes row: its sentence names what was created');
        self::assertSame([], $changes['event_person.granted']);
        self::assertSame([], $changes['organisation_domain.removed'], 'nor does a removal, which would read as a rename');
        self::assertSame(['Role: Can view → Can edit'], $changes['event_person.changed']);
        self::assertSame(['Status: Active → Left or removed'], $changes['membership.removed']);
        self::assertSame(['Role: None → Admin'], $changes['membership.role_changed'], 'a role since removed reads as none, and the side that can be read stays');
        self::assertSame(['Plan: Free → Enterprise'], $changes['organisation.plan_changed']);
        self::assertSame(['Status: Active → Payment overdue'], $changes['organisation.subscription_status_changed']);
        self::assertSame(['Name: Gala → Gala night', 'Type: Party → Gala', 'Time zone: Africa/Lagos → Europe/Paris'], $changes['event.updated'], 'a field with no name in the catalogue is left out rather than shown in English');
        self::assertSame(['Status: Awaiting approval → Active'], $changes['membership.approved'], 'another organisation\'s role is never read');
        self::assertSame([], $changes['event.deleted'], 'a deletion has no Changes row: its sentence and On say it, and Deleted at is internal');
        self::assertSame([], $changes['event.created'], 'nor does a creation');

        $rows = Vec\map(Vec\filter(Str\split(Str\trim($this->export($organisation, 'jsonl')), "\n"), static fn (string $line): bool => '' !== $line), static fn (string $line): array => Type\dict(Type\string(), Type\nullable(Type\string()))->coerce(Json\decode($line)));
        $exported = Dict\pull($rows, static fn (array $row): ?string => $row['changes'], static fn (array $row): string => (string) $row['action']);
        self::assertSame('', $exported['invitation.sent'] ?? '');
        self::assertSame('', $exported['organisation_domain.removed'] ?? '');
        self::assertSame('Status: Active → Left or removed', $exported['membership.removed']);
        self::assertSame('', $exported['event.deleted'] ?? '', 'the export follows the same rule');
        self::assertSame('', $exported['event.created'] ?? '');
        self::assertSame('Plan: Free → Enterprise', $exported['organisation.plan_changed']);
        self::assertSame('Status: Active → Payment overdue', $exported['organisation.subscription_status_changed']);
    }

    #[Test]
    public function aPlanChangeUsesTheReadersPlanNames(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->entry($organisation, 'organisation.plan_changed', $owner, '-15 minutes', changes: ['plan' => ['free', 'enterprise']]);
        $this->signIn($owner);

        foreach (['en' => 'Plan: Free', 'es' => 'Plan: Gratuito', 'fr' => "Forfait\u{00A0}: Gratuit", 'pt' => 'Plano: Gratuito'] as $locale => $from) {
            $entries = Type\vec(Type\shape(['action' => Type\string(), 'changes' => Type\vec(Type\string())], true))
                ->coerce($this->send('GET', $this->path($organisation) . '?locale=' . $locale)['entries']);
            $changes = Dict\pull($entries, static fn (array $entry): array => $entry['changes'], static fn (array $entry): string => $entry['action']);

            self::assertSame([$from . ' → Enterprise'], $changes['organisation.plan_changed']);
        }
    }

    #[Test]
    public function aCourseEditSaysItsServedAtTimeAndChooseByDateInTheReadersLanguage(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $entityManager = self::service(EntityManagerInterface::class);
        $event = new Event($entityManager->find(Organisation::class, $organisation->getId()) ?? self::fail('no organisation'), 'Gala', EventType::Wedding, new DateTimeImmutable('+30 days'), new DateTimeImmutable('+30 days 6 hours'), 'NGN');
        $course = new MenuCourse($event, 'Starter', '19:00', 0);
        $dish = new MenuDish($course, null, 'Jollof rice', null, [], [], 0);
        $entityManager->persist($event);
        $entityManager->persist($course);
        $entityManager->persist($dish);
        $this->signIn($owner);
        $chooseBy = new DateTimeImmutable('+10 days', new DateTimeZone($event->getTimeZone()));
        $this->send('PUT', Str\format('/api/events/%s/menu/courses/%s', $event->getId()->toRfc4122(), $course->getId()->toRfc4122()), ['name' => 'By hand', 'servedAt' => '19:30', 'answer' => 'choose', 'skippable' => false, 'default' => ['dish' => $dish->getId()->toRfc4122(), 'chooseBy' => $chooseBy->format('Y-m-d')]]);
        self::assertResponseIsSuccessful();
        $eventId = Uuid::v7();
        $this->entry($organisation, 'menu.course_changed', $owner, '-7 hours', $eventId, 'Gala', 'By a start', ['chooseBy' => ['2027-03-15', '2027-03-14']]);
        $this->entry($organisation, 'menu.course_changed', $owner, '-6 hours', $eventId, 'Gala', 'Set', ['chooseBy' => [null, '2027-03-15']]);
        $this->entry($organisation, 'menu.course_changed', $owner, '-5 hours', $eventId, 'Gala', 'Removed', ['chooseBy' => ['2027-03-15', null]]);
        $this->entry($organisation, 'menu.course_changed', $owner, '-4 hours', $eventId, 'Gala', 'Served later', ['servedAt' => ['19:30', '20:30']]);
        $this->entry($organisation, 'menu.course_changed', $owner, '-3 hours', $eventId, 'Gala', 'Served from none', ['servedAt' => [null, '19:30']]);
        $this->entry($organisation, 'menu.course_changed', $owner, '-2 hours', $eventId, 'Gala', 'Served to none', ['servedAt' => ['19:30', null]]);
        $this->entry($organisation, 'menu.course_changed', $owner, '-90 minutes', $eventId, 'Gala', 'Renamed', ['name' => ['Starter', 'Renamed'], 'servedAt' => ['19:30', '20:30'], 'chooseBy' => ['2027-03-15', '2027-03-14']]);
        $this->entry($organisation, 'menu.course_changed', $owner, '-1 hour', $eventId, 'Gala', 'Unshown', ['answer' => ['choose', 'same'], 'skippable' => [false, true], 'ownItems' => [[], ['Cake']], 'default' => [null, ['Jollof', null, []]]]);

        $this->signIn($owner);
        $read = function () use ($organisation): array {
            $entries = Type\vec(Type\shape(['action' => Type\string(), 'what' => Type\string(), 'changes' => Type\vec(Type\string())], true))->coerce($this->list($organisation, [])['entries']);

            return Dict\pull(Vec\filter($entries, static fn (array $entry): bool => 'menu.course_changed' === $entry['action']), static fn (array $entry): array => $entry['changes'], static fn (array $entry): string => $entry['what']);
        };
        $changes = $read();

        self::assertSame(['Name: Starter → By hand', 'Served at: 19:00 → 19:30', 'Choose by: None → ' . $chooseBy->format('M j, Y')], $changes['Changed the course By hand'], 'what the course editor records, read back');
        self::assertSame(['Choose by: Mar 15, 2027 → Mar 14, 2027'], $changes['Changed the course By a start'], 'the date a start moved (sc-165832)');
        self::assertSame(['Choose by: None → Mar 15, 2027'], $changes['Changed the course Set']);
        self::assertSame(['Choose by: Mar 15, 2027 → None'], $changes['Changed the course Removed']);
        self::assertSame(['Served at: 19:30 → 20:30'], $changes['Changed the course Served later']);
        self::assertSame(['Served at: None → 19:30'], $changes['Changed the course Served from none']);
        self::assertSame(['Served at: 19:30 → None'], $changes['Changed the course Served to none']);
        self::assertSame(['Name: Starter → Renamed', 'Served at: 19:30 → 20:30', 'Choose by: Mar 15, 2027 → Mar 14, 2027'], $changes['Changed the course Renamed']);
        self::assertSame([], $changes['Changed the course Unshown'], 'how guests answer, skipping, own items and the default gain no line');

        $rows = Vec\map(Vec\filter(Str\split(Str\trim($this->export($organisation, 'jsonl')), "\n"), static fn (string $line): bool => '' !== $line), static fn (string $line): array => Type\dict(Type\string(), Type\nullable(Type\string()))->coerce(Json\decode($line)));
        $exported = Dict\pull(Vec\filter($rows, static fn (array $row): bool => 'menu.course_changed' === $row['action']), static fn (array $row): ?string => $row['changes'], static fn (array $row): string => (string) $row['what']);
        self::assertSame('Name: Starter → Renamed; Served at: 19:30 → 20:30; Choose by: Mar 15, 2027 → Mar 14, 2027', $exported['Changed the course Renamed']);

        $this->client->setServerParameter('HTTP_ACCEPT_LANGUAGE', 'fr');
        $french = $read();
        self::assertSame(["Date limite de choix\u{00A0}: 15 mars 2027 → 14 mars 2027"], $french['A modifié le service By a start du menu']);
    }

    #[Test]
    public function aBillingStatusChangeReadsInTheStatusesWordsInTheLogAndItsExport(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->entry($organisation, 'organisation.subscription_status_changed', $owner, '-3 hours', changes: ['status' => ['active', 'past_due']]);
        $this->entry($organisation, 'organisation.subscription_status_changed', $owner, '-2 hours', changes: ['status' => ['past_due', 'read_only']]);
        $this->entry($organisation, 'organisation.subscription_status_changed', $owner, '-1 hour', changes: ['status' => ['read_only', 'cancelled']]);
        $this->entry($organisation, 'organisation.subscription_status_changed', $owner, '-30 minutes', changes: ['status' => ['cancelled', 'not_yet_named']]);

        $this->signIn($owner);
        $entries = Vec\filter(
            Type\vec(Type\shape(['action' => Type\string(), 'what' => Type\string(), 'changes' => Type\vec(Type\string())], true))->coerce($this->list($organisation, [])['entries']),
            static fn (array $entry): bool => 'organisation.subscription_status_changed' === $entry['action'],
        );

        self::assertSame(['Changed the billing status of Ìrè Events'], Vec\unique(Vec\map($entries, static fn (array $entry): string => $entry['what'])));
        self::assertSame(
            [['Status: Cancelled → Not yet named'], ['Status: Read-only → Cancelled'], ['Status: Payment overdue → Read-only'], ['Status: Active → Payment overdue']],
            Vec\map($entries, static fn (array $entry): array => $entry['changes']),
            'a status with no word of its own keeps its code in words, never a key path',
        );

        $rows = Vec\map(Vec\filter(Str\split(Str\trim($this->export($organisation, 'jsonl')), "\n"), static fn (string $line): bool => '' !== $line), static fn (string $line): array => Type\dict(Type\string(), Type\nullable(Type\string()))->coerce(Json\decode($line)));
        $statuses = Vec\filter($rows, static fn (array $row): bool => 'organisation.subscription_status_changed' === $row['action']);

        self::assertSame(['Changed the billing status of Ìrè Events'], Vec\unique(Vec\map($statuses, static fn (array $row): ?string => $row['what'])));
        self::assertSame(['Status: Cancelled → Not yet named', 'Status: Read-only → Cancelled', 'Status: Payment overdue → Read-only', 'Status: Active → Payment overdue'], Vec\map($statuses, static fn (array $row): ?string => $row['changes']));
    }

    #[Test]
    public function anOrganisationsActiveBillingStatusReadsInItsOwnWordNotAMembersAccess(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->entry($organisation, 'organisation.subscription_status_changed', $owner, '-3 hours', changes: ['status' => ['active', 'past_due']]);
        $this->entry($organisation, 'organisation.subscription_status_changed', $owner, '-2 hours', changes: ['status' => ['past_due', 'active']]);
        $this->entry($organisation, 'membership.removed', $owner, '-1 hour', target: 'Julien Moreau', changes: ['status' => ['active', 'left_or_removed']]);

        $active = self::service(TranslatorInterface::class)->trans('audit.value.billing_active', [], 'messages', 'es');
        self::assertNotSame('Con acceso', $active, 'an organisation\'s billing status never reads as a member\'s access');

        $this->signIn($owner);
        $this->client->setServerParameter('HTTP_ACCEPT_LANGUAGE', 'es');
        $changes = Vec\map(
            Vec\filter(
                Type\vec(Type\shape(['action' => Type\string(), 'changes' => Type\vec(Type\string())], true))->coerce($this->list($organisation, [])['entries']),
                static fn (array $entry): bool => 'organisation.plan_changed' !== $entry['action'],
            ),
            static fn (array $entry): array => $entry['changes'],
        );

        self::assertSame([
            ['Estado: Con acceso → Ya no forma parte de la organización'],
            ['Estado: Pago vencido → ' . $active],
            ['Estado: ' . $active . ' → Pago vencido'],
        ], $changes, 'the billing status reads audit.value.billing_active, and a member keeps audit.value.active');

        $rows = Vec\map(Vec\filter(Str\split(Str\trim($this->export($organisation, 'jsonl')), "\n"), static fn (string $line): bool => '' !== $line), static fn (string $line): array => Type\dict(Type\string(), Type\nullable(Type\string()))->coerce(Json\decode($line)));
        $exported = Vec\filter_nulls(Vec\map($rows, static fn (array $row): ?string => $row['changes'] ?? null));

        self::assertContains('Estado: Con acceso → Ya no forma parte de la organización', $exported);
        self::assertContains('Estado: Pago vencido → ' . $active, $exported);
        self::assertContains('Estado: ' . $active . ' → Pago vencido', $exported);

        $csv = $this->export($organisation, 'csv');

        self::assertStringContainsString('Estado: Pago vencido → ' . $active, $csv);
        self::assertStringContainsString('Estado: ' . $active . ' → Pago vencido', $csv);
        self::assertSame(2, Iter\count(Str\split($csv, 'Con acceso')), 'only the member entry reads as access');
    }

    #[Test]
    public function anExportsEntrySaysItsFiltersInWords(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $admin = $this->member('julien@ire.events', 'Julien Moreau');
        $this->join($organisation, $admin, SeededRole::Admin);
        $this->signIn($owner);

        $this->client->request('POST', $this->path($organisation, 'exports'), server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['format' => 'csv', 'type' => 'members', 'person' => $admin->getId()->toRfc4122(), 'event' => '', 'from' => '2026-11-01']));
        self::assertResponseStatusCodeSame(200);
        $entries = Type\vec(Type\shape(['action' => Type\string(), 'changes' => Type\vec(Type\string())], true))->coerce($this->list($organisation, ['type' => 'audit_log'])['entries']);
        $exported = Iter\first(Vec\filter($entries, static fn (array $entry): bool => AuditType::EXPORTED === $entry['action'])) ?? self::fail('no export entry');

        self::assertSame([], $exported['changes']);
        self::assertSame([
            ['label' => 'Format', 'value' => 'CSV'],
            ['label' => 'Filters', 'value' => 'Person: Julien Moreau · Type: Members and invitations · Dates: Nov 1 to …'],
            ['label' => 'Entries', 'value' => '0'],
        ], $exported['recorded']);
    }

    #[Test]
    public function anExportsFormatFiltersAndEntriesAndAPlanChangesReasonAreRowsOfTheirOwnOnScreenAndInTheFile(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $export = static fn (mixed $format, mixed $filters, int $rows): array => ['format' => [null, $format], 'filters' => [null, $filters], 'rows' => [null, $rows]];
        $this->entry($organisation, AuditType::EXPORTED, $owner, '-20 minutes', changes: $export('csv', null, 3));
        $this->entry($organisation, AuditType::EXPORTED, $owner, '-19 minutes', changes: $export('jsonl', [], 12_345));
        $this->entry($organisation, AuditType::EXPORTED, $owner, '-18 minutes', changes: $export('xlsx', ['person' => 'Priya Shah'], 1));
        $this->entry($organisation, AuditType::EXPORTED, $owner, '-17 minutes', changes: $export('csv', ['type' => 'event_access'], 1));
        $this->entry($organisation, AuditType::EXPORTED, $owner, '-16 minutes', changes: $export('csv', ['event' => 'Tola & Seun’s wedding'], 1));
        $this->entry($organisation, AuditType::EXPORTED, $owner, '-15 minutes', changes: $export('csv', ['from' => '2026-11-01', 'to' => '2026-11-20'], 1));
        $this->entry($organisation, AuditType::EXPORTED, $owner, '-14 minutes', changes: $export('csv', ['to' => '2026-11-20'], 1));
        $this->entry($organisation, AuditType::EXPORTED, $owner, '-13 minutes', changes: $export('csv', ['to' => '2026-11-20', 'type' => 'retired_type', 'event' => 'A very long event name that goes on and on', 'person' => 'Priya Shah', 'from' => '2026-11-01'], 3));
        $this->entry($organisation, 'organisation.plan_changed', $owner, '-12 minutes', changes: ['plan' => ['free', 'enterprise'], 'reason' => [null, 'QA retest']]);
        $this->entry($organisation, 'organisation.plan_changed', $owner, '-11 minutes', changes: ['plan' => ['enterprise', 'free']]);

        $this->signIn($owner);
        $entries = Vec\reverse(Type\vec(Type\shape(['action' => Type\string(), 'changes' => Type\vec(Type\string()), 'recorded' => Type\vec(Type\shape(['label' => Type\string(), 'value' => Type\string()]))], true))->coerce($this->send('GET', $this->path($organisation))['entries']));
        $rows = static fn (array $entry): array => Vec\map($entry['recorded'], static fn (array $row): string => $row['label'] . ': ' . $row['value']);

        self::assertSame(['Format: CSV', 'Filters: None', 'Entries: 3'], $rows($entries[0]), 'an entry recorded before this story reads as a new one');
        self::assertSame(['Format: JSON Lines', 'Filters: None', 'Entries: 12,345'], $rows($entries[1]));
        self::assertSame(['Format: xlsx', 'Filters: Person: Priya Shah', 'Entries: 1'], $rows($entries[2]), 'a format the dialog does not offer reads as recorded');
        self::assertSame('Filters: Type: Event access', $rows($entries[3])[1]);
        self::assertSame('Filters: Event: Tola & Seun’s wedding', $rows($entries[4])[1]);
        self::assertSame('Filters: Dates: Nov 1 to Nov 20', $rows($entries[5])[1]);
        self::assertSame('Filters: Dates: … to Nov 20', $rows($entries[6])[1]);
        self::assertSame('Filters: Person: Priya Shah · Type: retired_type · Event: A very long event name that goes on and on · Dates: Nov 1 to Nov 20', $rows($entries[7])[1], 'in the menu buttons\' order, a type the menu no longer has by its code');

        foreach (Vec\take($entries, 8) as $entry) {
            self::assertSame([], $entry['changes'], 'an export has no Changes row');
        }

        self::assertSame(['Plan: Free → Enterprise'], $entries[8]['changes']);
        self::assertSame(['Reason: QA retest'], $rows($entries[8]));
        self::assertSame(['Plan: Enterprise → Free'], $entries[9]['changes']);
        self::assertSame([], $entries[9]['recorded'], 'no reason recorded, no Reason row');

        $jsonl = Vec\map(Vec\filter(Str\split(Str\trim($this->export($organisation, 'jsonl')), "\n"), static fn (string $line): bool => '' !== $line), static fn (string $line): array => Type\dict(Type\string(), Type\nullable(Type\string()))->coerce(Json\decode($line)));
        $changes = Vec\reverse(Vec\map($jsonl, static fn (array $row): ?string => $row['changes']));
        self::assertSame('Format: CSV; Filters: None; Entries: 3', $changes[0]);
        self::assertSame('Format: CSV; Filters: Person: Priya Shah · Type: retired_type · Event: A very long event name that goes on and on · Dates: Nov 1 to Nov 20; Entries: 3', $changes[7]);
        self::assertSame('Plan: Free → Enterprise; Reason: QA retest', $changes[8]);
        self::assertSame('Plan: Enterprise → Free', $changes[9]);
        self::assertCount(13, Vec\keys($jsonl[0]));

        $csv = $this->export($organisation, 'csv');
        self::assertStringContainsString('"Format: JSON Lines; Filters: None; Entries: 12,345"', $csv);
        self::assertStringContainsString('Plan: Free → Enterprise; Reason: QA retest', $csv);
        self::assertStringNotContainsString('None →', $csv);
    }

    #[Test]
    public function aCreditsEntrySaysHowManyWithItsBalanceAndReasonsOnScreenAndInTheFile(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $credits = static fn (int $credits, int $before, int $after, ?string $declinedBecause = null): array => [
            'credits' => [null, $credits],
            'balance' => [$before, $after],
            'reason' => [null, 'Goodwill, ticket 4244'],
            ...(null === $declinedBecause ? [] : ['declinedBecause' => [null, $declinedBecause]]),
            'askedBy' => [null, 'Ana Lima'],
            'decidedBy' => [null, 'Ada Okafor'],
            'creditLine' => [null, 'used:whatsapp:2026-12-09'],
        ];
        $this->entry($organisation, 'organisation.credits_granted', $owner, '-20 minutes', changes: $credits(500, 96, 596));
        $this->entry($organisation, 'organisation.credits_grant_asked', $owner, '-19 minutes', changes: $credits(15_000, 96, 96));
        $this->entry($organisation, 'organisation.credits_grant_approved', $owner, '-18 minutes', changes: $credits(15_000, 96, 15_096));
        $this->entry($organisation, 'organisation.credits_grant_declined', $owner, '-17 minutes', changes: $credits(15_000, 96, 96, 'Too many at once'));
        $this->entry($organisation, 'organisation.credits_grant_withdrawn', $owner, '-16 minutes', changes: $credits(12_000, 96, 96));
        $this->entry($organisation, 'organisation.credits_credited_back', $owner, '-15 minutes', changes: $credits(400, 96, 496));
        $this->entry($organisation, 'organisation.credits_credit_back_asked', $owner, '-14 minutes', changes: $credits(15_000, 96, 96));
        $this->entry($organisation, 'organisation.credits_credit_back_approved', $owner, '-13 minutes', changes: $credits(15_000, 0, 0));
        $this->entry($organisation, 'organisation.credits_credit_back_declined', $owner, '-12 minutes', changes: $credits(15_000, 96, 96, 'Not failed'));
        $this->entry($organisation, 'organisation.credits_credit_back_withdrawn', $owner, '-11 minutes', changes: $credits(1, 96, 96));

        $this->signIn($owner);
        $onlyCredits = static fn (array $entries): array => Vec\values(Vec\filter($entries, static fn (array $entry): bool => Str\starts_with(Type\string()->coerce($entry['action']), 'organisation.credits_')));
        $read = fn (): array => $onlyCredits(Vec\reverse(Type\vec(Type\shape(['action' => Type\string(), 'what' => Type\string(), 'changes' => Type\vec(Type\string()), 'recorded' => Type\vec(Type\shape(['label' => Type\string(), 'value' => Type\string()]))], true))->coerce($this->send('GET', $this->path($organisation))['entries'])));
        $entries = $read();
        $rows = static fn (array $entry): array => Vec\map($entry['recorded'], static fn (array $row): string => $row['label'] . ': ' . $row['value']);

        self::assertSame([
            'Granted 500 credits',
            'Asked for a grant of 15,000 credits, awaiting approval',
            'Approved a grant of 15,000 credits',
            'Declined a grant of 15,000 credits',
            'Withdrew a grant of 12,000 credits',
            'Gave 400 credits back for failed messages',
            'Asked for a credit back of 15,000 credits for failed messages, awaiting approval',
            'Approved a credit back of 15,000 credits for failed messages',
            'Declined a credit back of 15,000 credits for failed messages',
            'Withdrew a credit back of 1 credit for failed messages',
        ], Vec\map($entries, static fn (array $entry): string => $entry['what']), 'entries recorded as sc-147455 records them read from their amount, one credit in the singular');
        self::assertSame([
            ['Balance 96 → 596'],
            ['Balance 96, unchanged'],
            ['Balance 96 → 15,096'],
            ['Balance 96, unchanged'],
            ['Balance 96, unchanged'],
            ['Balance 96 → 496'],
            ['Balance 96, unchanged'],
            ['Balance 0 → 0'],
            ['Balance 96, unchanged'],
            ['Balance 96, unchanged'],
        ], Vec\map($entries, static fn (array $entry): array => $entry['changes']), 'moved or unchanged follows the action, never Credits: None →');
        self::assertSame(['Reason: Goodwill, ticket 4244'], $rows($entries[0]));
        self::assertSame(['Reason: Goodwill, ticket 4244', 'Declined because: Too many at once'], $rows($entries[3]));
        self::assertSame(['Reason: Goodwill, ticket 4244', 'Declined because: Not failed'], $rows($entries[8]));

        $jsonl = $onlyCredits(Vec\reverse(Vec\map(Vec\filter(Str\split(Str\trim($this->export($organisation, 'jsonl')), "\n"), static fn (string $line): bool => '' !== $line), static fn (string $line): array => Type\dict(Type\string(), Type\nullable(Type\string()))->coerce(Json\decode($line)))));
        self::assertSame(['Declined a grant of 15,000 credits', 'Balance 96, unchanged; Reason: Goodwill, ticket 4244; Declined because: Too many at once'], [$jsonl[3]['what'], $jsonl[3]['changes']]);
        self::assertSame(['Granted 500 credits', 'Balance 96 → 596; Reason: Goodwill, ticket 4244'], [$jsonl[0]['what'], $jsonl[0]['changes']]);
        self::assertStringNotContainsString('WhatsApp', Json\encode($jsonl), 'a credit back names no line');

        $this->client->setServerParameter('HTTP_ACCEPT_LANGUAGE', 'fr');
        $french = $read();
        self::assertSame('A refusé l’octroi de 15' . "\u{202F}" . '000 crédits', $french[3]['what']);
        self::assertSame(['Solde 96, inchangé'], $french[3]['changes']);
        self::assertSame('A retiré sa demande de restitution de 1 crédit pour des messages en échec', $french[9]['what']);
    }

    #[Test]
    public function anExportFilteredByAnotherOrganisationsEventOrPersonIsRefusedAndNamesNothing(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        [$stranger, $elsewhere] = $this->enterprise('kemi@elsewhere.events', 'Elsewhere');
        $theirEvent = Uuid::v7();
        $this->entry($elsewhere, 'event.created', $stranger, '-1 hour', $theirEvent, 'Their secret launch');
        $this->signIn($owner);

        foreach (['event' => $theirEvent->toRfc4122(), 'person' => $stranger->getId()->toRfc4122()] as $field => $id) {
            $body = $this->send('POST', $this->path($organisation, 'exports'), ['format' => 'csv', $field => $id]);

            self::assertResponseStatusCodeSame(422, $field);
            $violation = Type\shape(['violations' => Type\vec(Type\shape(['propertyPath' => Type\string(), 'code' => Type\string()], true))], true)->coerce($body)['violations'][0] ?? self::fail('no violation for ' . $field);
            self::assertSame([$field, 'invalid_choice'], [$violation['propertyPath'], $violation['code']]);
        }

        $entries = Type\vec(Type\shape(['action' => Type\string()], true))->coerce($this->list($organisation, ['type' => 'audit_log'])['entries']);
        self::assertSame([], Vec\values(Vec\filter($entries, static fn (array $entry): bool => AuditType::EXPORTED === $entry['action'])), 'a refused export is never recorded');
    }

    #[Test]
    public function tenThousandDownloadAtOnceAndOneMoreIsPreparedAndEmailedToTheExporterOnly(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $already = $this->listedCount($organisation);
        $this->bulk($organisation, $owner, 10_000 - $already);
        $this->signIn($owner);

        $this->client->request('POST', $this->path($organisation, 'exports'), server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['format' => 'csv']));
        self::assertResponseStatusCodeSame(200);
        self::assertSame(10_001, Iter\count(Str\split(Str\trim((string) $this->client->getResponse()->getContent()), "\r\n")), 'a heading and 10,000 rows');

        $this->signIn($owner);
        $this->client->request('POST', $this->path($organisation, 'exports'), server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['format' => 'jsonl']));
        self::assertResponseStatusCodeSame(202);
        $answered = Type\shape(['id' => Type\string(), 'count' => Type\int(), 'email' => Type\string()])->coerce(Json\decode((string) $this->client->getResponse()->getContent()));
        self::assertSame(10_001, $answered['count'], 'the first export is an entry of its own');
        self::assertSame('folake@ire.events', $answered['email']);
        $mails = Vec\filter(self::getMailerMessages(), static fn (object $message): bool => $message instanceof Email && Str\contains((string) $message->getSubject(), 'audit log is ready'));
        self::assertCount(1, $mails);

        $this->signIn($owner);
        $this->client->request('POST', $this->path($organisation, 'exports/' . $answered['id'] . '/download'));
        self::assertResponseStatusCodeSame(200);
        self::assertSame(10_001, Iter\count(Str\split(Str\trim($this->client->getInternalResponse()->getContent()), "\n")));

        $admin = $this->member('julien@ire.events', 'Julien Moreau');
        $this->join($organisation, $admin, SeededRole::Admin);
        $this->signIn($admin);
        $this->send('POST', $this->path($organisation, 'exports/' . $answered['id'] . '/download'));
        self::assertResponseStatusCodeSame(404);

        $exported = Vec\filter($this->entries($organisation), static fn (AuditEntry $entry): bool => AuditType::EXPORTED === $entry->getAction());
        self::assertCount(2, $exported);
        self::assertSame([null, 10_001], Iter\last($exported)?->getChanges()['rows']);
    }

    /** @return iterable<string, array{string}> */
    public static function formats(): iterable
    {
        yield 'CSV' => ['csv'];
        yield 'JSON Lines' => ['jsonl'];
    }

    #[Test]
    #[DataProvider('formats')]
    public function aPreparedExportHoldsExactlyTheEntriesItCountedThoughOthersShareItsSecond(string $format): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $admin = $this->member('julien@ire.events', 'Julien Moreau');
        $this->join($organisation, $admin, SeededRole::Admin);
        $byOwner = Iter\count(Vec\filter($this->entries($organisation), static fn (AuditEntry $entry): bool => AuditType::isListed($entry->getAction()) && true === $entry->getActorId()?->equals($owner->getId())));
        $this->bulk($organisation, $owner, 9_999 - $byOwner);
        $asked = new DateTimeImmutable('2026-12-26T10:00:00Z');
        self::mockTime($asked);
        $this->entry($organisation, 'event.updated', $owner, '2026-12-26T10:00:00Z', target: 'First in the second');
        $this->entry($organisation, 'event.updated', $owner, '2026-12-26T10:00:00Z', target: 'Second in the second');
        $this->entry($organisation, 'event.updated', $admin, '2026-12-26T09:59:00Z', target: 'Outside the filter');
        $this->signIn($owner);
        $recorded = 0;
        self::serviceById('event_dispatcher', EventDispatcherInterface::class)->addListener(KernelEvents::RESPONSE, function () use ($organisation, $owner, &$recorded): void {
            self::service(EntityManagerInterface::class)->getConnection()->executeStatement("UPDATE audit_entries SET occurred_at = '2026-12-26 10:00:00' WHERE action = :action", ['action' => AuditType::EXPORTED]);

            foreach (['2026-12-26T10:00:00Z' => 'Late in the second', '2026-12-26T10:00:01Z' => 'A second later', '2026-12-26T09:59:58Z' => 'Stamped before, saved after'] as $at => $target) {
                $this->entry($organisation, 'event.updated', $owner, $at, target: $target);
                ++$recorded;
            }
        });

        $this->client->request('POST', $this->path($organisation, 'exports'), server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['format' => $format, 'person' => $owner->getId()->toRfc4122()]));

        self::assertResponseStatusCodeSame(202);
        self::assertSame(3, $recorded);
        $answered = Type\shape(['id' => Type\string(), 'count' => Type\int()], true)->coerce(Json\decode((string) $this->client->getResponse()->getContent()));
        self::assertSame(10_001, $answered['count']);
        $own = Iter\first(Vec\filter($this->entries($organisation), static fn (AuditEntry $entry): bool => AuditType::EXPORTED === $entry->getAction())) ?? self::fail('no export entry');
        self::assertSame([null, 10_001], $own->getChanges()['rows']);

        $this->signIn($owner);
        $this->client->request('POST', $this->path($organisation, 'exports/' . $answered['id'] . '/download'));
        self::assertResponseStatusCodeSame(200);
        $file = $this->client->getInternalResponse()->getContent();
        self::assertCount('csv' === $format ? 10_002 : 10_001, Str\split(Str\trim($file), "\n"));
        self::assertSame(1, \substr_count($file, 'First in the second'));
        self::assertSame(1, \substr_count($file, 'Second in the second'));

        foreach (['Outside the filter', 'Late in the second', 'A second later', 'Stamped before, saved after', AuditType::EXPORTED] as $left) {
            self::assertStringNotContainsString($left, $file);
        }

        self::assertSame(0, self::service(EntityManagerInterface::class)->getConnection()->fetchOne('SELECT COUNT(*) FROM audit_export_pages'), 'what it kept goes once its file is made');
    }

    #[Test]
    public function anExportWhoseKeptEntriesAreNotAllThereMakesNoFile(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $export = $this->preparing($organisation, $owner, 2, new DateTimeImmutable('-1 hour'));
        self::service(EntityManagerInterface::class)->getConnection()->executeStatement('DELETE FROM audit_export_pages');

        self::service(AuditExports::class)->prepare($export);

        self::assertSame([AuditExportStatus::Failed, 3], $this->triesOf($export));
        self::assertNull($export->getFileKey());
    }

    #[Test]
    public function anExportOneOfWhoseEntriesWasDeletedAfterItWasCountedMakesNoFile(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->entry($organisation, 'event.updated', $owner, '-2 hours', target: 'Deleted after the count');
        $export = $this->preparing($organisation, $owner, 2, new DateTimeImmutable('-1 hour'));
        self::assertSame(1, self::service(EntityManagerInterface::class)->getConnection()->executeStatement("DELETE FROM audit_entries WHERE action = 'event.updated'"));

        self::service(AuditExports::class)->prepare($export);

        self::assertSame([AuditExportStatus::Failed, 3], $this->triesOf($export));
        self::assertNull($export->getFileKey());
    }

    #[Test]
    public function aPreparedExportsMemoryToPrepareAndToDownloadDoesNotGrowWithItsRows(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->bulk($organisation, $owner, 1_000, 'a long note ' . Str\repeat('x', 2_000));
        [$small, $smallDownloaded] = $this->preparedPeak($organisation, $owner);
        $this->bulk($organisation, $owner, 14_000, 'a long note ' . Str\repeat('x', 2_000));
        [$large, $largeDownloaded] = $this->preparedPeak($organisation, $owner);

        self::assertLessThan(4 * 1024 * 1024, $large - $small, 'a file some 30 MB larger, and no more than 4 MB more memory at the peak');
        self::assertGreaterThan(25 * 1024 * 1024, $largeDownloaded['bytes'] - $smallDownloaded['bytes']);
        self::assertLessThan(4 * 1024 * 1024, $largeDownloaded['peak'] - $smallDownloaded['peak'], 'and no more than 4 MB more to download it');
    }

    #[Test]
    public function moreThanAMillionIsRefusedBeforeAnythingStarts(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->bulk($organisation, $owner, 1_000_001);
        $this->signIn($owner);

        $body = $this->send('POST', $this->path($organisation, 'exports'), ['format' => 'csv']);

        self::assertResponseStatusCodeSame(422);
        self::assertSame(ErrorCode::AuditExportTooMany->type(), $body['type']);
        self::assertSame('More than 1,000,000 entries match. Narrow the filters, then export again.', $body['detail'] ?? null);
        self::assertSame(0, self::service(EntityManagerInterface::class)->getConnection()->fetchOne('SELECT COUNT(*) FROM audit_entries WHERE action = :action', ['action' => AuditType::EXPORTED]), 'nothing started, nothing recorded');
        self::assertSame(0, self::service(EntityManagerInterface::class)->getConnection()->fetchOne('SELECT COUNT(*) FROM audit_exports'));
    }

    #[Test]
    public function aStoppedTryIsTriedAgainFiveMinutesAfterItWasLastWorkingAndNotBefore(): void
    {
        $asked = new DateTimeImmutable('2026-11-20T10:00:00Z');
        self::mockTime($asked);
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $export = $this->preparing($organisation, $owner, 1, $asked);

        self::mockTime($asked->modify('+4 minutes 59 seconds'));
        self::assertSame(0, self::service(AuditExports::class)->prepareDue());
        self::assertSame([AuditExportStatus::Preparing, 1], $this->triesOf($export));

        self::mockTime($asked->modify('+5 minutes'));
        self::assertSame(1, self::service(AuditExports::class)->prepareDue());
        self::assertSame([AuditExportStatus::Ready, 2], $this->triesOf($export));
        self::assertCount(1, $this->readyMails());
    }

    #[Test]
    public function aTryStillWritingPastFiveMinutesIsNeitherStartedAgainNorFailedAndItsAskerIsEmailedOnce(): void
    {
        $asked = new DateTimeImmutable();
        self::mockTime($asked);
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->bulk($organisation, $owner, 2_500);
        $export = $this->preparing($organisation, $owner, 0, null, askedAt: $asked);
        $cutIn = [];
        $clock = new SteppingClock($asked, 'PT2M', function (int $reading, DateTimeImmutable $now) use ($export, &$cutIn): void {
            if (4 !== $reading) {
                return;
            }

            self::mockTime($now->modify('+2 minutes'));
            $cutIn[] = self::service(AuditExports::class)->prepareDue();
            self::service(AuditExports::class)->prepare($export);
            $cutIn[] = $this->triesOf($export);
        });

        $this->exportsWith(clock: $clock)->prepare($export);

        self::assertSame([0, [AuditExportStatus::Preparing, 1]], $cutIn, 'eight minutes after the try began, four after it last wrote a batch, another run leaves it alone');
        self::assertSame([AuditExportStatus::Ready, 1], $this->triesOf($export));
        self::assertStringEndsWith(Str\format('%s-1.csv', $export->getId()->toRfc4122()), (string) $export->getFileKey());
        self::assertCount(1, $this->readyMails());
    }

    #[Test]
    public function aTryStillUploadingItsFilePastFiveMinutesIsNeitherStartedAgainNorFailed(): void
    {
        $asked = new DateTimeImmutable();
        self::mockTime($asked);
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $export = $this->preparing($organisation, $owner, 0, null, askedAt: $asked);
        $cutIn = [];
        $clock = new SteppingClock($asked, 'PT4M', static function (int $reading, DateTimeImmutable $now) use (&$cutIn): void {
            if (4 !== $reading) {
                return;
            }

            self::mockTime($now);
            $cutIn[] = self::service(AuditExports::class)->prepareDue();
        });

        $this->exportsWith(clock: $clock)->prepare($export);

        self::assertSame([0], $cutIn, 'twelve minutes after the try began, eight after it wrote its last batch, four after its upload was last seen, another run leaves it alone');
        self::assertSame([AuditExportStatus::Ready, 1], $this->triesOf($export));
        self::assertCount(1, $this->readyMails());
    }

    #[Test]
    public function aTryThatAnotherFinishedFirstDiscardsItsOwnFileAndEmailsNothing(): void
    {
        $asked = new DateTimeImmutable();
        self::mockTime($asked);
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $export = $this->preparing($organisation, $owner, 0, null, askedAt: $asked);
        $clock = new SteppingClock($asked, 'PT1S', static function (int $reading, DateTimeImmutable $now) use ($export): void {
            if (2 === $reading) {
                self::service(AuditExportRepository::class)->claimReady($export, 1, 'audit-exports/the-other-try.csv', $now);
            }
        });

        $this->exportsWith(clock: $clock)->prepare($export);

        $private = Type\string()->coerce($_SERVER['STORAGE_BUCKET_PRIVATE']);
        self::assertSame([AuditExportStatus::Ready, 'audit-exports/the-other-try.csv'], [$export->getStatus(), $export->getFileKey()]);
        self::assertFalse(self::service(ObjectStore::class)->exists($private, Str\format('audit-exports/%s/%s-1.csv', $organisation->getId()->toRfc4122(), $export->getId()->toRfc4122())));
        self::assertSame([], $this->readyMails());
    }

    #[Test]
    public function aThirdTryThatFailsEndsTheExportFailedAndNoFourthIsMade(): void
    {
        $asked = new DateTimeImmutable('2026-11-20T10:00:00Z');
        self::mockTime($asked);
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $export = $this->preparing($organisation, $owner, 1, $asked);
        self::service(EntityManagerInterface::class)->getConnection()->executeStatement('DELETE FROM audit_export_pages');
        $logger = new RecordingLogger();

        self::mockTime($asked->modify('+5 minutes'));
        $this->exportsWith($logger)->prepareDue();
        self::assertSame([AuditExportStatus::Preparing, 2], $this->triesOf($export), 'a second try that fails leaves it for the third');

        self::mockTime($asked->modify('+10 minutes'));
        $this->exportsWith($logger)->prepareDue();
        self::assertSame([AuditExportStatus::Failed, 3], $this->triesOf($export));

        self::mockTime($asked->modify('+20 minutes'));
        self::assertSame(0, $this->exportsWith($logger)->prepareDue());
        self::assertSame([AuditExportStatus::Failed, 3], $this->triesOf($export));
        self::assertSame([], $this->readyMails());
        self::assertSame(
            [['error', 'An audit log export failed to prepare.', 2], ['error', 'An audit log export failed to prepare.', 3], ['error', 'An audit log export failed for good: its last try failed.', 3]],
            $this->logged($logger, $export),
        );
    }

    #[Test]
    public function aThirdTryThatStopsEndsTheExportFailedSoThePreparingCardGoesAndExportWorksAtOnce(): void
    {
        $asked = new DateTimeImmutable();
        self::mockTime($asked);
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $export = $this->preparing($organisation, $owner, 3, $asked);
        $logger = new RecordingLogger();
        $this->signIn($owner);
        self::assertSame('folake@ire.events', $this->list($organisation, [])['preparing']);

        self::mockTime($asked->modify('+4 minutes'));
        $this->exportsWith($logger)->prepareDue();
        self::assertSame([AuditExportStatus::Preparing, 3], $this->triesOf($export));

        self::mockTime($asked->modify('+5 minutes'));
        $this->exportsWith($logger)->prepareDue();
        self::assertSame([AuditExportStatus::Failed, 3], $this->triesOf($export));
        self::assertSame([['error', 'An audit log export failed for good: its last try stopped without finishing.', 3]], $this->logged($logger, $export));
        self::assertSame([], $this->readyMails());

        $this->signIn($owner);
        self::assertNull($this->list($organisation, [])['preparing']);
        $this->signIn($owner);
        $this->export($organisation, 'csv');
    }

    #[Test]
    public function aRetryHoldsOnlyTheEntriesMatchedWhenAskedWithItsDaysInTheZoneItsAskerHadThen(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->entry($organisation, 'event.updated', $owner, '2026-11-09T12:00:00Z', target: 'the 10th in Kiritimati, the 9th in UTC');
        $this->entry($organisation, 'event.updated', $owner, '2026-11-10T12:00:00Z', target: 'the 11th in Kiritimati, the 10th in UTC');
        $asked = new DateTimeImmutable('2026-11-10T09:00:00Z');
        self::mockTime($asked);
        $export = $this->preparing($organisation, $owner, 1, $asked, ['from' => '2026-11-10', 'to' => '2026-11-10'], 'Pacific/Kiritimati', $asked, 'jsonl');
        $this->entry($organisation, 'event.updated', $owner, '2026-11-09T12:00:00Z', target: 'recorded after it was asked');
        $user = self::service(EntityManagerInterface::class)->find(User::class, $owner->getId()) ?? self::fail('gone');
        $user->setTimezone('UTC');
        self::service(EntityManagerInterface::class)->flush();

        self::mockTime($asked->modify('+5 minutes'));
        self::service(AuditExports::class)->prepareDue();
        $this->signIn($owner);
        $this->client->request('POST', $this->path($organisation, 'exports/' . $export->getId()->toRfc4122() . '/download'));
        self::assertResponseStatusCodeSame(200);
        $rows = Vec\map(
            Vec\filter(Str\split(Str\trim($this->client->getInternalResponse()->getContent()), "\n"), static fn (string $line): bool => '' !== $line),
            static fn (string $line): string => Type\shape(['what' => Type\string()], true)->coerce(Json\decode($line))['what'],
        );

        self::assertCount(1, $rows);
        self::assertStringContainsString('the 10th in Kiritimati, the 9th in UTC', $rows[0]);
    }

    /** @return iterable<string, array{string}> */
    public static function nowUnableToRead(): iterable
    {
        yield 'an Admin made a Member' => ['member'];
        yield 'an organisation moved off Enterprise' => ['free'];
    }

    #[Test]
    #[DataProvider('nowUnableToRead')]
    public function aTryDueForSomeoneWhoCanNoLongerReadTheLogFailsWithNoFileAndNoEmail(string $change): void
    {
        $asked = new DateTimeImmutable();
        self::mockTime($asked);
        [, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $admin = $this->member('julien@ire.events', 'Julien Moreau');
        $this->join($organisation, $admin, SeededRole::Admin);
        $export = $this->preparing($organisation, $admin, 1, $asked);
        $logger = new RecordingLogger();

        if ('member' === $change) {
            self::service(EntityManagerInterface::class)->getConnection()->executeStatement(
                'UPDATE memberships SET role_id = (SELECT id FROM roles WHERE organisation_id = :organisation AND seeded_as = :member) WHERE organisation_id = :organisation AND user_id = :user',
                ['organisation' => $organisation->getId()->toRfc4122(), 'member' => SeededRole::Member->value, 'user' => $admin->getId()->toRfc4122()],
            );
            self::service(EntityManagerInterface::class)->clear();
            $export = self::service(EntityManagerInterface::class)->find(AuditExport::class, $export->getId()) ?? self::fail('gone');
        } else {
            $this->moveTo($organisation, Plan::Free);
        }

        self::mockTime($asked->modify('+5 minutes'));
        $this->exportsWith($logger)->prepareDue();

        self::assertSame([AuditExportStatus::Failed, 2], $this->triesOf($export));
        self::assertNull($export->getFileKey());
        self::assertSame([], $this->readyMails());
        self::assertSame([['error', 'An audit log export failed for good: its asker can no longer read the log.', 2]], $this->logged($logger, $export));
    }

    #[Test]
    public function anExportStuckPreparingBeforeRetriesShippedIsTriedAgainByTheFirstRunAsItsSecondTryInItsAskersZoneToday(): void
    {
        $now = new DateTimeImmutable('2026-11-20T10:00:00Z');
        self::mockTime($now);
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $admin = $this->member('julien@ire.events', 'Julien Moreau');
        $this->join($organisation, $admin, SeededRole::Admin);
        $stuck = $this->preparing($organisation, $owner, 0, null, askedAt: $now->modify('-3 days'));
        $zoneless = $this->preparing($organisation, $admin, 0, null, askedAt: $now->modify('-3 days'));
        $connection = self::service(EntityManagerInterface::class)->getConnection();
        $connection->executeStatement('UPDATE users SET timezone = CASE WHEN id = :owner THEN :zone ELSE NULL END WHERE id IN (:owner, :admin)', ['owner' => $owner->getId()->toRfc4122(), 'admin' => $admin->getId()->toRfc4122(), 'zone' => 'Pacific/Kiritimati']);
        $connection->executeStatement('UPDATE audit_exports SET updated_at = :then', ['then' => $now->modify('-3 days')], ['then' => Types::DATETIME_IMMUTABLE]);
        $connection->executeStatement('DROP INDEX idx_audit_export_preparing');
        $connection->executeStatement('ALTER TABLE audit_exports DROP attempts, DROP worked_at, DROP zone');

        $factory = self::serviceById('doctrine.migrations.dependency_factory', DependencyFactory::class);
        $migration = $factory->getMigrationRepository()->getMigration(new Version('DoctrineMigrations\Version20261120150000'))->getMigration();
        $migration->up(new Schema());

        foreach ($migration->getSql() as $query) {
            $connection->executeStatement($query->getStatement());
        }

        self::service(EntityManagerInterface::class)->clear();
        $stuck = self::service(EntityManagerInterface::class)->find(AuditExport::class, $stuck->getId()) ?? self::fail('gone');
        $zoneless = self::service(EntityManagerInterface::class)->find(AuditExport::class, $zoneless->getId()) ?? self::fail('gone');
        self::assertSame(['Pacific/Kiritimati', 'UTC'], [$stuck->getZone(), $zoneless->getZone()]);
        self::assertSame([1, $now->modify('-3 days')->getTimestamp()], [$stuck->getAttempts(), $stuck->getWorkedAt()?->getTimestamp()], 'its stuck try counted as its first, last working when the row last changed');

        self::assertSame(2, self::service(AuditExports::class)->prepareDue());

        self::assertSame([AuditExportStatus::Ready, 2], $this->triesOf($stuck));
        self::assertSame([AuditExportStatus::Ready, 2], $this->triesOf($zoneless));
        self::assertCount(2, $this->readyMails());
    }

    #[Test]
    public function openingTheLogIsOneEntryAndFilteringOrLoadingMoreMakeNone(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->bulk($organisation, $owner, 60);
        $this->signIn($owner);

        $this->send('POST', $this->path($organisation, 'views'));
        self::assertResponseStatusCodeSame(204);
        $first = $this->list($organisation, []);
        self::assertCount(50, Type\vec(Type\mixed())->coerce($first['entries']));
        $next = Type\string()->coerce($first['next']);
        $second = $this->list($organisation, ['before' => $next]);
        self::assertNull($second['next']);
        $this->list($organisation, ['type' => 'events']);

        self::assertCount(1, Vec\filter($this->entries($organisation), static fn (AuditEntry $entry): bool => AuditType::VIEWED === $entry->getAction()));
        self::assertSame('audit_log', Type\dict(Type\string(), Type\mixed())->coerce(Type\vec(Type\mixed())->coerce($first['entries'])[0])['type']);
    }

    #[Test]
    public function nobodyCanChangeOrDeleteAnEntry(): void
    {
        [$owner, $organisation] = $this->enterprise('folake@ire.events', 'Ìrè Events');
        $this->signIn($owner);
        $entry = Iter\first($this->entries($organisation)) ?? self::fail('no entry');

        foreach (['PUT', 'PATCH', 'DELETE'] as $method) {
            $this->send($method, $this->path($organisation, $entry->getId()->toRfc4122()));
            self::assertContains($this->client->getResponse()->getStatusCode(), [404, 405], $method);
        }
    }

    /** @return array<string, mixed> */
    private function list(Organisation $organisation, array $query): array
    {
        $body = $this->send('GET', $this->path($organisation) . ([] === $query ? '' : '?' . \http_build_query($query)));
        self::assertResponseStatusCodeSame(200, Json\encode($body));

        return $body;
    }

    private function export(Organisation $organisation, string $format): string
    {
        $this->client->request('POST', $this->path($organisation, 'exports'), server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['format' => $format]));
        self::assertResponseStatusCodeSame(200);

        return (string) $this->client->getResponse()->getContent();
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return list<string>
     */
    private function actions(array $body): array
    {
        return Vec\map(Type\vec(Type\shape(['action' => Type\string()], true))->coerce($body['entries']), static fn (array $entry): string => $entry['action']);
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $changes */
    private function entry(Organisation $organisation, string $action, User $by, string $ago, ?Uuid $eventId = null, ?string $eventName = null, ?string $target = null, array $changes = []): void
    {
        $entityManager = self::service(EntityManagerInterface::class);
        $entityManager->persist(new AuditEntry(Actor::User, $by->getId(), $by->getName(), null === $eventId ? 'Organisation' : 'Event', $eventId ?? $organisation->getId(), $action, $changes, null, null, new DateTimeImmutable($ago), $organisation->getId(), $eventId, $eventName, $target ?? $eventName ?? $organisation->getName()));
        $entityManager->flush();
    }

    private function bulk(Organisation $organisation, User $by, int $count, ?string $note = null): void
    {
        self::service(EntityManagerInterface::class)->getConnection()->executeStatement(<<<'SQL'
            INSERT INTO audit_entries (id, occurred_at, actor_type, actor_id, actor_label, subject_type, subject_id, action, changes, organisation_id, target)
            SELECT gen_random_uuid(), NOW() - (n || ' seconds')::interval - INTERVAL '1 hour', 'user', :actor, :label, 'Organisation', :organisation, 'event.updated',
                   CASE WHEN CAST(:note AS text) IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('arrivalNote', jsonb_build_array(NULL, CAST(:note AS text))) END, :organisation, 'Bulk'
            FROM   generate_series(1, :count) AS n
            SQL, ['actor' => $by->getId()->toRfc4122(), 'label' => $by->getName(), 'organisation' => $organisation->getId()->toRfc4122(), 'count' => $count, 'note' => $note]);
    }

    /** @return array{int, array{peak: int, bytes: int}} the memory to prepare the file, then to download it whole */
    private function preparedPeak(Organisation $organisation, User $by): array
    {
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $organisation->getId()) ?? self::fail('gone');
        $by = $entityManager->find(User::class, $by->getId()) ?? self::fail('gone');
        $export = $this->preparing($organisation, $by, 0, null);

        \gc_collect_cycles();
        $before = \memory_get_usage();
        \memory_reset_peak_usage();
        self::service(AuditExports::class)->prepare($export);
        $peak = \memory_get_peak_usage() - $before;

        self::assertSame(AuditExportStatus::Ready, $export->getStatus());

        \gc_collect_cycles();
        $before = \memory_get_usage();
        \memory_reset_peak_usage();
        $files = self::service(PreparedFiles::class);
        $bytes = 0;

        $file = $files->fetched(self::service(AuditExports::class)->download($organisation, $export->getId()->toRfc4122(), $by), 'audit.export_expired');

        while (!\feof($file)) {
            $bytes += Str\Byte\length((string) \fread($file, 16 * 1024));
        }

        return [$peak, ['peak' => \memory_get_peak_usage() - $before, 'bytes' => $bytes]];
    }

    /** @param array<string, string> $filters */
    private function preparing(Organisation $organisation, User $by, int $attempts, ?DateTimeImmutable $workedAt, array $filters = [], string $zone = 'Africa/Lagos', ?DateTimeImmutable $askedAt = null, string $format = 'csv'): AuditExport
    {
        $entityManager = self::service(EntityManagerInterface::class);
        $id = Uuid::v7();
        $asked = $askedAt ?? $workedAt ?? new DateTimeImmutable();
        $filter = self::service(AuditFilters::class)->asked($organisation->getId(), $filters, new DateTimeZone($zone), $asked);
        $export = new AuditExport(
            $entityManager->find(Organisation::class, $organisation->getId()) ?? self::fail('gone'),
            $entityManager->find(User::class, $by->getId()) ?? self::fail('gone'),
            $asked,
            $format,
            $filters,
            self::service(AuditExportRepository::class)->keepMatching($id, $filter, 0, AuditExports::AT_MOST),
            'en',
            $zone,
            $id,
        );
        $entityManager->persist($export);
        $entityManager->flush();
        $entityManager->getConnection()->executeStatement(
            'UPDATE audit_exports SET attempts = :attempts, worked_at = :workedAt WHERE id = :id',
            ['attempts' => $attempts, 'workedAt' => $workedAt, 'id' => $export->getId()->toRfc4122()],
            ['workedAt' => Types::DATETIME_IMMUTABLE],
        );
        $entityManager->refresh($export);

        return $export;
    }

    /** @return array{AuditExportStatus, int} */
    private function triesOf(AuditExport $export): array
    {
        self::service(EntityManagerInterface::class)->refresh($export);

        return [$export->getStatus(), $export->getAttempts()];
    }

    /** @return list<Email> */
    private function readyMails(): array
    {
        return Vec\filter(
            Vec\filter_nulls(Vec\map(self::getMailerMessages(), static fn (object $message): ?Email => $message instanceof Email ? $message : null)),
            static fn (Email $mail): bool => Str\contains((string) $mail->getSubject(), 'audit log is ready'),
        );
    }

    /** @return list<array{mixed, string, mixed}> level, message and try number of each line logged about the export */
    private function logged(RecordingLogger $logger, AuditExport $export): array
    {
        $lines = [];

        foreach ($logger->records as $at => $record) {
            $context = $logger->contexts[$at] ?? [];

            if ($export->getId()->toRfc4122() === ($context['export'] ?? null)) {
                $lines[] = [$record['level'], $record['message'], $context['attempt'] ?? null];
            }
        }

        return $lines;
    }

    private function exportsWith(?LoggerInterface $logger = null, ?ClockInterface $clock = null): AuditExports
    {
        return new AuditExports(
            self::service(AuditEntryRepository::class),
            self::service(AuditExportRepository::class),
            self::service(AuditEntryView::class),
            self::service(AuditExportMailer::class),
            self::service(AuditFilters::class),
            self::service(MembershipDirectoryInterface::class),
            self::service(PlanFeaturesInterface::class),
            self::service(PreparedFiles::class),
            self::service(Auditor::class),
            self::service(EntityManagerInterface::class),
            self::service(AfterResponse::class),
            $logger ?? self::service(LoggerInterface::class),
            $clock ?? self::service(ClockInterface::class),
        );
    }

    private function listedCount(Organisation $organisation): int
    {
        return Iter\count(Vec\filter($this->entries($organisation), static fn (AuditEntry $entry): bool => AuditType::isListed($entry->getAction())));
    }

    /** @return list<AuditEntry> oldest first */
    private function entries(Organisation $organisation): array
    {
        $entityManager = self::service(EntityManagerInterface::class);
        $entityManager->clear();

        return Type\vec(Type\instance_of(AuditEntry::class))->coerce($entityManager->getRepository(AuditEntry::class)->findBy(['organisationId' => $organisation->getId()], ['occurredAt' => 'ASC', 'id' => 'ASC']));
    }

    private function audited(string $action, Organisation $organisation): AuditEntry
    {
        return Iter\last(Vec\filter($this->entries($organisation), static fn (AuditEntry $entry): bool => $action === $entry->getAction())) ?? self::fail('not recorded: ' . $action);
    }

    /** @return array{User, Organisation} */
    private function enterprise(string $address, string $name): array
    {
        [$owner, $organisation] = $this->organisation($address, $name);
        $this->moveTo($organisation, Plan::Enterprise);

        return [$owner, $organisation];
    }

    /** @return array{User, Organisation} */
    private function organisation(string $address, string $name): array
    {
        $owner = $this->member($address, 'Owner of ' . $name);
        $organisation = self::service(OrganisationFounder::class)->found($owner, $name, 'NG', 'Africa/Lagos');
        self::service(EntityManagerInterface::class)->flush();

        return [$owner, $organisation];
    }

    private function moveTo(Organisation $organisation, Plan $plan): void
    {
        $organisation = self::service(EntityManagerInterface::class)->find(Organisation::class, $organisation->getId()) ?? self::fail('gone');
        self::service(PlanChanger::class)->change($organisation, $plan, 'Ada at Soirely', 'A test needs it.');
        self::service(EntityManagerInterface::class)->flush();
    }

    private function member(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function join(Organisation $organisation, User $user, SeededRole $as): void
    {
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $organisation->getId()) ?? self::fail('gone');
        $user = $entityManager->find(User::class, $user->getId()) ?? self::fail('gone');
        $role = Type\instance_of(Role::class)->coerce($entityManager->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => $as]));
        self::service(MembershipMachine::class)->join($organisation, $user, $role, MembershipStatus::Active, MembershipChannel::Invitation, $user);
        $entityManager->flush();
    }

    private function path(Organisation $organisation, string $tail = ''): string
    {
        return Str\format('/api/orgs/%s/audit-log', $organisation->getId()->toRfc4122()) . ('' === $tail ? '' : '/' . $tail);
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
