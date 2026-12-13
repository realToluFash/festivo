<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Enquiry\EnquiryEventMaker;
use App\Domain\Enquiry\EnquiryRelinker;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Repository\MembershipRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;

/** sc-31232: an Open enquiry becomes a Draft event, turns Won and links to it, and goes back to Open when that event is deleted; sc-161250: restoring that event links it again, unless a person moved it on. */
final class EnquiryToEventTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string START = '2027-01-10T09:00:00Z';

    private const string AGENT = 'Adaeze from support';

    private const array EVENT = [
        'name' => 'Bisi Adeyemi · Wedding',
        'type' => 'wedding',
        'startsAt' => '2027-06-14T14:00',
        'endsAt' => '2027-06-14T23:00',
        'venue' => ['name' => 'Victoria Island, Lagos'],
        'hosts' => ['Bisi Adeyemi'],
    ];

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::START));
        $this->owner = $this->registered('folake@ire.events', 'Folake Ade');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::service(EntityManagerInterface::class)->flush();
        $this->moveTo(Plan::Enterprise);
        $this->signIn($this->owner);
    }

    #[Test]
    public function anOwnerMakesADraftAndTheEnquiryTurnsWonLinkedToIt(): void
    {
        $enquiry = $this->enquiry();
        self::assertTrue(Type\shape(['createEvent' => Type\bool()], true)->coerce($enquiry['may'])['createEvent']);

        $made = $this->make($enquiry['id']);
        $event = Type\shape(['id' => Type\string(), 'name' => Type\string(), 'status' => Type\string(), 'hosts' => Type\vec(Type\string())], true)->coerce($made['event']);
        self::assertSame(['Bisi Adeyemi · Wedding', 'draft', ['Bisi Adeyemi']], [$event['name'], $event['status'], $event['hosts']]);

        $won = $this->show($enquiry['id']);
        self::assertSame('won', $won['status']);
        self::assertSame(['id' => $event['id'], 'name' => 'Bisi Adeyemi · Wedding'], $won['event']);
        self::assertSame(['createEvent' => false, 'delete' => false], ['createEvent' => Type\shape(['createEvent' => Type\bool()], true)->coerce($won['may'])['createEvent'], 'delete' => Type\shape(['delete' => Type\bool()], true)->coerce($won['may'])['delete']]);

        $stored = Json\encode(self::service(EntityManagerInterface::class)->getConnection()->fetchAllAssociative('SELECT * FROM events'));
        foreach (['8031234567', 'bisi@example.com'] as $contact) {
            self::assertFalse(Str\contains($stored, $contact), 'the event holds ' . $contact);
        }

        self::assertSame(['enquiry' => [null, $enquiry['id']]], $this->audited(EnquiryEventMaker::MADE_FROM_ENQUIRY, 'Event', $event['id'])->getChanges());
        self::assertSame(['status' => ['open', 'won'], 'event' => [null, $event['id']]], $this->audited(EnquiryEventMaker::WON, 'Enquiry', $enquiry['id'])->getChanges());
    }

    #[Test]
    public function aMemberIsRefusedAndNothingIsMade(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry(['assignedTo' => $this->membershipOf($member)->getId()->toRfc4122()]);

        $this->signIn($member);
        self::assertFalse(Type\shape(['createEvent' => Type\bool()], true)->coerce($this->show($enquiry['id'])['may'])['createEvent']);
        $refused = $this->send('POST', $this->path() . '/' . $enquiry['id'] . '/event', self::EVENT);
        self::assertResponseStatusCodeSame(403);
        self::assertSame(ErrorCode::Forbidden->type(), $refused['type']);
        $this->send('GET', $this->path() . '/leads');
        self::assertResponseStatusCodeSame(403);

        self::assertSame(0, $this->counted('SELECT COUNT(*) FROM events'));
        self::assertSame('open', $this->show($enquiry['id'])['status']);
    }

    #[Test]
    public function aWonOrALostEnquiryIsRefusedAsNotOpenAndNothingMoreIsMade(): void
    {
        $won = $this->enquiry();
        $this->make($won['id']);
        $again = $this->send('POST', $this->path() . '/' . $won['id'] . '/event', self::EVENT);
        self::assertResponseStatusCodeSame(409);
        self::assertSame(ErrorCode::EnquiryNotOpen->type(), $again['type']);

        $lost = $this->enquiry(['clientName' => 'Chidi Okafor', 'email' => 'chidi@example.com']);
        $this->send('POST', $this->path() . '/' . $lost['id'] . '/close', ['reason' => 'budget']);
        self::assertResponseIsSuccessful();
        $stale = $this->send('POST', $this->path() . '/' . $lost['id'] . '/event', self::EVENT);
        self::assertResponseStatusCodeSame(409);
        self::assertSame(ErrorCode::EnquiryNotOpen->type(), $stale['type']);

        self::assertSame(1, $this->counted('SELECT COUNT(*) FROM events'));
    }

    #[Test]
    public function reopenCloseAsLostAndDeleteOnAWonEnquiryAreRefusedAsHavingAnEvent(): void
    {
        $enquiry = $this->enquiry();
        $this->make($enquiry['id']);

        foreach ([['POST', '/close', ['reason' => 'budget']], ['POST', '/reopen', null], ['DELETE', '', null]] as [$method, $tail, $body]) {
            $refused = $this->send($method, $this->path() . '/' . $enquiry['id'] . $tail, $body);
            self::assertResponseStatusCodeSame(409, $method . ' ' . $tail);
            self::assertSame(ErrorCode::EnquiryHasEvent->type(), $refused['type'], $method . ' ' . $tail);
        }

        self::assertSame('won', $this->show($enquiry['id'])['status']);
    }

    #[Test]
    public function theAssignedMemberIsProposedAndGivenLeadAndAnotherMemberMayBeChosenInstead(): void
    {
        $kemi = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $this->joined('tunde@ire.events', 'Tunde Afolabi', SeededRole::Admin);
        $sade = $this->joined('sade@ire.events', 'Sade Bello', SeededRole::Member);
        $kemiId = $this->membershipOf($kemi)->getId()->toRfc4122();
        $sadeId = $this->membershipOf($sade)->getId()->toRfc4122();

        $leads = Type\shape(['leads' => Type\vec(Type\shape(['name' => Type\string()], true))])->coerce($this->send('GET', $this->path() . '/leads'))['leads'];
        self::assertSame(['Kemi Bello', 'Sade Bello'], Vec\sort(Vec\map($leads, static fn (array $lead): string => $lead['name'])));

        $enquiry = $this->enquiry(['assignedTo' => $kemiId]);
        self::assertSame($kemiId, Type\shape(['membershipId' => Type\string()], true)->coerce($enquiry['proposedLead'])['membershipId']);
        $made = $this->make($enquiry['id'], ['lead' => $kemiId]);
        self::assertSame([['Kemi Bello', 'lead']], $this->rolesOn($made));

        $changed = $this->make($this->enquiry(['clientName' => 'Chidi Okafor', 'email' => 'chidi@example.com', 'assignedTo' => $kemiId])['id'], ['lead' => $sadeId]);
        self::assertSame([['Sade Bello', 'lead']], $this->rolesOn($changed));

        $removed = $this->make($this->enquiry(['clientName' => 'Femi Ogunleye', 'email' => 'femi@example.com', 'assignedTo' => $kemiId])['id'], ['lead' => null]);
        self::assertSame([], $this->rolesOn($removed));
    }

    #[Test]
    public function noLeadIsProposedForAnAdminOrAMemberWhoHasLeftAndNeitherMayBeGivenIt(): void
    {
        $admin = $this->joined('tunde@ire.events', 'Tunde Afolabi', SeededRole::Admin);
        $left = $this->joined('sade@ire.events', 'Sade Bello', SeededRole::Member);
        $adminId = $this->membershipOf($admin)->getId()->toRfc4122();
        $leftId = $this->membershipOf($left)->getId()->toRfc4122();

        $forAdmin = $this->enquiry(['assignedTo' => $adminId]);
        self::assertNull($forAdmin['proposedLead']);

        $forLeft = $this->enquiry(['clientName' => 'Femi Ogunleye', 'email' => 'femi@example.com', 'assignedTo' => $leftId]);
        $entityManager = self::service(EntityManagerInterface::class);
        $membership = $entityManager->find(Membership::class, $this->membershipOf($left)->getId()) ?? self::fail('gone');
        $membership->setStatus(MembershipStatus::LeftOrRemoved, new DateTimeImmutable(self::START));
        $entityManager->flush();
        self::assertNull($this->show($forLeft['id'])['proposedLead']);

        foreach ([$adminId, $leftId] as $lead) {
            $this->send('POST', $this->path() . '/' . $forAdmin['id'] . '/event', [...self::EVENT, 'lead' => $lead]);
            self::assertResponseStatusCodeSame(422);
        }

        self::assertSame(0, $this->counted('SELECT COUNT(*) FROM events'));
        self::assertSame('open', $this->show($forAdmin['id'])['status']);
    }

    #[Test]
    public function aPassedDateIsSavedAsADraftLikeOneTypedByHand(): void
    {
        $made = $this->make($this->enquiry()['id'], ['startsAt' => '2026-12-01T14:00', 'endsAt' => '2026-12-01T23:00']);

        self::assertSame('draft', Type\shape(['status' => Type\string()], true)->coerce($made['event'])['status']);
    }

    #[Test]
    public function theOverviewNamesTheEnquiryOnlyToThoseWhoSeeItAndNotOffEnterprise(): void
    {
        $kemi = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $sade = $this->joined('sade@ire.events', 'Sade Bello', SeededRole::Member);
        $enquiry = $this->enquiry(['assignedTo' => $this->membershipOf($kemi)->getId()->toRfc4122()]);
        $eventId = $this->eventIdOf($this->make($enquiry['id'], ['lead' => $this->membershipOf($kemi)->getId()->toRfc4122()]));
        $this->send('POST', '/api/events/' . $eventId . '/people', ['membershipId' => $this->membershipOf($sade)->getId()->toRfc4122(), 'role' => 'can_view']);
        self::assertResponseStatusCodeSame(201);

        self::assertSame(['id' => $enquiry['id'], 'clientName' => 'Bisi Adeyemi'], $this->overview($eventId)['fromEnquiry']);
        $this->signIn($kemi);
        self::assertSame($enquiry['id'], Type\shape(['id' => Type\string()], true)->coerce($this->overview($eventId)['fromEnquiry'])['id']);
        $this->signIn($sade);
        self::assertNull($this->overview($eventId)['fromEnquiry']);

        $this->signIn($this->owner);
        $this->moveTo(Plan::Free);
        $kept = $this->overview($eventId);
        self::assertNull($kept['fromEnquiry']);
        self::assertSame('Bisi Adeyemi · Wedding', Type\shape(['name' => Type\string()], true)->coerce($kept['event'])['name']);
    }

    #[Test]
    public function anEventMadeFromEventsHasNoEnquiry(): void
    {
        $made = $this->send('POST', Str\format('/api/orgs/%s/events', $this->organisation->getId()->toRfc4122()), self::EVENT);
        self::assertResponseStatusCodeSame(201);

        self::assertNull($this->overview($this->eventIdOf($made))['fromEnquiry']);
    }

    #[Test]
    public function deletingTheEventSendsTheEnquiryBackToOpenAndSaysSo(): void
    {
        $enquiry = $this->enquiry();
        $eventId = $this->eventIdOf($this->make($enquiry['id']));
        self::assertFalse($this->show($enquiry['id'])['eventDeleted']);

        $this->send('DELETE', '/api/events/' . $eventId);
        self::assertResponseIsSuccessful();

        $open = $this->show($enquiry['id']);
        self::assertSame(['open', null, true], [$open['status'], $open['event'], $open['eventDeleted']]);
        self::assertTrue(Type\shape(['createEvent' => Type\bool(), 'delete' => Type\bool()], true)->coerce($open['may'])['delete']);
        self::assertSame(['status' => ['won', 'open'], 'event' => [$eventId, null]], $this->audited(EnquiryEventMaker::EVENT_DELETED, 'Enquiry', $enquiry['id'])->getChanges());

        $this->make($enquiry['id']);
        self::assertFalse($this->show($enquiry['id'])['eventDeleted']);
    }

    #[Test]
    public function aWonEnquiryIsKeptFromErasureWhileItsEventExistsAndErasedTwelveMonthsAfterItsDeletion(): void
    {
        $enquiry = $this->enquiry();
        $eventId = $this->eventIdOf($this->make($enquiry['id']));

        $this->at('2028-06-10T09:00:00Z');
        self::assertSame(0, $this->runTheJob());
        self::assertSame('won', $this->show($enquiry['id'])['status']);

        $this->send('DELETE', '/api/events/' . $eventId);
        self::assertResponseIsSuccessful();

        $this->at('2029-05-10T09:00:00Z');
        self::assertNull($this->show($enquiry['id'])['erasesOn'], 'warned more than 30 days ahead');
        $this->at('2029-05-12T09:00:00Z');
        self::assertSame('2029-06-11', $this->show($enquiry['id'])['erasesOn'], 'the first run of the job at or after 12 months');

        $this->at('2029-06-09T09:00:00Z');
        self::assertSame(0, $this->runTheJob());
        $this->at('2029-06-11T03:54:00Z');
        self::assertSame(1, $this->runTheJob());
        self::assertNull($this->show($enquiry['id'])['clientName']);
    }

    #[Test]
    public function restoringTheEventLinksItsOpenEnquiryAgainAsWonByTheRestore(): void
    {
        $kemi = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry(['assignedTo' => $this->membershipOf($kemi)->getId()->toRfc4122()]);
        $eventId = $this->eventIdOf($this->make($enquiry['id'], ['lead' => $this->membershipOf($kemi)->getId()->toRfc4122()]));
        $this->send('POST', $this->path() . '/' . $enquiry['id'] . '/notes', ['text' => 'Wants Ikoyi.']);
        $this->send('DELETE', '/api/events/' . $eventId);
        self::assertResponseIsSuccessful();
        $before = $this->show($enquiry['id']);

        self::assertSame([0, 'Restored Bisi Adeyemi · Wedding. Its enquiry is Won again.'], $this->restore($eventId));

        $won = $this->show($enquiry['id']);
        self::assertSame(['won', ['id' => $eventId, 'name' => 'Bisi Adeyemi · Wedding'], false], [$won['status'], $won['event'], $won['eventDeleted']]);
        self::assertSame(['createEvent' => false, 'delete' => false], Dict\select_keys(Type\dict(Type\string(), Type\mixed())->coerce($won['may']), ['createEvent', 'delete']));
        self::assertSame([$before['assignedTo'], $before['clientName'], $before['email']], [$won['assignedTo'], $won['clientName'], $won['email']]);
        self::assertSame(1, $this->counted('SELECT COUNT(*) FROM enquiry_notes'));
        foreach ([['POST', '/close', ['reason' => 'budget']], ['POST', '/reopen', null]] as [$method, $tail, $body]) {
            $refused = $this->send($method, $this->path() . '/' . $enquiry['id'] . $tail, $body);
            self::assertResponseStatusCodeSame(409, $tail);
            self::assertSame(ErrorCode::EnquiryHasEvent->type(), $refused['type'], $tail);
        }

        self::assertSame(['id' => $enquiry['id'], 'clientName' => 'Bisi Adeyemi'], $this->overview($eventId)['fromEnquiry']);
        $this->signIn($kemi);
        self::assertSame($enquiry['id'], Type\shape(['id' => Type\string()], true)->coerce($this->overview($eventId)['fromEnquiry'])['id']);
        $this->signIn($this->owner);
        $this->moveTo(Plan::Free);
        self::assertNull($this->overview($eventId)['fromEnquiry']);

        $audited = $this->audited(EnquiryRelinker::EVENT_RESTORED, 'Enquiry', $enquiry['id']);
        self::assertSame([Actor::Agent, self::AGENT], [$audited->getActorType(), $audited->getActorLabel()]);
        self::assertSame(['status' => ['open', 'won'], 'event' => [null, $eventId]], $audited->getChanges());
    }

    #[Test]
    public function theReLinkedEnquiryIsNotErasedTwelveMonthsAfterTheDeletionWhileItsEventExists(): void
    {
        $enquiry = $this->enquiry();
        $eventId = $this->eventIdOf($this->make($enquiry['id']));
        $this->send('DELETE', '/api/events/' . $eventId);
        $this->at('2027-01-20T09:00:00Z');
        self::assertSame(0, $this->restore($eventId)[0]);

        $this->at('2028-01-11T03:54:00Z');
        self::assertNull($this->show($enquiry['id'])['erasesOn']);
        self::assertSame(0, $this->runTheJob());
        $kept = $this->show($enquiry['id']);
        self::assertSame(['won', 'Bisi Adeyemi'], [$kept['status'], $kept['clientName']]);
    }

    #[Test]
    public function anEnquiryMovedOnSinceTheDeletionIsLeftAsItIsAndTheEventRestoredWithoutTheLine(): void
    {
        $cases = [
            ['Its enquiry was not linked again: it is Lost.', fn (string $id): array => $this->send('POST', $this->path() . '/' . $id . '/close', ['reason' => 'budget'])],
            ['Its enquiry was not linked again: it became another event.', fn (string $id): array => $this->make($id, ['name' => 'Bisi Adeyemi · Second'])],
            ['Its enquiry was not linked again: it was deleted.', fn (string $id): array => $this->send('DELETE', $this->path() . '/' . $id)],
        ];

        foreach ($cases as [$line, $moveOn]) {
            $enquiry = $this->enquiry();
            $eventId = $this->eventIdOf($this->make($enquiry['id']));
            $this->send('DELETE', '/api/events/' . $eventId);
            $moveOn($enquiry['id']);
            self::assertResponseIsSuccessful($line);
            $before = self::service(EntityManagerInterface::class)->getConnection()->fetchAssociative('SELECT * FROM enquiries WHERE id = ?', [$enquiry['id']]);

            self::assertSame([0, 'Restored Bisi Adeyemi · Wedding. ' . $line], $this->restore($eventId), $line);

            self::assertSame($before, self::service(EntityManagerInterface::class)->getConnection()->fetchAssociative('SELECT * FROM enquiries WHERE id = ?', [$enquiry['id']]), $line);
            self::assertNull($this->overview($eventId)['fromEnquiry'], $line);
            self::assertSame(0, $this->counted(Str\format("SELECT COUNT(*) FROM audit_entries WHERE action = '%s'", EnquiryRelinker::EVENT_RESTORED)), $line);
        }
    }

    #[Test]
    public function anOpenEnquiryIsLinkedAgainByTheFirstRestoreWhateverEventsItMadeAndLostSince(): void
    {
        foreach (['A' => 'Bisi Adeyemi · Wedding', 'B' => 'Bisi Adeyemi · Second'] as $first => $name) {
            $enquiry = $this->enquiry();
            $a = $this->eventIdOf($this->make($enquiry['id']));
            $this->send('DELETE', '/api/events/' . $a);
            $b = $this->eventIdOf($this->make($enquiry['id'], ['name' => 'Bisi Adeyemi · Second']));
            $this->send('DELETE', '/api/events/' . $b);
            self::assertResponseIsSuccessful();
            [$restored, $other, $otherName] = 'A' === $first ? [$a, $b, 'Bisi Adeyemi · Second'] : [$b, $a, 'Bisi Adeyemi · Wedding'];

            self::assertSame([0, Str\format('Restored %s. Its enquiry is Won again.', $name)], $this->restore($restored), $first);

            $won = $this->show($enquiry['id']);
            self::assertSame(['won', ['id' => $restored, 'name' => $name], false], [$won['status'], $won['event'], $won['eventDeleted']], $first);
            self::assertSame(['id' => $enquiry['id'], 'clientName' => 'Bisi Adeyemi'], $this->overview($restored)['fromEnquiry'], $first);
            $audited = $this->audited(EnquiryRelinker::EVENT_RESTORED, 'Enquiry', $enquiry['id']);
            self::assertSame([Actor::Agent, self::AGENT], [$audited->getActorType(), $audited->getActorLabel()], $first);
            self::assertSame(['status' => ['open', 'won'], 'event' => [null, $restored]], $audited->getChanges(), $first);
            $before = self::service(EntityManagerInterface::class)->getConnection()->fetchAssociative('SELECT * FROM enquiries WHERE id = ?', [$enquiry['id']]);
            $audits = $this->counted(Str\format("SELECT COUNT(*) FROM audit_entries WHERE action = '%s'", EnquiryRelinker::EVENT_RESTORED));

            self::assertSame([0, Str\format('Restored %s. Its enquiry was not linked again: it became another event.', $otherName)], $this->restore($other), $first);

            self::assertSame($before, self::service(EntityManagerInterface::class)->getConnection()->fetchAssociative('SELECT * FROM enquiries WHERE id = ?', [$enquiry['id']]), $first);
            self::assertNull($this->overview($other)['fromEnquiry'], $first);
            self::assertSame($audits, $this->counted(Str\format("SELECT COUNT(*) FROM audit_entries WHERE action = '%s'", EnquiryRelinker::EVENT_RESTORED)), $first);
        }
    }

    #[Test]
    public function anEnquiryOpenAgainAfterTheOtherEventIsDeletedIsLinkedToTheOtherOnItsRestore(): void
    {
        $enquiry = $this->enquiry();
        $a = $this->eventIdOf($this->make($enquiry['id']));
        $this->send('DELETE', '/api/events/' . $a);
        $b = $this->eventIdOf($this->make($enquiry['id'], ['name' => 'Bisi Adeyemi · Second']));
        self::assertSame([0, 'Restored Bisi Adeyemi · Wedding. Its enquiry was not linked again: it became another event.'], $this->restore($a));
        $this->send('DELETE', '/api/events/' . $b);
        self::assertResponseIsSuccessful();

        self::assertSame([0, 'Restored Bisi Adeyemi · Second. Its enquiry is Won again.'], $this->restore($b));

        $won = $this->show($enquiry['id']);
        self::assertSame(['won', ['id' => $b, 'name' => 'Bisi Adeyemi · Second']], [$won['status'], $won['event']]);
        self::assertNull($this->overview($a)['fromEnquiry']);
        self::assertSame('Bisi Adeyemi · Wedding', Type\shape(['name' => Type\string()], true)->coerce($this->overview($a)['event'])['name']);
    }

    #[Test]
    public function anEnquiryLinkedAgainAfterAnotherEventWasMadeAndLostIsNotErasedWhileItsEventExists(): void
    {
        $enquiry = $this->enquiry();
        $a = $this->eventIdOf($this->make($enquiry['id']));
        $this->send('DELETE', '/api/events/' . $a);
        $b = $this->eventIdOf($this->make($enquiry['id'], ['name' => 'Bisi Adeyemi · Second']));
        $this->send('DELETE', '/api/events/' . $b);
        $this->at('2027-01-20T09:00:00Z');
        self::assertSame(0, $this->restore($a)[0]);

        $this->at('2028-01-11T03:54:00Z');
        self::assertNull($this->show($enquiry['id'])['erasesOn']);
        self::assertSame(0, $this->runTheJob());
        $kept = $this->show($enquiry['id']);
        self::assertSame(['won', 'Bisi Adeyemi'], [$kept['status'], $kept['clientName']]);
    }

    #[Test]
    public function anEnquiryClosedAsLostAndReopenedSinceTheDeletionIsLinkedAgain(): void
    {
        $enquiry = $this->enquiry();
        $eventId = $this->eventIdOf($this->make($enquiry['id']));
        $this->send('DELETE', '/api/events/' . $eventId);
        $this->send('POST', $this->path() . '/' . $enquiry['id'] . '/close', ['reason' => 'budget']);
        $this->send('POST', $this->path() . '/' . $enquiry['id'] . '/reopen');
        self::assertResponseIsSuccessful();

        self::assertSame([0, 'Restored Bisi Adeyemi · Wedding. Its enquiry is Won again.'], $this->restore($eventId));
        self::assertSame('won', $this->show($enquiry['id'])['status']);
    }

    #[Test]
    public function aRestoreRefusedLeavesTheEnquiryOpen(): void
    {
        $enquiry = $this->enquiry();
        $eventId = $this->eventIdOf($this->make($enquiry['id']));
        $this->send('DELETE', '/api/events/' . $eventId);
        $this->at('2027-03-10T09:00:00Z');

        self::assertSame(1, $this->restore($eventId)[0]);
        $open = $this->show($enquiry['id']);
        self::assertSame(['open', null, true], [$open['status'], $open['event'], $open['eventDeleted']]);
    }

    #[Test]
    public function restoringAnEventNotMadeFromAnEnquiryPrintsNoEnquiryLine(): void
    {
        $eventId = $this->eventIdOf($this->send('POST', Str\format('/api/orgs/%s/events', $this->organisation->getId()->toRfc4122()), self::EVENT));
        $this->send('DELETE', '/api/events/' . $eventId);
        self::assertResponseIsSuccessful();

        self::assertSame([0, 'Restored Bisi Adeyemi · Wedding.'], $this->restore($eventId));
    }

    /** @return array{0: int, 1: string} the exit code, and what it printed on one line */
    private function restore(string $eventId): array
    {
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find('app:restore-event'));
        $code = $tester->execute(['event' => $eventId, '--agent' => self::AGENT]);
        self::service(EntityManagerInterface::class)->clear();
        $this->signIn($this->owner);

        return [$code, Str\trim(Regex\replace(Str\replace($tester->getDisplay(), '[OK]', ''), '/\s+/', ' '))];
    }

    /** @param array<string, mixed> $fields
     * @return array<string, mixed> */
    private function enquiry(array $fields = []): array
    {
        $body = $this->send('POST', $this->path(), [
            'clientName' => 'Bisi Adeyemi',
            'phoneNumber' => '0803 123 4567',
            'phoneCountryCode' => 'NG',
            'email' => 'bisi@example.com',
            'eventType' => 'wedding',
            'date' => '2027-06-14',
            ...$fields,
        ]);
        self::assertResponseStatusCodeSame(201, Json\encode($body));

        return [...$body, 'id' => Type\string()->coerce($body['id'])];
    }

    /** @param array<string, mixed> $fields
     * @return array<string, mixed> */
    private function make(mixed $enquiryId, array $fields = []): array
    {
        $body = $this->send('POST', $this->path() . '/' . Type\string()->coerce($enquiryId) . '/event', [...self::EVENT, ...$fields]);
        self::assertResponseStatusCodeSame(201, Json\encode($body));

        return $body;
    }

    /** @param array<string, mixed> $made */
    private function eventIdOf(array $made): string
    {
        return Type\shape(['id' => Type\string()], true)->coerce($made['event'])['id'];
    }

    /** @param array<string, mixed> $made
     * @return list<array{0: string, 1: string}> */
    private function rolesOn(array $made): array
    {
        return Vec\map(
            Type\vec(Type\shape(['name' => Type\string(), 'role' => Type\string()]))->coerce(self::service(EntityManagerInterface::class)->getConnection()->fetchAllAssociative(
                'SELECT u.name, p.role FROM event_people p JOIN memberships m ON m.id = p.membership_id JOIN users u ON u.id = m.user_id WHERE p.event_id = ?',
                [$this->eventIdOf($made)],
            )),
            static fn (array $row): array => [$row['name'], $row['role']],
        );
    }

    /** @return array<string, mixed> */
    private function overview(string $eventId): array
    {
        $shown = $this->send('GET', '/api/events/' . $eventId);
        self::assertResponseIsSuccessful();

        return $shown;
    }

    /** @return array<string, mixed> */
    private function show(mixed $id): array
    {
        $shown = $this->send('GET', $this->path() . '/' . Type\string()->coerce($id));
        self::assertResponseIsSuccessful();

        return $shown;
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

    private function audited(string $action, string $subjectType, mixed $id): AuditEntry
    {
        return Type\instance_of(AuditEntry::class)->coerce(
            self::service(EntityManagerInterface::class)->getRepository(AuditEntry::class)->findOneBy(['action' => $action, 'subjectType' => $subjectType, 'subjectId' => Type\string()->coerce($id)]),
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

    private function membershipOf(User $user): Membership
    {
        return self::service(MembershipRepository::class)->findActive($user, $this->organisation->getId()) ?? self::fail('not a member');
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

    /** @param array<string, mixed>|null $body
     * @return array<string, mixed> */
    private function send(string $method, string $uri, ?array $body = null): array
    {
        $this->client->request($method, $uri, server: ['CONTENT_TYPE' => 'application/json'], content: null === $body ? null : Json\encode($body));
        $content = (string) $this->client->getResponse()->getContent();

        return '' === $content ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($content));
    }
}
