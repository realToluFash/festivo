<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\TokenIssuer;
use App\Domain\User\TwoFactor\Recovery\NotMeLink;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\PhoneCodeChannels;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Entity\AuditEntry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Passkey;
use App\Entity\PhoneNumber;
use App\Entity\RefreshToken;
use App\Entity\Role;
use App\Entity\TwoFactorRecovery;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\TextPayer;
use App\Repository\TwoFactorFactorRepository;
use App\Repository\TwoFactorRecoveryRepository;
use App\Tests\ApiTestCase;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use OTPHP\TOTP;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use stdClass;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Mime\Email;

/** sc-509: back in after losing both the authenticator and the recovery codes, never on one channel alone. */
final class TwoFactorRecoveryTest extends ApiTestCase
{
    use ClockSensitiveTrait;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string ADDRESS = 'folake@example.com';

    private User $person;

    private User $approver;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::getContainer()->set(PhoneCodeChannels::class, new PhoneCodeChannels(true, 'NG'));

        $this->person = $this->account(self::ADDRESS, 'Folake Adeyemi');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->person, 'Ìrè Events', 'NG', 'Africa/Lagos');
        $this->approver = $this->account('bisi@example.com', 'Bisi Ade');
        $this->join($this->approver, SeededRole::Owner);
        self::em()->flush();
        $this->turnOnTwoFactor();
    }

    #[Test]
    public function anEmailCodeAloneProvesItWhenThereIsNoVerifiedPhone(): void
    {
        self::drainNotifications();
        $opening = $this->call('POST', '/api/auth/two-factor/recovery/opening', ['challenge' => $this->challenge()]);
        self::assertSame([self::ADDRESS, null, ['Ìrè Events'], false], [$opening['email'], $opening['phone'], $opening['organisations'], $opening['nobody']]);
        self::assertNull($opening['recovery'], 'nothing open yet, and nothing sent');
        self::assertSame([], self::getMailerMessages());

        $handle = $this->start();
        $state = $this->prove($handle, $this->emailCode());

        self::assertSame(200, $this->statusCode(), Json\encode($state));
        self::assertArrayNotHasKey('accessToken', $this->last(), 'waiting is not access');
        self::assertSame('waiting', $state['status']);
        self::assertNull($state['codes']);
        self::assertSame(['Somebody asked to get into your account without two-factor'], $this->headingsTo(self::ADDRESS, 'A request to get into your Soirely account'));
        self::assertStringContainsString('proved their email address with a code. They have no verified phone.', $this->mailTo('bisi@example.com', 'Folake Adeyemi asked to get back into their account'));
        self::assertSame([], $this->mailsTo(self::ADDRESS, 'Folake Adeyemi asked to get back into their account'), 'never to the person');
    }

    /** Each email names the factors the member holds: passkeys only, or passkeys and the app (sc-86885). */
    #[Test]
    #[TestWith([false, 'without your passkeys:', 'the passkeys and the recovery codes are lost', 'They lost their passkeys and their recovery codes,'])]
    #[TestWith([true, 'without your passkeys or authenticator:', 'the passkeys, the authenticator and the recovery codes are lost', 'They lost their passkeys, their authenticator and their recovery codes,'])]
    public function theEmailsNameThePasskeysTheMemberHolds(bool $keepsApp, string $code, string $started, string $approver): void
    {
        $person = Type\instance_of(User::class)->coerce(self::em()->find(User::class, $this->person->getId()));
        self::em()->persist(new Passkey($person, 'credential', 'key', '00000000-0000-0000-0000-000000000000', true, 0, new DateTimeImmutable()));
        if (!$keepsApp) {
            self::em()->remove(self::service(TwoFactorFactorRepository::class)->findActiveFor($person) ?? self::fail('the app is on'));
        }
        self::em()->flush();
        self::drainNotifications();

        $handle = $this->start();
        $codeMail = $this->mailTo(self::ADDRESS, 'Your code to get back into Soirely');
        self::assertStringContainsString($code, $codeMail);

        $this->prove($handle, Regex\first_match($codeMail, '/^(\d{6})$/m')[1] ?? self::fail('the email carries no code'));
        $sent = Str\join(Vec\map(
            Type\vec(Type\instance_of(Email::class))->coerce(self::getMailerMessages()),
            static fn (Email $mail): string => Type\string()->coerce($mail->getTextBody()),
        ), "\n");
        self::assertStringContainsString($started, $sent, 'to the member');
        self::assertStringContainsString($approver, $sent, 'to the approver');
    }

    /** A reset link proves only the inbox, so it opens no recovery: that asks for the first factor (sc-29067, Decided, 8 Nov). */
    #[Test]
    public function aResetLinkOpensNoRecovery(): void
    {
        $this->call('POST', '/api/auth/password/forgot', ['email' => self::ADDRESS]);
        $link = (string) Type\instance_of(Email::class)->coerce(Iter\last(self::getMailerMessages()))->getTextBody();
        $token = Regex\first_match($link, '/reset-password\?token=([0-9a-f]+)/')[1] ?? '';
        self::assertTrue($this->call('POST', '/api/auth/password/reset/check', ['token' => $token])['twoFactor'], 'a live link, to a code step');

        foreach (['/api/auth/two-factor/recovery/opening', '/api/auth/two-factor/recovery'] as $path) {
            foreach ([['resetToken' => $token], ['challenge' => $token]] as $body) {
                $this->call('POST', $path, $body);
                self::assertGreaterThanOrEqual(400, $this->statusCode(), $path . ' ' . Json\encode($body));
            }
        }

        self::assertSame(0, self::service(TwoFactorRecoveryRepository::class)->count([]), 'no request is opened, so no code is sent');
    }

    /** An organisation named with its own full stop is not given a second one (sc-2573). */
    #[Test]
    public function theApproversFooterTakesNoSecondStopAfterTheOrganisationsOwn(): void
    {
        Type\instance_of(Organisation::class)->coerce(self::em()->find(Organisation::class, $this->organisation->getId()))->setName('Ọ̀ṣun Galas Ltd.');
        self::em()->flush();
        $this->proved();

        $body = $this->mailTo('bisi@example.com', 'Folake Adeyemi asked to get back into their account');

        self::assertStringContainsString("You're getting this because you're an owner or admin of Ọ̀ṣun Galas Ltd.", $body);
        self::assertStringNotContainsString('Galas Ltd..', $body);
    }

    /** The started email names the device as the devices card names its row, the app included (sc-1242). */
    #[Test]
    #[TestWith(['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36', 'Device: Chrome on macOS'])]
    #[TestWith(['Soirely/1.4.0 (iOS 18.1; iPhone)', 'Device: Soirely app on iPhone'])]
    public function theStartedEmailNamesTheDevice(string $userAgent, string $line): void
    {
        $this->client->setServerParameter('HTTP_USER_AGENT', $userAgent);
        $this->proved();

        self::assertStringContainsString($line, $this->mailTo(self::ADDRESS, 'A request to get into your Soirely account'));
    }

    #[Test]
    public function bothCodesAreNeededWhenThePhoneIsVerified(): void
    {
        $this->verifiedPhone();
        $handle = $this->start();
        $emailCode = $this->emailCode();
        $phoneCode = $this->textedCode();

        $this->call('POST', '/api/auth/two-factor/recovery/prove', ['recovery' => $handle, 'emailCode' => $emailCode]);
        self::assertSame(422, $this->statusCode(), 'the phone code is required');

        $this->call('POST', '/api/auth/two-factor/recovery/prove', ['recovery' => $handle, 'emailCode' => $emailCode, 'phoneCode' => self::wrongOf($phoneCode)]);
        self::assertSame(ErrorCode::VerificationCodeInvalid->type(), $this->last()['type']);
        self::assertSame(['phoneCode'], $this->violatedFields(), 'only the wrong one is marked');

        $this->call('POST', '/api/auth/two-factor/recovery/prove', ['recovery' => $handle, 'emailCode' => self::wrongOf($emailCode), 'phoneCode' => $phoneCode]);
        self::assertSame(['emailCode'], $this->violatedFields());
        self::assertSame('proving', $this->state($handle)['status'], 'neither right code was spent by the other being wrong');

        self::assertSame('waiting', $this->prove($handle, $emailCode, $phoneCode)['status']);
        self::assertStringContainsString('proved their email address and phone with codes', $this->mailTo('bisi@example.com', 'Folake Adeyemi asked to get back into their account'));
    }

    #[Test]
    public function fiveWrongTriesSpendTheCodesUntilNewOnesAreSent(): void
    {
        $handle = $this->start();
        $code = $this->emailCode();

        foreach (Vec\range(1, 5) as $_) {
            $this->call('POST', '/api/auth/two-factor/recovery/prove', ['recovery' => $handle, 'emailCode' => self::wrongOf($code)]);
        }

        self::assertSame(ErrorCode::VerificationCodeExhausted->type(), $this->last()['type']);
        self::assertSame('exhausted', Type\shape(['state' => Type\string()], true)->coerce($this->state($handle)['codes'])['state']);
        $this->prove($handle, $code);
        self::assertSame(ErrorCode::VerificationCodeExhausted->type(), $this->last()['type'], 'even the right one, once spent');
    }

    #[Test]
    public function approvalTurnsTwoFactorOffEndsEverySessionAndAsksToSetItUpAgain(): void
    {
        $sessions = $this->signedInElsewhere(2);
        $handle = $this->proved();

        $requests = $this->asApprover('GET', '/api/auth/recovery-requests');
        $request = Type\shape(['id' => Type\string(), 'name' => Type\string(), 'own' => Type\bool(), 'provedPhone' => Type\bool()], true)->coerce(Type\vec(Type\mixed())->coerce($requests['requests'])[0] ?? null);
        self::assertSame(['Folake Adeyemi', false, false], [$request['name'], $request['own'], $request['provedPhone']]);

        $this->asApprover('POST', '/api/auth/recovery-requests/' . $request['id'] . '/approve');
        self::assertSame(204, $this->statusCode());
        self::assertCount(1, $this->mailsTo(self::ADDRESS, 'Your request was approved'));
        self::assertCount(1, $this->mailsTo(self::ADDRESS, 'Two-factor is off for your Soirely account'));
        $off = $this->htmlTo(self::ADDRESS, 'Two-factor is off for your Soirely account');
        self::assertMatchesRegularExpression('/<h1 class="heading" style="[^"]*font-size:26px;[^"]*">Two-factor is off<\\/h1>/', $off);
        self::assertMatchesRegularExpression('/<div aria-hidden="true" style="display:none;[^"]*">Your recovery codes no longer work\\./', $off, 'the preview skips the heading line');

        self::assertNull(self::service(TwoFactorFactorRepository::class)->findActiveFor($this->fresh($this->person)));
        self::assertSame($sessions, $this->revoked(), 'every session ended');
        self::assertSame('approved', $this->state($handle)['status']);
        self::assertTrue($this->fresh($this->person)->hasTwoFactorSetupPrompt());
        self::assertSame(['two_factor_recovery.started', 'two_factor_recovery.requested', 'two_factor_recovery.approved'], $this->audited());

        $this->call('POST', '/api/auth/login', ['email' => self::ADDRESS, 'password' => self::PASSWORD]);
        self::assertSame(200, $this->statusCode(), 'signs in with the password alone now');
        self::assertTrue(Type\shape(['account' => Type\shape(['twoFactorSetupPrompt' => Type\bool()], true)], true)->coerce($this->last())['account']['twoFactorSetupPrompt']);

        $this->authenticatedAs($this->person);
        $this->call('DELETE', '/api/auth/two-factor/setup-prompt');
        self::assertFalse($this->fresh($this->person)->hasTwoFactorSetupPrompt(), '"Not now"');
    }

    /** sc-30894: Members shows a request only in the organisations the two share, told apart by id, and the answer takes it off each. */
    #[Test]
    public function eachRequestNamesTheOrganisationsWhoseMembersShowIt(): void
    {
        $hall = self::service(OrganisationFounder::class)->found($this->fresh($this->approver), 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->proved();

        $here = [$this->organisation->getId()->toRfc4122()];
        self::assertSame($here, $this->requestOrganisationIds(), 'not the approver\'s other organisation, though it has the same name');
        $asker = Type\vec(Type\shape(['userId' => Type\string()], true))->coerce($this->asApprover('GET', '/api/auth/recovery-requests')['requests']);
        self::assertSame($this->person->getId()->toRfc4122(), $asker[0]['userId'] ?? null, 'whose request, so a removal takes it off');

        $this->join($this->person, SeededRole::Member, $hall);
        self::em()->flush();
        self::assertSame([...$here, $hall->getId()->toRfc4122()], $this->requestOrganisationIds(), 'in both, once they belong to both');

        $hall = Type\instance_of(Organisation::class)->coerce(self::em()->find(Organisation::class, $hall->getId()));
        $hall->setAdministratorsNeedTwoFactor(true);
        self::em()->flush();
        self::assertSame($here, $this->requestOrganisationIds(), 'not where a sign-in rule holds the approver back (sc-69)');

        $this->asApprover('POST', '/api/auth/recovery-requests/' . $this->requestId() . '/approve');
        self::assertSame([], $this->asApprover('GET', '/api/auth/recovery-requests')['requests']);
    }

    /** sc-69: answering is administration, so an organisation's two-factor rule holds it back with the rest. */
    #[Test]
    public function anApproverWithoutTheTwoFactorTheirOrganisationRequiresCannotAnswer(): void
    {
        $organisation = Type\instance_of(Organisation::class)->coerce(self::em()->find(Organisation::class, $this->organisation->getId()));
        $organisation->setAdministratorsNeedTwoFactor(true);
        self::em()->flush();
        $this->proved();

        self::assertSame([], $this->asApprover('GET', '/api/auth/recovery-requests')['requests']);
        $this->asApprover('POST', '/api/auth/recovery-requests/' . $this->requestId() . '/approve');
        self::assertSame(404, $this->statusCode());
        self::assertNotNull(self::service(TwoFactorFactorRepository::class)->findActiveFor($this->fresh($this->person)));
    }

    #[Test]
    public function aTurnedDownRequestChangesNothing(): void
    {
        $handle = $this->proved();

        $this->asApprover('POST', '/api/auth/recovery-requests/' . $this->requestId() . '/turn-down');

        self::assertSame(204, $this->statusCode());
        self::assertCount(1, $this->mailsTo(self::ADDRESS, 'Your request was turned down'));
        self::assertSame('turned_down', $this->state($handle)['status']);
        self::assertNotNull(self::service(TwoFactorFactorRepository::class)->findActiveFor($this->fresh($this->person)));
        $this->asApprover('POST', '/api/auth/recovery-requests/' . $this->requestId() . '/approve');
        self::assertSame(ErrorCode::RecoveryRequestClosed->type(), $this->last()['type'], 'one answer, and it stands');
    }

    #[Test]
    public function nobodyAnswersTheirOwnRequest(): void
    {
        $handle = $this->proved();
        $this->authenticatedAs($this->person);
        $requests = Type\vec(Type\shape(['id' => Type\string(), 'own' => Type\bool()], true))->coerce($this->call('GET', '/api/auth/recovery-requests')['requests']);

        self::assertTrue($requests[0]['own']);
        $this->call('POST', '/api/auth/recovery-requests/' . $requests[0]['id'] . '/approve');
        self::assertSame(403, $this->statusCode());
        self::assertSame('waiting', $this->state($handle)['status']);
    }

    #[Test]
    public function nobodyToApproveIsSaidBeforeAnyCodeIsSent(): void
    {
        $this->leaves($this->approver);
        $challenge = $this->challenge();
        self::drainNotifications();

        self::assertTrue($this->call('POST', '/api/auth/two-factor/recovery/opening', ['challenge' => $challenge])['nobody']);
        self::assertSame('support@soirely.com', $this->last()['supportAddress']);
        $this->call('POST', '/api/auth/two-factor/recovery', ['challenge' => $challenge]);
        self::assertSame(ErrorCode::RecoveryNobodyToApprove->type(), $this->last()['type']);
        self::assertSame([], self::getMailerMessages());

        $row = $this->foundByReference($this->last());
        self::assertSame('two_factor_recovery.start_refused', $row->getAction());
        self::assertSame('User', $row->getSubjectType());
        self::assertTrue($this->person->getId()->equals($row->getSubjectId()), 'support sees whose press was refused');
        self::assertNull($row->getOrganisationId(), 'no organisation\'s Audit log shows it');
    }

    #[Test]
    public function nobodyToApproveAtTheStartCreatesNothingAndCountsNothing(): void
    {
        $this->leaves($this->approver);

        foreach (Vec\range(1, 4) as $_) {
            $this->call('POST', '/api/auth/two-factor/recovery', ['challenge' => $this->challenge()]);
            self::assertSame(ErrorCode::RecoveryNobodyToApprove->type(), $this->last()['type']);
        }

        self::assertSame([], self::em()->getRepository(TwoFactorRecovery::class)->findAll());
        $this->join($this->approver, SeededRole::Owner);
        self::em()->flush();

        foreach (Vec\range(1, 3) as $_) {
            $this->start();
        }
    }

    /** sc-1658: the start and waiting screens name only the organisations in which somebody was asked. */
    #[Test]
    public function anOrganisationWithNoOtherApproverIsNotNamed(): void
    {
        self::service(OrganisationFounder::class)->found($this->fresh($this->person), 'Ọ̀rẹ́ Studio', 'NG', 'Africa/Lagos');
        self::em()->flush();

        self::assertSame(['Ìrè Events'], $this->call('POST', '/api/auth/two-factor/recovery/opening', ['challenge' => $this->challenge()])['organisations']);
        self::assertSame(['Ìrè Events'], $this->state($this->proved())['organisations']);
    }

    #[Test]
    public function theSoleOwnersOwnOrganisationIsNotNamedButTheOtherIs(): void
    {
        $this->leaves($this->approver);
        $hall = self::service(OrganisationFounder::class)->found($this->fresh($this->approver), 'Bisi Hall', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->join($this->person, SeededRole::Owner, $hall);
        self::em()->flush();

        self::assertSame(['Bisi Hall'], $this->call('POST', '/api/auth/two-factor/recovery/opening', ['challenge' => $this->challenge()])['organisations']);
        self::assertSame(['Bisi Hall'], $this->state($this->proved())['organisations']);
    }

    #[Test]
    public function anOrganisationLeftWithNobodyElseDropsOffTheWaitingScreen(): void
    {
        $tunde = $this->account('tunde@example.com', 'Tunde Bello');
        $hall = self::service(OrganisationFounder::class)->found($tunde, 'Tunde Hall', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->join($this->person, SeededRole::Owner, $hall);
        self::em()->flush();

        $handle = $this->proved();
        self::assertSame(['Ìrè Events', 'Tunde Hall'], $this->state($handle)['organisations'], 'oldest membership first');

        $this->leaves($tunde);

        self::assertSame(['Ìrè Events'], $this->state($handle)['organisations']);
    }

    /** sc-1848: the request stays waiting with nobody left, so a new Owner can still answer it. */
    #[Test]
    public function aWaitingRequestWithNobodyLeftSaysSoUntilANewOwnerJoins(): void
    {
        $handle = $this->proved();
        self::assertSame([['Ìrè Events'], false], [$this->state($handle)['organisations'], $this->state($handle)['nobody']]);

        $this->leaves($this->approver);
        $state = $this->state($handle);
        self::assertSame(['waiting', [], true], [$state['status'], $state['organisations'], $state['nobody']]);

        $this->join($this->account('tunde@example.com', 'Tunde Bello'), SeededRole::Owner);
        self::em()->flush();
        $state = $this->state($handle);
        self::assertSame(['waiting', ['Ìrè Events'], false], [$state['status'], $state['organisations'], $state['nobody']]);
    }

    /** sc-3477: an ended request says nobody is left, so the screen offers support rather than a request that is refused. */
    #[Test]
    public function anEndedRequestWithNobodyLeftSaysSoUntilANewOwnerJoins(): void
    {
        self::mockTime('2026-10-17 13:20:00');
        $handle = $this->proved();
        $this->leaves($this->approver);

        self::mockTime('2026-10-24 13:20:00');
        $state = $this->state($handle);
        self::assertSame(['expired', [], true], [$state['status'], $state['organisations'], $state['nobody']]);

        $this->join($this->account('tunde@example.com', 'Tunde Bello'), SeededRole::Owner);
        self::em()->flush();
        $state = $this->state($handle);
        self::assertSame(['expired', ['Ìrè Events'], false], [$state['status'], $state['organisations'], $state['nobody']]);

        $this->start();
    }

    #[Test]
    public function textItToMeInsteadLastsOnlyTheRequestsOwnCodes(): void
    {
        $this->verifiedPhone('+447700900123', 'GB');

        $handle = $this->start();
        $emailCode = $this->emailCode();
        $this->call('POST', '/api/auth/two-factor/recovery/text-instead', ['recovery' => $handle]);
        self::assertTrue($this->phone()->wantsCodesByText(), 'the rest of this request is texted');
        self::assertSame('waiting', $this->prove($handle, $emailCode, $this->textedCode())['status']);
        self::assertFalse($this->phone()->wantsCodesByText(), 'proved: the choice ends with it');

        $other = $this->start();
        $this->call('POST', '/api/auth/two-factor/recovery/text-instead', ['recovery' => $other]);
        $this->call('POST', '/api/auth/two-factor/recovery/cancel', ['recovery' => $other]);
        self::assertFalse($this->phone()->wantsCodesByText(), 'cancelled: the same');
    }

    #[Test]
    public function anApproverWhoLeavesBeforeTheProofLeavesNobodyWaitingSevenDays(): void
    {
        $handle = $this->start();
        $code = $this->emailCode();
        $this->leaves($this->approver);

        $this->prove($handle, $code);
        $refused = $this->last();

        self::assertSame(ErrorCode::RecoveryNobodyToApprove->type(), $refused['type']);
        self::assertSame([], $this->mailsTo('bisi@example.com', 'Folake Adeyemi asked to get back into their account'));
        self::assertSame('cancelled', $this->state($handle)['status']);
        self::assertSame(['two_factor_recovery.started', 'two_factor_recovery.nobody_to_approve'], $this->audited());
        self::assertSame('two_factor_recovery.nobody_to_approve', $this->foundByReference($refused)->getAction());
    }

    #[Test]
    public function thisWasntMeCancelsTheRequestAndEndsEverySession(): void
    {
        $sessions = $this->signedInElsewhere(1);
        $handle = $this->proved();
        $recovery = Type\instance_of(TwoFactorRecovery::class)->coerce(self::em()->getRepository(TwoFactorRecovery::class)->findAll()[0] ?? null);
        $link = self::service(NotMeLink::class)->url($recovery);
        self::assertStringContainsString($link, $this->mailTo(self::ADDRESS, 'A request to get into your Soirely account'));
        $query = [];
        \parse_str(Type\string()->coerce(\parse_url($link, \PHP_URL_QUERY)), $query);

        $this->call('POST', '/api/auth/two-factor/recovery/not-me', ['request' => $query['request'], 'token' => Str\repeat('0', 64)]);
        self::assertSame(ErrorCode::RecoveryRequestInvalid->type(), $this->last()['type']);

        $this->call('POST', '/api/auth/two-factor/recovery/not-me', ['request' => $query['request'], 'token' => $query['token']]);
        self::assertSame(204, $this->statusCode());
        self::assertSame('cancelled', $this->state($handle)['status']);
        self::assertSame($sessions, $this->revoked());
        self::assertSame([], $this->asApprover('GET', '/api/auth/recovery-requests')['requests']);
    }

    #[Test]
    public function cancellingFromTheWaitingScreenEndsEverySessionToo(): void
    {
        $sessions = $this->signedInElsewhere(1);
        $handle = $this->proved();

        self::assertSame('cancelled', Type\shape(['status' => Type\string()], true)->coerce($this->call('POST', '/api/auth/two-factor/recovery/cancel', ['recovery' => $handle])['state'])['status']);
        self::assertSame($sessions, $this->revoked());
    }

    /** The AC's own instant: proved at 13:20Z, ending 7 × 24 h later, read in each reader's zone. */
    #[Test]
    public function theExpiryIsOneInstantInEveryReadersZone(): void
    {
        self::mockTime('2026-10-17 13:20:00');
        $handle = $this->proved();
        $ends = static fn (array $state): mixed => $state['expires'];

        $this->fresh($this->person)->setTimezone('Africa/Lagos');
        self::em()->flush();
        self::assertSame('Saturday 24 Oct at 14:20 GMT+1', $ends($this->state($handle)));
        $this->fresh($this->person)->setTimezone('Europe/London');
        self::em()->flush();
        self::assertSame('Saturday 24 Oct at 14:20 BST', $ends($this->state($handle)));
        $this->fresh($this->person)->setTimezone(null);
        self::em()->flush();
        self::assertSame('Saturday 24 Oct at 13:20 UTC', $ends($this->state($handle)));
        self::assertSame('2026-10-24T13:20:00+00:00', $this->state($handle)['expiresAt']);

        self::mockTime('2026-10-24 13:19:59');
        $this->asApprover('POST', '/api/auth/recovery-requests/' . $this->requestId() . '/approve');
        self::assertSame(204, $this->statusCode(), 'one second before the instant');
    }

    /** sc-9267: the screen's dates follow the language the request asks for, over the account's saved one. */
    #[Test]
    public function theTimesAreWrittenInTheLanguageTheRequestAsksFor(): void
    {
        self::mockTime('2026-10-17 13:20:00');
        $handle = $this->proved();
        $this->fresh($this->person)->setTimezone(null);
        $this->fresh($this->person)->setLocale('en');
        self::em()->flush();

        $this->client->setServerParameter('HTTP_ACCEPT_LANGUAGE', 'es');
        $asked = $this->state($handle);

        $mailer = self::service(UserMailer::class);
        self::assertSame($mailer->deadline(new DateTimeImmutable('2026-10-24 13:20:00'), $this->fresh($this->person), 'es'), $asked['expires']);
        self::assertSame($mailer->deadline(new DateTimeImmutable('2026-10-17 13:20:00'), $this->fresh($this->person), 'es'), $asked['asked']);
    }

    /** sc-9267: a request that names none of the four reads the account's saved language, not the default. */
    #[Test]
    #[DataProvider('namingNoneOfTheFour')]
    public function theTimesAreWrittenInTheSavedLanguageWhenTheRequestNamesNone(string $header): void
    {
        self::mockTime('2026-10-17 13:20:00');
        $handle = $this->proved();
        $this->fresh($this->person)->setTimezone(null);
        $this->fresh($this->person)->setLocale('pt');
        self::em()->flush();

        $this->client->setServerParameter('HTTP_ACCEPT_LANGUAGE', $header);
        $expires = $this->state($handle)['expires'];

        $written = fn (string $locale): string => self::service(UserMailer::class)->deadline(new DateTimeImmutable('2026-10-24 13:20:00'), $this->fresh($this->person), $locale);
        self::assertSame($written('pt'), $expires);
        self::assertNotSame($written('en'), $expires);
    }

    /** @return iterable<string, array{string}> */
    public static function namingNoneOfTheFour(): iterable
    {
        yield 'no header' => [''];
        yield 'only German' => ['de'];
    }

    /** sc-9267, sc-11329: the refusal's retry time is in the language of its sentence, the request's, not the saved one. */
    #[Test]
    public function theRetryTimeIsWrittenInTheLanguageTheRequestAsksFor(): void
    {
        $written = $this->refusedFourthIn('en', 'fr');

        self::assertSame($written('fr'), $this->last()['retryAt'] ?? null);
        self::assertSame('Vous pouvez le demander 3 fois par jour. Réessayez à partir du ' . $written('fr') . '.', $this->last()['detail']);
        self::assertNotSame($written('en'), $written('fr'));
    }

    /** sc-11329: a request naming none of the four reads the refusal in English, its date too, whatever the account saved. */
    #[Test]
    #[DataProvider('namingNoneOfTheFour')]
    public function theRetryTimeIsInTheSentencesLanguageWhenTheRequestNamesNone(string $header): void
    {
        $written = $this->refusedFourthIn('fr', $header);

        self::assertSame($written('en'), $this->last()['retryAt'] ?? null);
        self::assertSame('You can ask 3 times a day. Try again ' . $written('en') . '.', $this->last()['detail']);
        self::assertNotSame($written('fr'), $written('en'));
    }

    #[Test]
    public function anApprovalAtTheInstantIsRefusedAsExpired(): void
    {
        self::mockTime('2026-10-17 13:20:00');
        $handle = $this->proved();
        $id = $this->requestId();

        self::mockTime('2026-10-24 13:20:00');
        $this->asApprover('POST', '/api/auth/recovery-requests/' . $id . '/approve');

        self::assertSame(ErrorCode::RecoveryRequestClosed->type(), $this->last()['type']);
        self::assertSame('expired', $this->last()['requestStatus']);
        self::assertSame('expired', $this->state($handle)['status']);
        self::assertNotNull(self::service(TwoFactorFactorRepository::class)->findActiveFor($this->fresh($this->person)));

        $this->bootCommand('app:two-factor-recovery:expire');
        self::assertCount(1, $this->mailsTo(self::ADDRESS, 'Your request has expired'));
    }

    #[Test]
    public function threeRequestsADayAndANewOneEndsTheLast(): void
    {
        $first = $this->start();
        $this->start();
        $this->call('POST', '/api/auth/two-factor/recovery/state', ['recovery' => $first]);
        self::assertSame(ErrorCode::RecoveryRequestReplaced->type(), $this->last()['type'], 'starting again ends the one before');
        $this->start();

        $this->call('POST', '/api/auth/two-factor/recovery', ['challenge' => $this->challenge()]);
        self::assertSame(429, $this->statusCode());
        self::assertSame(ErrorCode::TooManyAttempts->type(), $this->last()['type']);
        self::assertNotNull($this->client->getResponse()->headers->get('Retry-After'));
        $retryAt = Type\string()->coerce($this->last()['retryAt'] ?? null);
        self::assertMatchesRegularExpression('/^[A-Z][a-z]+day \d{1,2} [A-Z][a-z]{2} at \d{2}:\d{2} UTC$/', $retryAt, 'the instant, with its day and zone (#1118)');
        self::assertSame('You can ask 3 times a day. Try again ' . $retryAt . '.', $this->last()['detail']);
    }

    #[Test]
    public function aWaitingRequestSaysSoWhenItsCodesAreTriedAgain(): void
    {
        $handle = $this->proved();

        $this->call('POST', '/api/auth/two-factor/recovery/prove', ['recovery' => $handle, 'emailCode' => '000000']);
        self::assertSame(ErrorCode::RecoveryRequestProved->type(), $this->last()['type'], 'not "already ended" (#1121)');
        self::assertSame('This request is already waiting for an answer.', $this->last()['title']);
        $this->call('POST', '/api/auth/two-factor/recovery/resend', ['recovery' => $handle]);
        self::assertSame(ErrorCode::RecoveryRequestProved->type(), $this->last()['type']);
    }

    #[Test]
    public function theStartScreenPicksUpARequestThatIsStillOpen(): void
    {
        $this->start();
        $opening = $this->call('POST', '/api/auth/two-factor/recovery/opening', ['challenge' => $this->challenge()]);

        self::assertIsString($opening['recovery']);
        self::assertSame('proving', Type\shape(['status' => Type\string()], true)->coerce($opening['state'])['status']);
        self::assertSame('proving', $this->state(Type\string()->coerce($opening['recovery']))['status']);
    }

    /** pm #1267: the request is the account's and the handle the device's, so opening it elsewhere leaves this one working. */
    #[Test]
    public function aSecondDeviceOpeningTheRequestLeavesTheFirstOnesHandleWorking(): void
    {
        $first = $this->start();
        $code = $this->emailCode();
        $second = Type\string()->coerce($this->call('POST', '/api/auth/two-factor/recovery/opening', ['challenge' => $this->challenge()])['recovery']);

        self::assertNotSame($first, $second);
        self::assertSame('proving', $this->state($first)['status']);
        self::assertSame('waiting', $this->prove($second, $code)['status']);

        self::assertSame('waiting', $this->state($first)['status'], 'the first device sees the waiting screen too');
        $this->call('POST', '/api/auth/two-factor/recovery/resend', ['recovery' => $first]);
        self::assertSame(ErrorCode::RecoveryRequestProved->type(), $this->last()['type']);
    }

    #[Test]
    public function aRequestReplacedOnAnotherDeviceSaysSoOnEveryStep(): void
    {
        $first = $this->start();
        $this->start();

        foreach (['state', 'resend', 'text-instead', 'cancel'] as $step) {
            $body = $this->call('POST', '/api/auth/two-factor/recovery/' . $step, ['recovery' => $first]);
            self::assertSame(409, $this->statusCode(), $step);
            self::assertSame(ErrorCode::RecoveryRequestReplaced->type(), $body['type'], $step);
            self::assertSame('A newer request was started on another device. Start again to ask from here.', $body['detail'], $step);
        }

        $this->call('POST', '/api/auth/two-factor/recovery/prove', ['recovery' => $first, 'emailCode' => '000000']);
        self::assertSame(ErrorCode::RecoveryRequestReplaced->type(), $this->last()['type']);
    }

    #[Test]
    public function onlyAFirstFactorThatPassedCanAsk(): void
    {
        $this->call('POST', '/api/auth/two-factor/recovery/opening', ['challenge' => 'not-a-challenge']);
        self::assertSame(ErrorCode::TwoFactorChallengeInvalid->type(), $this->last()['type']);
        $this->call('POST', '/api/auth/two-factor/recovery/state', ['recovery' => 'not-a-handle']);
        self::assertSame(ErrorCode::RecoveryRequestInvalid->type(), $this->last()['type']);
    }

    /** @return callable(string): string the refusal's instant, as each language writes it */
    private function refusedFourthIn(string $saved, string $header): callable
    {
        $this->fresh($this->person)->setTimezone(null);
        $this->fresh($this->person)->setLocale($saved);
        self::em()->flush();
        $this->client->setServerParameter('HTTP_ACCEPT_LANGUAGE', $header);
        $this->start();
        $this->start();
        $this->start();

        $this->call('POST', '/api/auth/two-factor/recovery', ['challenge' => $this->challenge()]);

        self::assertSame(429, $this->statusCode());
        $lifts = self::service(TwoFactorRecoveryRepository::class)->startedSince($this->fresh($this->person), new DateTimeImmutable('-24 hours'))[0]->modify('+24 hours');
        $stated = new DateTimeImmutable('@' . (string) (Math\div($lifts->getTimestamp() + 60, 60) * 60));

        return fn (string $locale): string => self::service(UserMailer::class)->deadline($stated, $this->fresh($this->person), $locale);
    }

    private function proved(): string
    {
        $handle = $this->start();
        self::assertSame('waiting', $this->prove($handle, $this->emailCode())['status']);

        return $handle;
    }

    private function start(): string
    {
        $started = $this->call('POST', '/api/auth/two-factor/recovery', ['challenge' => $this->challenge()]);
        self::assertSame(201, $this->statusCode(), Json\encode($started));

        return Type\string()->coerce($started['recovery']);
    }

    /** @return array<string, mixed> */
    private function prove(string $handle, #[SensitiveParameter] string $emailCode, #[SensitiveParameter] ?string $phoneCode = null): array
    {
        $body = $this->call('POST', '/api/auth/two-factor/recovery/prove', ['recovery' => $handle, 'emailCode' => $emailCode, ...(null === $phoneCode ? [] : ['phoneCode' => $phoneCode])]);

        return Type\dict(Type\string(), Type\mixed())->coerce($body['state'] ?? []);
    }

    /** @return array<string, mixed> */
    private function state(string $handle): array
    {
        return Type\dict(Type\string(), Type\mixed())->coerce($this->call('POST', '/api/auth/two-factor/recovery/state', ['recovery' => $handle])['state'] ?? []);
    }

    private function requestId(): string
    {
        self::em()->clear();
        $recovery = self::em()->getRepository(TwoFactorRecovery::class)->findOneBy([], ['createdAt' => 'DESC']);

        return Type\instance_of(TwoFactorRecovery::class)->coerce($recovery)->getId()->toRfc4122();
    }

    /** @return list<string> */
    private function requestOrganisationIds(): array
    {
        $requests = Type\vec(Type\shape(['organisationIds' => Type\vec(Type\string())], true))->coerce($this->asApprover('GET', '/api/auth/recovery-requests')['requests']);

        return $requests[0]['organisationIds'] ?? [];
    }

    /** @return array<string, mixed> */
    private function asApprover(string $method, string $path): array
    {
        $this->authenticatedAs($this->approver);
        $answer = $this->call($method, $path);
        $this->client->setServerParameter('HTTP_AUTHORIZATION', '');

        return $answer;
    }

    private function challenge(): string
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', '');
        $body = $this->call('POST', '/api/auth/login', ['email' => self::ADDRESS, 'password' => self::PASSWORD]);
        self::assertSame(202, $this->statusCode(), Json\encode($body));

        return Type\string()->coerce($body['twoFactorChallenge']);
    }

    private function turnOnTwoFactor(): void
    {
        $this->authenticatedAs($this->person);
        $secret = Type\non_empty_string()->coerce($this->call('POST', '/api/auth/two-factor/enrol')['secret']);
        $this->call('POST', '/api/auth/two-factor/activate', ['code' => TOTP::createFromSecret($secret)->at(Type\uint()->coerce(new Clock()->now()->getTimestamp()))]);
        self::assertSame(200, $this->statusCode());
        $this->client->setServerParameter('HTTP_AUTHORIZATION', '');
    }

    private function verifiedPhone(string $number = '+2348035550142', string $country = 'NG'): void
    {
        $person = $this->fresh($this->person);
        $phone = new PhoneNumber($person, $number, true, $country);
        $phone->setVerifiedAt(new DateTimeImmutable());
        $person->addPhoneNumber($phone);
        self::em()->persist($phone);
        self::em()->flush();
    }

    /** @return list<string> the ids of the sessions made */
    private function signedInElsewhere(int $count): array
    {
        $ids = [];

        foreach (Vec\range(1, $count) as $_) {
            self::service(TokenIssuer::class)->issueFor($this->fresh($this->person));
        }

        self::em()->flush();

        foreach (self::em()->getRepository(RefreshToken::class)->findBy(['user' => $this->person], ['id' => 'ASC']) as $token) {
            $ids[] = $token->getId()->toRfc4122();
        }

        return $ids;
    }

    /** @return list<string> */
    private function revoked(): array
    {
        self::em()->clear();

        $sessions = self::em()->getRepository(RefreshToken::class)->findBy(['user' => $this->person], ['id' => 'ASC']);
        $ended = Vec\filter($sessions, static fn (RefreshToken $session): bool => null !== $session->getRevokedAt());

        return Vec\map($ended, static fn (RefreshToken $session): string => $session->getId()->toRfc4122());
    }

    /**
     * The one row support finds by a refusal's correlation id, which its reference quotes (sc-138902).
     *
     * @param array<string, mixed> $refusal
     */
    private function foundByReference(array $refusal): AuditEntry
    {
        $rows = self::em()->getRepository(AuditEntry::class)->findBy(['correlationId' => Type\string()->coerce($refusal['correlationId'] ?? null)]);
        self::assertCount(1, $rows);

        return $rows[0];
    }

    /** @return list<string> */
    private function audited(): array
    {
        return Vec\map(
            self::em()->getRepository(AuditEntry::class)->findBy(['subjectType' => 'two_factor_recovery'], ['occurredAt' => 'ASC', 'id' => 'ASC']),
            static fn (AuditEntry $entry): string => $entry->getAction(),
        );
    }

    private function emailCode(): string
    {
        $mail = Iter\last($this->mailsTo(self::ADDRESS, 'Your code to get back into Soirely')) ?? self::fail('no code was emailed');

        return Regex\first_match($mail, '/^(\d{6})$/m')[1] ?? self::fail('the email carries no code');
    }

    private function textedCode(): string
    {
        $text = Iter\last(self::service(RecordingTextMessageSender::class)->sent) ?? self::fail('nothing was texted');
        self::assertSame(TextPayer::Soirely, $text['payer'], 'from the codes account (sc-556)');

        return Regex\first_match($text['body'], '/(\d{6})/')[1] ?? self::fail('the text carries no code');
    }

    private function mailTo(string $address, string $subject): string
    {
        return Iter\last($this->mailsTo($address, $subject)) ?? self::fail('no "' . $subject . '" to ' . $address);
    }

    /** @return list<string> the bodies */
    private function mailsTo(string $address, string $subject): array
    {
        $mails = Vec\filter(
            Type\vec(Type\instance_of(Email::class))->coerce(self::getMailerMessages()),
            static fn (Email $mail): bool => $mail->getSubject() === $subject && Iter\any($mail->getTo(), static fn ($to): bool => $to->getAddress() === $address),
        );

        return Vec\map($mails, static fn (Email $mail): string => Type\string()->coerce($mail->getTextBody()));
    }

    private function htmlTo(string $address, string $subject): string
    {
        $mail = Iter\last(Vec\filter(
            Type\vec(Type\instance_of(Email::class))->coerce(self::getMailerMessages()),
            static fn (Email $mail): bool => $mail->getSubject() === $subject && Iter\any($mail->getTo(), static fn ($to): bool => $to->getAddress() === $address),
        )) ?? self::fail('no "' . $subject . '" to ' . $address);

        return Type\string()->coerce($mail->getHtmlBody());
    }

    /** @return list<string> */
    private function headingsTo(string $address, string $subject): array
    {
        return Vec\map($this->mailsTo($address, $subject), static fn (string $body): string => Str\split($body, "\n\n")[0]);
    }

    /** @return list<string> */
    private function violatedFields(): array
    {
        return Vec\map(
            Type\vec(Type\shape(['propertyPath' => Type\string()], true))->coerce($this->last()['violations'] ?? []),
            static fn (array $violation): string => $violation['propertyPath'],
        );
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        $user->getPrimaryEmailAddress()?->setVerifiedAt(new DateTimeImmutable());
        $user->markDetailsSaved();
        self::em()->flush();

        return $user;
    }

    private function join(User $user, SeededRole $as, ?Organisation $to = null): void
    {
        $organisation = Type\instance_of(Organisation::class)->coerce(self::em()->find(Organisation::class, ($to ?? $this->organisation)->getId()));
        $role = Type\instance_of(Role::class)->coerce(self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => $as]));
        self::em()->persist(new Membership($organisation, $this->fresh($user), $role, MembershipStatus::Active, new Clock()->now()));
    }

    private function phone(): PhoneNumber
    {
        self::em()->clear();

        return Type\instance_of(PhoneNumber::class)->coerce(self::em()->getRepository(PhoneNumber::class)->findOneBy(['user' => $this->person]));
    }

    private function leaves(User $user): void
    {
        self::em()->remove(Type\instance_of(Membership::class)->coerce(self::em()->getRepository(Membership::class)->findOneBy(['user' => $user])));
        self::em()->flush();
    }

    private function fresh(User $user): User
    {
        return Type\instance_of(User::class)->coerce(self::em()->find(User::class, $user->getId()));
    }

    private function authenticatedAs(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($this->fresh($user)));
    }

    private function bootCommand(string $name): void
    {
        $application = new Application(self::$kernel ?? self::fail('no kernel'));
        $tester = new CommandTester($application->find($name));
        $tester->execute([]);
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function call(string $method, string $path, ?array $body = null): array
    {
        $this->client->request($method, $path, server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode($body ?? new stdClass()));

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

    private static function wrongOf(string $code): string
    {
        return '000000' === $code ? '111111' : '000000';
    }
}
