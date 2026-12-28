<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Guest\GuestAdder;
use App\Domain\Guest\GuestEditor;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lcobucci\JWT\Encoding\JoseEncoder;
use Lcobucci\JWT\Signer\InvalidKeyProvided;
use Lcobucci\JWT\Token\Parser;
use Lcobucci\JWT\UnencryptedToken;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Monolog\Handler\TestHandler;
use Monolog\Level;
use Monolog\Logger;
use Monolog\LogRecord;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

final class GuestsTest extends ApiTestCase
{
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string ADAEZE = 'Chief Mrs Adaeze Okonkwo-Williams';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = $this->account('owner@ire.events');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEvent($this->owner, $this->organisation);
    }

    #[Test]
    public function anEventStartsWithNobody(): void
    {
        $list = $this->as($this->owner, 'GET', $this->guests());

        self::assertSame(200, $this->statusCode());
        self::assertSame(['guests' => [], 'counts' => ['people' => 0, 'guests' => 0, 'companions' => 0], 'groups' => [], 'ungrouped' => ['people' => 0, 'guests' => 0, 'companions' => 0]], $list);
    }

    #[Test]
    public function aGuestIsKeptAsTypedNotYetInvitedAndTheirCompanionsUnderThem(): void
    {
        $body = $this->as($this->owner, 'POST', $this->guests(), [
            'fullName' => '  ' . self::ADAEZE . ' ',
            'email' => ' adaeze@example.com ',
            'mobile' => ['countryCode' => 'NG', 'number' => '0803 123 4567'],
            'companions' => [['fullName' => 'Obi Okonkwo'], ['fullName' => '  '], []],
        ]);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $guest = Type\dict(Type\string(), Type\mixed())->coerce($body['guest'] ?? null);
        self::assertSame([self::ADAEZE, 'adaeze@example.com', '+2348031234567', 'noReply', null], [$guest['fullName'], $guest['email'], $guest['mobile'], $guest['reply'], $guest['invitation']]);
        self::assertSame(
            [['Obi Okonkwo', 'notYetInvited'], [null, 'notYetInvited'], [null, 'notYetInvited']],
            Vec\map(Type\vec(Type\shape(['fullName' => Type\nullable(Type\string()), 'state' => Type\string()], true))->coerce($guest['companions']), static fn (array $companion): array => [$companion['fullName'], $companion['state']]),
        );

        $list = $this->as($this->owner, 'GET', $this->guests());
        self::assertSame(['people' => 4, 'guests' => 1, 'companions' => 3], $list['counts'] ?? null);
        self::assertSame([$guest], $list['guests'] ?? null);
    }

    #[Test]
    public function onlyTheNameIsNeeded(): void
    {
        $body = $this->as($this->owner, 'POST', $this->guests(), ['fullName' => 'Bisi', 'email' => '', 'mobile' => ['countryCode' => 'NG', 'number' => ' ']]);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $guest = Type\shape(['email' => Type\nullable(Type\string()), 'mobile' => Type\nullable(Type\string()), 'companions' => Type\vec(Type\mixed())], true)->coerce($body['guest'] ?? null);
        self::assertSame([null, null, []], [$guest['email'], $guest['mobile'], $guest['companions']]);
    }

    /** @return iterable<string, array{array<string, mixed>, array<string, string>}> */
    public static function refusals(): iterable
    {
        yield 'a blank name' => [['fullName' => '   '], ['fullName' => 'Enter their full name.']];
        yield 'a name too long' => [['fullName' => Str\repeat('a', 201)], ['fullName' => 'Shorten the name to 200 characters or fewer.']];
        yield 'a name too long in marked letters' => [['fullName' => Str\repeat("e\u{0323}\u{0300}", 201)], ['fullName' => 'Shorten the name to 200 characters or fewer.']];
        yield 'a name of one letter of many marks' => [['fullName' => 'a' . Str\repeat("\u{0301}", 800)], ['fullName' => 'Shorten the name to 200 characters or fewer.']];
        yield 'not an email address' => [['fullName' => 'Bisi', 'email' => 'bisi.example.com'], ['email' => 'That does not look like an email address. Check it has an @ and a domain.']];
        yield 'a number too short' => [['fullName' => 'Bisi', 'mobile' => ['countryCode' => 'NG', 'number' => '0803']], ['mobile' => 'That number looks too short for Nigeria. Check it and try again.']];
        yield 'a companion named too long' => [['fullName' => 'Bisi', 'companions' => [['fullName' => 'Obi'], ['fullName' => Str\repeat('b', 201)]]], ['companions[1].fullName' => 'Shorten the name to 200 characters or fewer.']];
        yield 'a companion named too long in marked letters' => [['fullName' => 'Bisi', 'companions' => [['fullName' => Str\repeat("e\u{0323}\u{0300}", 201)]]], ['companions[0].fullName' => 'Shorten the name to 200 characters or fewer.']];
        yield 'a companion named with one letter of many marks' => [['fullName' => 'Bisi', 'companions' => [['fullName' => 'a' . Str\repeat("\u{0301}", 800)]]], ['companions[0].fullName' => 'Shorten the name to 200 characters or fewer.']];
        yield 'a language Soirely does not offer' => [['fullName' => 'Bisi', 'language' => 'de'], ['language' => 'Choose English, Español, Français or Português, or leave it as Not set.']];
        yield 'eleven companions' => [['fullName' => 'Bisi', 'companions' => Vec\fill(11, [])], ['companions' => '10 companions is the most one guest can bring.']];
        yield 'everything at once' => [['fullName' => '', 'email' => 'nope', 'mobile' => ['countryCode' => 'NG', 'number' => '0803']], [
            'fullName' => 'Enter their full name.',
            'email' => 'That does not look like an email address. Check it has an @ and a domain.',
            'mobile' => 'That number looks too short for Nigeria. Check it and try again.',
        ]];
    }

    /**
     * @param array<string, mixed>  $guest
     * @param array<string, string> $expected
     */
    #[Test]
    #[DataProvider('refusals')]
    public function aGuestThatIsNotOneAddsNothing(array $guest, array $expected): void
    {
        $this->as($this->owner, 'POST', $this->guests(), $guest);

        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($expected, $this->violations());
        self::assertSame(0, $this->people());
    }

    #[Test]
    public function namesOf200LettersWithADotAndAToneOrOfEmojiAreReadBackAsTyped(): void
    {
        $composed = Str\repeat("\u{1EB9}\u{0300}", 200);
        $decomposed = Str\repeat("e\u{0323}\u{0300}", 200);
        $emoji = Str\repeat('a', 197) . "👨\u{200D}👩\u{200D}👧 🇳🇬";
        $guest = $this->add(['fullName' => $composed, 'companions' => [['fullName' => $decomposed], ['fullName' => $emoji]]]);

        $read = Type\shape(['fullName' => Type\string(), 'companions' => Type\vec(Type\shape(['fullName' => Type\nullable(Type\string())], true))], true)
            ->coerce($this->details($this->as($this->owner, 'GET', $this->guest($guest))));

        self::assertSame([$composed, $decomposed, $emoji], [$read['fullName'], ...Vec\map($read['companions'], static fn (array $companion): ?string => $companion['fullName'])]);
    }

    #[Test]
    public function aNameAlreadyOnTheListIsAskedAboutAndAddedOnlyWhenTheHostSaysSo(): void
    {
        $this->add(['fullName' => 'Adaeze Okonkwo']);

        $this->as($this->owner, 'POST', $this->guests(), ['fullName' => 'ADAÉZÉ  okonkwo', 'companions' => [[]]]);
        self::assertSame(409, $this->statusCode());
        self::assertSame('https://soirely.com/errors/guest_already_listed', $this->last()['type'] ?? null);
        self::assertSame('ADAÉZÉ  okonkwo is already on the list', $this->last()['detail'] ?? null);
        self::assertSame(1, $this->people());

        $this->add(['fullName' => 'ADAÉZÉ  okonkwo', 'companions' => [[]], 'allowDuplicate' => true]);
        self::assertSame(['people' => 3, 'guests' => 2, 'companions' => 1], $this->as($this->owner, 'GET', $this->guests())['counts'] ?? null);
    }

    #[Test]
    public function aNamedCompanionIsAlreadyOnTheList(): void
    {
        $this->add(['fullName' => 'Bisi', 'companions' => [['fullName' => 'Kemi Olatunji'], []]]);

        $this->as($this->owner, 'POST', $this->guests(), ['fullName' => 'KEMI OLATUNJI']);
        self::assertSame(409, $this->statusCode());
        self::assertSame('KEMI OLATUNJI is already on the list', $this->last()['detail'] ?? null);
        self::assertSame(3, $this->people());

        $this->add(['fullName' => 'KEMI OLATUNJI', 'allowDuplicate' => true]);
        self::assertSame(4, $this->people());
    }

    #[Test]
    public function aNameOnlyOnePersonHasSaysWhichGuestToOpen(): void
    {
        $bisi = $this->add(['fullName' => 'Bisi', 'email' => 'bisi@example.com', 'companions' => [['fullName' => 'Kemi Olatunji']]]);
        $id = Type\string()->coerce($bisi['id']);

        foreach (['BÍSI', 'kemi  olatunji'] as $name) {
            $problem = $this->as($this->owner, 'POST', $this->guests(), ['fullName' => $name, 'email' => 'nobody@example.com', 'checkContactMatches' => true]);
            self::assertSame(409, $this->statusCode());
            self::assertSame(['id' => $id], $problem['guest'] ?? null, $name);
            self::assertArrayNotHasKey('matchedFields', $problem);
        }

        $contact = $this->as($this->owner, 'POST', $this->guests(), ['fullName' => 'Bisi', 'email' => 'bisi@example.com', 'checkContactMatches' => true]);
        self::assertSame(['fullName', 'email'], $contact['matchedFields'] ?? null);
        self::assertArrayNotHasKey('guest', $contact);

        $unchecked = $this->as($this->owner, 'POST', $this->guests(), ['fullName' => 'Bisi', 'email' => 'bisi@example.com']);
        self::assertSame(409, $this->statusCode());
        self::assertArrayNotHasKey('guest', $unchecked);
        self::assertSame(2, $this->people());
    }

    #[Test]
    public function aNameTwoPeopleHaveNamesNobodyUntilOneIsRemoved(): void
    {
        $draft = ['fullName' => 'Kemi Olatunji', 'checkContactMatches' => true];
        $kemi = $this->add(['fullName' => 'Kemi Olatunji']);
        $bisi = $this->add(['fullName' => 'Bisi', 'companions' => [['fullName' => 'Kemi Olatunji']]]);

        self::assertArrayNotHasKey('guest', $this->as($this->owner, 'POST', $this->guests(), $draft));
        self::assertSame(409, $this->statusCode());

        $this->as($this->owner, 'DELETE', $this->guest($bisi));
        self::assertSame(204, $this->statusCode());
        self::assertSame(['id' => $kemi['id']], $this->as($this->owner, 'POST', $this->guests(), $draft)['guest'] ?? null);

        $this->as($this->owner, 'DELETE', $this->guest($kemi));
        self::assertSame(204, $this->statusCode());
        $this->as($this->owner, 'POST', $this->guests(), $draft);
        self::assertSame(201, $this->statusCode());
    }

    #[Test]
    public function aNameMatchIsSaidOnlyOfThisEventAndOnlyToWhoeverMayAdd(): void
    {
        $draft = ['fullName' => 'Bisi', 'checkContactMatches' => true];
        $other = $this->newEvent($this->owner, $this->organisation);
        $this->as($this->owner, 'POST', "/api/events/{$other}/guests", $draft);
        self::assertSame(201, $this->statusCode());
        $this->as($this->owner, 'POST', $this->guests(), $draft);
        self::assertSame(201, $this->statusCode());

        $reader = $this->member('name-reader@example.com', SeededRole::Member, EventRole::CanView);
        foreach ([[$reader, 403], [$this->account('name-outsider@example.com'), 404]] as [$caller, $status]) {
            $refused = $this->as($caller, 'POST', $this->guests(), $draft);
            self::assertSame($status, $this->statusCode());
            self::assertArrayNotHasKey('guest', $refused);
        }
    }

    #[Test]
    public function mobileAddWarnsWithOnlyTheMatchingFieldsAndReplaysAConfirmedParty(): void
    {
        $existing = $this->add(['fullName' => 'Email Holder', 'email' => 'Family@example.com']);
        $mobile = ['countryCode' => 'GB', 'number' => '+44 7400 123456'];
        $this->add(['fullName' => 'Mobile Holder', 'mobile' => $mobile]);
        $this->add(['fullName' => 'Shared Mobile', 'mobile' => $mobile]);
        $draft = ['fullName' => 'New Host', 'checkContactMatches' => true, 'companions' => [['fullName' => 'Their Companion']]];
        $email = ['email' => ' FAMILY@example.com '];
        $national = ['mobile' => ['countryCode' => 'GB', 'number' => '07400 123456']];
        $both = [...$draft, ...$email, ...$national];

        foreach ([
            [$draft + $email, ['email']],
            [$draft + $national, ['mobile']],
            [$both, ['email', 'mobile']],
            [[...$both, 'fullName' => 'Email Holder'], ['fullName', 'email', 'mobile']],
        ] as [$body, $fields]) {
            $problem = $this->as($this->owner, 'POST', $this->guests(), $body);
            self::assertSame(409, $this->statusCode(), Json\encode($problem));
            self::assertSame('https://soirely.com/errors/guest_already_listed', $problem['type']);
            self::assertSame($fields, $problem['matchedFields']);
            self::assertSame('These details are already on the guest list', $problem['detail']);
            self::assertArrayNotHasKey('guest', $problem);
        }

        $this->as($this->owner, 'POST', $this->guests(), [...$both, 'email' => 'not an email']);
        self::assertSame(422, $this->statusCode());
        self::assertArrayHasKey('email', $this->violations());
        self::assertSame(3, $this->people());

        $confirmed = $both + ['allowDuplicate' => true];
        $saved = $this->as($this->owner, 'POST', $this->guests(), $confirmed, key: 'confirmed-add');
        self::assertSame(201, $this->statusCode(), Json\encode($saved));
        $again = $this->as($this->owner, 'POST', $this->guests(), $confirmed, key: 'confirmed-add');
        self::assertSame(201, $this->statusCode());
        self::assertSame($saved, $again);
        self::assertSame(5, $this->people());
        $companions = Type\vec(Type\shape(['fullName' => Type\string()], true))->coerce($this->details($saved)['companions']);
        self::assertSame([['fullName' => 'Their Companion']], Vec\map($companions, static fn (array $companion): array => ['fullName' => $companion['fullName']]));
        self::assertSame($existing['email'], $this->details($this->as($this->owner, 'GET', $this->guest($existing)))['email']);

        $translator = self::service(TranslatorInterface::class);
        $reused = $this->as($this->owner, 'POST', $this->guests(), [...$confirmed, 'fullName' => 'Another Host'], key: 'confirmed-add');
        self::assertSame(422, $this->statusCode());
        self::assertSame($translator->trans('guest.idempotency_key_reused', [], 'messages', 'en'), $reused['detail']);
        foreach ([' ', Str\repeat('x', 101)] as $invalid) {
            $refusal = $this->as($this->owner, 'POST', $this->guests(), $confirmed, key: $invalid);
            self::assertSame(400, $this->statusCode());
            self::assertSame($translator->trans('guest.idempotency_key_required', [], 'messages', 'en'), $refusal['detail']);
        }
        self::assertSame(5, $this->people());

        $this->as($this->owner, 'DELETE', $this->guest($this->details($saved)));
        self::assertSame(204, $this->statusCode());
        $afterRemoval = $this->people();
        $removed = $this->as($this->owner, 'POST', $this->guests(), $confirmed, key: 'confirmed-add');
        self::assertSame(404, $this->statusCode());
        self::assertSame('Not found.', $removed['detail']);
        self::assertSame($afterRemoval, $this->people());
    }

    #[Test]
    public function aConfirmedAddWithAnExpiredKeyCreatesAnotherGuestBeforePruning(): void
    {
        $draft = ['fullName' => self::ADAEZE, 'checkContactMatches' => true, 'allowDuplicate' => true];
        $saved = $this->as($this->owner, 'POST', $this->guests(), $draft, key: 'expired-add');
        self::assertSame(201, $this->statusCode(), Json\encode($saved));
        $first = Type\string()->coerce($this->details($saved)['id']);
        self::service(Connection::class)->executeStatement("UPDATE guests SET created_at = created_at - INTERVAL '25 hours' WHERE id = :id", ['id' => $first]);
        self::em()->clear();

        $again = $this->as($this->owner, 'POST', $this->guests(), $draft, key: 'expired-add');

        self::assertSame(201, $this->statusCode(), Json\encode($again));
        self::assertNotSame($first, $this->details($again)['id']);
        self::assertSame(2, $this->people());
    }

    #[Test]
    public function contactsOnlyWarnWithinTheEventAndOnlyWhenRequested(): void
    {
        $email = ['email' => 'different-event@example.com'];
        $other = $this->newEvent($this->owner, $this->organisation);
        $this->as($this->owner, 'POST', "/api/events/{$other}/guests", ['fullName' => 'Other Event'] + $email);
        self::assertSame(201, $this->statusCode());

        $this->add(['fullName' => 'This Event', 'checkContactMatches' => true] + $email);
        $this->add(['fullName' => 'Web Guest'] + $email);

        $reader = $this->member('contact-reader@example.com', SeededRole::Member, EventRole::CanView);
        $draft = ['fullName' => 'Refused Guest', 'checkContactMatches' => true] + $email;
        $refused = $this->as($reader, 'POST', $this->guests(), $draft);
        self::assertSame(403, $this->statusCode());
        self::assertArrayNotHasKey('matchedFields', $refused);

        $outsider = $this->account('contact-outsider@example.com');
        $anotherOrganisation = self::service(OrganisationFounder::class)->found($outsider, 'Other Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $anotherEvent = $this->newEvent($outsider, $anotherOrganisation);
        $otherEmail = ['email' => 'other-organisation@example.com'];
        $this->as($outsider, 'POST', "/api/events/{$anotherEvent}/guests", ['fullName' => 'Other Organisation'] + $otherEmail);
        self::assertSame(201, $this->statusCode());
        $this->add(['fullName' => 'Local Guest', 'checkContactMatches' => true] + $otherEmail);

        $hidden = $this->as($outsider, 'POST', $this->guests(), $draft);
        self::assertSame(404, $this->statusCode());
        self::assertArrayNotHasKey('matchedFields', $hidden);
        self::assertSame(5, $this->people());
    }

    #[Test]
    public function everyAddIsAuditedWithWhoAndWhenAndNoNameOrContact(): void
    {
        $guest = $this->add(['fullName' => 'Bisi Adewale', 'email' => 'bisi@example.com', 'mobile' => ['countryCode' => 'NG', 'number' => '08031234567'], 'companions' => [['fullName' => 'Tunde Adewale']]]);

        $entries = self::em()->getRepository(AuditEntry::class)->findBy(['action' => GuestAdder::ADDED]);
        self::assertCount(2, $entries);
        self::assertContains($guest['id'], Vec\map($entries, static fn (AuditEntry $entry): string => $entry->getSubjectId()->toRfc4122()));
        foreach ($entries as $entry) {
            self::assertSame($this->owner->getId()->toRfc4122(), $entry->getActorId()?->toRfc4122());
            self::assertSame(['source' => [null, 'typed']], $entry->getChanges());
        }
    }

    #[Test]
    public function peoplePickedFromContactsAreAddedTogetherEachAuditedAsFromContacts(): void
    {
        $this->add(['fullName' => 'Kemi Olatunji']);

        $body = $this->as($this->owner, 'POST', $this->guests() . '/from-contacts', ['guests' => [
            ['fullName' => '  ' . self::ADAEZE . ' ', 'email' => 'adaeze@example.com', 'mobile' => ['countryCode' => 'NG', 'number' => '+2348031234567'], 'companions' => 2],
            ['fullName' => 'Kemi Olatunji'],
            ['fullName' => 'Lucas Moreau', 'mobile' => ['countryCode' => 'FR', 'number' => '+33 6 12 34 56 78']],
        ]]);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame(['added' => 3], $body);
        $list = $this->as($this->owner, 'GET', $this->guests());
        self::assertSame(['people' => 6, 'guests' => 4, 'companions' => 2], $list['counts'] ?? null);
        $adaeze = Iter\search(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($list['guests'] ?? []), static fn (array $one): bool => self::ADAEZE === $one['fullName']) ?? self::fail('no Adaeze');
        self::assertSame(['email' => 'adaeze@example.com', 'mobile' => '+2348031234567'], Dict\select_keys($adaeze, ['email', 'mobile']));

        $sources = Vec\map(self::em()->getRepository(AuditEntry::class)->findBy(['action' => GuestAdder::ADDED]), static fn (AuditEntry $entry): mixed => $entry->getChanges()['source'][1] ?? null);
        self::assertSame(['contacts' => 5, 'typed' => 1], Dict\sort_by_key(Dict\count_values(Vec\filter_nulls(Vec\map($sources, static fn (mixed $source): ?string => \is_string($source) ? $source : null)))));
    }

    #[Test]
    public function pastedRowsAreValidatedTogetherAndAuditedWithoutTheCopiedText(): void
    {
        $path = $this->guests() . '/from-paste';
        $rows = [
            ['fullName' => 'Kofi Mensah', 'companions' => 1],
            ['fullName' => '', 'mobile' => ['countryCode' => 'NG', 'number' => '0803 123 4567']],
        ];
        $this->as($this->owner, 'POST', $path, ['guests' => $rows]);
        self::assertSame(422, $this->statusCode());
        self::assertSame(['guests[1].fullName'], Vec\keys($this->violations()));
        self::assertSame(0, $this->people());

        $rows[1]['fullName'] = self::ADAEZE;
        $body = $this->as($this->owner, 'POST', $path, ['guests' => $rows]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame(['added' => 2], $body);
        self::assertSame(3, $this->people());

        $entries = self::em()->getRepository(AuditEntry::class)->findBy(['action' => GuestAdder::ADDED]);
        self::assertCount(3, $entries);
        foreach ($entries as $entry) {
            self::assertSame(['source' => [null, 'pasted']], $entry->getChanges());
        }
    }

    #[Test]
    public function aPickWithOneRowToFixAddsNobodyAndNamesTheRow(): void
    {
        $this->as($this->owner, 'POST', $this->guests() . '/from-contacts', ['guests' => [
            ['fullName' => 'Kofi Mensah'],
            ['fullName' => 'Ama Owusu', 'email' => 'ama@'],
            ['fullName' => ' ', 'mobile' => ['countryCode' => 'NG', 'number' => '12']],
            ['fullName' => 'Lucas Moreau', 'companions' => 1_000_000_000],
        ]]);

        self::assertSame(422, $this->statusCode());
        self::assertSame(['guests[1].email', 'guests[2].fullName', 'guests[2].mobile', 'guests[3].companions'], Vec\sort(Vec\keys($this->violations())));
        self::assertSame(0, $this->people());
    }

    #[Test]
    public function aPickOfNobodyOrMoreThan250IsRefused(): void
    {
        $this->as($this->owner, 'POST', $this->guests() . '/from-contacts', ['guests' => []]);
        self::assertSame(422, $this->statusCode());

        $this->as($this->owner, 'POST', $this->guests() . '/from-contacts', ['guests' => Vec\map(Vec\range(1, 251), static fn (int $n): array => ['fullName' => 'Picked ' . $n])]);
        self::assertSame(422, $this->statusCode());
        self::assertSame(['guests' => 'Only 250 can be added at a time. Add these, then pick the rest.'], $this->violations());
        self::assertSame(0, $this->people());
    }

    #[Test]
    public function fortyNineNigerianContactsStartNoCountAndFiftyMoreCountThemAfterTheAnswer(): void
    {
        $records = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($records);
        self::service(Connection::class)
            ->executeStatement(
                "INSERT INTO guests (id, event_id, full_name, name_key, mobile, position, created_at, updated_at, link_token, check_in_code) SELECT gen_random_uuid(), :event, 'Seeded ' || n, 'seeded ' || n, '+234803' || LPAD(n::text, 7, '0'), 0, NOW(), NOW(), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43) FROM generate_series(1, 150) AS n",
                ['event' => $this->eventId],
            );

        $this->as($this->owner, 'POST', $this->guests() . '/from-contacts', ['guests' => $this->nigerianContacts(151, 49)]);
        self::assertSame(201, $this->statusCode());
        self::assertSame([], $this->nigeriaAlerts($records));

        $this->as($this->owner, 'POST', $this->guests() . '/from-contacts', ['guests' => $this->nigerianContacts(200, 50)]);
        self::assertSame(201, $this->statusCode());
        self::assertSame(['People in Nigeria on guest lists are at 249; at 200 Soirely Ltd is of major importance to the NDPC (sc-127912).'], $this->nigeriaAlerts($records));
    }

    #[Test]
    public function addingReviewedGuestsAndReadingTheRoomNeedGuestsManage(): void
    {
        $viewer = $this->member('viewer@ire.events', SeededRole::Member, EventRole::CanView);

        $this->as($viewer, 'POST', $this->guests() . '/from-contacts', ['guests' => [['fullName' => 'Kofi Mensah']]]);
        self::assertSame(403, $this->statusCode());
        $this->as($viewer, 'POST', $this->guests() . '/from-paste', ['guests' => [['fullName' => 'Kofi Mensah']]]);
        self::assertSame(403, $this->statusCode());
        $this->as($viewer, 'GET', $this->guests() . '/room');
        self::assertSame(403, $this->statusCode());
        self::assertSame(0, $this->people());
    }

    #[Test]
    public function aGuestAddedWhileTheHubIsDownIsKeptAndAnsweredAsUsual(): void
    {
        self::service(RecordingHub::class)->failuresLeft = 2;

        $guest = $this->add(['fullName' => 'Bisi']);

        self::assertSame('Bisi', $guest['fullName'] ?? null);
        self::assertSame(1, $this->people());
    }

    #[Test]
    public function aGuestAddedWhileNoUpdateCanBeSignedIsKeptAnsweredAsUsualAndLoggedOnceAnUpdate(): void
    {
        $hub = self::service(RecordingHub::class);
        $hub->published = [];
        $usual = $this->add(['fullName' => 'Kemi']);
        $updates = Iter\count($hub->published);
        $records = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($records);
        $hub->breaksWith = InvalidKeyProvided::tooShort(256, 72);

        $guest = $this->add(['fullName' => 'Bisi']);

        self::assertSame(Vec\keys($usual), Vec\keys($guest));
        $listed = Type\vec(Type\shape(['id' => Type\string()], true))->coerce($this->as($this->owner, 'GET', $this->guests())['guests'] ?? []);
        self::assertCount(1, Vec\filter($listed, static fn (array $one): bool => $one['id'] === $guest['id']));
        $errors = Vec\filter($records->getRecords(), static fn (LogRecord $record): bool => Level::Error === $record->level);
        self::assertCount($updates, $errors);

        foreach ($errors as $error) {
            self::assertSame(['topic', 'exception'], Vec\keys($error->context));
            self::assertSame(InvalidKeyProvided::class, $error->context['exception']);
        }
    }

    #[Test]
    public function anAddRefusedWhileNoUpdateCanBeSignedIsRefusedAsUsualAndAddsNobody(): void
    {
        $viewer = $this->member('ada@ire.events', SeededRole::Member, EventRole::CanView);
        $refused = fn (): array => Dict\filter_keys($this->as($viewer, 'POST', $this->guests(), ['fullName' => 'Bisi']), static fn (string $key): bool => 'correlationId' !== $key);
        $usual = $refused();
        self::service(RecordingHub::class)->breaksWith = InvalidKeyProvided::tooShort(256, 72);

        self::assertSame($usual, $refused());
        self::assertSame(403, $this->statusCode());
        self::assertSame(0, $this->people());
    }

    #[Test]
    public function eachAddIsPublishedAsTheWholeList(): void
    {
        $this->add(['fullName' => 'Bisi']);

        $update = self::service(RecordingHub::class)->lastOn('events/' . $this->eventId . '/guests') ?? self::fail('nothing published');
        self::assertSame(['events/' . $this->eventId . '/guests'], $update->getTopics());
        self::assertTrue($update->isPrivate());
        $viewer = $this->member('ada@ire.events', SeededRole::Member, EventRole::CanView);
        self::assertSame($this->as($viewer, 'GET', $this->guests()), Json\decode($update->getData()));
    }

    #[Test]
    public function aSubscriptionNamesThisEventsListHeadcountAndForSeatingReadItsPlan(): void
    {
        $body = $this->as($this->owner, 'POST', $this->guests() . '/subscriptions');

        self::assertSame(200, $this->statusCode());
        $token = new Parser(new JoseEncoder())->parse(Type\non_empty_string()->coerce($body['token'] ?? null));
        self::assertInstanceOf(UnencryptedToken::class, $token);
        self::assertSame(['subscribe' => ['events/' . $this->eventId . '/guests', 'events/' . $this->eventId . '/headcount', 'events/' . $this->eventId . '/check-in', 'events/' . $this->eventId . '/seating']], $token->claims()->get('mercure'));
    }

    /** @return iterable<string, array{EventRole}> */
    public static function rolesThatCannotAdd(): iterable
    {
        yield 'Can view' => [EventRole::CanView];
        yield 'Can check guests in' => [EventRole::CanCheckIn];
    }

    #[Test]
    #[DataProvider('rolesThatCannotAdd')]
    public function onlyGuestsManageAdds(EventRole $role): void
    {
        $viewer = $this->member('ada@ire.events', SeededRole::Member, $role);

        $this->as($viewer, 'POST', $this->guests(), ['fullName' => 'Bisi']);

        self::assertSame(403, $this->statusCode());
        self::assertSame(0, $this->people());
    }

    #[Test]
    public function anotherOrganisationsEventAndOneThatDoesNotExistAreTheSameNotFound(): void
    {
        $guest = $this->add(['fullName' => 'Ngozi Eze']);
        $stranger = $this->account('stranger@else.where');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();

        $answers = [];
        foreach ([$this->guests(), '/api/events/0193f5a8-0000-7000-8000-000000000000/guests'] as $path) {
            foreach (['GET' => null, 'POST' => ['fullName' => 'Bisi']] as $method => $body) {
                $this->as($stranger, $method, $path, $body);
                $answers[] = [$this->statusCode(), $this->last()['type'] ?? null, $this->last()['detail'] ?? null];
            }
        }
        foreach (['GET' => null, 'PUT' => ['fullName' => 'Bisi']] as $method => $body) {
            $this->as($stranger, $method, $this->guest($guest), $body, '"1"');
            $answers[] = [$this->statusCode(), $this->last()['type'] ?? null, $this->last()['detail'] ?? null];
        }

        self::assertSame(404, $answers[0][0]);
        self::assertSame(Vec\fill(6, $answers[0]), $answers);
        self::assertSame(1, $this->people());
        $details = $this->details($this->as($this->owner, 'GET', $this->guest($guest)));
        self::assertSame('Ngozi Eze', $details['fullName']);
    }

    #[Test]
    public function aGuestsDetailsSayWhenAndByWhomTheyWereAddedWithAnETag(): void
    {
        $guest = $this->add(['fullName' => 'Bisi Adewale', 'email' => 'bisi@example.com', 'companions' => [['fullName' => 'Tunde Adewale'], []]]);

        $body = $this->as($this->owner, 'GET', $this->guest($guest));

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertSame('"1"', $this->client->getResponse()->headers->get('ETag'));
        $details = $this->details($body);
        self::assertSame(['Bisi Adewale', 'bisi@example.com', null, 'noReply'], [$details['fullName'], $details['email'], $details['mobile'], $details['reply']]);
        self::assertSame($guest['companions'], $details['companions']);
        $added = Type\shape(['at' => Type\string(), 'by' => Type\nullable(Type\string())])->coerce($details['added']);
        self::assertSame('Person', $added['by']);
        self::assertNotFalse(DateTimeImmutable::createFromFormat(\DATE_ATOM, $added['at']));
    }

    #[Test]
    public function withGuestsReadAloneTheListAndTheDetailsLeaveOutEmailAndMobile(): void
    {
        $guest = $this->add(['fullName' => 'Bisi', 'email' => 'bisi@example.com', 'mobile' => ['countryCode' => 'NG', 'number' => '08031234567']]);

        foreach ([EventRole::CanView, EventRole::CanCheckIn] as $index => $role) {
            $viewer = $this->member("viewer{$index}@ire.events", SeededRole::Member, $role);

            $row = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($viewer, 'GET', $this->guests())['guests'] ?? null)[0] ?? [];
            $details = $this->details($this->as($viewer, 'GET', $this->guest($guest)));

            self::assertSame(200, $this->statusCode());
            foreach ([$row, $details] as $answer) {
                self::assertArrayNotHasKey('email', $answer);
                self::assertArrayNotHasKey('mobile', $answer);
                self::assertArrayNotHasKey('language', $answer);
                self::assertArrayNotHasKey('chosenLanguage', $answer);
                self::assertArrayNotHasKey('messageLanguage', $answer);
                self::assertSame('Bisi', $answer['fullName'] ?? null);
            }
        }
    }

    #[Test]
    public function aSaveCorrectsTheGuestAndTheirCompanionsAndRaisesTheVersion(): void
    {
        $guest = $this->add(['fullName' => 'Bisi Adewal', 'email' => 'bisi@example.com', 'companions' => [['fullName' => 'Tunde'], [], ['fullName' => 'Gone']]]);
        [$tunde, $unnamed] = $this->companionIds($guest);

        $body = $this->as($this->owner, 'PUT', $this->guest($guest), [
            'fullName' => 'Bisi Adewale',
            'email' => '',
            'mobile' => ['countryCode' => 'NG', 'number' => '0803 123 4567'],
            'companions' => [['id' => $unnamed, 'fullName' => 'Chidi Adewale'], ['id' => $tunde, 'fullName' => 'Tunde Adewale'], ['fullName' => 'Ngozi']],
        ], '"1"');

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertSame('"2"', $this->client->getResponse()->headers->get('ETag'));
        $details = $this->details($body);
        self::assertSame(['Bisi Adewale', null, '+2348031234567'], [$details['fullName'], $details['email'], $details['mobile']]);
        $companions = Type\vec(Type\shape(['id' => Type\string(), 'fullName' => Type\nullable(Type\string())], true))->coerce($details['companions']);
        self::assertSame(['Chidi Adewale', 'Tunde Adewale', 'Ngozi'], Vec\map($companions, static fn (array $one): ?string => $one['fullName']));
        self::assertSame([$unnamed, $tunde], [$companions[0]['id'], $companions[1]['id']]);
        self::assertSame(4, $this->people());
        self::assertSame($this->details($body), $this->details($this->as($this->owner, 'GET', $this->guest($guest))));
    }

    #[Test]
    public function theHostsLanguageIsKeptOnAddAndSaveAndASaveWithoutItLeavesItAsItWas(): void
    {
        $added = $this->add(['fullName' => 'Inês Duarte', 'language' => 'pt']);
        self::assertSame(['pt', null, 'pt'], [$added['language'], $added['chosenLanguage'], $added['messageLanguage']]);

        $this->as($this->owner, 'PUT', $this->guest($added), ['fullName' => 'Inês Duarte Silva'], '"1"');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('pt', $this->details($this->last())['language']);

        $this->as($this->owner, 'PUT', $this->guest($added), ['fullName' => 'Inês Duarte Silva', 'language' => null], '"2"');
        $details = $this->details($this->last());
        self::assertSame([null, 'en'], [$details['language'], $details['messageLanguage']]);
        self::assertSame('"3"', $this->client->getResponse()->headers->get('ETag'));
    }

    #[Test]
    public function aSaveIsAuditedByTheFieldsItChangedAndHoldsNoneOfTheirValues(): void
    {
        $guest = $this->add(['fullName' => 'Bisi Adewal', 'email' => 'bisi@example.com', 'mobile' => ['countryCode' => 'NG', 'number' => '08031234567'], 'companions' => [['fullName' => 'Tunde']]]);
        [$tunde] = $this->companionIds($guest);

        $this->as($this->owner, 'PUT', $this->guest($guest), [
            'fullName' => 'Bisi Adewale',
            'email' => 'bisi.adewale@example.com',
            'mobile' => ['countryCode' => 'NG', 'number' => '08031234567'],
            'companions' => [['id' => $tunde, 'fullName' => 'Tunde Adewale']],
        ], '"1"');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $entries = self::em()->getRepository(AuditEntry::class)->findBy(['action' => GuestEditor::UPDATED]);
        self::assertCount(1, $entries);
        self::assertSame($guest['id'], $entries[0]->getSubjectId()->toRfc4122());
        self::assertSame($this->owner->getId()->toRfc4122(), $entries[0]->getActorId()?->toRfc4122());
        self::assertSame(['fullName' => [null, null], 'email' => [null, null], 'companions' => [null, null]], $entries[0]->getChanges());
        $recorded = Json\encode($entries[0]->getChanges());
        foreach (['Bisi', 'Tunde', 'example.com', '803'] as $value) {
            self::assertStringNotContainsString($value, $recorded);
        }
    }

    #[Test]
    public function aSaveWithNothingChangedWritesNothing(): void
    {
        $guest = $this->add(['fullName' => 'Bisi', 'email' => 'bisi@example.com', 'companions' => [['fullName' => 'Tunde']]]);
        [$tunde] = $this->companionIds($guest);

        $this->as($this->owner, 'PUT', $this->guest($guest), ['fullName' => ' Bisi ', 'email' => 'bisi@example.com', 'companions' => [['id' => $tunde, 'fullName' => 'Tunde']]], '"1"');

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('"1"', $this->client->getResponse()->headers->get('ETag'));
        self::assertSame([], self::em()->getRepository(AuditEntry::class)->findBy(['action' => GuestEditor::UPDATED]));
    }

    #[Test]
    public function aSaveWithoutIfMatchIs428AndOneAgainstAnOlderVersionIs412(): void
    {
        $guest = $this->add(['fullName' => 'Bisi']);

        $this->as($this->owner, 'PUT', $this->guest($guest), ['fullName' => 'Bisi Adewale']);
        self::assertSame(428, $this->statusCode());

        $this->as($this->owner, 'PUT', $this->guest($guest), ['fullName' => 'Bisi Adewale'], '"1"');
        self::assertSame(200, $this->statusCode());

        $this->as($this->owner, 'PUT', $this->guest($guest), ['fullName' => 'Bisi Okafor'], '"1"');
        self::assertSame(412, $this->statusCode());
        self::assertSame('Bisi Adewale', $this->details($this->as($this->owner, 'GET', $this->guest($guest)))['fullName']);
    }

    #[Test]
    public function aNewNameAlreadyOnTheListIsAskedAboutAndTheGuestsOwnIsNot(): void
    {
        $this->add(['fullName' => 'Adaeze Okonkwo']);
        $guest = $this->add(['fullName' => 'Bisi']);

        $this->as($this->owner, 'PUT', $this->guest($guest), ['fullName' => 'adaeze okonkwo'], '"1"');
        self::assertSame(409, $this->statusCode());
        self::assertSame('https://soirely.com/errors/guest_already_listed', $this->last()['type'] ?? null);

        $this->as($this->owner, 'PUT', $this->guest($guest), ['fullName' => 'adaeze okonkwo', 'allowDuplicate' => true], '"1"');
        self::assertSame(200, $this->statusCode());

        $this->as($this->owner, 'PUT', $this->guest($guest), ['fullName' => 'Adaeze Okonkwo'], '"2"');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /**
     * @param array<string, mixed>  $guest
     * @param array<string, string> $expected
     */
    #[Test]
    #[DataProvider('refusals')]
    public function aSaveThatIsNotAGuestChangesNothing(array $guest, array $expected): void
    {
        $listed = $this->add(['fullName' => 'Bisi']);

        $this->as($this->owner, 'PUT', $this->guest($listed), $guest, '"1"');

        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($expected, $this->violations());
        self::assertSame('Bisi', $this->details($this->as($this->owner, 'GET', $this->guest($listed)))['fullName']);
    }

    #[Test]
    public function aCompanionOfAnotherGuestIsNotOneToKeep(): void
    {
        $other = $this->add(['fullName' => 'Adaeze', 'companions' => [['fullName' => 'Obi']]]);
        $guest = $this->add(['fullName' => 'Bisi']);

        $this->as($this->owner, 'PUT', $this->guest($guest), ['fullName' => 'Bisi', 'companions' => [['id' => $this->companionIds($other)[0], 'fullName' => 'Obi']]], '"1"');

        self::assertSame(422, $this->statusCode());
        self::assertSame(['companions[0].id' => 'That companion is not with this guest. Open the guest again.'], $this->violations());
        self::assertSame(3, $this->people());
    }

    #[Test]
    #[DataProvider('rolesThatCannotAdd')]
    public function onlyGuestsManageSaves(EventRole $role): void
    {
        $guest = $this->add(['fullName' => 'Bisi']);
        $viewer = $this->member('ada@ire.events', SeededRole::Member, $role);

        $this->as($viewer, 'PUT', $this->guest($guest), ['fullName' => 'Bisi Adewale'], '"1"');

        self::assertSame(403, $this->statusCode());
        self::assertSame('Bisi', $this->details($this->as($this->owner, 'GET', $this->guest($guest)))['fullName']);
    }

    #[Test]
    public function aCompanionAnotherEventsGuestAndOneRemovedAreNotFound(): void
    {
        $guest = $this->add(['fullName' => 'Bisi', 'companions' => [['fullName' => 'Tunde']]]);
        $elsewhere = $this->newEvent($this->owner, $this->organisation);
        $paths = [
            $this->guests() . '/' . $this->companionIds($guest)[0],
            '/api/events/' . $elsewhere . '/guests/' . Type\string()->coerce($guest['id']),
            $this->guests() . '/0193f5a8-0000-7000-8000-000000000000',
            $this->guests() . '/not-an-id',
        ];

        foreach ($paths as $path) {
            $this->as($this->owner, 'GET', $path);
            self::assertSame(404, $this->statusCode(), $path);
            $this->as($this->owner, 'PUT', $path, ['fullName' => 'Bisi'], '"1"');
            self::assertSame(404, $this->statusCode(), $path);
        }
    }

    #[Test]
    public function eachSaveIsPublishedAsTheWholeListWithoutContacts(): void
    {
        $guest = $this->add(['fullName' => 'Bisi', 'email' => 'bisi@example.com']);
        $published = Iter\count(self::service(RecordingHub::class)->published);

        $this->as($this->owner, 'PUT', $this->guest($guest), ['fullName' => 'Bisi Adewale', 'email' => 'bisi@example.com'], '"1"');

        $hub = self::service(RecordingHub::class);
        self::assertCount($published + 4, $hub->published);
        self::assertNotNull($hub->lastOn('events/' . $this->eventId . '/seating'), 'the room\'s numbers move with the list (sc-103)');
        self::assertNotNull($hub->lastOn('events/' . $this->eventId . '/seating/notes'), 'the notes book reads the names and access needs again (sc-4010)');
        $update = $hub->lastOn('events/' . $this->eventId . '/guests') ?? self::fail('nothing published');
        self::assertStringNotContainsString('bisi@example.com', $update->getData());
        self::assertStringContainsString('Bisi Adewale', $update->getData());
    }

    /**
     * @param array<string, mixed> $guest
     *
     * @return array<string, mixed>
     */
    private function add(array $guest): array
    {
        $body = $this->as($this->owner, 'POST', $this->guests(), $guest);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\dict(Type\string(), Type\mixed())->coerce($body['guest'] ?? null);
    }

    /** @return list<array<string, mixed>> */
    private function nigerianContacts(int $from, int $count): array
    {
        return Vec\map(Vec\range($from, $from + $count - 1), static fn (int $n): array => [
            'fullName' => 'Picked ' . $n,
            'mobile' => ['countryCode' => 'NG', 'number' => Str\format('+234803%07d', $n)],
        ]);
    }

    /** @return list<string> */
    private function nigeriaAlerts(TestHandler $records): array
    {
        return Vec\map(
            Vec\filter($records->getRecords(), static fn (LogRecord $record): bool => 'people_in_nigeria' === ($record->context['symptom'] ?? null)),
            static fn (LogRecord $record): string => $record->message,
        );
    }

    private function people(): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM guests'));
    }

    private function newEvent(User $by, Organisation $organisation): string
    {
        $body = $this->as($by, 'POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2026-11-14T16:00',
            'endsAt' => '2026-11-15T02:00',
        ]);
        self::assertSame(201, $this->statusCode());

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function guests(): string
    {
        return '/api/events/' . $this->eventId . '/guests';
    }

    /** @param array<string, mixed> $guest */
    private function guest(array $guest): string
    {
        return $this->guests() . '/' . Type\string()->coerce($guest['id'] ?? null);
    }

    /**
     * @param array<string, mixed> $guest
     *
     * @return list<string>
     */
    private function companionIds(array $guest): array
    {
        return Vec\map(Type\vec(Type\shape(['id' => Type\string()], true))->coerce($guest['companions'] ?? []), static fn (array $one): string => $one['id']);
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function details(array $body): array
    {
        return Type\dict(Type\string(), Type\mixed())->coerce($body['guest'] ?? null);
    }

    /** @return array<string, string> */
    private function violations(): array
    {
        $violations = Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($this->last()['violations'] ?? []);
        $byPath = [];

        foreach ($violations as $violation) {
            $byPath[$violation['propertyPath']] = $violation['message'];
        }

        return $byPath;
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, SeededRole $seeded, ?EventRole $on): User
    {
        $user = $this->account($address);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        if (null !== $on) {
            self::onEvent($user, $this->eventId, $on);
        }

        return $user;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null, ?string $ifMatch = null, ?string $key = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            ...null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch],
            ...null === $key ? [] : ['HTTP_IDEMPOTENCY_KEY' => $key],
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
