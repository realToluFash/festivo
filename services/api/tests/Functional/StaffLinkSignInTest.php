<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Staff\Link\StaffLinkGrants;
use App\Domain\Staff\Link\StaffLinks;
use App\Domain\User\TokenIssuer;
use App\Domain\User\TwoFactor\SecretBox;
use App\Domain\User\UnverifiedAccountPruner;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\PhoneCodeChannels;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Entity\EmailAddress;
use App\Entity\EmailDomain;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\PhoneNumber;
use App\Entity\PhoneSignIn;
use App\Entity\ProviderIdentity;
use App\Entity\RefreshToken;
use App\Entity\Role;
use App\Entity\SsoProvider;
use App\Entity\StaffMember;
use App\Entity\TwoFactorFactor;
use App\Entity\User;
use App\Entity\VerificationChallenge;
use App\Enum\AccountOrigin;
use App\Enum\ErrorCode;
use App\Enum\IdentityProvider;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\SsoProtocol;
use App\Http\RefreshTokenCookies;
use App\Tests\ApiTestCase;
use App\Tests\Double\AnsweringTextMessageSender;
use App\Tests\Traits\InvitesPeople;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\ReadsSentPhoneCodes;
use DateTimeImmutable;
use DateTimeZone;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use OTPHP\TOTP;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpClient\Response\MockResponse;

/** Signing in at the end of a staff link with one code to the roster entry's number (sc-4235). */
final class StaffLinkSignInTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use InvitesPeople;
    use OnboardsAccounts;
    use ReadsSentPhoneCodes;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string NUMBER = '+2348031110009';

    private const string AMERICAN = '+12015550123';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    private string $jobId;

    private string $ada;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-06T17:00:00Z'));
        $this->owner = $this->account('owner@ire.events', 'Ifeoma Nduka');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEvent();
        $this->jobId = $this->newJob('Bar door', 'check_in');
        $this->ada = $this->person('Ada Obi', '0803 111 0009', $this->jobId);
        $this->onShift($this->ada, $this->jobId);
    }

    #[Test]
    public function theFirstCodeOnANumberWithNoAccountMakesOneWithTheRosterNameAndTheNumberAlone(): void
    {
        $token = $this->link($this->ada);
        $handle = $this->send($token);
        self::assertNull($this->accountOn(self::NUMBER), 'no account before the code');

        $answer = $this->signIn($token, $handle, $this->codeTo(self::NUMBER));

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        $user = $this->accountOn(self::NUMBER) ?? self::fail('no account');
        self::assertSame('Ada Obi', $user->getName());
        self::assertSame(AccountOrigin::Staff, $user->getOrigin());
        self::assertSame([], $user->getEmailAddresses());
        self::assertNull($user->getPassword());
        self::assertTrue($user->isVerified());
        self::assertSame($user->getId()->toRfc4122(), $this->entry($this->ada)->getAccount()?->getId()->toRfc4122());
        self::assertSame('Ada Obi', Type\shape(['name' => Type\string()], true)->coerce($answer['account'] ?? null)['name']);
        self::assertTrue($this->audited('phone.account_made'));
        self::assertTrue($this->audited('staff.account_linked'));
        self::assertTrue($this->audited('phone.signed_in'));
    }

    #[Test]
    public function aCodeSentAndNeverAcceptedLeavesNoAccountBehind(): void
    {
        $token = $this->link($this->ada);
        $handle = $this->send($token);
        $this->signIn($token, $handle, '000000' === $this->codeTo(self::NUMBER) ? '111111' : '000000');

        self::assertSame(422, $this->statusCode());
        self::assertNull($this->accountOn(self::NUMBER));
        self::assertSame(0, self::em()->getRepository(User::class)->count(['origin' => AccountOrigin::Staff]));
    }

    #[Test]
    public function aNumberThatIsAVerifiedAccountsPrimarySignsIntoItAndMakesNoSecond(): void
    {
        $kemi = $this->account('kemi@ade.ng', 'Kemi Ade');
        $this->phone($kemi, self::NUMBER, primary: true, verified: true);
        $token = $this->link($this->ada);

        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame($kemi->getId()->toRfc4122(), $this->entry($this->ada)->getAccount()?->getId()->toRfc4122());
        self::assertSame(0, self::em()->getRepository(User::class)->count(['origin' => AccountOrigin::Staff]));
        self::assertSame('Kemi Ade', Type\shape(['name' => Type\string()], true)->coerce($answer['account'] ?? null)['name']);
    }

    #[Test]
    public function withTwoFactorOnTheAuthenticatorIsAskedNextNamingTheEmail(): void
    {
        $kemi = $this->account('kemi@ade.ng', 'Kemi Ade');
        $this->phone($kemi, self::NUMBER, primary: true, verified: true);
        $this->twoFactorOn($kemi);
        $token = $this->link($this->ada);

        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));

        self::assertSame(202, $this->statusCode(), Json\encode($answer));
        self::assertSame('kemi@ade.ng', $answer['email']);
        self::assertNull($answer['phone']);
        self::assertArrayNotHasKey('accessToken', $answer);
        self::assertFalse(Str\contains(Json\encode($answer), 'Kemi'));
    }

    #[Test]
    public function withTwoFactorOnTheEntryIsLinkedAndTheSignInAuditedOnlyOnceItPasses(): void
    {
        $kemi = $this->account('kemi@ade.ng', 'Kemi Ade');
        $this->phone($kemi, self::NUMBER, primary: true, verified: true);
        $secret = $this->twoFactorOn($kemi);
        $token = $this->link($this->ada);

        $asked = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER), 'cookie');

        self::assertSame(202, $this->statusCode(), Json\encode($asked));
        self::assertNull($this->entry($this->ada)->getAccount(), 'the phone alone links nothing');
        self::assertFalse($this->audited('staff.account_linked'));
        self::assertFalse($this->audited('phone.signed_in'));

        $this->verify($asked, $secret);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($kemi->getId()->toRfc4122(), $this->entry($this->ada)->getAccount()?->getId()->toRfc4122());
        self::assertTrue($this->audited('staff.account_linked'));
        self::assertTrue($this->audited('phone.signed_in'));
    }

    #[Test]
    public function withTwoFactorOnAndNoEmailTheStepNamesTheMaskedNumberAlone(): void
    {
        $token = $this->link($this->ada);
        $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));
        $this->twoFactorOn($this->accountOn(self::NUMBER) ?? self::fail('no account'));
        self::em()->getConnection()->executeStatement("UPDATE verification_challenges SET created_at = created_at - INTERVAL '1 hour'");

        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));

        self::assertSame(202, $this->statusCode(), Json\encode($answer));
        self::assertNull($answer['email']);
        self::assertSame(['countryCode' => 'NG', 'lastDigits' => '0009'], $answer['phone']);
        self::assertFalse(Str\contains(Json\encode($answer), 'Ada'));
        self::assertFalse(Str\contains(Json\encode($answer), '8031110009'));
    }

    #[Test]
    public function anAccountWithNoEmailLabelsItsAuthenticatorEntryWithItsNumber(): void
    {
        $token = $this->link($this->ada);
        $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));
        $account = $this->accountOn(self::NUMBER) ?? self::fail('no account');

        $enrolled = $this->as($account, 'POST', '/api/auth/two-factor/enrol');

        self::assertStringStartsWith('otpauth://totp/Soirely%3A%2B2348031110009?', Type\string()->coerce($enrolled['otpauthUri']));
    }

    #[Test]
    public function anAccountWithAnEmailKeepsItAsTheAuthenticatorLabel(): void
    {
        $kemi = $this->account('kemi@ade.ng', 'Kemi Ade');
        $this->phone($kemi, self::NUMBER, primary: true, verified: true);

        $enrolled = $this->as($kemi, 'POST', '/api/auth/two-factor/enrol');

        self::assertStringStartsWith('otpauth://totp/Soirely%3Akemi%40ade.ng?', Type\string()->coerce($enrolled['otpauthUri']));
    }

    #[Test]
    public function aPhoneOnlyAccountIsRefusedAnInvitationUntilItHasTheAddressVerified(): void
    {
        $token = $this->link($this->ada);
        $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));
        $account = $this->accountOn(self::NUMBER) ?? self::fail('no account');
        [$invitation, $link] = self::invitationTo('ada@obi.ng');

        $preview = $this->as($account, 'POST', '/api/invitations/link', ['token' => $link]);
        self::assertTrue($preview['needsEmail']);
        self::assertNull($preview['signedInAs']);
        self::assertSame(['countryCode' => 'NG', 'lastDigits' => '0009'], $preview['signedInAsPhone']);

        $refused = $this->as($account, 'POST', '/api/invitations/' . $invitation->getId()->toRfc4122() . '/accept');
        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::InvitationNeedsEmail->type(), $refused['type']);

        $user = self::em()->find(User::class, $account->getId()) ?? self::fail('no user');
        $address = new EmailAddress($user, 'ada@obi.ng', true);
        $address->setVerifiedAt(new DateTimeImmutable());
        $user->addEmailAddress($address);
        self::em()->persist($address);
        self::em()->flush();

        self::assertFalse($this->as($account, 'POST', '/api/invitations/link', ['token' => $link])['needsEmail']);
        $this->as($account, 'POST', '/api/invitations/' . $invitation->getId()->toRfc4122() . '/accept');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function aVerifiedAlternativeOnAnotherAccountSignsIntoNothingAndSaysSoOnlyAfterTheRightCode(): void
    {
        $kemi = $this->account('kemi@ade.ng', 'Kemi Ade');
        $this->phone($kemi, '+2348031119999', primary: true, verified: true);
        $this->phone($kemi, self::NUMBER, primary: false, verified: true);
        $token = $this->link($this->ada);
        $handle = $this->send($token);
        $sent = $this->last();

        self::assertSame(['handle', 'cooldownSeconds'], Vec\keys($sent));

        $this->signIn($token, $handle, '000000' === $this->codeTo(self::NUMBER) ? '111111' : '000000');
        self::assertSame('verification_code_invalid', $this->errorCode());

        $answer = $this->signIn($token, $handle, $this->codeTo(self::NUMBER));

        self::assertSame(409, $this->statusCode(), Json\encode($answer));
        self::assertSame('phone_alternative', $this->errorCode());
        self::assertFalse(Str\contains(Json\encode($answer), 'Kemi'));
        self::assertFalse(Str\contains(Json\encode($answer), 'kemi@'));
        self::assertNull($this->entry($this->ada)->getAccount());
        self::assertSame(0, self::em()->getRepository(User::class)->count(['origin' => AccountOrigin::Staff]));
        self::assertSame($kemi->getId()->toRfc4122(), $this->ownerOf(self::NUMBER));
    }

    #[Test]
    public function anUnverifiedNumberOnAnotherAccountIsReleasedByTheRightCodeAndNeverSignsIntoIt(): void
    {
        $kemi = $this->account('kemi@ade.ng', 'Kemi Ade');
        $this->phone($kemi, self::NUMBER, primary: true, verified: false);
        $token = $this->link($this->ada);

        $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $made = $this->accountOn(self::NUMBER) ?? self::fail('no account');
        self::assertNotSame($kemi->getId()->toRfc4122(), $made->getId()->toRfc4122());
        self::assertSame('Ada Obi', $made->getName());
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function unconfirmed(): iterable
    {
        yield 'missing' => [[]];
        yield 'false' => [['adultConfirmed' => false]];
        yield 'a number, not a JSON true' => [['adultConfirmed' => 1]];
    }

    /** @param array<string, mixed> $confirmation */
    #[DataProvider('unconfirmed')]
    #[Test]
    public function withoutTheAdultConfirmationTheLinkSendsNoCodeWhateverAccountTheNumberIsOn(array $confirmation): void
    {
        $token = $this->link($this->ada);
        $this->post('/api/staff-links/sign-in/send', ['token' => $token, ...$confirmation]);
        $withNoAccount = $this->last();
        self::assertSame(422, $this->statusCode(), Json\encode($withNoAccount));
        self::assertSame(ErrorCode::ValidationFailed->type(), $withNoAccount['type'] ?? null);
        self::assertSame([['propertyPath' => 'adultConfirmed', 'message' => 'Confirm that you are 18 or older to continue.', 'code' => 'adult_confirmation_required']], $withNoAccount['violations'] ?? null);

        $this->phone($this->account('kemi@ade.ng', 'Kemi Ade'), self::NUMBER, primary: true, verified: true);
        $this->post('/api/staff-links/sign-in/send', ['token' => $token, ...$confirmation]);

        self::assertSame($withNoAccount['violations'], $this->last()['violations'] ?? null);
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame(0, self::em()->getRepository(PhoneSignIn::class)->count([]));
    }

    #[Test]
    public function aLinksAttemptNeverConfirmedIsRefusedAtTheCodeEvenWhenConfirmedThere(): void
    {
        $token = $this->link($this->ada);
        $handle = $this->send($token);
        self::em()->getConnection()->executeStatement('UPDATE phone_sign_ins SET adult_confirmed = false');
        self::em()->clear();

        $this->post('/api/staff-links/sign-in', ['token' => $token, 'handle' => $handle, 'code' => $this->codeTo(self::NUMBER), 'adultConfirmed' => true]);

        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
        self::assertStringContainsString('adult_confirmation_required', Json\encode($this->last()));
        self::assertNull($this->accountOn(self::NUMBER));
        self::assertNull($this->entry($this->ada)->getAccount());
    }

    #[Test]
    public function aConfirmationOnAnotherLinkSignsNobodyInHere(): void
    {
        $cloakroom = $this->newJob('Cloakroom', 'check_in');
        $bola = $this->person('Bola Ade', '0803 111 0010', $cloakroom);
        $this->onShift($bola, $cloakroom);
        $handle = $this->send($this->link($bola));

        $this->signIn($this->link($this->ada), $handle, $this->codeTo('+2348031110010'));

        self::assertSame(ErrorCode::VerificationCodeExpired->type(), $this->last()['type'] ?? null);
        self::assertNull($this->accountOn('+2348031110010'));
        self::assertNull($this->entry($this->ada)->getAccount());
    }

    #[Test]
    public function theLinksAdultConfirmationGoesOnceTheCodeIsProvedWithTwoFactorStillToPass(): void
    {
        $kemi = $this->account('kemi@ade.ng', 'Kemi Ade');
        $this->phone($kemi, self::NUMBER, primary: true, verified: true);
        $this->twoFactorOn($kemi);
        $token = $this->link($this->ada);

        $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));

        self::assertSame(202, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(0, self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM phone_sign_ins WHERE adult_confirmed'));
    }

    #[Test]
    public function aSecondSendInsideTheCooldownWaitsAsAResendDoes(): void
    {
        $token = $this->link($this->ada);
        $this->send($token);

        $this->post('/api/staff-links/sign-in/send', ['token' => $token, 'adultConfirmed' => true]);

        self::assertSame(429, $this->statusCode());
        self::assertNotNull($this->client->getResponse()->headers->get('Retry-After'));
    }

    #[Test]
    public function signedInThroughTheLinkTheAccountHoldsTheJobsLevelAndNothingAbove(): void
    {
        $user = $this->signedIn();

        $this->as($user, 'GET', '/api/events/' . $this->eventId . '/guests');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->as($user, 'PATCH', '/api/events/' . $this->eventId, ['name' => 'Renamed']);
        self::assertSame(403, $this->statusCode());

        $this->as($user, 'GET', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/members');
        self::assertContains($this->statusCode(), [403, 404]);
    }

    #[Test]
    public function anAccountPastItsFirstWeekIsNotPrunedAndItsNumberStillSignsIntoIt(): void
    {
        $user = $this->signedIn();
        self::em()->getConnection()->executeStatement('UPDATE users SET created_at = :at WHERE id = :id', ['at' => '2027-02-26 17:00:00', 'id' => $user->getId()->toRfc4122()]);

        self::service(UnverifiedAccountPruner::class)->prune();

        $this->signsStraightBackIn($user);
    }

    #[Test]
    public function anUnverifiedAddressSomebodyElseRegistersLeavesTheAccountAndItsNumberStillSignsIntoIt(): void
    {
        $user = $this->signedIn();
        self::em()->persist(new EmailAddress($user, 'not-mine@example.com'));
        self::em()->flush();

        $registered = self::service(UserRegistrar::class)->registerConfirmed('not-mine@example.com', 'Real owner', 'hash')->user;

        self::assertFalse($registered->getId()->equals($user->getId()));
        $this->signsStraightBackIn($user);
        self::assertSame([], $this->accountOn(self::NUMBER)?->getEmailAddresses());
    }

    #[Test]
    public function aMemberSignedInByTheirLinkKeepsTheirOrganisationRoleAndIsNotListedAsOutside(): void
    {
        $this->phone($this->owner, self::NUMBER, primary: true, verified: true);
        $token = $this->link($this->ada);
        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER), 'cookie');
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        self::assertNull($this->outsideRole($this->owner));
        $this->as($this->owner, 'GET', '/api/events/' . $this->eventId);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/my-night');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->signsOutWithTheLink($token, $answer, $this->owner);
    }

    #[Test]
    public function aMemberWithNoRoleOnTheEventGetsNothingFromTheLinkButTheirNight(): void
    {
        $member = $this->account('kemi@ade.ng', 'Kemi Ade');
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $member, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        $this->phone($member, self::NUMBER, primary: true, verified: true);
        $token = $this->link($this->ada);
        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER), 'cookie');
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        self::assertNull($this->outsideRole($member));
        $this->as($member, 'GET', '/api/events/' . $this->eventId);
        self::assertSame(404, $this->statusCode(), Json\encode($this->last()));
        $this->as($member, 'GET', '/api/events/' . $this->eventId . '/my-night');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->signsOutWithTheLink($token, $answer, $member);
    }

    /** @return iterable<string, array{0: string, 1: string, 2: list<string>, 3: int, 4: int}> job access, level, the event read's permissions, the stations read, the other areas' reads */
    public static function jobLevels(): iterable
    {
        $reads = ['events.read', 'guests.read', 'seating.read', 'run_of_show.read', 'people.read'];

        yield 'Can view' => ['view', 'can_view', $reads, 403, 200];
        yield 'Can check guests in' => ['check_in', 'can_check_in', [...$reads, 'guests.check_in'], 403, 200];
        yield 'Can work the floor' => ['floor', 'can_work_floor', ['events.read', 'service.work'], 403, 403];
        yield 'Can work the pass' => ['pass', 'can_work_pass', ['events.read', 'service.work'], 200, 403];
        yield 'Can run the floor' => ['run', 'can_run_floor', ['events.read', 'service.work', 'service.manage'], 200, 403];
    }

    /** @param list<string> $permissions */
    #[Test]
    #[DataProvider('jobLevels')]
    public function aJobsLevelIsWhatTheStaffLinkHoldsAndAServiceLevelReadsTheEventsCardAndNothingElse(string $access, string $level, array $permissions, int $stations, int $areas): void
    {
        $this->jobAccess($access);
        $user = $this->signedIn();

        self::assertSame($level, $this->outsideRole($user));
        $event = Type\shape(['event' => Type\shape(['permissions' => Type\vec(Type\string())], true)], true)->coerce($this->as($user, 'GET', '/api/events/' . $this->eventId));
        self::assertSame(200, $this->statusCode(), "the event's card opens Overview (sc-95382)");
        self::assertEqualsCanonicalizing($permissions, $event['event']['permissions']);
        $this->as($user, 'GET', '/api/events/' . $this->eventId . '/service/stations');
        self::assertSame($stations, $this->statusCode(), Json\encode($this->last()));
        foreach (['/guests', '/schedule', '/seating-plan', '/people'] as $rest) {
            $this->as($user, 'GET', '/api/events/' . $this->eventId . $rest);
            self::assertSame($areas, $this->statusCode(), $rest);
        }
    }

    #[Test]
    public function aJobsLevelChangedOnTheNightAppliesOnTheNextRequest(): void
    {
        $user = $this->signedIn();
        self::assertSame('can_check_in', $this->outsideRole($user));

        $this->jobAccess('view');

        self::assertSame('can_view', $this->outsideRole($user));
    }

    #[Test]
    public function anEventHeldByAStaffLinkAndAGrantFromOutsideIsListedOnceAtTheGrantsLevel(): void
    {
        $user = $this->signedIn();
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/people', ['address' => self::NUMBER, 'role' => 'can_view']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        $outside = Type\vec(Type\shape(['id' => Type\string(), 'role' => Type\string()], true))->coerce($this->as($user, 'GET', '/api/auth/me')['outsideEvents'] ?? null);

        self::assertSame([[$this->eventId, 'can_view']], Vec\map($outside, static fn (array $one): array => [$one['id'], $one['role']]));
    }

    #[Test]
    public function replacingTheLinkEndsTheGrantAtOnce(): void
    {
        $user = $this->signedIn();
        $this->as($this->owner, 'POST', $this->path($this->ada . '/link/replace'));

        $this->as($user, 'GET', '/api/events/' . $this->eventId . '/guests');

        self::assertContains($this->statusCode(), [403, 404]);
    }

    #[Test]
    public function theSignInCodeIsSentWithNoMessageCreditsAndChargesNothing(): void
    {
        self::em()->getConnection()->executeStatement('UPDATE billing_accounts SET credit_balance = 0');
        $before = self::em()->getConnection()->fetchOne('SELECT SUM(credit_balance) FROM billing_accounts');
        $token = $this->link($this->ada);

        $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($before, self::em()->getConnection()->fetchOne('SELECT SUM(credit_balance) FROM billing_accounts'));
    }

    /** sc-143318: a phone sign-in's poll that meets a final refusal answers as before, and Twilio is asked once. */
    #[Test]
    public function aSignInPollThatMeetsAFinalTextRefusalAsksTwilioOnce(): void
    {
        self::getContainer()->set(PhoneCodeChannels::class, new PhoneCodeChannels(true, 'US'));
        $twilio = self::service(AnsweringTextMessageSender::class);
        $twilio->answerWith(new MockResponse('{"code":21211,"message":"Invalid \'To\' Phone Number"}', ['http_code' => 400]), new MockResponse('{"code":21211,"message":"Invalid \'To\' Phone Number"}', ['http_code' => 400]));
        $token = $this->link($this->ada);
        $handle = $this->send($token);
        self::em()->getConnection()->executeStatement('UPDATE verification_challenges SET created_at = :at', ['at' => new DateTimeImmutable('-31 seconds')->format('Y-m-d H:i:s')]);

        $this->post('/api/auth/phone-sign-in/state', ['handle' => $handle]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->post('/api/auth/phone-sign-in/state', ['handle' => $handle]);
        self::assertSame(200, $this->statusCode());

        self::assertSame(1, $twilio->asked());
        $this->signIn($token, $handle, $this->codeTo(self::NUMBER));
        self::assertSame(200, $this->statusCode(), 'the code still signs in');
    }

    /** sc-201615: a link's sign-in saves no country, so the number's own decides. */
    #[Test]
    public function aFirstSendToANumberNoCodeCanReachIsRefusedAndLeavesNothing(): void
    {
        $token = $this->americanLink();
        $this->textsClosed('US');

        $this->post('/api/staff-links/sign-in/send', ['token' => $token, 'adultConfirmed' => true]);
        self::assertSame(ErrorCode::PhoneCodeUndeliverable->type(), $this->last()['type'] ?? null);
        self::assertSame(422, $this->statusCode());
        self::assertSame(0, self::em()->getRepository(PhoneSignIn::class)->count([]));

        $this->post('/api/staff-links/sign-in/send', ['token' => $token, 'adultConfirmed' => true]);
        self::assertSame(422, $this->statusCode(), 'no cooldown for a code that never went');
    }

    #[Test]
    public function aResendRefusedOnceTheRouteClosesKeepsTheCodeAlreadyTexted(): void
    {
        $token = $this->americanLink();
        $this->textsClosed('');
        $handle = $this->send($token);
        $code = $this->codeTo(self::AMERICAN);
        self::em()->getConnection()->executeStatement('UPDATE verification_challenges SET created_at = :at', ['at' => new DateTimeImmutable('-61 seconds')->format('Y-m-d H:i:s')]);
        $this->textsClosed('US');

        $this->post('/api/auth/phone-sign-in/resend', ['handle' => $handle]);
        self::assertSame(ErrorCode::PhoneCodeUndeliverable->type(), $this->last()['type'] ?? null);
        self::assertSame(1, self::em()->getRepository(VerificationChallenge::class)->count(['phoneSignIn' => self::em()->getRepository(PhoneSignIn::class)->findOneBy([])]));

        $this->signIn($token, $handle, $code);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function signedInAsTheEntrysAccountTheLinkSaysYoursAndAnotherAccountIsToldWhoseItIs(): void
    {
        $user = $this->signedIn();
        $token = $this->link($this->ada);

        $this->as($user, 'POST', '/api/staff-links/look', ['token' => $token]);
        self::assertSame(['yours', null, null], [$this->last()['reader'] ?? null, $this->last()['name'] ?? null, $this->last()['signedOutAt'] ?? null], 'a session that does not end with the grants names no sign-out time');

        $this->as($this->account('sam@okafor.ng', 'Samuel Okafor'), 'POST', '/api/staff-links/look', ['token' => $token]);
        self::assertSame(['other', 'Ada Obi'], [$this->last()['reader'] ?? null, $this->last()['name'] ?? null]);
    }

    #[Test]
    public function aBrowserSessionEndsWithTheLastLiveGrantAndAtOnceWhenItIsRevokedEarly(): void
    {
        $token = $this->link($this->ada);
        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER), 'cookie');
        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        $chain = self::em()->getRepository(RefreshToken::class)->findOneBy(['user' => $this->accountOn(self::NUMBER)]) ?? self::fail('no session');
        self::assertTrue($chain->endsWithGrants());

        $this->refresh();
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->as($this->owner, 'POST', $this->path($this->ada . '/link/replace'));
        $this->refresh();

        self::assertSame(401, $this->statusCode());
    }

    #[Test]
    public function signedInInABrowserTheLinkIsTheEntrysOwnAndSaysWhenItSignsOut(): void
    {
        $token = $this->link($this->ada);
        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER), 'cookie');
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        $this->client->request('POST', '/api/staff-links/look', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . Type\string()->coerce($answer['accessToken']),
        ], content: Json\encode(['token' => $token]));

        $ends = self::service(StaffLinkGrants::class)->lastEndFor($this->accountOn(self::NUMBER) ?? self::fail('no account')) ?? self::fail('no grant');
        self::assertSame(
            ['yours', $ends->setTimezone(new DateTimeZone('Africa/Lagos'))->format(\DATE_ATOM), 'Africa/Lagos'],
            [$this->last()['reader'] ?? null, $this->last()['signedOutAt'] ?? null, $this->last()['timeZone'] ?? null],
            Json\encode($this->last()),
        );
    }

    /** sc-112434: the sign-in opens before the window so the person can say they can't make a shift, and opens nothing else until the window does. */
    #[Test]
    public function aSignInBeforeTheWindowOpensNoNightAndOnlyCantMakeIt(): void
    {
        $shiftId = Type\vec(Type\shape(['id' => Type\string()], true))->coerce($this->as($this->owner, 'GET', $this->path(''))['shifts'] ?? null)[0]['id'];
        $token = $this->link($this->ada);
        $this->at('2027-03-06T04:00:00Z');
        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));
        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        $bearer = ['CONTENT_TYPE' => 'application/json', 'HTTP_AUTHORIZATION' => 'Bearer ' . Type\string()->coerce($answer['accessToken'] ?? null)];

        $this->client->request('POST', '/api/staff-links/night', server: $bearer, content: Json\encode(['token' => $token]));
        self::assertSame(404, $this->statusCode(), 'night');
        $this->client->request('GET', '/api/events/' . $this->eventId . '/my-night', server: $bearer);
        self::assertSame(404, $this->statusCode(), 'my-night');
        $this->client->request('GET', '/api/events/' . $this->eventId . '/my-night/ahead', server: $bearer);
        self::assertSame(200, $this->statusCode(), 'my-night/ahead is their own shifts alone (sc-112423)');

        foreach (['', '/staff', '/guests'] as $route) {
            $this->client->request('GET', '/api/events/' . $this->eventId . $route, server: $bearer);
            self::assertContains($this->statusCode(), [403, 404], 'event' . $route);
        }

        $this->client->request('POST', '/api/staff-links/cant-make-it', server: $bearer, content: Json\encode(['token' => $token, 'shiftId' => $shiftId]));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function aBrowserSessionIsRefusedOnceTheWindowHasEnded(): void
    {
        $token = $this->link($this->ada);
        $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER), 'cookie');
        $this->at('2027-03-07T00:00:00Z');

        $this->refresh();

        self::assertSame(401, $this->statusCode());
    }

    #[Test]
    public function aBrowserSignInCloseToTheWindowsEndHoldsAnAccessTokenEndingWithIt(): void
    {
        $until = $this->closeToTheEnd();
        $token = $this->link($this->ada);

        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER), 'cookie');

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame($until->getTimestamp(), $this->expiryOf($answer));
    }

    #[Test]
    public function withTwoFactorOnABrowserSignInCloseToTheWindowsEndHoldsAnAccessTokenEndingWithIt(): void
    {
        $kemi = $this->account('kemi@ade.ng', 'Kemi Ade');
        $this->phone($kemi, self::NUMBER, primary: true, verified: true);
        $secret = $this->twoFactorOn($kemi);
        $until = $this->closeToTheEnd();
        $token = $this->link($this->ada);
        $asked = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER), 'cookie');

        $answer = $this->verify($asked, $secret);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame($until->getTimestamp(), $this->expiryOf($answer));
    }

    #[Test]
    public function anAppSessionKeepsTheUsualLife(): void
    {
        $token = $this->link($this->ada);
        $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));
        $chain = self::em()->getRepository(RefreshToken::class)->findOneBy(['user' => $this->accountOn(self::NUMBER)]) ?? self::fail('no session');

        self::assertFalse($chain->endsWithGrants());
    }

    #[Test]
    public function deletingTheStaffAccountLeavesTheRosterEntryItsNameAndNoLink(): void
    {
        $user = $this->signedIn();
        self::em()->remove(self::em()->find(User::class, $user->getId()) ?? self::fail('no user'));
        self::em()->flush();
        self::em()->clear();

        $entry = $this->entry($this->ada);
        self::assertNull($entry->getAccount());
        self::assertSame('Ada Obi', $entry->getFullName());
    }

    #[Test]
    public function aLinkedMemberOfAGoogleOrAppleOnlyOrganisationIsRefusedAfterTheRightCodeAndTheEntryIsLinked(): void
    {
        $tope = $this->providerOnlyMember();
        $token = $this->link($this->ada);
        $sessions = self::em()->getRepository(RefreshToken::class)->count(['user' => $tope->getId()]);

        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER), 'cookie');

        self::assertSame(403, $this->statusCode(), Json\encode($answer));
        self::assertSame(ErrorCode::OAuthOnly->type(), $answer['type'] ?? null);
        self::assertSame('Lumen Feiras', $answer['organisation'] ?? null);
        self::assertSame('tope@lumen.pt', $answer['email'] ?? null);
        self::assertSame(['google'], $answer['providers'] ?? null);
        self::assertArrayNotHasKey('accessToken', $answer);
        self::assertNull($this->client->getCookieJar()->get(RefreshTokenCookies::NAME, RefreshTokenCookies::PATH), 'no session');
        self::assertSame($sessions, self::em()->getRepository(RefreshToken::class)->count(['user' => $tope->getId()]));
        self::assertSame($tope->getId()->toRfc4122(), $this->entry($this->ada)->getAccount()?->getId()->toRfc4122(), 'the link ties the entry to the account');
        self::assertTrue($this->audited('staff.account_linked'));
        self::assertFalse($this->audited('phone.signed_in'));
    }

    #[Test]
    public function aLinkedMemberAtARequiredSingleSignOnDomainIsRefusedAfterTheRightCode(): void
    {
        $tope = $this->providerOnlyMember();
        $this->requireSingleSignOn($this->lumenOf($tope), 'lumen.pt');
        $token = $this->link($this->ada);

        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));

        self::assertSame([403, ErrorCode::SsoSignInRequired->type()], [$this->statusCode(), $answer['type'] ?? null], Json\encode($answer));
        self::assertSame(['Lumen Feiras', 'Okta'], [$answer['organisation'] ?? null, $answer['provider'] ?? null]);
        self::assertArrayNotHasKey('accessToken', $answer);
        self::assertSame($tope->getId()->toRfc4122(), $this->entry($this->ada)->getAccount()?->getId()->toRfc4122(), 'the link ties the entry to the account');
    }

    #[Test]
    public function aLinkedMemberIsRefusedTheirOwnOrganisationsLinkAsWell(): void
    {
        $this->phone($this->owner, self::NUMBER, primary: true, verified: true);
        $this->linkProvider($this->owner, 'g-owner');
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $organisation->setProviderSignInOnly(true);
        self::em()->flush();
        $token = $this->link($this->ada);

        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));

        self::assertSame([403, ErrorCode::OAuthOnly->type()], [$this->statusCode(), $answer['type'] ?? null], Json\encode($answer));
        self::assertSame('Ìrè Events', $answer['organisation'] ?? null);
    }

    #[Test]
    public function withTwoFactorOnALinkedMemberIsRefusedBeforeTheTwoFactorStep(): void
    {
        $tope = $this->providerOnlyMember();
        $this->twoFactorOn($tope);
        $token = $this->link($this->ada);

        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));

        self::assertSame([403, ErrorCode::OAuthOnly->type()], [$this->statusCode(), $answer['type'] ?? null], Json\encode($answer));
        self::assertArrayNotHasKey('twoFactorChallenge', $answer);
    }

    #[Test]
    public function sendCodeAnswersAlikeForARefusedMembersNumberAndAnyOther(): void
    {
        $gate = $this->newJob('Gate', 'check_in');
        $other = $this->person('Femi Ola', '0803 111 0010', $gate);
        $this->onShift($other, $gate);
        $this->providerOnlyMember();

        foreach ([$this->ada, $other] as $staffId) {
            $this->post('/api/staff-links/sign-in/send', ['token' => $this->link($staffId), 'adultConfirmed' => true]);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
            self::assertSame(['handle', 'cooldownSeconds'], Vec\keys($this->last()));
        }
    }

    #[Test]
    public function anUnlinkedMemberOfAGoogleOrAppleOnlyOrganisationIsStillSignedInByCodeAndReadsButCannotChange(): void
    {
        $tope = $this->providerOnlyMember();
        $this->unlinkProviders($tope);
        $token = $this->link($this->ada);

        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        $this->as($tope, 'PATCH', '/api/orgs/' . $this->lumenOf($tope)->getId()->toRfc4122(), ['name' => 'Renamed']);
        self::assertSame([403, ErrorCode::OAuthOnlyUnlinked->type()], [$this->statusCode(), $this->last()['type'] ?? null], Json\encode($this->last()));
    }

    #[Test]
    public function aMemberOfAnOrganisationRequiringOnlyTwoFactorIsSignedInByCodeAsBefore(): void
    {
        $tope = $this->providerOnlyMember();
        $lumen = $this->lumenOf($tope);
        $lumen->setProviderSignInOnly(false);
        $lumen->setAdministratorsNeedTwoFactor(true);
        self::em()->flush();
        $token = $this->link($this->ada);

        $answer = $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertTrue($this->audited('phone.signed_in'));
    }

    /** Tope, an Admin of Lumen Feiras, which signs in with Google or Apple only, with Google linked; Ada's entry's mobile is their verified primary. */
    private function providerOnlyMember(): User
    {
        $founder = $this->account('owner@lumen.pt', 'Lumen Owner');
        $lumen = self::service(OrganisationFounder::class)->found($founder, 'Lumen Feiras', 'PT', 'Europe/Lisbon');
        $lumen->setProviderSignInOnly(true);
        self::em()->flush();
        $tope = $this->account('tope@lumen.pt', 'Tope Bello');
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $lumen, 'seededAs' => SeededRole::Admin]) ?? self::fail('no role');
        self::em()->persist(new Membership($lumen, self::em()->find(User::class, $tope->getId()) ?? self::fail('no user'), $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        $this->linkProvider($tope, 'g-tope');
        $this->phone($tope, self::NUMBER, primary: true, verified: true);

        return $tope;
    }

    private function requireSingleSignOn(Organisation $organisation, string $domain): void
    {
        $now = new DateTimeImmutable();
        $proved = new EmailDomain($organisation, $domain, 'record', $now);
        $proved->found($now);
        $provider = new SsoProvider($organisation, SsoProtocol::Oidc, 'Okta', $now);
        $provider->setSwitchedOnAt($now);
        $organisation->setSsoRequiredSince($now);
        self::em()->persist($proved);
        self::em()->persist($provider);
        self::em()->flush();
    }

    private function lumenOf(User $user): Organisation
    {
        return self::em()->getRepository(Membership::class)->findOneBy(['user' => $user->getId()])?->getOrganisation() ?? self::fail('no organisation');
    }

    private function linkProvider(User $user, string $subject): void
    {
        self::em()->persist(new ProviderIdentity(self::em()->find(User::class, $user->getId()) ?? self::fail('no user'), IdentityProvider::Google, $subject, null));
        self::em()->flush();
    }

    private function unlinkProviders(User $user): void
    {
        foreach (self::em()->getRepository(ProviderIdentity::class)->findBy(['user' => $user->getId()]) as $identity) {
            self::em()->remove($identity);
        }

        self::em()->flush();
    }

    private function signedIn(): User
    {
        $token = $this->link($this->ada);
        $this->signIn($token, $this->send($token), $this->codeTo(self::NUMBER));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $this->accountOn(self::NUMBER) ?? self::fail('no account');
    }

    private function signsStraightBackIn(User $user): void
    {
        self::em()->getConnection()->executeStatement("UPDATE verification_challenges SET created_at = created_at - INTERVAL '1 hour'");
        self::assertSame($user->getId()->toRfc4122(), $this->signedIn()->getId()->toRfc4122());
        self::assertSame('can_check_in', $this->outsideRole($user));
    }

    /** @param array<string, mixed> $answer a cookie sign-in's answer */
    private function signsOutWithTheLink(#[SensitiveParameter] string $token, array $answer, User $user): void
    {
        $plain = $this->client->getCookieJar()->get(RefreshTokenCookies::NAME, RefreshTokenCookies::PATH)?->getValue() ?? self::fail('no cookie');
        $chain = self::em()->getRepository(RefreshToken::class)->findOneBy(['tokenHash' => TokenIssuer::hash($plain)]) ?? self::fail('no session');
        self::assertTrue($chain->endsWithGrants());
        self::assertTrue($chain->getUser()->getId()->equals($user->getId()));

        $this->client->request('POST', '/api/staff-links/look', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . Type\string()->coerce($answer['accessToken']),
        ], content: Json\encode(['token' => $token]));

        $ends = self::service(StaffLinkGrants::class)->lastEndFor(self::em()->find(User::class, $user->getId()) ?? self::fail('no user')) ?? self::fail('no grant');
        self::assertSame($ends->setTimezone(new DateTimeZone('Africa/Lagos'))->format(\DATE_ATOM), $this->last()['signedOutAt'] ?? null, Json\encode($this->last()));
    }

    private function outsideRole(User $user): ?string
    {
        $outside = Type\vec(Type\shape(['id' => Type\string(), 'role' => Type\string()], true))->coerce($this->as($user, 'GET', '/api/auth/me')['outsideEvents'] ?? null);

        return Iter\search($outside, fn (array $one): bool => $one['id'] === $this->eventId)['role'] ?? null;
    }

    private function refresh(): void
    {
        $this->client->request('POST', '/api/auth/refresh', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ORIGIN' => 'http://localhost:5173'], content: Json\encode(['refreshTokenIn' => 'cookie']));
    }

    private function link(string $staffId): string
    {
        $answer = $this->as($this->owner, 'POST', $this->path($staffId . '/link'));
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        return Str\after_last(Type\string()->coerce($answer['url'] ?? null), '/') ?? self::fail('no token');
    }

    private function americanLink(): string
    {
        $jobId = $this->newJob('Side door', 'check_in');
        $staffId = $this->person('Ben Cole', self::AMERICAN, $jobId, 'US');
        $this->onShift($staffId, $jobId);

        return $this->link($staffId);
    }

    /** A change of configuration is a new boot, keeping what was sent. */
    private function textsClosed(string $countries): void
    {
        $texts = self::service(RecordingTextMessageSender::class);
        self::$kernel?->shutdown();
        self::$kernel?->boot();
        self::getContainer()->set(RecordingTextMessageSender::class, $texts);
        self::getContainer()->set(PhoneCodeChannels::class, new PhoneCodeChannels(true, 'US', $countries));
    }

    private function send(#[SensitiveParameter] string $token): string
    {
        $this->post('/api/staff-links/sign-in/send', ['token' => $token, 'adultConfirmed' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return Type\string()->coerce($this->last()['handle'] ?? null);
    }

    /** @return array<string, mixed> */
    private function signIn(#[SensitiveParameter] string $token, #[SensitiveParameter] string $handle, #[SensitiveParameter] string $code, string $delivery = 'body'): array
    {
        $this->post('/api/staff-links/sign-in', ['token' => $token, 'handle' => $handle, 'code' => $code, 'refreshTokenIn' => $delivery]);

        return $this->last();
    }

    private function accountOn(string $number): ?User
    {
        self::em()->clear();

        return self::em()->getRepository(PhoneNumber::class)->findOneBy(['number' => $number])?->getUser();
    }

    private function ownerOf(string $number): ?string
    {
        return $this->accountOn($number)?->getId()->toRfc4122();
    }

    private function entry(string $staffId): StaffMember
    {
        self::em()->clear();

        return self::em()->find(StaffMember::class, $staffId) ?? self::fail('no entry');
    }

    private function audited(string $action): bool
    {
        return (int) self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM audit_entries WHERE action = ?', [$action]) > 0;
    }

    private function phone(User $user, string $number, bool $primary, bool $verified): void
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $phone = new PhoneNumber($who, $number, $primary, 'NG');
        $phone->setVerifiedAt($verified ? new DateTimeImmutable() : null);
        $who->addPhoneNumber($phone);
        self::em()->persist($phone);
        self::em()->flush();
    }

    /**
     * @param array<string, mixed> $asked
     * @param non-empty-string     $secret
     *
     * @return array<string, mixed>
     */
    private function verify(array $asked, #[SensitiveParameter] string $secret): array
    {
        $this->client->request('POST', '/api/auth/two-factor/verify', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ORIGIN' => 'http://localhost:5173'], content: Json\encode([
            'challenge' => $asked['twoFactorChallenge'],
            'code' => TOTP::createFromSecret($secret)->at(Type\uint()->coerce(new Clock()->now()->getTimestamp())),
            'refreshTokenIn' => 'cookie',
        ]));

        return $this->last();
    }

    /** Five minutes before Ada's window ends, well inside an access token's usual life. */
    private function closeToTheEnd(): DateTimeImmutable
    {
        $until = self::service(StaffLinks::class)->window($this->entry($this->ada))->until ?? self::fail('no window');
        $this->at($until->modify('-5 minutes')->format(\DATE_ATOM));

        return $until;
    }

    /** @param array<string, mixed> $answer */
    private function expiryOf(array $answer): int
    {
        $claims = self::service(JWTTokenManagerInterface::class)->parse(Type\string()->coerce($answer['accessToken'] ?? null));

        return Type\int()->coerce($claims['exp'] ?? null);
    }

    /** @return non-empty-string */
    private function twoFactorOn(User $user): string
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $secret = Type\non_empty_string()->coerce(TOTP::generate()->getSecret());
        $factor = new TwoFactorFactor($who, self::service(SecretBox::class)->seal($secret));
        $factor->activate(new DateTimeImmutable());
        self::em()->persist($factor);
        self::em()->flush();

        return $secret;
    }

    private function jobAccess(string $access): void
    {
        $this->as($this->owner, 'PUT', $this->path('jobs/' . $this->jobId), ['name' => 'Bar door', 'access' => $access]);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
    }

    private function at(string $instant): void
    {
        self::mockTime(new DateTimeImmutable($instant));
    }

    private function onShift(string $staffId, string $jobId): void
    {
        $this->as($this->owner, 'POST', $this->path('shifts'), ['job' => $jobId, 'startsAt' => '2027-03-06T18:00', 'endsAt' => '2027-03-06T23:00', 'needed' => 1]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $shifts = Type\vec(Type\shape(['id' => Type\string(), 'job' => Type\string()], true))->coerce($this->last()['shifts'] ?? null);
        $shift = Iter\search($shifts, static fn (array $one): bool => $one['job'] === $jobId) ?? self::fail('no shift');
        $this->as($this->owner, 'PUT', $this->path('shifts/' . $shift['id'] . '/people/' . $staffId));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
    }

    private function person(string $name, string $mobile, string $jobId, string $country = 'NG'): string
    {
        $this->as($this->owner, 'POST', $this->path(''), ['fullName' => $name, 'job' => $jobId, 'mobile' => ['countryCode' => $country, 'number' => $mobile]]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return Type\shape(['id' => Type\string()], true)->coerce($this->last()['staff'] ?? null)['id'];
    }

    private function newJob(string $name, string $access): string
    {
        $this->as($this->owner, 'POST', $this->path('jobs'), ['name' => $name, 'access' => $access]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $jobs = Type\vec(Type\shape(['id' => Type\string(), 'name' => Type\string()], true))->coerce($this->as($this->owner, 'GET', $this->path(''))['jobs'] ?? null);

        return (Iter\search($jobs, static fn (array $job): bool => $name === $job['name']) ?? self::fail('no job ' . $name))['id'];
    }

    private function newEvent(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2027-03-06T16:00',
            'endsAt' => '2027-03-07T02:00',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function path(string $rest): string
    {
        return '' === $rest ? '/api/events/' . $this->eventId . '/staff' : '/api/events/' . $this->eventId . '/staff/' . $rest;
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    /** @param array<string, mixed> $body */
    private function post(string $path, array $body): void
    {
        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode($body));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function errorCode(): ?string
    {
        return Str\after_last(Type\string()->coerce($this->last()['type'] ?? ''), '/');
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
