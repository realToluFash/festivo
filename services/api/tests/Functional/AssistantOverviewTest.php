<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Event\Timeline\Model\Milestone;
use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AssistantInteraction;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\UsageRecord;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\EventType;
use App\Enum\GuestInvitationMethod;
use App\Enum\GuestReply;
use App\Enum\GuestReplySource;
use App\Enum\MembershipStatus;
use App\Enum\MilestoneOwner;
use App\Enum\NeedKind;
use App\Enum\PermissionArea;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Double\ScriptedMilestones;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use DateTimeZone;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Overview's chat reads its event in numbers, each resource behind its route's permission, and says what the person's access left out (sc-3992). */
final class AssistantOverviewTest extends ApiTestCase
{
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array SIX = ['', '/guests/counts', '/seating-numbers', '/timeline', '/messages/counts', '/budget/totals'];

    private User $owner;

    private Organisation $organisation;

    private Event $event;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = $this->account('owner@example.com');
        self::onboard($this->owner);
        $membership = self::em()->getRepository(Membership::class)->findOneBy(['user' => $this->owner->getId()]) ?? self::fail('no membership');
        $this->organisation = $membership->getOrganisation();
        $this->event = $this->anEvent($this->organisation);
        $this->signIn($this->owner);
    }

    #[Test]
    public function anOwnersTurnReadsAllSixAndSaysNothingWasLeftOut(): void
    {
        $body = $this->chat($this->event, self::uris($this->event, ...self::SIX));

        self::assertResponseIsSuccessful();
        self::assertSame(self::uris($this->event, ...self::SIX), $body['data']['resources']);
        self::assertSame(['the event’s details', "counts only: 0\u{00A0}guests", 'the room in numbers'], Vec\slice(Type\vec(Type\string())->coerce($body['data']['lookedAt']), 0, 3));
        self::assertSame(['message counts', 'the budget’s totals'], Vec\slice(Type\vec(Type\string())->coerce($body['data']['lookedAt']), 4));
        $section = $this->section();
        self::assertStringContainsString("## Not shown with this organiser's access", $section);
        self::assertStringEndsWith("\n- none", $section);
        self::assertSame('overview', $this->lastInteraction()->getContext());
    }

    #[Test]
    public function aMemberWithoutTheBudgetIsToldItIsNotShownAndGivenNoFigureFromIt(): void
    {
        $member = $this->member('viewer@example.com');
        self::onEvent($member, $this->event->getId()->toRfc4122(), EventRole::CanView);
        $this->signIn($member);

        $this->chat($this->event, self::uris($this->event, '', '/guests/counts', '/seating-numbers', '/timeline', '/messages/counts'));

        self::assertResponseIsSuccessful();
        $section = $this->section();
        $uri = self::uris($this->event, '')[0];
        self::assertStringContainsString("\n- {$uri}/budget/totals\n", $section);
        self::assertStringContainsString("\n- {$uri}/guests/counts allergies\n- {$uri}/guests/counts diet\n- {$uri}/guests/counts access", $section);
        self::assertStringNotContainsString('"ceiling"', $section);
        self::assertStringNotContainsString('"perHead"', $section);
        self::assertStringNotContainsString('"allergies"', $section, 'need codes go only with guests.manage');
        self::assertStringContainsString('"seated"', $section, 'seated and unseated go with seating.read');
    }

    /** @return iterable<string, array{string, EventRole}> each new resource, and a role on the event that lacks its permission */
    public static function guarded(): iterable
    {
        yield 'guests in numbers' => ['/guests/counts', EventRole::CanWorkFloor];
        yield 'the room in numbers' => ['/seating-numbers', EventRole::CanWorkFloor];
        yield 'messages in numbers' => ['/messages/counts', EventRole::CanWorkFloor];
        yield 'the budget’s totals' => ['/budget/totals', EventRole::CanView];
    }

    #[Test]
    #[DataProvider('guarded')]
    public function aResourceOutOfReachIsNotFoundAlikeInEveryCase(string $path, EventRole $role): void
    {
        $member = $this->member('member@example.com');
        self::onEvent($member, $this->event->getId()->toRfc4122(), $role);
        $elsewhere = $this->anEvent($this->anotherOrganisation());
        $this->signIn($member);
        $bodies = [];

        $bodies[] = $this->chatIn($this->event, [self::uris($this->event, $path)[0]]);
        self::assertResponseStatusCodeSame(404);
        $this->signIn($this->owner);
        $bodies[] = $this->chatIn($this->event, ['soirely://events/' . $elsewhere->getId()->toRfc4122() . $path]);
        self::assertResponseStatusCodeSame(404);
        $bodies[] = $this->chatIn($this->event, ['soirely://events/' . Uuid::v7()->toRfc4122() . $path]);
        self::assertResponseStatusCodeSame(404);

        self::assertSame($bodies[0], $bodies[1]);
        self::assertSame($bodies[0], $bodies[2]);
    }

    /** @return iterable<string, array{int}> */
    public static function lists(): iterable
    {
        yield 'one guest' => [1];
        yield 'as many rows as a turn may send' => [500];
        yield 'one past them' => [501];
    }

    #[Test]
    #[DataProvider('lists')]
    public function guestsInNumbersNeverSendARowANameOrAReference(int $guests): void
    {
        $this->guests($this->event, $guests);

        $body = $this->chat($this->event, self::uris($this->event, '/guests/counts'));

        self::assertResponseIsSuccessful();
        $section = $this->section();
        self::assertStringContainsString('"people": ' . $guests, $section);
        self::assertStringNotContainsString('"guests"', $section);
        self::assertStringNotContainsString('Guest 1', $section);
        self::assertNull(Regex\first_match($section, '/(?<![\p{L}\p{N}_])g\d+(?![\p{L}\p{N}_])/u'), 'no guest reference');
        self::assertSame([Str\format("counts only: %s\u{00A0}%s", Str\format_number($guests), 1 === $guests ? 'guest' : 'guests')], $body['data']['lookedAt']);
    }

    /** @return iterable<string, array{string, array<string, array<string, string>>}> */
    public static function needWordsIn(): iterable
    {
        yield 'English' => ['en', ['allergies' => ['tree_nuts' => 'Tree nuts', 'other' => 'Other allergy'], 'diet' => ['no_pork' => 'No pork', 'other' => 'Other'], 'access' => ['step_free' => 'Step-free access', 'other' => 'Other']]];
        yield 'French' => ['fr', ['allergies' => ['tree_nuts' => 'Fruits à coque', 'other' => 'Autre allergie'], 'diet' => ['no_pork' => 'Sans porc', 'other' => 'Autre'], 'access' => ['step_free' => 'Accès de plain-pied', 'other' => 'Autre']]];
    }

    /** Each need code goes with the kitchen sheet's words for it, in the turn's language, an Other in its group and never with the guest's own words for it (sc-161862). */
    #[Test]
    #[DataProvider('needWordsIn')]
    public function guestsInNumbersSendsEachNeedCodesWordsBesideItsCount(string $locale, array $words): void
    {
        $guest = $this->listed('Needs host');
        self::em()->flush();
        self::service(GuestNeedsRecord::class)->write($guest, new GuestNeeds(
            [NeedKind::Allergen->value => ['tree_nuts', 'other'], NeedKind::Diet->value => ['no_pork', 'other'], NeedKind::Access->value => ['step_free', 'other']],
            [NeedKind::Allergen->value => 'kiwi fruit', NeedKind::Diet->value => 'no garlic', NeedKind::Access->value => 'a quiet corner'],
            null,
        ), $this->owner);
        self::em()->flush();
        self::em()->clear();

        $this->client->setServerParameter('HTTP_ACCEPT_LANGUAGE', $locale);
        $this->chat($this->event, self::uris($this->event, '/guests/counts'));

        self::assertResponseIsSuccessful();
        $counts = Type\shape(['counts' => Type\dict(Type\string(), Type\mixed())], true)->coerce($this->read('/guests/counts'))['counts'];
        self::assertSame(['tree_nuts' => 1, 'other' => 1], $counts['allergies']);
        self::assertSame(['no_pork' => 1, 'other' => 1], $counts['diet']);
        self::assertSame(['step_free' => 1, 'other' => 1], $counts['access']);
        self::assertSame($words, $counts['needWords']);
        foreach (['kiwi fruit', 'no garlic', 'a quiet corner', 'Needs host'] as $typed) {
            self::assertStringNotContainsStringIgnoringCase($typed, $this->section(), 'a guest\'s own words never reach the model');
        }
    }

    #[Test]
    public function withoutGuestsManageNoNeedCodeCountOrWordsAreSent(): void
    {
        $guest = $this->listed('Needs host');
        self::em()->flush();
        self::service(GuestNeedsRecord::class)->write($guest, new GuestNeeds(
            [NeedKind::Allergen->value => ['tree_nuts'], NeedKind::Diet->value => [], NeedKind::Access->value => []],
            [NeedKind::Allergen->value => null, NeedKind::Diet->value => null, NeedKind::Access->value => null],
            null,
        ), $this->owner);
        self::em()->flush();
        self::em()->clear();
        $member = $this->member('viewer@example.com');
        self::onEvent($member, $this->event->getId()->toRfc4122(), EventRole::CanView);
        $this->signIn($member);

        $this->chat($this->event, self::uris($this->event, '/guests/counts'));

        self::assertResponseIsSuccessful();
        $section = $this->section();
        self::assertStringNotContainsString('needWords', $section);
        self::assertStringNotContainsString('tree_nuts', $section);
        self::assertStringNotContainsString('Tree nuts', $section);
    }

    #[Test]
    public function guestsInNumbersRepliesAreTheHeadcountsWithAHeldCompanionNeverCountedAsNoReply(): void
    {
        $now = new DateTimeImmutable();
        $silent = $this->listed('Silent host');
        $silent->invite(GuestInvitationMethod::Email, $now, null);
        $coming = $this->listed('Coming host');
        $coming->invite(GuestInvitationMethod::Email, $now, null);
        $coming->reply(GuestReply::Coming, $now, GuestReplySource::Host);
        $this->listed('Not yet invited');
        self::em()->persist(Guest::companionOf($silent, null, null, 1, null));
        self::em()->persist(Guest::companionOf($silent, null, null, 2, null));
        self::em()->flush();
        self::em()->clear();

        $this->chat($this->event, self::uris($this->event, '/guests/counts'));
        $reply = Type\shape(['counts' => Type\shape(['reply' => Type\dict(Type\string(), Type\int())], true)], true)->coerce($this->read('/guests/counts'))['counts']['reply'];
        $this->client->request('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/headcount');
        $headcount = Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['headcount' => Type\shape(['counts' => Type\dict(Type\string(), Type\mixed())], true)], true))['headcount']['counts'];

        self::assertSame([
            'invited' => $headcount['invited'],
            'coming' => $headcount['accepted'],
            'notComing' => $headcount['declined'],
            'maybe' => $headcount['maybe'],
            'noReply' => $headcount['awaitingReply'],
            'held' => $headcount['held'],
            'notYetInvited' => $headcount['notYetInvited'],
        ], $reply);
        self::assertSame(['invited' => 4, 'coming' => 1, 'notComing' => 0, 'maybe' => 0, 'noReply' => 1, 'held' => 2, 'notYetInvited' => 1], $reply);
    }

    #[Test]
    public function theTimelineSendsEachDateMarkedAndNoNote(): void
    {
        $this->milestone('seating.sent', '2020-01-05T09:00:00+01:00', MilestoneOwner::You, PermissionArea::Seating, done: true);
        $this->milestone('messages.saved', '2020-01-08T09:00:00+01:00', MilestoneOwner::Automatic, PermissionArea::Messages);
        $this->milestone('menu.confirm', '2020-01-10T09:00:00+01:00', MilestoneOwner::You, PermissionArea::Menu);
        $this->milestone('vendors.deposit', '2020-01-12T09:00:00+01:00', MilestoneOwner::You, PermissionArea::Vendors);
        $this->milestone('run_of_show.draft', '2030-01-14T18:00:00+01:00', MilestoneOwner::You, PermissionArea::RunOfShow);

        $this->chat($this->event, self::uris($this->event, '/timeline'));

        self::assertResponseIsSuccessful();
        $read = $this->read('/timeline');
        self::assertSame(['timeZone', 'overdue', 'dates'], Vec\keys($read));
        $dates = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($read['dates']);

        foreach ($dates as $date) {
            self::assertSame(['at', 'title', 'owner', 'area', 'link', 'standing', 'nextUp'], Vec\keys($date));
        }

        $events = '/app/events/' . $this->event->getId()->toRfc4122();
        self::assertSame([
            ['seating', 'passed', false, $events . '/seating'],
            ['messages', 'passed', false, $events . '/messages'],
            ['menu', 'overdue', true, $events . '/menu'],
            ['vendors', 'overdue', false, $events . '/dates'],
            ['events', 'upcoming', false, $events . '/dates'],
            ['run_of_show', 'upcoming', false, $events . '/schedule'],
        ], self::marks($dates));
        self::assertSame(2, $read['overdue']);
        self::assertStringNotContainsString('a note', $this->section());
    }

    #[Test]
    public function withNothingOverdueTheFirstUpcomingDateIsNextUp(): void
    {
        $this->milestone('messages.saved', '2020-01-08T09:00:00+01:00', MilestoneOwner::Automatic, PermissionArea::Messages);

        $this->chat($this->event, self::uris($this->event, '/timeline'));

        $read = $this->read('/timeline');
        self::assertSame(0, $read['overdue']);
        self::assertSame([false, true], Vec\map(Type\vec(Type\shape(['nextUp' => Type\bool()], true))->coerce($read['dates']), static fn (array $date): bool => $date['nextUp']));
    }

    #[Test]
    public function anEndedEventsOwnDateHasPassed(): void
    {
        $this->milestone('run_of_show.draft', '2030-01-14T18:00:00+01:00', MilestoneOwner::You, PermissionArea::RunOfShow);
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $event->end(new DateTimeImmutable());
        self::em()->flush();

        $this->chat($this->event, self::uris($this->event, '/timeline'));

        $events = '/app/events/' . $this->event->getId()->toRfc4122();
        self::assertSame([
            ['events', 'passed', false, $events . '/dates'],
            ['run_of_show', 'upcoming', true, $events . '/schedule'],
        ], self::marks(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->read('/timeline')['dates'])));
    }

    #[Test]
    public function messagesAndTheBudgetSendOnlyTheirNumbers(): void
    {
        $this->chat($this->event, self::uris($this->event, '/messages/counts', '/budget/totals'));

        self::assertResponseIsSuccessful();
        self::assertSame(['scheduled', 'nextGoesAt', 'bounced', 'notSent', 'heldForCredits'], Vec\keys($this->read('/messages/counts')));
        self::assertSame(['currency', 'staffPayExcluded', 'confirmed', 'potential', 'perHead', 'notPriced', 'ceiling'], Vec\keys($this->read('/budget/totals')));
    }

    #[Test]
    public function aResourceWithNothingInItIsStillReadAndListed(): void
    {
        $body = $this->chat($this->event, self::uris($this->event, '/seating-numbers', '/messages/counts', '/budget/totals'));

        self::assertResponseIsSuccessful();
        self::assertCount(3, $body['data']['lookedAt']);
        self::assertSame('no_seating_plan', $this->read('/seating-numbers')['reason']);
        self::assertSame(0, $this->read('/messages/counts')['scheduled']);
    }

    #[Test]
    public function aQuestionInOverviewIsNeverCharged(): void
    {
        $this->chat($this->event, self::uris($this->event, ...self::SIX));

        self::assertResponseIsSuccessful();
        self::em()->clear();
        self::assertSame(0, Type\int()->coerce(self::em()->getRepository(UsageRecord::class)->createQueryBuilder('u')->select('COUNT(u.id)')->getQuery()->getSingleScalarResult()));
    }

    #[Test]
    public function datesAreLabelledInEnglishAndFrenchAtNoneOneAndMany(): void
    {
        $translator = self::service(TranslatorInterface::class);
        $label = static fn (int $count, string $locale): string => $translator->trans('assistant.looked_at.timeline', ['count' => $count], null, $locale);

        self::assertSame('no dates', $label(0, 'en'));
        self::assertSame("1\u{00A0}date", $label(1, 'en'));
        self::assertSame("1,500\u{00A0}dates", $label(1500, 'en'));
        self::assertSame('aucune date', $label(0, 'fr'));
        self::assertSame("1\u{00A0}date", $label(1, 'fr'));
        self::assertSame("1\u{202F}500\u{00A0}dates", $label(1500, 'fr'));
    }

    /** @return list<string> */
    private static function uris(Event $event, string ...$paths): array
    {
        return Vec\map(Vec\values($paths), static fn (string $path): string => 'soirely://events/' . $event->getId()->toRfc4122() . $path);
    }

    /**
     * @param list<string> $resources
     *
     * @return array<string, mixed>
     */
    private function chat(Event $event, array $resources): array
    {
        $this->client->request('POST', '/api/assistant/events/' . $event->getId()->toRfc4122() . '/chat', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode([
            'context' => 'overview',
            'messages' => [['role' => 'user', 'content' => 'Summarise where we stand']],
            'resources' => $resources,
        ]));

        return Json\typed((string) $this->client->getResponse()->getContent(), Type\dict(Type\string(), Type\mixed()));
    }

    /** @param list<string> $resources */
    private function chatIn(Event $event, array $resources): mixed
    {
        return Dict\diff_by_key($this->chat($event, $resources), ['correlationId' => true]);
    }

    private function section(): string
    {
        return Type\non_empty_string()->coerce($this->lastInteraction()->getResourceContext());
    }

    /** @return array<string, mixed> */
    private function read(string $path): array
    {
        $uri = self::uris($this->event, $path)[0];
        $after = Str\after($this->section(), $uri . "\n") ?? self::fail("{$uri} was not read");
        $json = Str\before($after, "\n\n") ?? $after;

        return Json\typed($json, Type\dict(Type\string(), Type\mixed()));
    }

    private function guests(Event $event, int $count): void
    {
        foreach (Vec\range(1, $count) as $n) {
            self::em()->persist(Guest::listed($event, 'Guest ' . $n, 'guest ' . $n, null, null, null, Uuid::v4()->toRfc4122(), Str\slice(Uuid::v4()->toRfc4122(), 0, 8)));
        }

        self::em()->flush();
        self::em()->clear();
    }

    private function listed(string $name): Guest
    {
        $guest = Guest::listed($this->event, $name, Str\lowercase($name), null, null, null, Uuid::v4()->toRfc4122(), Str\slice(Uuid::v4()->toRfc4122(), 0, 8));
        self::em()->persist($guest);

        return $guest;
    }

    private function milestone(string $key, string $at, MilestoneOwner $owner, PermissionArea $area, bool $done = false): void
    {
        self::service(ScriptedMilestones::class)->add($this->event->getId()->toRfc4122(), new Milestone($key, new DateTimeImmutable($at), $key, 'a note', $owner, $area, done: $done));
    }

    /**
     * @param list<array<string, mixed>> $dates
     *
     * @return list<list<mixed>>
     */
    private static function marks(array $dates): array
    {
        return Vec\map($dates, static fn (array $date): array => [$date['area'], $date['standing'], $date['nextUp'], $date['link']]);
    }

    private function anEvent(Organisation $organisation): Event
    {
        $organisation = self::em()->find(Organisation::class, $organisation->getId()) ?? self::fail('no organisation');
        $lagos = new DateTimeZone('Africa/Lagos');
        $event = new Event($organisation, 'Ada’s Wedding', EventType::Wedding, new DateTimeImmutable('2027-03-06 14:00:00', $lagos), new DateTimeImmutable('2027-03-06 22:00:00', $lagos), 'NGN');
        self::em()->persist($event);
        self::em()->flush();

        return $event;
    }

    private function anotherOrganisation(): Organisation
    {
        $founder = $this->account('founder@example.com');
        self::onboard($founder, withOrganisation: false);
        $organisation = self::service(OrganisationFounder::class)->found($founder, 'Other Events', 'NG', 'Africa/Lagos');
        self::em()->flush();

        return $organisation;
    }

    private function account(string $address): User
    {
        return self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
    }

    private function member(string $address): User
    {
        $user = $this->account($address);
        self::onboard($user, withOrganisation: false);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Member]) ?? self::fail('no role');
        self::em()->persist(new Membership($organisation, $user, $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        return $user;
    }

    private function signIn(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }

    private function lastInteraction(): AssistantInteraction
    {
        self::em()->clear();

        return self::em()->getRepository(AssistantInteraction::class)->findOneBy([], ['occurredAt' => 'DESC', 'id' => 'DESC']) ?? self::fail('nothing recorded');
    }
}
