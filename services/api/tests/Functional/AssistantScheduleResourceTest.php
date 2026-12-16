<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\Reference\GuestReferences;
use App\AI\Reference\NameSwap;
use App\AI\Reference\ReadableGuest;
use App\AI\Resource\Reading;
use App\AI\Resource\Resolver;
use App\AI\Resource\ResourceContent;
use App\AI\Resource\ResourceReader;
use App\AI\Resource\ResourceRegistry;
use App\AI\Tool\ToolScope;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\ScheduleItem;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\EventType;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Http\Exception\ApiException;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use DateTimeZone;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Translation\TranslatorBagInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The running order reaches the model as the Schedule page shows it, without the Note for the owner, and only for a person who may read it (sc-3995). */
final class AssistantScheduleResourceTest extends ApiTestCase
{
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string TEMPLATE = 'soirely://events/{eventId}/schedule';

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
    }

    #[Test]
    public function eachItemReachesTheModelWithExactlyTheseKeysAndNoNote(): void
    {
        $this->anItem('Speeches', '2027-03-06 19:10', 20, 'Main hall', 'Uncle Bayo', 'MC', 'Keep it short, he rambles', fixedTime: true);

        $read = $this->read($this->owner);
        $items = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($read->data['items']);

        self::assertSame('Africa/Lagos', $read->data['timeZone']);
        self::assertCount(1, $items);
        self::assertSame(['id', 'version', 'startsAt', 'lengthMinutes', 'title', 'place', 'ownerName', 'ownerRole', 'fixedTime', 'showToGuests'], Vec\keys($items[0]));
        self::assertSame('2027-03-06T19:10:00+01:00', $items[0]['startsAt'], 'in the event’s time zone');
        self::assertSame(20, $items[0]['lengthMinutes']);
        self::assertTrue($items[0]['fixedTime']);
        self::assertFalse($items[0]['showToGuests']);
        self::assertStringNotContainsString('rambles', \json_encode($read->data, \JSON_THROW_ON_ERROR));
    }

    #[Test]
    public function anOwnerWhoIsAGuestGoesAsTheirReference(): void
    {
        $this->anItem('First dance', '2027-03-06 20:00', 10, null, 'Adaeze Okafor', 'Bride', null);
        $guestId = Uuid::v7();
        $references = self::service(GuestReferences::class)->open($this->owner, $this->organisation->getId(), null);
        $names = new NameSwap([$guestId->toRfc4122() => new ReadableGuest($guestId, $this->event->getId(), 'Adaeze Okafor', null)], $references);

        $section = ResourceReader::section(['soirely://events/' . $this->event->getId()->toRfc4122() . '/schedule' => $this->read($this->owner)->data], $names);

        self::assertStringNotContainsString('Adaeze', $section);
        self::assertStringContainsString('"ownerName": "' . $references->of($guestId, $this->event->getId()) . '"', $section);
    }

    /** A member without run_of_show.read, another organisation's event and one that does not exist are refused alike (sc-79). */
    #[Test]
    public function outOfReachIsNotFoundAndEveryCaseReadsTheSame(): void
    {
        $floor = $this->member('floor@example.com');
        self::onEvent($floor, $this->event->getId()->toRfc4122(), EventRole::CanWorkFloor);
        $elsewhere = $this->anEvent($this->anotherOrganisation());

        $refusals = [
            $this->refusal($floor, $this->event->getId()),
            $this->refusal($this->owner, $elsewhere->getId()),
            $this->refusal($this->owner, Uuid::v7()),
        ];

        self::assertSame(ErrorCode::NotFound, $refusals[0][0]);
        self::assertSame('access.not_found', $refusals[0][1]);
        self::assertSame($refusals[0], $refusals[1]);
        self::assertSame($refusals[0], $refusals[2]);
    }

    #[Test]
    public function aReaderWithRunOfShowReadOnlyReadsIt(): void
    {
        $viewer = $this->member('viewer@example.com');
        self::onEvent($viewer, $this->event->getId()->toRfc4122(), EventRole::CanView);
        $this->anItem('Doors open', '2027-03-06 14:00', 30, null, null, null, null);

        self::assertSame(['count' => 1], $this->read($viewer)->parameters);
    }

    /** @return iterable<string, array{int, string}> */
    public static function englishLabels(): iterable
    {
        yield 'none' => [0, 'no schedule items'];
        yield 'one' => [1, "1\u{00A0}schedule item"];
        yield 'many' => [1200, "1,200\u{00A0}schedule items"];
    }

    #[Test]
    #[DataProvider('englishLabels')]
    public function lookedAtCountsTheItemsInEnglish(int $count, string $label): void
    {
        self::assertSame($label, $this->lookedAt('en', $count));
    }

    /** The words are [l10n]'s to change, so only the branches and the grouping are pinned here. */
    #[Test]
    public function lookedAtCountsTheItemsInFrench(): void
    {
        self::assertSame('aucun élément du programme', $this->lookedAt('fr', 0));
        self::assertSame("1\u{00A0}élément du programme", $this->lookedAt('fr', 1));
        self::assertSame("2\u{00A0}éléments du programme", $this->lookedAt('fr', 2));
        self::assertSame("1\u{202F}200\u{00A0}éléments du programme", $this->lookedAt('fr', 1200));
    }

    private function lookedAt(string $locale, int $count): string
    {
        return self::service(TranslatorInterface::class)->trans('assistant.looked_at.schedule', ['count' => $count], null, $locale);
    }

    #[Test]
    public function theResourceIsRegisteredWithItsPermissionAndLabelInEveryCatalogue(): void
    {
        $resolver = $this->resolver();
        $translator = self::serviceById('translator', TranslatorBagInterface::class);

        self::assertSame('run_of_show.read', $resolver->declaration->permission->value);

        foreach (['en', 'es', 'fr', 'pt'] as $locale) {
            self::assertTrue($translator->getCatalogue($locale)->defines('assistant.looked_at.schedule', 'messages+intl-icu'), $locale);
        }
    }

    private function read(User $user): ResourceContent
    {
        $resolver = $this->resolver();
        $scope = new ToolScope($user, $this->organisation->getId(), $this->event->getId());
        $references = self::service(GuestReferences::class)->open($user, $this->organisation->getId(), null);

        return $resolver->read($scope, new Reading($references, readsNeedCodes: false, locale: 'en'), ['eventId' => $this->event->getId()]);
    }

    /** @return array{ErrorCode, string} what it was refused as, and the key */
    private function refusal(User $user, Uuid $eventId): array
    {
        $scope = new ToolScope($user, $this->organisation->getId(), null);
        $references = self::service(GuestReferences::class)->open($user, $this->organisation->getId(), null);

        try {
            $this->resolver()->read($scope, new Reading($references, readsNeedCodes: false, locale: 'en'), ['eventId' => $eventId]);
        } catch (ApiException $e) {
            return [$e->errorCode, $e->getMessage()];
        }

        self::fail('it was read');
    }

    private function resolver(): Resolver
    {
        return self::service(ResourceRegistry::class)->all()[self::TEMPLATE] ?? self::fail('no schedule resource');
    }

    private function anItem(string $title, string $wall, ?int $length, ?string $place, ?string $owner, ?string $role, ?string $note, bool $fixedTime = false): ScheduleItem
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $startsAt = new DateTimeImmutable($wall . ':00Z');
        $item = new ScheduleItem($event, $title, $startsAt, null);
        $item->describe($title, $startsAt, $length, $place, $owner, $role, $note, $fixedTime, false, null);
        self::em()->persist($item);
        self::em()->flush();

        return $item;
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
}
