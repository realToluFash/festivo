<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Enquiry\EnquiryEditor;
use App\Domain\Organisation\Members\MemberActions;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\SeededRole;
use App\Repository\MembershipRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

final class EnquiriesTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->owner, $this->organisation] = $this->organisation('folake@ire.events', 'Ìrè Events');
        $this->moveTo(Plan::Enterprise);
    }

    #[Test]
    public function aFreeOrganisationIsRefusedEveryRouteAndItsPlanDoesNotListEnquiries(): void
    {
        $this->moveTo(Plan::Free);
        $this->signIn($this->owner);
        $planName = Plan::Solo->label(self::service(TranslatorInterface::class), 'en');

        foreach ([['GET', ''], ['POST', ''], ['GET', '/assignees'], ['POST', '/same-client'], ['GET', '/01890000-0000-7000-8000-000000000000']] as [$method, $tail]) {
            $body = $this->send($method, $this->path() . $tail, 'POST' === $method ? ['clientName' => 'Ada', 'phoneNumber' => '0803 123 4567', 'phoneCountryCode' => 'NG'] : null);
            self::assertResponseStatusCodeSame(403, $method . ' ' . $tail);
            self::assertSame([ErrorCode::PlanRequired->type(), PlanFeature::Enquiries->value], [$body['type'], $body['feature']], $method . ' ' . $tail);
            self::assertSame(Plan::Solo->value, $body['availableOn'] ?? null);
            self::assertStringContainsString($planName, Type\string()->coerce($body['detail'] ?? null));
        }

        $organisations = Type\shape(['organisations' => Type\vec(Type\shape(['features' => Type\vec(Type\string())], true))], true)->coerce($this->send('GET', '/api/orgs'));
        self::assertNotContains('enquiries', $organisations['organisations'][0]['features']);
    }

    /** sc-189541 */
    #[Test]
    public function aFreeOrganisationsRefusalNamesSoloInTheReadersLanguage(): void
    {
        $this->moveTo(Plan::Free);
        $this->signIn($this->owner);
        $worded = ['en' => 'Available on Solo.', 'es' => 'Disponible con el plan Solo.', 'fr' => 'Disponible avec le forfait Solo.', 'pt' => 'Disponível no plano Solo.'];

        foreach ($worded as $locale => $detail) {
            foreach (['GET' => null, 'POST' => ['clientName' => 'Ada', 'phoneNumber' => '0803 123 4567', 'phoneCountryCode' => 'NG']] as $method => $body) {
                $this->client->request($method, $this->path(), server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => $locale], content: null === $body ? null : Json\encode($body));
                $answer = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode((string) $this->client->getResponse()->getContent()));

                self::assertResponseStatusCodeSame(403, $method . ' ' . $locale);
                self::assertSame(
                    [ErrorCode::PlanRequired->type(), PlanFeature::Enquiries->value, Plan::Solo->value, $detail],
                    [$answer['type'] ?? null, $answer['feature'] ?? null, $answer['availableOn'] ?? null, $answer['detail'] ?? null],
                    $method . ' ' . $locale,
                );
            }
        }
    }

    #[Test]
    public function anOrganisationMovedToFreeKeepsItsEnquiriesAndShowsThemAgainBackOnEnterprise(): void
    {
        $this->signIn($this->owner);
        $id = $this->create(['clientName' => 'Bisi Adeyemi', 'phoneNumber' => '0803 123 4567', 'phoneCountryCode' => 'NG'])['id'];

        $organisations = Type\shape(['organisations' => Type\vec(Type\shape(['features' => Type\vec(Type\string())], true))], true)->coerce($this->send('GET', '/api/orgs'));
        self::assertContains('enquiries', $organisations['organisations'][0]['features']);

        $this->moveTo(Plan::Free);
        $this->send('GET', $this->path() . '/' . $id);
        self::assertResponseStatusCodeSame(403);

        $this->moveTo(Plan::Enterprise);
        $shown = $this->send('GET', $this->path() . '/' . $id);
        self::assertResponseIsSuccessful();
        self::assertSame(['Bisi Adeyemi', '+2348031234567'], [$shown['clientName'], Type\shape(['number' => Type\string()], true)->coerce($shown['phone'])['number']]);
    }

    #[Test]
    public function aMemberCreatesOneAssignedToThemSeesOnlyTheirOwnAndIsToldAnotherIsNotThere(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $this->signIn($this->owner);
        $owners = $this->create(['clientName' => 'Bisi Adeyemi', 'email' => 'bisi@example.com']);

        $this->signIn($member);
        $own = $this->create(['clientName' => 'Chidi Okafor', 'email' => 'chidi@example.com', 'assignedTo' => $this->membershipOf($this->owner)->getId()->toRfc4122()]);
        $assigned = Type\shape(['name' => Type\string(), 'you' => Type\bool()], true)->coerce($own['assignedTo']);
        self::assertSame(['Kemi Bello', true], [$assigned['name'], $assigned['you']]);
        self::assertSame(['edit' => true, 'assign' => false, 'delete' => false, 'book' => true, 'chooseLeader' => false, 'createEvent' => false], $own['may']);

        $list = $this->send('GET', $this->path());
        self::assertSame(['Chidi Okafor'], $this->names($list));
        self::assertSame(['open' => 1, 'won' => 0, 'lost' => 0], $list['counts']);
        self::assertSame(['Chidi Okafor'], $this->names($this->send('GET', $this->path() . '?mine=0')));

        foreach ([['GET', ''], ['PATCH', ''], ['POST', '/notes'], ['POST', '/close'], ['POST', '/reopen']] as [$method, $tail]) {
            $body = $this->send($method, $this->path() . '/' . $owners['id'] . $tail, match ($tail) {
                '/notes' => ['text' => 'Called back.'],
                '/close' => ['reason' => 'budget'],
                '' => 'PATCH' === $method ? ['guests' => 80] : null,
                default => null,
            });
            self::assertResponseStatusCodeSame(404, $method . ' ' . $tail);
            self::assertSame(ErrorCode::NotFound->type(), $body['type']);
        }

        $this->send('PATCH', $this->path() . '/' . $own['id'], ['assignedTo' => $this->membershipOf($this->owner)->getId()->toRfc4122()]);
        self::assertResponseStatusCodeSame(403);
        $this->send('GET', $this->path() . '/assignees');
        self::assertResponseStatusCodeSame(403);
    }

    #[Test]
    public function anAdminReassignsAwayFromAMemberWhoThenNoLongerSeesIt(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $admin = $this->joined('tunde@ire.events', 'Tunde Afolabi', SeededRole::Admin);
        $this->signIn($admin);
        $assignees = Type\shape(['assignees' => Type\vec(Type\shape(['membershipId' => Type\string(), 'name' => Type\string(), 'you' => Type\bool()]))])->coerce($this->send('GET', $this->path() . '/assignees'))['assignees'];
        self::assertSame('Tunde Afolabi', $assignees[0]['name']);
        self::assertTrue($assignees[0]['you']);

        $memberId = $this->membershipOf($member)->getId()->toRfc4122();
        $enquiry = $this->create(['clientName' => 'Bisi Adeyemi', 'email' => 'bisi@example.com', 'assignedTo' => $memberId]);
        self::assertSame('Kemi Bello', Type\shape(['name' => Type\string()], true)->coerce($enquiry['assignedTo'])['name']);

        $this->signIn($member);
        self::assertSame(['Bisi Adeyemi'], $this->names($this->send('GET', $this->path())));

        $this->signIn($admin);
        $this->send('PATCH', $this->path() . '/' . $enquiry['id'], ['assignedTo' => $this->membershipOf($this->owner)->getId()->toRfc4122()]);
        self::assertResponseIsSuccessful();
        self::assertSame(['Bisi Adeyemi'], $this->names($this->send('GET', $this->path())));
        self::assertSame([], $this->names($this->send('GET', $this->path() . '?mine=1')));

        $this->signIn($member);
        self::assertSame([], $this->names($this->send('GET', $this->path())));
        $this->send('GET', $this->path() . '/' . $enquiry['id']);
        self::assertResponseStatusCodeSame(404);

        $entry = $this->audited(EnquiryEditor::ASSIGNED, $enquiry['id']);
        self::assertSame(['assignedTo' => [$memberId, $this->membershipOf($this->owner)->getId()->toRfc4122()]], $entry->getChanges());
    }

    #[Test]
    public function removingAPersonLeavesTheirEnquiriesAssignedToNobody(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $this->signIn($member);
        $enquiry = $this->create(['clientName' => 'Bisi Adeyemi', 'email' => 'bisi@example.com']);

        $entityManager = self::service(EntityManagerInterface::class);
        $membership = $entityManager->find(Membership::class, $this->membershipOf($member)->getId()) ?? self::fail('gone');
        self::service(MemberActions::class)->remove($membership, $entityManager->find(User::class, $this->owner->getId()) ?? self::fail('gone'));

        $this->signIn($this->owner);
        $shown = $this->send('GET', $this->path() . '/' . $enquiry['id']);
        self::assertNull($shown['assignedTo']);
        self::assertSame([null], Vec\map(Type\vec(Type\shape(['assignedTo' => Type\mixed()], true))->coerce($this->send('GET', $this->path())['enquiries']), static fn (array $row): mixed => $row['assignedTo']));
    }

    #[Test]
    public function aNameAndAPhoneAreEnoughAndWhatTheyHaveInMindIsTheFirstNoteByItsCreator(): void
    {
        $this->signIn($this->owner);
        $quick = $this->create(['clientName' => 'Bisi Adeyemi', 'phoneNumber' => '0803 123 4567', 'phoneCountryCode' => 'NG']);
        self::assertSame([], $quick['notes']);
        self::assertSame('open', $quick['status']);

        $blank = $this->create(['clientName' => 'Chidi Okafor', 'email' => 'chidi@example.com', 'note' => "  \n\n "]);
        self::assertSame([], $blank['notes']);

        $full = $this->create([
            'clientName' => '  Ngozi Eze ',
            'email' => 'ngozi@example.com',
            'note' => " A garden wedding, about 150 people.\n",
            'bestWay' => 'whatsapp',
            'eventType' => 'wedding',
            'date' => $this->day('+40 days'),
            'guests' => 150,
            'where' => 'Lekki',
            'budgetAmount' => '2500000.50',
            'budgetCurrency' => 'NGN',
            'foundVia' => 'instagram',
        ]);
        self::assertSame('Ngozi Eze', $full['clientName']);
        self::assertSame(['amount' => '2500000.50', 'currency' => 'NGN'], $full['budget']);
        self::assertSame(['whatsapp', 'wedding', 150, 'Lekki', 'instagram'], [$full['bestWay'], $full['eventType'], $full['guests'], $full['where'], $full['foundVia']]);
        $notes = Type\vec(Type\shape(['text' => Type\string(), 'author' => Type\shape(['name' => Type\string(), 'you' => Type\bool()]), 'editedAt' => Type\nullable(Type\string())], true))->coerce($full['notes']);
        self::assertSame([['A garden wedding, about 150 people.', ['name' => 'Owner of Ìrè Events', 'you' => true], null]], Vec\map($notes, static fn (array $note): array => [$note['text'], $note['author'], $note['editedAt']]));

        $yen = $this->create(['clientName' => 'Aiko', 'email' => 'aiko@example.com', 'budgetAmount' => '300000', 'budgetCurrency' => 'JPY']);
        self::assertSame(['amount' => '300000', 'currency' => 'JPY'], $yen['budget']);
    }

    #[Test]
    public function eachRefusalIsOnItsOwnField(): void
    {
        $this->signIn($this->owner);

        $this->send('POST', $this->path(), ['clientName' => 'Bisi', 'note' => 'They want a garden.']);
        self::assertResponseStatusCodeSame(422);
        self::assertSame([['phoneNumber', 'Add a phone or an email, so you can reach the client.']], $this->violations());

        $this->send('POST', $this->path(), ['clientName' => 'Bisi', 'phoneNumber' => '0803', 'phoneCountryCode' => 'NG']);
        self::assertSame([['phoneNumber', 'That number looks too short for Nigeria. Check it and try again.']], $this->violations());

        $this->send('POST', $this->path(), ['clientName' => 'Bisi', 'phoneNumber' => '0903 999 9999 1', 'phoneCountryCode' => 'GB']);
        self::assertSame('phoneNumber', $this->violations()[0][0]);

        $this->send('POST', $this->path(), ['clientName' => 'Bisi', 'phoneNumber' => '0999 123 4567', 'phoneCountryCode' => 'NG']);
        self::assertSame([['phoneNumber', 'That is not a phone number for Nigeria. Check it and try again.']], $this->violations());

        $this->send('POST', $this->path(), [
            'clientName' => Str\repeat('a', 101),
            'email' => 'bisi@',
            'date' => $this->day('-1 day'),
            'guests' => 0,
            'where' => Str\repeat('b', 201),
            'budgetAmount' => '0',
            'budgetCurrency' => 'NGN',
            'note' => Str\repeat('c', 5001),
        ]);
        self::assertResponseStatusCodeSame(422);
        self::assertSame([
            ['clientName', 'Keep the name to 100 characters.'],
            ['email', 'That does not look like an email address. Check it has an @ and a domain.'],
            ['date', 'The date has passed.'],
            ['guests', 'Enter a whole number from 1 to 100,000.'],
            ['where', 'Keep it to 200 characters.'],
            ['budgetAmount', 'Enter an amount above 0.'],
        ], $this->violations());

        $this->send('POST', $this->path(), ['clientName' => '   ', 'email' => 'bisi@example.com', 'guests' => 100_001, 'budgetAmount' => '12.5', 'budgetCurrency' => 'JPY']);
        self::assertSame([
            ['clientName', 'Enter the client’s name.'],
            ['guests', 'Enter a whole number from 1 to 100,000.'],
            ['budgetAmount', 'JPY takes no decimal places.'],
        ], $this->violations());

        $this->send('POST', $this->path(), ['clientName' => 'Bisi', 'email' => 'bisi@example.com', 'budgetAmount' => '12.555', 'budgetCurrency' => 'NGN']);
        self::assertSame([['budgetAmount', 'NGN takes 2 decimal places.']], $this->violations());

        $this->send('POST', $this->path(), ['clientName' => 'Bisi', 'email' => 'bisi@example.com', 'budgetAmount' => '100', 'budgetCurrency' => 'ABC']);
        self::assertSame([['budgetCurrency', 'Choose a currency.']], $this->violations());

        $this->send('POST', $this->path(), ['clientName' => 'Bisi', 'email' => 'bisi@example.com', 'note' => Str\repeat('c', 5001)]);
        self::assertSame([['note', 'Keep it to 5,000 characters.']], $this->violations());

        self::assertSame(0, $this->stored());
    }

    #[Test]
    public function aFixedLineIsAcceptedAndTodayIsNotPast(): void
    {
        $this->signIn($this->owner);
        $landline = $this->create(['clientName' => 'Harriet', 'phoneNumber' => '020 7946 0000', 'phoneCountryCode' => 'GB', 'bestWay' => 'phone_call', 'date' => $this->day('now')]);
        self::assertSame(['number' => '+442079460000', 'countryCode' => 'GB'], $landline['phone']);
    }

    #[Test]
    public function anEnquiryWhoseDateHasGoneByStillTakesAnEditThatLeavesTheDateAlone(): void
    {
        $this->signIn($this->owner);
        $enquiry = $this->create(['clientName' => 'Bisi', 'email' => 'bisi@example.com', 'date' => $this->day('+1 day')]);
        self::service(EntityManagerInterface::class)->getConnection()->executeStatement('UPDATE enquiries SET date = ? WHERE id = ?', [$this->day('-3 days'), $enquiry['id']]);

        $edited = $this->send('PATCH', $this->path() . '/' . $enquiry['id'], ['guests' => 120, 'date' => $this->day('-3 days')]);
        self::assertResponseIsSuccessful();
        self::assertSame(120, $edited['guests']);
        $this->send('POST', $this->path() . '/' . $enquiry['id'] . '/notes', ['text' => 'Moved it.']);
        self::assertResponseStatusCodeSame(201);

        $this->send('PATCH', $this->path() . '/' . $enquiry['id'], ['date' => $this->day('-2 days')]);
        self::assertSame([['date', 'The date has passed.']], $this->violations());
    }

    #[Test]
    public function closingAsLostRefusesALongLineSavesNoneFromABlankOneAndReopens(): void
    {
        $this->signIn($this->owner);
        $enquiry = $this->create(['clientName' => 'Bisi', 'email' => 'bisi@example.com']);
        $path = $this->path() . '/' . $enquiry['id'];

        $this->send('POST', $path . '/close', ['reason' => 'chose_someone_else', 'line' => Str\repeat('x', 201)]);
        self::assertResponseStatusCodeSame(422);
        self::assertSame([['line', 'Keep it to 200 characters.']], $this->violations());
        self::assertSame('open', $this->send('GET', $path)['status']);

        $closed = $this->send('POST', $path . '/close', ['reason' => 'budget', 'line' => '   ']);
        self::assertSame(['lost', ['reason' => 'budget', 'line' => null]], [$closed['status'], $closed['lost']]);
        self::assertSame(['open' => 0, 'won' => 0, 'lost' => 1], $this->send('GET', $this->path() . '?status=lost')['counts']);

        $reopened = $this->send('POST', $path . '/reopen');
        self::assertSame(['open', null], [$reopened['status'], $reopened['lost']]);

        $again = $this->send('POST', $path . '/close', ['reason' => 'other', 'line' => 'Went with a cousin.']);
        self::assertSame(['reason' => 'other', 'line' => 'Went with a cousin.'], $again['lost']);
    }

    #[Test]
    public function aNoteIsItsAuthorsToEditAndSaysItWasEdited(): void
    {
        $admin = $this->joined('tunde@ire.events', 'Tunde Afolabi', SeededRole::Admin);
        $this->signIn($this->owner);
        $enquiry = $this->create(['clientName' => 'Bisi', 'email' => 'bisi@example.com', 'note' => 'Garden.']);
        $noteId = Type\shape(['id' => Type\string()], true)->coerce(Type\vec(Type\mixed())->coerce($enquiry['notes'])[0])['id'];
        $path = $this->path() . '/' . $enquiry['id'] . '/notes/' . $noteId;

        $this->signIn($admin);
        $this->send('PATCH', $path, ['text' => 'Indoors.']);
        self::assertResponseStatusCodeSame(403);
        $this->send('POST', $this->path() . '/' . $enquiry['id'] . '/notes', ['text' => Str\repeat('n', 5001)]);
        self::assertSame([['text', 'Keep it to 5,000 characters.']], $this->violations());

        $this->signIn($this->owner);
        $edited = $this->send('PATCH', $path, ['text' => 'Indoors, after all.']);
        $note = Type\shape(['text' => Type\string(), 'editedAt' => Type\nullable(Type\string())], true)->coerce(Type\vec(Type\mixed())->coerce($edited['notes'])[0]);
        self::assertSame('Indoors, after all.', $note['text']);
        self::assertNotNull($note['editedAt']);
    }

    #[Test]
    public function theSameClientIsNamedToAnOwnerAndNotToAMemberWhoCannotSeeIt(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $this->signIn($this->owner);
        $first = $this->create(['clientName' => 'Bisi Adeyemi', 'phoneNumber' => '0803 123 4567', 'phoneCountryCode' => 'NG', 'email' => 'Bisi@Example.com']);

        $byPhone = $this->send('POST', $this->path() . '/same-client', ['phoneNumber' => '+234 803 123 4567', 'phoneCountryCode' => 'NG']);
        self::assertSame(['by' => 'phone', 'enquiry' => ['id' => $first['id'], 'clientName' => 'Bisi Adeyemi', 'assignedTo' => 'Owner of Ìrè Events']], $byPhone['match']);
        $byEmail = $this->send('POST', $this->path() . '/same-client', ['email' => '  BISI@example.COM ']);
        self::assertSame('email', Type\shape(['by' => Type\string()], true)->coerce($byEmail['match'])['by']);
        self::assertNull($this->send('POST', $this->path() . '/same-client', ['email' => 'bisi@example.com', 'except' => $first['id']])['match']);

        $this->signIn($member);
        self::assertSame(['by' => 'phone', 'enquiry' => null], $this->send('POST', $this->path() . '/same-client', ['phoneNumber' => '08031234567', 'phoneCountryCode' => 'NG'])['match']);
        $this->create(['clientName' => 'Bisi again', 'phoneNumber' => '08031234567', 'phoneCountryCode' => 'NG']);
        self::assertResponseStatusCodeSame(201);

        $this->signIn($this->owner);
        $this->send('POST', $this->path() . '/' . $first['id'] . '/close', ['reason' => 'budget']);
        $this->send('POST', $this->path() . '/' . Type\string()->coerce(Iter\first(Vec\map(
            Type\vec(Type\shape(['id' => Type\string(), 'clientName' => Type\string()], true))->coerce($this->send('GET', $this->path())['enquiries']),
            static fn (array $row): string => $row['id'],
        ))) . '/close', ['reason' => 'budget']);
        self::assertNull($this->send('POST', $this->path() . '/same-client', ['phoneNumber' => '08031234567', 'phoneCountryCode' => 'NG'])['match']);
    }

    #[Test]
    public function everyChangeIsAuditedByTheEnquirysIdWithNoneOfWhatIsErased(): void
    {
        $member = $this->joined('kemi@ire.events', 'Kemi Bello', SeededRole::Member);
        $this->signIn($this->owner);
        $enquiry = $this->create(['clientName' => 'Bisi Adeyemi', 'phoneNumber' => '0803 123 4567', 'phoneCountryCode' => 'NG', 'email' => 'bisi@example.com', 'where' => 'Lekki', 'note' => 'A garden wedding.']);
        $path = $this->path() . '/' . $enquiry['id'];
        $day = $this->day('+40 days');
        $this->send('PATCH', $path, ['clientName' => 'Bisi A.', 'where' => 'Ikoyi', 'bestWay' => 'whatsapp', 'date' => $day, 'guests' => 90]);
        $this->send('PATCH', $path, ['assignedTo' => $this->membershipOf($member)->getId()->toRfc4122()]);
        $this->send('POST', $path . '/close', ['reason' => 'other', 'line' => 'Went with a cousin.']);
        $this->send('POST', $path . '/reopen');

        $entries = self::service(EntityManagerInterface::class)->getRepository(AuditEntry::class)->findBy(['subjectType' => 'Enquiry'], ['occurredAt' => 'ASC', 'id' => 'ASC']);
        self::assertSame(
            [EnquiryEditor::CREATED, EnquiryEditor::UPDATED, EnquiryEditor::ASSIGNED, EnquiryEditor::CLOSED_AS_LOST, EnquiryEditor::REOPENED],
            Vec\map($entries, static fn (AuditEntry $entry): string => $entry->getAction()),
        );

        foreach ($entries as $entry) {
            self::assertSame($enquiry['id'], $entry->getSubjectId()->toRfc4122());
            self::assertSame($this->owner->getId()->toRfc4122(), $entry->getActorId()?->toRfc4122());
            self::assertSame($this->organisation->getId()->toRfc4122(), $entry->getOrganisationId()?->toRfc4122());
            $written = Json\encode([$entry->getChanges(), $entry->getTarget()]);

            foreach (['Bisi', '8031234567', 'bisi@example.com', 'Lekki', 'Ikoyi', 'whatsapp', $day, 'garden', 'cousin'] as $erased) {
                self::assertFalse(Str\contains_ci($written, $erased), $entry->getAction() . ' holds ' . $erased);
            }
        }

        self::assertSame(['clientName' => [null, null], 'where' => [null, null], 'bestWay' => [null, null], 'date' => [null, Str\slice($day, 0, 7)], 'guests' => [null, 90]], $entries[1]->getChanges());
    }

    #[Test]
    public function noEnquiryIsCountedOrListedOnEvents(): void
    {
        $this->signIn($this->owner);
        $this->create(['clientName' => 'Bisi Adeyemi', 'email' => 'bisi@example.com']);

        $events = $this->send('GET', Str\format('/api/orgs/%s/events', $this->organisation->getId()->toRfc4122()));
        self::assertResponseIsSuccessful();
        self::assertStringNotContainsString('Bisi', Json\encode($events));
    }

    /** @return array{User, Organisation} */
    private function organisation(string $address, string $name): array
    {
        $owner = $this->registered($address, 'Owner of ' . $name);
        $organisation = self::service(OrganisationFounder::class)->found($owner, $name, 'NG', 'Africa/Lagos');
        self::service(EntityManagerInterface::class)->flush();

        return [$owner, $organisation];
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

    private function audited(string $action, mixed $id): AuditEntry
    {
        return Type\instance_of(AuditEntry::class)->coerce(
            self::service(EntityManagerInterface::class)->getRepository(AuditEntry::class)->findOneBy(['action' => $action, 'subjectType' => 'Enquiry', 'subjectId' => Type\string()->coerce($id)]),
        );
    }

    private function stored(): int
    {
        return Type\int()->coerce(self::service(EntityManagerInterface::class)->getConnection()->fetchOne('SELECT COUNT(*) FROM enquiries'));
    }

    private function day(string $modifier): string
    {
        return new DateTimeImmutable($modifier, new DateTimeZone('UTC'))->format('Y-m-d');
    }

    /** @return list<string> */
    private function names(array $list): array
    {
        return Vec\map(
            Type\vec(Type\shape(['clientName' => Type\string()], true))->coerce($list['enquiries']),
            static fn (array $row): string => $row['clientName'],
        );
    }

    /** @return list<array{0: string, 1: string}> */
    private function violations(): array
    {
        $body = Type\shape(['violations' => Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))], true)
            ->coerce(Json\decode((string) $this->client->getResponse()->getContent()));

        return Vec\map($body['violations'], static fn (array $violation): array => [$violation['propertyPath'], $violation['message']]);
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
