<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\DeletionReplay;
use App\Deletion\Restorer;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\AccountDeletion\AccountRemover;
use App\Domain\User\AccountDeletion\AppleRevoker;
use App\Domain\User\TokenIssuer;
use App\Domain\User\TwoFactor\SecretBox;
use App\Domain\User\UserRegistrar;
use App\Entity\AccountDeletion;
use App\Entity\AssistantGuestReference;
use App\Entity\AssistantInteraction;
use App\Entity\AssistantToolCall;
use App\Entity\Event;
use App\Entity\EventPerson;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\PhoneNumber;
use App\Entity\ProviderIdentity;
use App\Entity\Role;
use App\Entity\TwoFactorFactor;
use App\Entity\User;
use App\Enum\AccountOrigin;
use App\Enum\Actor;
use App\Enum\AppleRevocation;
use App\Enum\AssistantContext;
use App\Enum\DeletedKind;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\IdentityProvider;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\ToolCallOutcome;
use App\Http\AfterResponse;
use App\Tests\ApiTestCase;
use App\Tests\Fixtures\OpenIdConnect\TestAppleGrants;
use App\Tests\Fixtures\OpenIdConnect\TestSigningKeys;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\ReadsSentPhoneCodes;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use OTPHP\TOTP;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use RuntimeException;
use SensitiveParameter;
use stdClass;
use Symfony\Component\Clock\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Mime\Email;
use Symfony\Component\Uid\Uuid;

final class AccountDeletionTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use ReadsSentPhoneCodes;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string WRONG = 'not my password';

    /** @mago-expect lint:no-literal-password */
    private const string SECRET = 'JBSWY3DPEHPK3PXP';

    private const string ADDRESS = 'folake@ire.events';

    private const string NUMBER = '+447400123456';

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime('2027-01-17 12:00:00');
        $this->user = $this->account(self::ADDRESS, 'Folake Adeyemi');
    }

    #[Test]
    public function anAcceptedRequestEndsEverySessionAndGivesTheThirtyDayReceipt(): void
    {
        $bearer = $this->token($this->user);
        $refresh = self::service(TokenIssuer::class)->issueFor($this->user);
        self::em()->flush();

        $receipt = $this->accept();

        self::assertSame(202, $this->statusCode(), Json\encode($receipt));
        self::assertSame(['by' => '2027-02-16', 'contact' => 'f•••@ire.events', 'canTell' => true, 'apple' => 'not_linked', 'terms' => false], $receipt);
        $this->send('GET', '/api/auth/me', null, $bearer);
        self::assertSame(401, $this->statusCode(), 'a session already open is refused');
        $this->send('POST', '/api/auth/refresh', ['refreshToken' => $refresh->refreshToken]);
        self::assertSame(401, $this->statusCode());
    }

    #[Test]
    public function nothingIsAcceptedWithoutAFreshProof(): void
    {
        $proof = $this->proof();
        self::mockTime('+5 minutes');

        $stale = $this->as('POST', '/api/account/deletion', ['proof' => $proof]);
        self::assertSame([403, ErrorCode::ProofRequired->type()], [$this->statusCode(), $stale['type'] ?? null]);
        $this->as('POST', '/api/account/deletion');
        self::assertSame(403, $this->statusCode());
        $wrong = $this->as('POST', '/api/account/deletion/proof', ['password' => self::WRONG]);
        self::assertSame(ErrorCode::InvalidCredentials->type(), $wrong['type'] ?? null);

        $this->as('GET', '/api/auth/me');
        self::assertSame(200, $this->statusCode(), 'the account is as it was');
    }

    #[Test]
    public function aLostAnswerIsAskedForAgainWithTheSameProofAndTheDayNeverMoves(): void
    {
        $proof = $this->proof();
        $first = $this->as('POST', '/api/account/deletion', ['proof' => $proof]);
        self::mockTime('+3 days');

        self::assertSame($first, $this->send('POST', '/api/account-deletion/receipt', ['proof' => $proof]));
        $this->send('POST', '/api/account-deletion/receipt', ['proof' => 'never given']);
        self::assertSame(404, $this->statusCode());
        self::assertCount(1, self::em()->getRepository(AccountDeletion::class)->findAll());
    }

    #[Test]
    public function theOnlyOwnerHandsTheOrganisationOnOrDeletesItFirst(): void
    {
        $organisation = $this->organisation();
        $proof = $this->proof();

        $refused = $this->as('POST', '/api/account/deletion', ['proof' => $proof]);

        self::assertSame([409, ErrorCode::OwnershipFirst->type()], [$this->statusCode(), $refused['type'] ?? null]);
        $listed = $this->as('GET', '/api/account/deletion')['organisations'] ?? null;
        self::assertEquals($refused['organisations'] ?? null, $listed);
        self::assertEquals([['id' => $organisation->getId()->toRfc4122(), 'name' => 'Ìrè Events', 'events' => 0, 'guests' => 0, 'members' => 1, 'canTransfer' => false]], $listed);
        self::assertNull(self::em()->getRepository(AccountDeletion::class)->findOneBy([]));

        $this->join($organisation, $this->account('bisi@ire.events', 'Bisi Adeyemi'), SeededRole::Owner);
        $this->as('POST', '/api/account/deletion', ['proof' => $proof]);
        self::assertSame(202, $this->statusCode());
    }

    #[Test]
    public function theRemainingOwnerBecomesTheContactEverywhere(): void
    {
        $organisation = $this->organisation();
        $this->join($organisation, $this->account('bisi@ire.events', 'Bisi Adeyemi'), SeededRole::Owner);
        $id = $organisation->getId()->toRfc4122();
        $this->db()->executeStatement('UPDATE organisations SET contact_address = :mine WHERE id = :id', ['mine' => self::ADDRESS, 'id' => $id]);

        $this->accept();

        self::assertSame('bisi@ire.events', $this->db()->fetchOne('SELECT contact_address FROM organisations WHERE id = :id', ['id' => $id]));
        self::assertSame(0, $this->numberOf('SELECT COUNT(*) FROM billing_accounts WHERE contact_email = :mine', ['mine' => self::ADDRESS]));
        self::assertSame(MembershipStatus::LeftOrRemoved->value, $this->db()->fetchOne('SELECT status FROM memberships WHERE user_id = :user', ['user' => $this->user->getId()->toRfc4122()]));
    }

    #[Test]
    public function supportRestoresNoOrganisationLeftWithoutAnOwner(): void
    {
        $organisation = $this->organisation();
        $this->as('DELETE', '/api/orgs/' . $organisation->getId()->toRfc4122(), ['name' => 'Ìrè Events']);
        self::assertSame(200, $this->statusCode());
        $this->accept();
        self::assertSame(202, $this->statusCode());

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('cannot be restored');
        self::service(Restorer::class)->restore(DeletedKind::Organisation, $organisation->getId(), 'Support');
    }

    #[Test]
    public function whoeverProvesAClosingAccountIsToldItsDayAndNobodyElseIs(): void
    {
        $this->accept();
        self::mockTime('+2 days');

        $right = $this->send('POST', '/api/auth/login', ['email' => self::ADDRESS, 'password' => self::PASSWORD]);
        self::assertSame([403, ErrorCode::AccountBeingDeleted->type(), 'This account is being deleted. It will be gone by 16 February 2027.', '2027-02-16'], [$this->statusCode(), $right['type'] ?? null, $right['detail'] ?? null, $right['by'] ?? null]);
        $wrong = $this->send('POST', '/api/auth/login', ['email' => self::ADDRESS, 'password' => self::WRONG]);
        self::assertSame(ErrorCode::InvalidCredentials->type(), $wrong['type'] ?? null);
    }

    #[Test]
    public function aClosingAccountWithTwoFactorSaysSoOnlyAfterTheCode(): void
    {
        $this->twoFactor();
        $this->accept($this->codeNow());
        self::mockTime('+1 day');

        $challenged = $this->send('POST', '/api/auth/login', ['email' => self::ADDRESS, 'password' => self::PASSWORD]);
        self::assertSame(202, $this->statusCode());
        self::assertStringNotContainsString('deleted', Json\encode($challenged));

        $told = $this->send('POST', '/api/auth/two-factor/verify', ['challenge' => $challenged['twoFactorChallenge'], 'code' => $this->codeNow()]);
        self::assertSame(ErrorCode::AccountBeingDeleted->type(), $told['type'] ?? null, Json\encode($told));
    }

    #[Test]
    public function thePublicPageOpensTheDeletionAndNothingElse(): void
    {
        $opened = $this->send('POST', '/api/account-deletion/start', ['email' => self::ADDRESS, 'password' => self::PASSWORD]);
        self::assertSame(200, $this->statusCode(), Json\encode($opened));
        $token = Type\string()->coerce($opened['accessToken']);

        foreach (['/api/auth/me', '/api/orgs/mine', '/api/health'] as $path) {
            $this->send('GET', $path, null, $token);
            self::assertNotSame(200, $this->statusCode(), $path);
        }

        $this->send('GET', '/api/account/deletion', null, $token);
        self::assertSame(200, $this->statusCode());
        $this->send('POST', '/api/account/deletion', ['proof' => $opened['proof']], $token);
        self::assertSame(202, $this->statusCode());
        $again = $this->send('POST', '/api/account-deletion/start', ['email' => self::ADDRESS, 'password' => self::PASSWORD]);
        self::assertSame(ErrorCode::AccountBeingDeleted->type(), $again['type'] ?? null);
    }

    #[Test]
    public function thePublicPageAsksForTheSecondFactorBeforeItOpens(): void
    {
        $this->twoFactor();

        $asked = $this->send('POST', '/api/account-deletion/start', ['email' => self::ADDRESS, 'password' => self::PASSWORD]);
        self::assertSame(ErrorCode::TwoFactorRequired->type(), $asked['type'] ?? null);
        self::assertArrayNotHasKey('accessToken', $asked);
        self::assertSame(['app' => true, 'passkeys' => false], $asked['factors'] ?? null);

        $opened = $this->send('POST', '/api/account-deletion/two-factor', ['pendingProof' => $asked['pendingProof'], 'code' => $this->codeNow()]);
        self::assertSame(200, $this->statusCode(), Json\encode($opened));
        self::assertIsString($opened['accessToken'] ?? null);
    }

    #[Test]
    public function aSignInThePublicPageDoesNotKnowMakesNoAccount(): void
    {
        $before = $this->numberOf('SELECT COUNT(*) FROM users');

        $google = $this->send('POST', '/api/account-deletion/start', ['provider' => 'google', 'providerSignIn' => ['idToken' => $this->signed('GOOGLE', 'g-stranger', 'stranger@gmail.com')]]);
        self::assertSame([404, ErrorCode::NoSuchAccount->type()], [$this->statusCode(), $google['type'] ?? null]);

        $sent = $this->send('POST', '/api/account-deletion/phone', ['number' => self::NUMBER, 'countryCode' => 'GB']);
        self::assertSame(200, $this->statusCode(), Json\encode($sent));
        $phone = $this->send('POST', '/api/account-deletion/start', ['phone' => ['handle' => $sent['handle'], 'code' => $this->codeTo(self::NUMBER)]]);
        self::assertSame(ErrorCode::NoSuchAccount->type(), $phone['type'] ?? null);

        self::assertSame($before, $this->numberOf('SELECT COUNT(*) FROM users'));
        self::assertSame(0, $this->numberOf('SELECT COUNT(*) FROM provider_identities'));
    }

    #[Test]
    public function aPhoneOnlyAccountIsDeletedWithACodeToItsOwnNumber(): void
    {
        $this->user = $this->phoneOnly();

        self::assertSame('+44 ••• ••• 3456', Type\dict(Type\string(), Type\mixed())->coerce($this->as('GET', '/api/account/deletion')['ways'] ?? [])['phone'] ?? null);
        $sent = $this->as('POST', '/api/account/deletion/phone-code');
        self::assertSame(200, $this->statusCode(), Json\encode($sent));
        $proof = $this->as('POST', '/api/account/deletion/proof', ['phone' => ['handle' => $sent['handle'], 'code' => $this->codeTo(self::NUMBER)]]);
        self::assertSame(200, $this->statusCode(), Json\encode($proof));
        $receipt = $this->as('POST', '/api/account/deletion', ['proof' => $proof['proof']]);
        self::assertSame([202, '+44 ••• ••• 3456'], [$this->statusCode(), $receipt['contact'] ?? null]);
    }

    #[Test]
    public function aCodeSentToDeleteAnAccountSignsIntoNothing(): void
    {
        $this->user = $this->phoneOnly();
        $sent = $this->send('POST', '/api/account-deletion/phone', ['number' => self::NUMBER, 'countryCode' => 'GB']);

        $opened = $this->send('POST', '/api/account-deletion/start', ['phone' => ['handle' => $sent['handle'], 'code' => $this->codeTo(self::NUMBER)]]);

        self::assertSame(200, $this->statusCode(), Json\encode($opened));
        self::assertSame(0, $this->numberOf('SELECT COUNT(*) FROM refresh_tokens WHERE user_id = :user', ['user' => $this->user->getId()->toRfc4122()]));
    }

    #[Test]
    public function anAppleAccountIsConfirmedThenRevokedAfterwards(): void
    {
        $this->apple('a-folake');
        $proof = $this->proof();

        $asked = $this->as('POST', '/api/account/deletion', ['proof' => $proof]);
        self::assertSame([409, ErrorCode::AppleConfirmationRequired->type()], [$this->statusCode(), $asked['type'] ?? null]);

        $another = $this->confirmWithApple('someone-else', 'other');
        self::assertSame([401, 'That is a different Apple Account. Use the one you sign in to Soirely with.'], [$this->statusCode(), $another['detail'] ?? null]);
        $this->confirmWithApple('a-folake', 'mine');
        self::assertSame(204, $this->statusCode());

        $receipt = $this->as('POST', '/api/account/deletion', ['proof' => $proof]);
        self::assertSame([202, 'by_soirely'], [$this->statusCode(), $receipt['apple'] ?? null]);
        self::service(AfterResponse::class)->run();
        self::assertSame([['refresh-mine', 'soirely-web.test']], self::service(TestAppleGrants::class)->revoked);
        self::assertNull($this->deletion()->getAppleToken(), 'the authorisation is not kept once it is revoked');
    }

    #[Test]
    public function anAuthorisationGivenUpIsForgottenAndNotRevoked(): void
    {
        $this->apple('a-folake');
        $this->confirmWithApple('a-folake', 'mine');
        self::assertSame(1, $this->numberOf('SELECT COUNT(*) FROM apple_authorisations'));

        $this->as('DELETE', '/api/account/deletion/apple');

        self::assertSame(204, $this->statusCode());
        self::assertSame(0, $this->numberOf('SELECT COUNT(*) FROM apple_authorisations'));
        self::assertSame([], self::service(TestAppleGrants::class)->revoked);
    }

    #[Test]
    public function anAccountWaitsForAppleOnlyAsLongAsItsDayAllows(): void
    {
        $this->apple('a-folake');
        $this->confirmWithApple('a-folake', 'mine');
        $apple = self::service(TestAppleGrants::class);
        $apple->answers = false;
        $this->accept();
        self::service(AfterResponse::class)->run();
        self::assertSame(AppleRevocation::Waiting, $this->deletion()->getApple());

        self::mockTime('+26 days');
        self::assertSame(0, self::service(AppleRevoker::class)->retry());
        self::assertSame(0, self::service(AccountRemover::class)->removeDue());
        self::mockTime('+1 day');
        self::assertSame(1, self::service(AccountRemover::class)->removeDue());

        $text = (string) $this->told()[0]->getTextBody();
        self::assertStringContainsString('If Soirely still appears in your Apple Account, follow Apple’s steps to remove it.', $text);
        self::assertStringContainsString('https://support.apple.com/en-us/102571', $text);
    }

    #[Test]
    public function somebodyWithoutTheirAppleAccountGoesAheadByHand(): void
    {
        $this->apple('a-folake');

        $receipt = $this->as('POST', '/api/account/deletion', ['proof' => $this->proof(), 'withoutApple' => true]);

        self::assertSame([202, 'by_hand'], [$this->statusCode(), $receipt['apple'] ?? null]);
    }

    #[Test]
    public function removalLeavesNothingOfThemAndTellsThemOnce(): void
    {
        $this->accept();
        $id = $this->user->getId()->toRfc4122();
        self::mockTime('2027-01-18 03:25:00');

        self::assertSame(1, self::service(AccountRemover::class)->removeDue());
        self::assertSame(0, self::service(AccountRemover::class)->removeDue(), 'a second run finds nothing');

        self::assertSame(0, $this->numberOf('SELECT COUNT(*) FROM users WHERE id = :id', ['id' => $id]));
        $told = $this->told();
        self::assertCount(1, $told);
        self::assertSame(self::ADDRESS, $told[0]->getTo()[0]->getAddress());
        $text = (string) $told[0]->getTextBody();
        self::assertStringContainsString('Your Soirely account was permanently deleted on 18 January 2027.', $text);
        self::assertStringContainsString('/privacy?lang=en#how-long-we-keep-it', $text);
        self::assertStringNotContainsString('Apple', $text);
        self::assertStringNotContainsString('{', $text . (string) $told[0]->getHtmlBody());
        self::assertSame(['audit_entries', 'unsent_deletions'], $this->tablesHolding($id));
        self::assertSame([], $this->tablesHolding(self::ADDRESS));
    }

    #[Test]
    public function whatTheyToldTheAssistantGoesAndSomebodyElsesStays(): void
    {
        $id = $this->user->getId();
        $other = Uuid::v7();
        $this->toldTheAssistant($id, 'Folake Adeyemi');
        $this->toldTheAssistant($other, 'Bisi Adeyemi');

        $this->accept();
        self::assertSame(1, self::service(AccountRemover::class)->removeDue());

        self::assertSame(['audit_entries', 'unsent_deletions'], $this->tablesHolding($id->toRfc4122()));
        self::assertSame(['assistant_guest_references', 'assistant_interactions', 'assistant_tool_calls'], $this->tablesHolding($other->toRfc4122()));
        self::assertSame(1, $this->numberOf('SELECT COUNT(*) FROM assistant_interactions WHERE actor_id IS NULL AND actor_label IS NULL AND system_prompt IS NULL AND user_prompt IS NULL AND resource_context IS NULL AND response IS NULL AND text_erased_at IS NOT NULL AND input_tokens = 1200'));
        self::assertSame(1, $this->numberOf('SELECT COUNT(*) FROM assistant_interactions WHERE actor_id = :id AND user_prompt IS NOT NULL AND text_erased_at IS NULL', ['id' => $other->toRfc4122()]));
        self::assertSame(1, $this->numberOf('SELECT COUNT(*) FROM assistant_tool_calls WHERE actor_id IS NULL AND arguments IS NULL AND arguments_erased_at IS NOT NULL'));
        self::assertSame(1, $this->numberOf('SELECT COUNT(*) FROM assistant_tool_calls WHERE actor_id = :id AND arguments IS NOT NULL', ['id' => $other->toRfc4122()]));
    }

    #[Test]
    public function sharedWorkStaysAsAFormerMembers(): void
    {
        $organisation = $this->organisation();
        $this->join($organisation, $this->account('bisi@ire.events', 'Bisi Adeyemi'), SeededRole::Owner);
        $event = $this->as('POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', ['name' => 'Wedding', 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($event));
        $this->leadEverything();
        $before = $this->numberOf('SELECT COUNT(*) FROM events');

        $this->accept();
        self::assertSame(202, $this->statusCode());
        self::assertSame(1, self::service(AccountRemover::class)->removeDue());

        self::assertSame($before, $this->numberOf('SELECT COUNT(*) FROM events'));
        self::assertSame(0, $this->numberOf('SELECT COUNT(*) FROM event_changes WHERE actor_name = :name', ['name' => 'Folake Adeyemi']));
        self::assertSame(['bisi@ire.events'], $this->db()->fetchFirstColumn('SELECT e.address FROM event_people p JOIN memberships m ON m.id = p.membership_id JOIN email_addresses e ON e.user_id = m.user_id'));
    }

    #[Test]
    public function aBackupTakenBeforeIsBroughtUpToDateWithoutAWordOrANewDay(): void
    {
        $this->accept();
        self::service(AfterResponse::class)->run();
        $id = $this->user->getId()->toRfc4122();
        $this->db()->executeStatement('DELETE FROM account_deletions');
        $this->db()->executeStatement('UPDATE users SET deletion_accepted_at = NULL WHERE id = :id', ['id' => $id]);
        self::em()->clear();
        self::mockTime('+4 days');

        self::service(DeletionReplay::class)->run();

        self::assertSame('2027-01-17 12:00:00', $this->db()->fetchOne('SELECT deletion_accepted_at FROM users WHERE id = :id', ['id' => $id]));
        self::assertSame('2027-01-17 12:00:00', $this->deletion()->getAcceptedAt()->format('Y-m-d H:i:s'));
        self::assertSame([], $this->told());
    }

    /** @return array<string, mixed> */
    private function accept(?string $code = null): array
    {
        return $this->as('POST', '/api/account/deletion', ['proof' => $this->proof($code)]);
    }

    private function proof(?string $code = null): string
    {
        $body = $this->as('POST', '/api/account/deletion/proof', ['password' => self::PASSWORD, ...null === $code ? [] : ['code' => $code]]);
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Type\string()->coerce($body['proof']);
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        $user->getPrimaryEmailAddress()?->setVerifiedAt(new DateTimeImmutable());
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function phoneOnly(): User
    {
        $user = new User('Tobi', null, AccountOrigin::Staff);
        $user->markDetailsSaved();
        $phone = new PhoneNumber($user, self::NUMBER, true, 'GB');
        $phone->setVerifiedAt(new DateTimeImmutable());
        $user->addPhoneNumber($phone);
        self::em()->persist($user);
        self::em()->persist($phone);
        self::em()->flush();

        return $user;
    }

    private function toldTheAssistant(Uuid $user, string $name): void
    {
        self::em()->persist(new AssistantInteraction(
            actorType: Actor::User,
            actorId: $user,
            actorLabel: $name,
            sessionId: 'session-abc',
            organisationId: null,
            eventId: null,
            context: 'organiser',
            usageFeature: 'assistant.organiser',
            provider: 'scripted',
            model: 'scripted-1',
            locale: 'en',
            outcome: 'answered',
            systemPrompt: 'You are the assistant inside Soirely',
            userPrompt: 'Is Ada Obi seated?',
            resourceContext: 'Guest: Ada Obi, table 4',
            toolsOffered: ['move_guest'],
            toolCalled: 'move_guest',
            response: 'Ada Obi is at table 4.',
            inputTokens: 1200,
            outputTokens: 340,
            promptVersion: AssistantContext::Organiser->promptVersion(),
        ));
        self::em()->persist(new AssistantToolCall(Actor::User, $user, 'session-abc', 'call-1', Uuid::v7(), null, 'move_guest', ['guest' => 'Ada Obi'], ToolCallOutcome::Answered));
        self::em()->persist(new AssistantGuestReference($user, 'session-abc', 'guest-1', Uuid::v7(), Uuid::v7(), Uuid::v7(), new DateTimeImmutable()));
        self::em()->flush();
    }

    private function organisation(): Organisation
    {
        $organisation = self::service(OrganisationFounder::class)->found($this->user, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();

        return $organisation;
    }

    private function join(Organisation $organisation, User $user, SeededRole $seeded): void
    {
        $organisation = self::em()->find(Organisation::class, $organisation->getId()) ?? self::fail('no organisation');
        $role = Type\instance_of(Role::class)->coerce(self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => $seeded]));
        self::em()->persist(new Membership($organisation, $user, $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
    }

    private function leadEverything(): void
    {
        $lead = Type\instance_of(Membership::class)->coerce(self::em()->getRepository(Membership::class)->findOneBy(['user' => $this->user->getId()]));

        foreach (self::em()->getRepository(Event::class)->findAll() as $event) {
            self::em()->persist(new EventPerson($event, $lead, EventRole::Lead, null));
        }

        self::em()->flush();
    }

    private function apple(string $subject): void
    {
        self::em()->persist(new ProviderIdentity($this->user, IdentityProvider::Apple, $subject, 'folake@icloud.com'));
        self::em()->flush();
    }

    /** @return array<string, mixed> */
    private function confirmWithApple(string $subject, string $code): array
    {
        self::service(TestAppleGrants::class)->issue($code, $this->signed('APPLE', $subject, 'folake@icloud.com'));

        return $this->as('POST', '/api/account/deletion/apple', ['code' => $code, 'codeVerifier' => 'verifier', 'redirectUri' => 'https://soirely.test/oauth/apple']);
    }

    private function twoFactor(): void
    {
        $factor = new TwoFactorFactor($this->user, self::service(SecretBox::class)->seal(self::SECRET));
        $factor->activate(new Clock()->now());
        self::em()->persist($factor);
        self::em()->flush();
    }

    private function codeNow(): string
    {
        return TOTP::createFromSecret(self::SECRET)->at(Type\uint()->coerce(new Clock()->now()->getTimestamp()));
    }

    private function deletion(): AccountDeletion
    {
        self::em()->clear();

        return Type\instance_of(AccountDeletion::class)->coerce(self::em()->getRepository(AccountDeletion::class)->findOneBy([]));
    }

    /** @return list<Email> */
    private function told(): array
    {
        return Vec\filter(
            Vec\map(self::getMailerMessages(), static fn (object $message): Email => Type\instance_of(Email::class)->coerce($message)),
            static fn (Email $mail): bool => 'Your Soirely account has been deleted' === $mail->getSubject(),
        );
    }

    /** @return list<string> every table with a row that has the text anywhere in it */
    private function tablesHolding(string $text): array
    {
        $tables = Type\vec(Type\string())->coerce($this->db()->fetchFirstColumn("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name"));

        return Vec\filter($tables, fn (string $table): bool => false !== $this->db()->fetchOne(Str\format('SELECT 1 FROM "%1$s" t WHERE t::text ILIKE :held LIMIT 1', $table), ['held' => '%' . $text . '%']));
    }

    /** @param array<string, mixed> $with */
    private function numberOf(string $sql, array $with = []): int
    {
        return Type\int()->coerce($this->db()->fetchOne($sql, $with));
    }

    private function db(): Connection
    {
        return self::em()->getConnection();
    }

    private function signed(string $provider, string $subject, string $email): string
    {
        $configured = static fn (string $name): string => Str\trim(Str\split(Type\string()->coerce($_SERVER[$name] ?? $_ENV[$name] ?? ''), ',')[0] ?? '');

        return self::service(TestSigningKeys::class)->sign([
            'iss' => $configured('OAUTH_' . $provider . '_ISSUERS'),
            'aud' => $configured('OAUTH_' . $provider . '_CLIENT_IDS'),
            'iat' => new Clock()->now()->modify('-1 minute'),
            'exp' => new Clock()->now()->modify('+1 hour'),
            'sub' => $subject,
            'email' => $email,
            'email_verified' => true,
        ]);
    }

    private function token(User $user): string
    {
        return self::service(JWTTokenManagerInterface::class)->create(Type\instance_of(User::class)->coerce(self::em()->find(User::class, $user->getId())));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null): array
    {
        return $this->send($method, $path, $body, $this->token($this->user));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function send(string $method, string $path, ?array $body = null, #[SensitiveParameter] ?string $bearer = null): array
    {
        $this->client->request($method, $path, server: ['CONTENT_TYPE' => 'application/json', ...null === $bearer ? [] : ['HTTP_AUTHORIZATION' => 'Bearer ' . $bearer]], content: Json\encode($body ?? new stdClass()));
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
