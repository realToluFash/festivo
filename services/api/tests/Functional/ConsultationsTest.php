<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Enquiry\Consultation\ConsultationNotice;
use App\Domain\Enquiry\Consultation\ConsultationReminder;
use App\Domain\Enquiry\EnquiryRetention;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Repository\MembershipRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Sabre\VObject\Component;
use Sabre\VObject\Component\VCalendar;
use Sabre\VObject\Component\VEvent;
use Sabre\VObject\Property;
use Sabre\VObject\Reader;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

final class ConsultationsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string REMINDER = 'enquiries.consultation_reminder';

    private const string NOTICE = 'enquiries.consultation_notice';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = $this->registered('folake@ire.events', 'Folake Adeyemi');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::service(EntityManagerInterface::class)->flush();
        $this->moveTo(Plan::Enterprise);
    }

    #[Test]
    public function anOwnerBooksOneLedByTheAssigneeWhoIsToldAndRemindedAnHourBefore(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry($this->owner, $member);

        $page = $this->book($this->owner, $enquiry, ['date' => '2030-11-14', 'time' => '14:30', 'timeZone' => 'Europe/London', 'how' => 'video_call', 'link' => ' https://meet.example.com/lucia ']);

        $consultation = $this->only($page);
        self::assertSame(['2030-11-14T14:30:00+00:00', '2030-11-14T15:30:00+00:00', 'Europe/London', 60], [$consultation['startsAt'], $consultation['endsAt'], $consultation['timeZone'], $consultation['minutes']]);
        self::assertSame(['video_call', null, 'https://meet.example.com/lucia', 'next'], [$consultation['how'], $consultation['where'], $consultation['link'], $consultation['status']]);
        self::assertSame('Kemi Bello', Type\shape(['name' => Type\string()], true)->coerce($consultation['ledBy'])['name']);
        self::assertSame(['change' => true], $consultation['may']);
        self::assertSame(['2030-11-14 13:30:00'], $this->due(self::REMINDER));
        self::assertSame(1, $this->rowsOf(self::NOTICE));
    }

    #[Test]
    public function aMemberLeadsWhatTheyBookAndCannotChooseOrChangeWhoLeads(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $admin = $this->joined('tunde@ire.events', 'Tunde Afolabi', SeededRole::Admin);
        $enquiry = $this->enquiry($this->owner, $member);

        $page = $this->book($member, $enquiry, [...$this->ahead(), 'ledBy' => $this->membershipOf($admin)->getId()->toRfc4122()]);
        $consultation = $this->only($page);
        self::assertTrue(Type\shape(['you' => Type\bool()], true)->coerce($consultation['ledBy'])['you']);
        self::assertSame(0, $this->rowsOf(self::NOTICE), 'nobody is told of what they booked for themselves');

        $this->send($member, 'PATCH', $this->path($enquiry) . '/consultations/' . $consultation['id'], [...$this->ahead(), 'ledBy' => $this->membershipOf($admin)->getId()->toRfc4122()]);
        self::assertResponseStatusCodeSame(403);

        $given = $this->send($admin, 'PATCH', $this->path($enquiry) . '/consultations/' . $consultation['id'], [...$this->ahead(), 'ledBy' => $this->membershipOf($this->owner)->getId()->toRfc4122()]);
        self::assertResponseIsSuccessful();
        self::assertSame('Folake Adeyemi', Type\shape(['name' => Type\string()], true)->coerce($this->only($given)['ledBy'])['name']);
        self::assertSame(1, $this->rowsOf(self::NOTICE), 'whoever it moves to is told');
    }

    #[Test]
    public function eachFieldIsRefusedOnItselfAndAPastStartOnlyWhenTheStartChanges(): void
    {
        $enquiry = $this->enquiry($this->owner, null);
        $yesterday = new DateTimeImmutable('-1 day', new DateTimeZone('UTC'))->format('Y-m-d');

        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations', [
            'date' => $yesterday, 'time' => '10:00', 'timeZone' => 'UTC', 'minutes' => 25, 'how' => 'video_call', 'link' => 'http://meet.example.com',
        ]);
        self::assertResponseStatusCodeSame(422);
        self::assertSame([
            ['minutes', 'Choose how long it lasts.'],
            ['link', 'Enter a link that starts with https://'],
            ['time', 'That time has passed.'],
            ['ledBy', 'Choose who leads it.'],
        ], $this->violations());

        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations', [...$this->ahead(), 'how' => 'in_person', 'where' => Str\repeat('a', 201), 'ledBy' => $this->membershipOf($this->owner)->getId()->toRfc4122()]);
        self::assertSame([['where', 'Shorten the location to 200 characters or fewer.']], $this->violations());

        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations', ['date' => '', 'time' => '', 'timeZone' => 'Mars/Olympus']);
        self::assertSame(['timeZone', 'date', 'time', 'ledBy'], Vec\map($this->violations(), static fn (array $one): string => $one[0]));
    }

    #[Test]
    public function onlyThePlaceOrLinkOfTheHowChosenIsKeptAndBlankIsNone(): void
    {
        $enquiry = $this->enquiry($this->owner, $this->owner);

        $page = $this->book($this->owner, $enquiry, [...$this->ahead(), 'how' => 'phone_call', 'where' => 'Marylebone', 'link' => 'https://meet.example.com']);
        self::assertSame(['phone_call', null, null], [$this->only($page)['how'], $this->only($page)['where'], $this->only($page)['link']]);

        $id = $this->only($page)['id'];
        $page = $this->send($this->owner, 'PATCH', $this->path($enquiry) . '/consultations/' . $id, [...$this->ahead(), 'how' => 'in_person', 'where' => '   ', 'link' => 'https://meet.example.com']);
        self::assertSame(['in_person', null, null], [$this->only($page)['how'], $this->only($page)['where'], $this->only($page)['link']]);
    }

    #[Test]
    public function aStartTheClocksSkipIsSavedAfterTheJumpAndOneTheyPassTwiceIsTheFirst(): void
    {
        $enquiry = $this->enquiry($this->owner, $this->owner);

        $skipped = $this->book($this->owner, $enquiry, ['date' => '2030-03-31', 'time' => '01:30', 'timeZone' => 'Europe/London']);
        self::assertSame('2030-03-31T01:30:00+00:00', $this->only($skipped)['startsAt'], '01:30 does not exist that night: it is saved as 02:30 BST');

        $repeated = $this->book($this->owner, $enquiry, ['date' => '2030-10-27', 'time' => '01:30', 'timeZone' => 'Europe/London']);
        self::assertSame('2030-10-27T00:30:00+00:00', $this->rows($repeated)[1]['startsAt'], 'the first 01:30, still on BST');
    }

    #[Test]
    public function aMovedOneTellsItsLeaderAndItsReminderFollowsTheNewTime(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry($this->owner, $member);
        $id = $this->only($this->book($this->owner, $enquiry, ['date' => '2030-11-14', 'time' => '14:30', 'timeZone' => 'UTC']))['id'];

        $this->send($this->owner, 'PATCH', $this->path($enquiry) . '/consultations/' . $id, ['date' => '2030-11-15', 'time' => '09:00', 'timeZone' => 'UTC']);
        self::assertResponseIsSuccessful();

        self::assertSame(['2030-11-15 08:00:00'], $this->due(self::REMINDER), 'one reminder, for the new time');
        self::assertSame(['given', 'moved'], $this->noticeKinds());

        $soon = new DateTimeImmutable('+30 minutes', new DateTimeZone('UTC'));
        $this->send($member, 'PATCH', $this->path($enquiry) . '/consultations/' . $id, ['date' => $soon->format('Y-m-d'), 'time' => $soon->format('H:i'), 'timeZone' => 'UTC']);
        self::assertResponseIsSuccessful();
        self::assertSame([], $this->due(self::REMINDER), 'under an hour ahead has none');
        self::assertSame(['given', 'moved'], $this->noticeKinds(), 'nobody is told of their own change');
    }

    #[Test]
    public function theReminderAndTheNoticeNameTheClientAndThePlaceButNeverTheirPhoneOrEmail(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry($this->owner, $member, 'Lucía Fernández', ['phoneNumber' => '0803 123 4567', 'phoneCountryCode' => 'NG']);
        $this->book($this->owner, $enquiry, ['date' => '2030-11-14', 'time' => '14:30', 'timeZone' => 'UTC', 'how' => 'in_person', 'where' => 'Ire Events, 12 Marylebone Lane']);
        $recipient = new Recipient(NotificationAudienceKind::Member, $member->getId(), 'Kemi Bello', 'en', 'kemi@ire.events');

        $reminder = self::service(ConsultationReminder::class)->render(NotificationChannel::Push, $recipient, [$this->payloadOf(self::REMINDER)]);
        $given = self::service(ConsultationNotice::class)->render(NotificationChannel::Push, $recipient, [$this->payloadOf(self::NOTICE)]);
        $email = self::service(ConsultationNotice::class)->render(NotificationChannel::Email, $recipient, [$this->payloadOf(self::NOTICE)]);

        self::assertSame(['Consultation with Lucía Fernández at 14:30', 'Ire Events, 12 Marylebone Lane', '/app/enquiries/' . $enquiry], [$reminder->subject, $reminder->body, $reminder->place]);
        self::assertStringStartsWith('Folake Adeyemi gave you a consultation to lead: Lucía Fernández, ', $given->subject);

        foreach ([$reminder, $given, $email] as $rendered) {
            foreach (['8031234567', 'client@example.com'] as $contact) {
                self::assertStringNotContainsString($contact, $rendered->subject . $rendered->body);
            }
        }
    }

    #[Test]
    public function oneBookedUnderAnHourAheadHasNoReminder(): void
    {
        $enquiry = $this->enquiry($this->owner, $this->owner);
        $soon = new DateTimeImmutable('+45 minutes', new DateTimeZone('UTC'));

        $this->book($this->owner, $enquiry, ['date' => $soon->format('Y-m-d'), 'time' => $soon->format('H:i'), 'timeZone' => 'UTC']);

        self::assertSame([], $this->due(self::REMINDER));
    }

    #[Test]
    public function aCancelledOneStaysMarkedCancelledTellsItsLeaderAndRemindsNobody(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry($this->owner, $member);
        $id = $this->only($this->book($this->owner, $enquiry, $this->ahead()))['id'];

        $page = $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations/' . $id . '/cancel');
        self::assertResponseIsSuccessful();
        self::assertSame(['cancelled', ['change' => false]], [$this->only($page)['status'], $this->only($page)['may']]);
        self::assertSame([], $this->due(self::REMINDER));
        self::assertSame(['given', 'cancelled'], $this->noticeKinds());

        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations/' . $id . '/cancel');
        self::assertResponseStatusCodeSame(409);
    }

    #[Test]
    public function oneThatHasStartedIsHeldAndRefusesAChangeOrACancelBeforeItEnds(): void
    {
        $enquiry = $this->enquiry($this->owner, $this->owner);
        $id = $this->only($this->book($this->owner, $enquiry, $this->ahead()))['id'];
        $this->startAt($id, new DateTimeImmutable('-10 minutes'));

        $page = $this->send($this->owner, 'GET', $this->path($enquiry));
        self::assertSame(['held', ['change' => false]], [$this->only($page)['status'], $this->only($page)['may']]);
        self::assertNull($page['nextConsultation']);

        $this->send($this->owner, 'PATCH', $this->path($enquiry) . '/consultations/' . $id, $this->ahead());
        self::assertResponseStatusCodeSame(409);
        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations/' . $id . '/cancel');
        self::assertResponseStatusCodeSame(409);
    }

    #[Test]
    public function closingAsLostCancelsThoseNotStartedAndLeavesTheHeldOnes(): void
    {
        $enquiry = $this->enquiry($this->owner, $this->owner);
        $held = $this->only($this->book($this->owner, $enquiry, $this->ahead()))['id'];
        $this->startAt($held, new DateTimeImmutable('-2 days'));
        $this->book($this->owner, $enquiry, ['date' => '2030-11-14', 'time' => '10:00', 'timeZone' => 'UTC']);
        $this->book($this->owner, $enquiry, ['date' => '2030-11-15', 'time' => '10:00', 'timeZone' => 'UTC']);

        $page = $this->send($this->owner, 'POST', $this->path($enquiry) . '/close', ['reason' => 'budget']);
        self::assertResponseIsSuccessful();

        self::assertSame(['held', 'cancelled', 'cancelled'], Vec\map($this->rows($page), static fn (array $row): mixed => $row['status']));
        self::assertSame([], $this->due(self::REMINDER));
        self::assertFalse(Type\shape(['book' => Type\bool()], true)->coerce($page['may'])['book']);
    }

    #[Test]
    public function onlyAnOpenEnquiryTakesABookingAndOneBookedWhileOpenIsStillChangedAndCancelledOnceWon(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $lost = $this->enquiry($this->owner, $member);
        $this->send($this->owner, 'POST', $this->path($lost) . '/close', ['reason' => 'budget']);
        self::assertResponseIsSuccessful();
        $won = $this->enquiry($this->owner, $member, 'Ada Obi');
        $id = $this->only($this->book($this->owner, $won, ['date' => '2030-11-14', 'time' => '10:00', 'timeZone' => 'UTC']))['id'];
        self::service(Connection::class)->executeStatement("UPDATE enquiries SET status = 'won' WHERE id = :id", ['id' => $won]);

        foreach ([$lost, $won] as $closed) {
            $body = $this->send($this->owner, 'POST', $this->path($closed) . '/consultations', $this->ahead());
            self::assertResponseStatusCodeSame(409);
            self::assertSame([ErrorCode::Conflict->type(), 'This enquiry is not open.'], [$body['type'], $body['detail']]);
        }
        self::assertSame(1, (int) self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM consultations'));

        $this->send($this->owner, 'PATCH', $this->path($won) . '/consultations/' . $id, ['date' => '2030-11-15', 'time' => '09:00', 'timeZone' => 'UTC']);
        self::assertResponseStatusCodeSame(200);
        $this->send($this->owner, 'POST', $this->path($won) . '/consultations/' . $id . '/cancel');
        self::assertResponseStatusCodeSame(200);
        self::assertSame(['given', 'moved', 'cancelled'], $this->noticeKinds());
    }

    #[Test]
    public function theOpenListShowsEachNextAndPutsThemFirstSoonestFirst(): void
    {
        $later = $this->enquiry($this->owner, $this->owner, 'Later');
        $none = $this->enquiry($this->owner, $this->owner, 'None');
        $sooner = $this->enquiry($this->owner, $this->owner, 'Sooner');
        $this->book($this->owner, $later, ['date' => '2030-11-20', 'time' => '10:00', 'timeZone' => 'UTC']);
        $this->book($this->owner, $sooner, ['date' => '2030-11-14', 'time' => '10:00', 'timeZone' => 'UTC']);
        $this->book($this->owner, $sooner, ['date' => '2030-11-12', 'time' => '10:00', 'timeZone' => 'UTC']);
        $this->send($this->owner, 'PATCH', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/enquiries/' . $none, ['guests' => 40]);

        $list = Type\shape(['enquiries' => Type\vec(Type\shape(['clientName' => Type\string(), 'nextConsultation' => Type\mixed()], true))], true)
            ->coerce($this->send($this->owner, 'GET', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/enquiries'));

        self::assertSame([
            ['Sooner', ['startsAt' => '2030-11-12T10:00:00+00:00', 'timeZone' => 'UTC']],
            ['Later', ['startsAt' => '2030-11-20T10:00:00+00:00', 'timeZone' => 'UTC']],
            ['None', null],
        ], Vec\map($list['enquiries'], static fn (array $row): array => [$row['clientName'], $row['nextConsultation']]));
    }

    #[Test]
    public function aMemberWhoLeadsButIsNotAssignedReadsTheEnquiryAndLosesItWhenTheyStopLeading(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry($this->owner, $this->owner);
        $id = $this->only($this->book($this->owner, $enquiry, [...$this->ahead(), 'ledBy' => $this->membershipOf($member)->getId()->toRfc4122()]))['id'];

        $page = $this->send($member, 'GET', $this->path($enquiry));
        self::assertResponseIsSuccessful();
        self::assertTrue($page['readsAsLeader']);
        self::assertSame([], $page['notes']);
        self::assertSame(['edit' => false, 'assign' => false, 'delete' => false, 'book' => false, 'chooseLeader' => false, 'createEvent' => false], $page['may']);
        self::assertSame(['change' => false], $this->only($page)['may']);

        $this->send($member, 'PATCH', $this->path($enquiry) . '/consultations/' . $id, $this->ahead());
        self::assertResponseStatusCodeSame(403);
        $this->send($member, 'PATCH', $this->path($enquiry), ['guests' => 80]);
        self::assertResponseStatusCodeSame(404);

        $this->send($this->owner, 'PATCH', $this->path($enquiry) . '/consultations/' . $id, [...$this->ahead(), 'ledBy' => $this->membershipOf($this->owner)->getId()->toRfc4122()]);
        $this->send($member, 'GET', $this->path($enquiry));
        self::assertResponseStatusCodeSame(404);
    }

    #[Test]
    public function reassigningTheEnquiryKeepsTheLeaderAndRemovingTheLeaderLeavesNobodyLeadingAndNoReminder(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $admin = $this->joined('tunde@ire.events', 'Tunde Afolabi', SeededRole::Admin);
        $enquiry = $this->enquiry($this->owner, $member);
        $this->book($this->owner, $enquiry, $this->ahead());

        $page = $this->send($this->owner, 'PATCH', $this->path($enquiry), ['assignedTo' => $this->membershipOf($admin)->getId()->toRfc4122()]);
        self::assertSame('Kemi Bello', Type\shape(['name' => Type\string()], true)->coerce($this->only($page)['ledBy'])['name']);
        self::assertCount(1, $this->due(self::REMINDER));

        $machine = self::service(MembershipMachine::class);
        $machine->move($this->membershipOf($member), MembershipStatus::LeftOrRemoved, MembershipChannel::Settings, self::service(EntityManagerInterface::class)->find(User::class, $this->owner->getId()));
        self::service(EntityManagerInterface::class)->flush();

        $page = $this->send($this->owner, 'GET', $this->path($enquiry));
        self::assertNull($this->only($page)['ledBy']);
        self::assertSame([], $this->due(self::REMINDER));
    }

    #[Test]
    public function theCalendarShowsWhatTheMemberSeesWithNoCancelledOneAndNoneOffEnterprise(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $theirs = $this->enquiry($this->owner, $member, 'Lucía Fernández');
        $others = $this->enquiry($this->owner, $this->owner, 'Bisi Adeyemi');
        $this->book($this->owner, $theirs, ['date' => '2030-11-14', 'time' => '10:00', 'timeZone' => 'UTC']);
        $this->book($this->owner, $others, ['date' => '2030-11-15', 'time' => '10:00', 'timeZone' => 'UTC']);
        $cancelled = $this->rows($this->book($this->owner, $others, ['date' => '2030-11-16', 'time' => '10:00', 'timeZone' => 'UTC']))[1]['id'];
        $this->send($this->owner, 'POST', $this->path($others) . '/consultations/' . $cancelled . '/cancel');

        $calendar = '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/calendar/consultations';
        self::assertSame(['Lucía Fernández', 'Bisi Adeyemi'], $this->clients($this->send($this->owner, 'GET', $calendar)));
        self::assertSame(['Lucía Fernández'], $this->clients($this->send($member, 'GET', $calendar)));

        $this->moveTo(Plan::Free);
        self::assertSame([], $this->clients($this->send($this->owner, 'GET', $calendar)));
        self::assertResponseIsSuccessful();
    }

    #[Test]
    public function theFeedIsValidCarriesEachConsultationWithoutTheClientAndKeepsACancelledOneThirtyDays(): void
    {
        $enquiry = $this->enquiry($this->owner, $this->owner, 'Lucía Fernández', ['eventType' => 'wedding', 'phoneNumber' => '0803 123 4567', 'phoneCountryCode' => 'NG']);
        $video = $this->only($this->book($this->owner, $enquiry, ['date' => '2030-11-14', 'time' => '14:30', 'timeZone' => 'Europe/London', 'how' => 'video_call', 'link' => 'https://meet.example.com/lf']))['id'];
        $phone = $this->rows($this->book($this->owner, $enquiry, ['date' => '2030-11-15', 'time' => '09:00', 'timeZone' => 'Africa/Lagos', 'how' => 'phone_call']))[1]['id'];
        $old = $this->rows($this->book($this->owner, $enquiry, ['date' => '2030-11-16', 'time' => '09:00', 'timeZone' => 'UTC']))[2]['id'];
        $path = $this->feedLink($this->owner);
        $before = $this->event($this->parse($this->fetch($path)), 'consultation-' . $phone . '@soirely');

        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations/' . $phone . '/cancel');
        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations/' . $old . '/cancel');
        self::service(Connection::class)->executeStatement("UPDATE consultations SET cancelled_at = NOW() - INTERVAL '31 days' WHERE id = :id", ['id' => $old]);
        self::service(EntityManagerInterface::class)->clear();
        $body = $this->fetch($path);
        $calendar = $this->parse($body);

        self::assertSame([], Vec\filter($calendar->validate(), static fn (array $warning): bool => $warning['level'] > 1), 'RFC 5545 warnings');
        self::assertStringNotContainsString('Lucía', $body);
        self::assertStringNotContainsString('8031234567', $body);
        $first = $this->event($calendar, 'consultation-' . $video . '@soirely');
        self::assertSame(['Consultation · Wedding', 'https://meet.example.com/lf', 'Europe/London', 'CONFIRMED'], [self::value($first, 'SUMMARY'), self::value($first, 'LOCATION'), self::zoneOf($first), self::value($first, 'STATUS')]);
        self::assertSame('https://app.soirely.test/app/enquiries/' . $enquiry, self::value($first, 'URL'));
        $cancelled = $this->event($calendar, 'consultation-' . $phone . '@soirely');
        self::assertSame(['CANCELLED', ''], [self::value($cancelled, 'STATUS'), self::value($cancelled, 'LOCATION')]);
        self::assertGreaterThan((int) self::value($before, 'SEQUENCE'), (int) self::value($cancelled, 'SEQUENCE'));
        self::assertNotContains('consultation-' . $old . '@soirely', Vec\map($this->vevents($calendar), static fn (VEvent $event): string => self::value($event, 'UID')));
    }

    #[Test]
    public function aStartBookedInAZoneAwayFromUtcIsReadBackAtTheSameInstant(): void
    {
        $enquiry = $this->enquiry($this->owner, $this->owner);
        $this->book($this->owner, $enquiry, ['date' => '2030-11-14', 'time' => '15:00', 'timeZone' => 'America/New_York']);
        $this->book($this->owner, $enquiry, ['date' => '2030-11-15', 'time' => '15:00', 'timeZone' => 'Asia/Tokyo']);
        self::service(EntityManagerInterface::class)->clear();
        self::assertSame(['2030-11-14 20:00:00', '2030-11-15 06:00:00'], Type\vec(Type\string())->coerce(self::service(Connection::class)->fetchFirstColumn(
            'SELECT starts_at FROM consultations WHERE enquiry_id = :id ORDER BY starts_at',
            ['id' => $enquiry],
        )), 'the column holds no zone: it is UTC');

        $page = $this->send($this->owner, 'GET', $this->path($enquiry));

        self::assertSame(
            [['2030-11-14T20:00:00+00:00', 'America/New_York'], ['2030-11-15T06:00:00+00:00', 'Asia/Tokyo']],
            Vec\map($this->rows($page), static fn (array $row): array => [$row['startsAt'], $row['timeZone']]),
        );
        self::assertSame(['2030-11-14 19:00:00', '2030-11-15 05:00:00'], $this->due(self::REMINDER));
    }

    #[Test]
    public function aLeaderToldTheyWereGivenOneIsAlsoToldOfEachMoveAndTheCancel(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry($this->owner, $member);
        $id = $this->only($this->book($this->owner, $enquiry, $this->ahead()))['id'];
        $this->work();

        foreach (['2030-11-15', '2030-11-16'] as $day) {
            $this->send($this->owner, 'PATCH', $this->path($enquiry) . '/consultations/' . $id, [...$this->ahead(), 'date' => $day]);
            self::assertResponseIsSuccessful();
            $this->work();
        }
        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations/' . $id . '/cancel');
        self::assertResponseIsSuccessful();
        $this->work();

        self::assertSame(4, $this->noticesReaching($member));
    }

    #[Test]
    public function aReminderAlreadySentDoesNotStopTheOneForANewStart(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry($this->owner, $member);
        self::mockTime(new DateTimeImmutable('2030-11-14T08:00:00Z'));
        $id = $this->only($this->book($this->owner, $enquiry, $this->ahead()))['id'];

        self::mockTime(new DateTimeImmutable('2030-11-14T09:00:00Z'));
        $this->work();
        $this->send($this->owner, 'PATCH', $this->path($enquiry) . '/consultations/' . $id, [...$this->ahead(), 'date' => '2030-11-15']);
        self::assertResponseIsSuccessful();
        self::mockTime(new DateTimeImmutable('2030-11-15T09:00:00Z'));
        $this->work();

        self::assertSame(2, Type\int()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT COUNT(DISTINCT source_id) FROM notification_deliveries WHERE type = :type AND recipient_id = :to',
            ['type' => self::REMINDER, 'to' => $member->getId()->toRfc4122()],
        )));
    }

    #[Test]
    public function erasingAnEnquiryTakesEveryConsultationsPlaceAndLinkFromTheDatabaseTheApiAndTheFeed(): void
    {
        $enquiry = $this->enquiry($this->owner, $this->owner);
        $inPerson = $this->only($this->book($this->owner, $enquiry, ['date' => '2030-11-14', 'time' => '10:00', 'timeZone' => 'UTC', 'how' => 'in_person', 'where' => '12 Marylebone Lane']))['id'];
        $video = $this->rows($this->book($this->owner, $enquiry, ['date' => '2030-11-15', 'time' => '10:00', 'timeZone' => 'UTC', 'how' => 'video_call', 'link' => 'https://meet.example.com/lf']))[1]['id'];
        $path = $this->feedLink($this->owner);
        $before = $this->event($this->parse($this->fetch($path)), 'consultation-' . $video . '@soirely');
        $connection = self::service(Connection::class);
        $connection->executeStatement("UPDATE consultations SET starts_at = starts_at - INTERVAL '5 years' WHERE enquiry_id = :id", ['id' => $enquiry]);
        $connection->executeStatement("UPDATE enquiries SET changed_at = NOW() - INTERVAL '13 months', last_consultation_at = NOW() - INTERVAL '13 months' WHERE id = :id", ['id' => $enquiry]);
        self::service(EntityManagerInterface::class)->clear();

        self::assertSame(1, self::service(EnquiryRetention::class)->eraseDue());

        self::assertSame([[null, null, null, null], [null, null, null, null]], Vec\map(
            $connection->fetchAllNumeric('SELECT place, link, booked_place, booked_link FROM consultations WHERE enquiry_id = :id ORDER BY starts_at', ['id' => $enquiry]),
            static fn (array $row): array => [$row[0], $row[1], $row[2], $row[3]],
        ), 'what the client was told goes too');
        $page = $this->send($this->owner, 'GET', $this->path($enquiry));
        self::assertSame(
            [[$inPerson, null, null, false], [$video, null, null, false]],
            Vec\map($this->rows($page), static fn (array $row): array => [$row['id'], $row['where'], $row['link'], Type\shape(['change' => Type\bool()])->coerce($row['may'])['change']]),
        );
        self::assertFalse(Type\shape(['book' => Type\bool()], true)->coerce($page['may'])['book']);
        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations', ['date' => '2031-01-01', 'time' => '10:00', 'timeZone' => 'UTC']);
        self::assertResponseStatusCodeSame(409);

        $body = $this->fetch($path);
        self::assertStringNotContainsString('Marylebone', $body);
        self::assertStringNotContainsString('meet.example.com', $body);
        $after = $this->event($this->parse($body), 'consultation-' . $video . '@soirely');
        self::assertSame('', self::value($after, 'LOCATION'));
        self::assertGreaterThan((int) self::value($before, 'SEQUENCE'), (int) self::value($after, 'SEQUENCE'));
    }

    #[Test]
    public function deletingAnEnquiryTakesItsConsultationsOffTheCalendarCancelsThemInTheFeedAndTellsNobody(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry($this->owner, $member, 'Lucía Fernández', ['eventType' => 'wedding']);
        $id = $this->only($this->book($this->owner, $enquiry, ['date' => '2030-11-14', 'time' => '10:00', 'timeZone' => 'UTC', 'how' => 'in_person', 'where' => '12 Marylebone Lane']))['id'];
        $feed = $this->feedLink($member);
        $notices = $this->noticeKinds();
        self::assertSame(['2030-11-14 09:00:00'], $this->due(self::REMINDER));

        $this->send($this->owner, 'DELETE', $this->path($enquiry));
        self::assertResponseStatusCodeSame(204);

        self::assertSame([], $this->due(self::REMINDER), 'no reminder fires');
        self::assertSame($notices, $this->noticeKinds(), 'nobody is told');
        foreach ([$this->owner, $member] as $viewer) {
            $calendar = $this->send($viewer, 'GET', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/calendar/consultations');
            self::assertSame([], $calendar['consultations']);
        }

        $body = $this->fetch($feed);
        $calendar = $this->parse($body);
        self::assertSame([], Vec\filter($calendar->validate(), static fn (array $warning): bool => $warning['level'] > 1), 'RFC 5545 warnings');
        $cancelled = $this->event($calendar, 'consultation-' . $id . '@soirely');
        self::assertSame(['CANCELLED', 'Consultation', '', ''], [self::value($cancelled, 'STATUS'), self::value($cancelled, 'SUMMARY'), self::value($cancelled, 'LOCATION'), self::value($cancelled, 'URL')]);
        self::assertStringNotContainsString($enquiry, $body);
        self::assertStringNotContainsString('Marylebone', $body);
        self::assertSame([null, null, null, null], self::service(Connection::class)->fetchNumeric('SELECT place, link, booked_place, booked_link FROM consultations WHERE id = :id', ['id' => $id]));

        self::service(Connection::class)->executeStatement("UPDATE consultations SET cancelled_at = NOW() - INTERVAL '31 days' WHERE id = :id", ['id' => $id]);
        self::service(EntityManagerInterface::class)->clear();
        self::assertNotContains('consultation-' . $id . '@soirely', Vec\map($this->vevents($this->parse($this->fetch($feed))), static fn (VEvent $event): string => self::value($event, 'UID')));
    }

    #[Test]
    public function deletingAnEnquiryTakesEveryNoticeAndReminderAboutItsConsultationsOutOfEveryBellReadOrNot(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $admin = $this->joined('tunde@ire.events', 'Tunde Afolabi', SeededRole::Admin);
        self::mockTime(new DateTimeImmutable('2030-11-13T08:00:00Z'));
        $enquiry = $this->enquiry($this->owner, $member);
        $other = $this->enquiry($this->owner, $member, 'Chidi Okafor');
        $moved = $this->only($this->book($this->owner, $enquiry, $this->ahead()))['id'];
        $this->send($this->owner, 'PATCH', $this->path($enquiry) . '/consultations/' . $moved, [...$this->ahead(), 'date' => '2030-11-15']);
        $cancelled = $this->rows($this->book($admin, $enquiry, [...$this->ahead(), 'ledBy' => $this->membershipOf($member)->getId()->toRfc4122()]))[0]['id'];
        $this->send($admin, 'POST', $this->path($enquiry) . '/consultations/' . $cancelled . '/cancel');
        self::assertResponseIsSuccessful();
        $this->book($this->owner, $other, ['date' => '2030-11-16', 'time' => '10:00', 'timeZone' => 'UTC']);
        $this->work();
        self::mockTime(new DateTimeImmutable('2030-11-15T09:00:00Z'));
        $this->work();
        $connection = self::service(Connection::class);
        $connection->insert('notification_items', [
            'id' => '0195f0a0-0000-7000-8000-000000000001', 'user_id' => $member->getId()->toRfc4122(), 'category' => 'events', 'title' => 'Seating plan changed',
            'lines' => '[]', 'muted' => false, 'created_at' => '2030-11-15 08:00:00',
        ], ['muted' => Types::BOOLEAN]);
        $bell = $this->send($member, 'GET', '/api/notifications');
        self::assertCount(6, Type\vec(Type\mixed())->coerce($bell['items']), Json\encode($bell));
        $read = Type\string()->coerce($connection->fetchOne("SELECT id FROM notification_items WHERE user_id = :to AND title LIKE '%cancelled%'", ['to' => $member->getId()->toRfc4122()]));
        $this->send($member, 'POST', '/api/notifications/' . $read . '/read');
        self::assertResponseIsSuccessful();

        $this->send($this->owner, 'DELETE', $this->path($enquiry));
        self::assertResponseStatusCodeSame(204);

        $bell = $this->send($member, 'GET', '/api/notifications');
        $titles = Vec\map(Type\vec(Type\shape(['title' => Type\string()], true))->coerce($bell['items']), static fn (array $item): string => $item['title']);
        self::assertCount(2, $titles, Json\encode($titles));
        self::assertSame('Seating plan changed', $titles[0]);
        self::assertStringContainsString('Chidi Okafor', $titles[1]);
        self::assertSame(2, $bell['unreadCount']);
        self::assertSame(0, Type\int()->coerce($connection->fetchOne("SELECT COUNT(*) FROM notification_items WHERE title LIKE '%Lucía%'")), 'gone from the database, read or not');
        self::assertSame(['2030-11-16 09:00:00'], $this->due(self::REMINDER), 'the other enquiry keeps its reminder');
    }

    #[Test]
    public function aCancellationNotYetDeliveredWhenItsEnquiryIsDeletedNeverReachesTheBell(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $admin = $this->joined('tunde@ire.events', 'Tunde Afolabi', SeededRole::Admin);
        self::mockTime(new DateTimeImmutable('2030-11-13T08:00:00Z'));
        $enquiry = $this->enquiry($this->owner, $member);
        $cancelled = $this->rows($this->book($admin, $enquiry, [...$this->ahead(), 'ledBy' => $this->membershipOf($member)->getId()->toRfc4122()]))[0]['id'];
        $this->work();
        $this->send($admin, 'POST', $this->path($enquiry) . '/consultations/' . $cancelled . '/cancel');
        self::assertResponseIsSuccessful();

        $this->send($this->owner, 'DELETE', $this->path($enquiry));
        self::assertResponseStatusCodeSame(204);
        $this->work();

        $bell = $this->send($member, 'GET', '/api/notifications');
        self::assertSame([], $bell['items'], Json\encode($bell));
        $connection = self::service(Connection::class);
        self::assertSame(['cancelled'], $connection->fetchFirstColumn("SELECT status FROM scheduled_notifications WHERE type = :type AND payload ->> 'kind' = 'cancelled'", ['type' => ConsultationNotice::NAME]), 'stopped as no longer due, not failed on rendering a client who is gone');
        self::assertSame(0, Type\int()->coerce($connection->fetchOne('SELECT COUNT(*) FROM notification_deliveries WHERE type = :type AND status = :failed', ['type' => ConsultationNotice::NAME, 'failed' => 'failed'])));
    }

    #[Test]
    public function tellWritesTheBookedMessageUntilWhatTheClientWasToldChangesAndAPlaceOrLinkAddedLaterIsNoChange(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry($this->owner, $this->owner);
        $video = ['date' => '2030-11-14', 'time' => '15:00', 'timeZone' => 'Europe/Lisbon', 'how' => 'video_call'];
        $id = $this->only($this->book($this->owner, $enquiry, $video))['id'];

        self::assertSame('booked', $this->only($this->send($this->owner, 'GET', $this->path($enquiry)))['told']);
        self::assertSame('booked', $this->changeTo($enquiry, $id, [...$video, 'link' => 'https://meet.example.com/abc'])['told'], 'a link where there was none confirms it again');
        self::assertSame('booked', $this->changeTo($enquiry, $id, [...$video, 'link' => 'https://meet.example.com/abc', 'ledBy' => $this->membershipOf($member)->getId()->toRfc4122()])['told'], 'Led by alone is no change');
        self::assertSame('changed', $this->changeTo($enquiry, $id, [...$video, 'link' => 'https://meet.example.com/xyz'])['told'], 'a link changed afterwards is');
        self::service(EntityManagerInterface::class)->clear();
        $reloaded = $this->only($this->send($this->owner, 'GET', $this->path($enquiry)));
        self::assertSame(['https://meet.example.com/xyz', 'changed'], [$reloaded['link'], $reloaded['told']], 'a link changed for another is saved');
        self::assertSame('booked', $this->changeTo($enquiry, $id, [...$video, 'link' => 'https://meet.example.com/abc'])['told'], 'put back as it was told, it is as booked');
        self::assertSame('changed', $this->changeTo($enquiry, $id, [...$video, 'time' => '16:00', 'link' => 'https://meet.example.com/abc'])['told']);
        self::assertSame('changed', $this->changeTo($enquiry, $id, [...$video, 'timeZone' => 'Europe/London', 'time' => '14:00', 'link' => 'https://meet.example.com/abc'])['told'], 'the same instant in another zone is a change');

        $roundTrip = $this->enquiry($this->owner, $this->owner, 'Tunde Okafor');
        $inPerson = ['date' => '2030-11-14', 'time' => '11:00', 'timeZone' => 'Europe/Lisbon', 'how' => 'in_person'];
        $tripId = $this->only($this->book($this->owner, $roundTrip, $inPerson))['id'];
        self::assertSame('changed', $this->changeTo($roundTrip, $tripId, [...$inPerson, 'how' => 'video_call', 'link' => 'https://meet.example.com/abc'])['told'], 'a link on another How is a change');
        self::assertSame('booked', $this->changeTo($roundTrip, $tripId, $inPerson)['told'], 'back to In person with no Where, it is as booked');

        $moved = $this->enquiry($this->owner, $this->owner, 'Amaka Eze');
        $placed = [...$inPerson, 'where' => '12 Marylebone Lane'];
        $movedId = $this->only($this->book($this->owner, $moved, $placed))['id'];
        self::assertSame('changed', $this->changeTo($moved, $movedId, [...$placed, 'where' => '4 Admiralty Way'])['told'], 'a Where changed afterwards is');
        self::service(EntityManagerInterface::class)->clear();
        $reloaded = $this->only($this->send($this->owner, 'GET', $this->path($moved)));
        self::assertSame(['4 Admiralty Way', 'changed'], [$reloaded['where'], $reloaded['told']], 'a Where changed for another is saved');

        $page = $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations/' . $id . '/cancel');
        self::assertSame('cancelled', $this->only($page)['told']);
        self::assertSame(['en' => 'Lisbon', 'es' => 'Lisboa', 'fr' => 'Lisbonne', 'pt' => 'Lisboa'], $this->only($this->book($this->owner, $this->enquiry($this->owner, $this->owner), $video))['cities']);

        $this->startAt($id, new DateTimeImmutable('-10 minutes'));
        self::assertNull($this->only($this->send($this->owner, 'GET', $this->path($enquiry)))['told'], 'cancelled with its start passed');

        $held = $this->enquiry($this->owner, $this->owner, 'Bisi Adeyemi');
        $heldId = $this->only($this->book($this->owner, $held, ['date' => '2030-11-14', 'time' => '10:00', 'timeZone' => 'America/Sao_Paulo', 'how' => 'in_person']))['id'];
        self::assertSame('São Paulo', $this->only($this->send($this->owner, 'GET', $this->path($held)))['cities']['pt']);
        $this->startAt($heldId, new DateTimeImmutable('-10 minutes'));
        self::assertNull($this->only($this->send($this->owner, 'GET', $this->path($held)))['told'], 'held');
    }

    #[Test]
    public function aPressIsCountedWithNoMemberClientOrWordsByAReadOnlyLeaderTooAndChangesNothingOnTheEnquiry(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry($this->owner, $this->owner);
        $id = $this->only($this->book($this->owner, $enquiry, [...$this->ahead(), 'ledBy' => $this->membershipOf($member)->getId()->toRfc4122()]))['id'];
        $before = $this->send($this->owner, 'GET', $this->path($enquiry));
        $audited = $this->audited();

        $this->send($member, 'POST', $this->path($enquiry) . '/consultations/' . $id . '/tellings', ['way' => 'whatsapp', 'told' => 'booked']);
        self::assertResponseStatusCodeSame(204);
        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations/' . $id . '/tellings', ['way' => 'copy', 'told' => 'booked']);
        self::assertResponseStatusCodeSame(204);

        $rows = self::service(Connection::class)->fetchAllAssociative('SELECT * FROM consultation_tellings ORDER BY pressed_at, id');
        self::assertSame(['id', 'consultation_id', 'way', 'told', 'pressed_at'], Vec\keys($rows[0]));
        self::assertSame([[$id, 'whatsapp', 'booked'], [$id, 'copy', 'booked']], Vec\map($rows, static fn (array $row): array => [$row['consultation_id'], $row['way'], $row['told']]));
        self::assertSame($audited, $this->audited(), 'nothing in the audit trail');
        self::assertSame($before['changedAt'], $this->send($this->owner, 'GET', $this->path($enquiry))['changedAt']);

        $this->send($member, 'POST', $this->path($enquiry) . '/consultations/' . $id . '/tellings', ['way' => 'sms', 'told' => 'booked']);
        self::assertResponseStatusCodeSame(422);

        $this->startAt($id, new DateTimeImmutable('-10 minutes'));
        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations/' . $id . '/tellings', ['way' => 'email', 'told' => 'booked']);
        self::assertResponseStatusCodeSame(409, 'not offered once held');

        $this->moveTo(Plan::Free);
        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations/' . $id . '/tellings', ['way' => 'copy', 'told' => 'booked']);
        self::assertFalse($this->client->getResponse()->isSuccessful(), 'none of it on Free');
    }

    #[Test]
    public function aMoveOrACancelOpensThePageAtTheConsultationWithTellOfferedAndBeingGivenOneDoesNot(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $enquiry = $this->enquiry($this->owner, $member);
        $id = $this->only($this->book($this->owner, $enquiry, $this->ahead()))['id'];
        $this->send($this->owner, 'PATCH', $this->path($enquiry) . '/consultations/' . $id, [...$this->ahead(), 'time' => '11:00']);
        $this->send($this->owner, 'POST', $this->path($enquiry) . '/consultations/' . $id . '/cancel');
        $recipient = new Recipient(NotificationAudienceKind::Member, $member->getId(), 'Kemi Bello', 'en', 'kemi@ire.events');
        $payloads = Vec\map(
            Type\vec(Type\string())->coerce(self::service(Connection::class)->fetchFirstColumn('SELECT payload FROM scheduled_notifications WHERE type = :type ORDER BY created_at, id', ['type' => self::NOTICE])),
            static fn (string $payload): array => Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($payload)),
        );
        $notice = self::service(ConsultationNotice::class);
        $page = '/app/enquiries/' . $enquiry;

        self::assertSame(
            [$page, $page . '?tell=' . $id, $page . '?tell=' . $id],
            Vec\map($payloads, static fn (array $payload): ?string => $notice->render(NotificationChannel::Push, $recipient, [$payload])->place),
        );
        self::assertStringContainsString($page . '?tell=' . $id, $notice->render(NotificationChannel::Email, $recipient, [$payloads[2]])->body);
    }

    /**
     * @param array<string, mixed> $fields
     *
     * @return array<string, mixed> the consultation as it is now
     */
    private function changeTo(string $enquiry, string $id, array $fields): array
    {
        return $this->only($this->send($this->owner, 'PATCH', $this->path($enquiry) . '/consultations/' . $id, $fields));
    }

    private function audited(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM audit_entries'));
    }

    /** @return array{date: string, time: string, timeZone: string} */
    private function ahead(): array
    {
        return ['date' => '2030-11-14', 'time' => '10:00', 'timeZone' => 'UTC'];
    }

    /** @param array<string, mixed> $extra */
    private function enquiry(User $by, ?User $assignedTo, string $client = 'Lucía Fernández', array $extra = []): string
    {
        $body = $this->send($by, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/enquiries', [
            'clientName' => $client,
            'email' => 'client@example.com',
            ...$extra,
            ...(null === $assignedTo ? [] : ['assignedTo' => $this->membershipOf($assignedTo)->getId()->toRfc4122()]),
        ]);
        self::assertResponseStatusCodeSame(201, Json\encode($body));
        $id = Type\string()->coerce($body['id']);

        if (null === $assignedTo) {
            $this->send($by, 'PATCH', $this->path($id), ['assignedTo' => null]);
            self::assertResponseIsSuccessful();
        }

        return $id;
    }

    /**
     * @param array<string, mixed> $fields
     *
     * @return array<string, mixed>
     */
    private function book(User $by, string $enquiry, array $fields): array
    {
        $body = $this->send($by, 'POST', $this->path($enquiry) . '/consultations', $fields);
        self::assertResponseStatusCodeSame(201, Json\encode($body));

        return $body;
    }

    /** @return list<array<string, mixed>> */
    private function rows(mixed $page): array
    {
        return Type\shape(['consultations' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce($page)['consultations'];
    }

    /** @return array<string, mixed> */
    private function only(mixed $page): array
    {
        $rows = $this->rows($page);
        self::assertCount(1, $rows);

        return $rows[0];
    }

    /** @return list<string> */
    private function clients(mixed $body): array
    {
        return Vec\map(Type\shape(['consultations' => Type\vec(Type\shape(['clientName' => Type\string()], true))], true)->coerce($body)['consultations'], static fn (array $row): string => $row['clientName']);
    }

    private function work(): void
    {
        do {
            $stepped = self::service(NotificationWorker::class)->step();
        } while ($stepped);
    }

    private function noticesReaching(User $leader): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(
            "SELECT COUNT(DISTINCT source_id) FROM notification_deliveries WHERE type = :type AND recipient_id = :to AND channel = 'in_app'",
            ['type' => self::NOTICE, 'to' => $leader->getId()->toRfc4122()],
        ));
    }

    private function startAt(string $id, DateTimeImmutable $at): void
    {
        self::service(Connection::class)->executeStatement('UPDATE consultations SET starts_at = :at WHERE id = :id', ['at' => $at->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s'), 'id' => $id]);
        self::service(Connection::class)->executeStatement("UPDATE scheduled_notifications SET status = 'fanned_out' WHERE cancellation_key = :key", ['key' => self::REMINDER . ':' . $id]);
        self::service(EntityManagerInterface::class)->clear();
    }

    /** @return list<string> pending ones' due times, in UTC */
    private function due(string $type): array
    {
        return Type\vec(Type\string())->coerce(self::service(Connection::class)->fetchFirstColumn("SELECT to_char(due_at, 'YYYY-MM-DD HH24:MI:SS') FROM scheduled_notifications WHERE type = :type AND status = 'pending' ORDER BY due_at", ['type' => $type]));
    }

    private function rowsOf(string $type): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM scheduled_notifications WHERE type = :type', ['type' => $type]));
    }

    /** @return array<string, mixed> */
    private function payloadOf(string $type): array
    {
        return Type\dict(Type\string(), Type\mixed())->coerce(Json\decode(Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT payload FROM scheduled_notifications WHERE type = :type ORDER BY created_at LIMIT 1', ['type' => $type]))));
    }

    /** @return list<string> */
    private function noticeKinds(): array
    {
        return Type\vec(Type\string())->coerce(self::service(Connection::class)->fetchFirstColumn("SELECT payload ->> 'kind' FROM scheduled_notifications WHERE type = :type ORDER BY created_at, id", ['type' => self::NOTICE]));
    }

    /** @return list<array{0: string, 1: string}> */
    private function violations(): array
    {
        $body = Type\shape(['violations' => Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))], true)
            ->coerce(Json\decode((string) $this->client->getResponse()->getContent()));

        return Vec\map($body['violations'], static fn (array $violation): array => [$violation['propertyPath'], $violation['message']]);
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

    private function path(string $enquiry): string
    {
        return Str\format('/api/orgs/%s/enquiries/%s', $this->organisation->getId()->toRfc4122(), $enquiry);
    }

    private function feedLink(User $user): string
    {
        $body = $this->send($user, 'GET', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/calendar-feed');
        self::assertResponseIsSuccessful();

        return Type\shape(['path' => Type\string()], true)->coerce($body)['path'];
    }

    private function fetch(string $path): string
    {
        $this->client->request('GET', $path);

        return (string) $this->client->getResponse()->getContent();
    }

    private function parse(string $body): VCalendar
    {
        self::assertResponseIsSuccessful();
        $calendar = Reader::read($body);
        self::assertInstanceOf(VCalendar::class, $calendar);

        return $calendar;
    }

    /** @return list<VEvent> */
    private function vevents(VCalendar $calendar): array
    {
        $events = [];

        foreach ($calendar->select('VEVENT') as $event) {
            if ($event instanceof VEvent) {
                $events[] = $event;
            }
        }

        return $events;
    }

    private function event(VCalendar $calendar, string $uid): VEvent
    {
        foreach ($this->vevents($calendar) as $event) {
            if (self::value($event, 'UID') === $uid) {
                return $event;
            }
        }

        self::fail('No VEVENT ' . $uid);
    }

    private static function value(Component $component, string $name): string
    {
        foreach ($component->select($name) as $property) {
            if ($property instanceof Property) {
                return $property->__toString();
            }
        }

        return '';
    }

    private static function zoneOf(VEvent $event): string
    {
        foreach ($event->select('DTSTART') as $property) {
            if ($property instanceof Property) {
                return (string) $property['TZID'];
            }
        }

        return '';
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function send(User $as, string $method, string $uri, ?array $body = null): array
    {
        self::service(EntityManagerInterface::class)->flush();
        $who = self::service(EntityManagerInterface::class)->find(User::class, $as->getId()) ?? self::fail('no user');
        $this->client->request($method, $uri, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
        ], content: null === $body ? null : Json\encode($body));
        $content = (string) $this->client->getResponse()->getContent();

        return '' === $content ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($content));
    }
}
