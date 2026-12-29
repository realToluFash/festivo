<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\PhoneCodeChannels;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Entity\PhoneNumber;
use App\Entity\User;
use App\Entity\VerificationChallenge;
use App\Enum\ErrorCode;
use App\Tests\ApiTestCase;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Type;
use Psl\Vec;
use stdClass;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\CommandTester;

/** sc-201615: what a host is told, and what is kept, when no text may go where their number is. */
final class PhoneCodeClosedRouteTest extends ApiTestCase
{
    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array US = ['countryCode' => 'US', 'number' => '(201) 555-0123'];

    private const array CANADA = ['countryCode' => 'CA', 'number' => '(416) 555-0134'];

    private const array LAGOS = ['countryCode' => 'NG', 'number' => '0803 555 0142'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $user = self::service(UserRegistrar::class)->register('phone@example.com', 'Person', self::PASSWORD)->user;
        $user->getPrimaryEmailAddress()?->setVerifiedAt(new DateTimeImmutable());
        self::em()->flush();
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
        $this->closed('US,NG');
    }

    /** @return iterable<string, array{string, string, array<string, string>}> */
    public static function firstSends(): iterable
    {
        yield 'the details screen' => ['PATCH', '/api/auth/complete-profile', [
            'name' => 'Ada', 'organisationName' => 'Ada Events', 'countryCode' => 'GB', 'timezone' => 'Europe/London', 'phoneCountryCode' => 'US', 'phoneNumber' => '(201) 555-0123',
        ]];
        yield 'the primary phone' => ['PUT', '/api/auth/phone', self::US];
        yield 'an additional phone' => ['POST', '/api/auth/phones', self::US];
    }

    /** @param array<string, string> $body */
    #[Test]
    #[DataProvider('firstSends')]
    public function aFirstSendWithNoOpenChannelIsRefusedAndLeavesNothing(string $method, string $path, array $body): void
    {
        if ('POST' === $method) {
            $this->onboarded();
        }

        $this->call($method, $path, $body);

        $this->assertUndeliverable();
        self::assertSame([], $this->phones());
        self::assertSame(0, self::em()->getRepository(VerificationChallenge::class)->count(['phoneSignIn' => null, 'emailAddress' => null]));
        self::assertSame(0, $this->sent());
    }

    #[Test]
    public function theDetailsAreSavedWithNoPhoneAfterTheRefusal(): void
    {
        $details = ['name' => 'Ada', 'organisationName' => 'Ada Events', 'countryCode' => 'GB', 'timezone' => 'Europe/London'];
        $this->call('PATCH', '/api/auth/complete-profile', [...$details, 'phoneCountryCode' => 'US', 'phoneNumber' => '(201) 555-0123']);
        $this->assertUndeliverable();

        $this->call('PATCH', '/api/auth/complete-profile', [...$details, 'phoneCountryCode' => 'US', 'phoneNumber' => '']);

        self::assertSame(200, $this->client->getResponse()->getStatusCode());
        self::assertFalse(Type\shape(['verificationNeeded' => Type\bool()], true)->coerce($this->last())['verificationNeeded']);
        self::assertSame([], $this->phones());
    }

    #[Test]
    public function anotherPlusOneCountryIsStillTexted(): void
    {
        $this->closed('US', smsOnly: 'US,CA');
        $this->call('PUT', '/api/auth/phone', self::US);
        $this->assertUndeliverable();

        $this->call('PUT', '/api/auth/phone', self::CANADA);

        self::assertSame(200, $this->client->getResponse()->getStatusCode());
        self::assertCount(1, $this->texts());
    }

    #[Test]
    public function aReopenedRouteTextsTheSameNumber(): void
    {
        $this->call('PUT', '/api/auth/phone', self::US);
        $this->assertUndeliverable();

        $this->closed('');
        $this->call('PUT', '/api/auth/phone', self::US);
        $this->call('POST', '/api/auth/verify/phone', ['code' => $this->textedCode()]);

        self::assertSame(200, $this->client->getResponse()->getStatusCode());
    }

    #[Test]
    public function anInvalidNumberKeepsItsOwnRefusal(): void
    {
        $this->call('PUT', '/api/auth/phone', ['countryCode' => 'US', 'number' => '201 555']);

        self::assertSame(ErrorCode::ValidationFailed->type(), $this->last()['type']);
    }

    #[Test]
    public function aNumberVerifiedOnAnotherAccountIsStillTaken(): void
    {
        $this->heldByAnother(verified: true);

        $this->call('PUT', '/api/auth/phone', self::US);

        self::assertSame(ErrorCode::PhoneTaken->type(), $this->last()['type']);
    }

    #[Test]
    public function aRefusalReleasesNobodyElsesUnverifiedNumber(): void
    {
        $this->heldByAnother(verified: false);

        $this->call('PUT', '/api/auth/phone', self::US);

        $this->assertUndeliverable();
        self::assertSame(['+12015550123'], $this->phones());
    }

    #[Test]
    public function aRefusedChangeKeepsTheNumberAwaitingItsCode(): void
    {
        $this->verifiedPrimary();
        $this->call('PUT', '/api/auth/phone', self::LAGOS);

        $this->call('PUT', '/api/auth/phone', self::US);

        $this->assertUndeliverable();
        self::assertSame(['+447400123456', '+2348035550142'], $this->phones());
    }

    #[Test]
    public function aWhatsAppCodeStillGoesAndVerifiesWithNoTextOnOffer(): void
    {
        $this->call('PUT', '/api/auth/phone', self::LAGOS);

        self::assertFalse($this->opening()['textAvailable']);
        self::assertFalse($this->opening()['whatsAppFailed']);
        $this->call('POST', '/api/auth/verify/phone', ['code' => $this->whatsAppCode()]);
        self::assertSame(200, $this->client->getResponse()->getStatusCode());
        self::assertSame([], $this->texts());
    }

    #[Test]
    public function aFailureReportIsShownAndNeverTextedAndTheCooldownRunsOn(): void
    {
        $this->call('PUT', '/api/auth/phone', self::LAGOS);
        $this->sentAgo(20);

        $this->report('failed');

        $opening = $this->opening();
        self::assertSame(['whatsapp', false, true], [$opening['route'], $opening['textAvailable'], $opening['whatsAppFailed']]);
        self::assertLessThanOrEqual(40, $opening['cooldownSeconds']);
        self::assertGreaterThan(0, $opening['cooldownSeconds']);
        self::assertSame([], $this->texts());
    }

    #[Test]
    public function aRetryAfterTheFailureGoesByWhatsAppAndFailsTheSameWay(): void
    {
        $this->call('PUT', '/api/auth/phone', self::LAGOS);
        $this->report('failed');
        $this->sentAgo(61);

        $this->call('POST', '/api/auth/verify/phone/resend');
        self::assertCount(2, $this->whatsApp()->sent);
        self::assertFalse($this->opening()['whatsAppFailed'], 'the new code has not failed');

        $this->report('failed');
        $this->sentAgo(31);
        $this->fallBack();

        self::assertTrue($this->opening()['whatsAppFailed']);
        self::assertSame([], $this->texts());
    }

    #[Test]
    public function aNumberWhatsAppRefusesOutrightOpensOnTheFailure(): void
    {
        $this->whatsApp()->refused[] = '+2348035550142';

        $this->call('PUT', '/api/auth/phone', self::LAGOS);

        self::assertSame(200, $this->client->getResponse()->getStatusCode());
        self::assertTrue($this->opening()['whatsAppFailed']);
        self::assertSame([], $this->texts());
    }

    #[Test]
    public function silenceIsNeverTextedUntilTheRouteOpens(): void
    {
        $this->call('PUT', '/api/auth/phone', self::LAGOS);
        $this->sentAgo(31);
        $this->fallBack();
        self::assertSame('whatsapp', $this->opening()['route']);
        self::assertSame([], $this->texts());

        $this->closed('');

        self::assertSame('sms_fallback', $this->opening()['route']);
        self::assertSame($this->whatsAppCode(), $this->textedCode());
    }

    #[Test]
    public function aStaleSwitchToTextIsRefusedAndTheCodeStillVerifies(): void
    {
        $this->closed('');
        $this->call('PUT', '/api/auth/phone', self::LAGOS);
        $this->sentAgo(20);
        $this->closed('NG');
        $cooldown = $this->opening()['cooldownSeconds'];

        $this->call('POST', '/api/auth/verify/phone/text-instead');

        $this->assertUndeliverable();
        self::assertSame([], $this->texts());
        self::assertSame('whatsapp', $this->opening()['route']);
        self::assertLessThanOrEqual($cooldown, $this->opening()['cooldownSeconds']);
        self::assertFalse($this->challenge()->getTextable()?->wantsCodesByText());
        $this->call('POST', '/api/auth/verify/phone', ['code' => $this->whatsAppCode()]);
        self::assertSame(200, $this->client->getResponse()->getStatusCode());
    }

    #[Test]
    public function aStaleResendByTextIsRefusedAndKeepsTheLastCode(): void
    {
        $this->closed('');
        $this->call('PUT', '/api/auth/phone', self::US);
        $code = $this->textedCode();
        $this->sentAgo(61);
        $this->closed('US');
        $before = $this->challenge();

        $this->call('POST', '/api/auth/verify/phone/resend');

        $this->assertUndeliverable();
        self::assertCount(1, $this->texts());
        self::assertSame(0, $this->opening()['cooldownSeconds']);
        self::assertTrue($before->getId()->equals($this->challenge()->getId()));
        self::assertSame(0, $this->challenge()->getAttempts());
        $this->call('POST', '/api/auth/verify/phone', ['code' => $code]);
        self::assertSame(200, $this->client->getResponse()->getStatusCode());
    }

    #[Test]
    public function aNumberThatChoseTextsStaysOnThemWhenTheRouteCloses(): void
    {
        $this->closed('');
        $this->call('PUT', '/api/auth/phone', self::LAGOS);
        $this->call('POST', '/api/auth/verify/phone/text-instead');
        $this->sentAgo(61);
        $this->closed('NG');

        $this->call('POST', '/api/auth/verify/phone/resend');

        $this->assertUndeliverable();
        self::assertCount(1, $this->whatsApp()->sent);
        self::assertSame('sms_chosen', $this->opening()['route']);
    }

    #[Test]
    public function aResendInsideTheCooldownKeepsItsOwnRefusal(): void
    {
        $this->closed('');
        $this->call('PUT', '/api/auth/phone', self::US);
        $this->closed('US');

        $this->call('POST', '/api/auth/verify/phone/resend');

        self::assertSame(ErrorCode::TooManyAttempts->type(), $this->last()['type']);
    }

    #[Test]
    public function aReplacementTakesTheUnverifiedNumbersSlot(): void
    {
        $this->onboarded();
        $this->verifiedPrimary();
        $failed = $this->added(self::LAGOS);

        $this->call('POST', '/api/auth/phones', ['countryCode' => 'GB', 'number' => '07400 123457', 'replaces' => $failed]);

        self::assertSame(201, $this->client->getResponse()->getStatusCode());
        self::assertFalse(Type\shape(['verified' => Type\bool()], true)->coerce($this->last())['verified']);
        self::assertSame(['+447400123456', '+447400123457'], $this->phones());
        self::assertTrue($this->numbered('+447400123456')->isPrimary());
        self::assertTrue($this->numbered('+447400123456')->isVerified());
    }

    /** @return iterable<string, array{array<string, string>, ErrorCode}> */
    public static function refusedReplacements(): iterable
    {
        yield 'no channel is open to it' => [self::US, ErrorCode::PhoneCodeUndeliverable];
        yield 'it is not a number' => [['countryCode' => 'GB', 'number' => '0740'], ErrorCode::ValidationFailed];
        yield 'it is the one being replaced' => [self::LAGOS, ErrorCode::AlreadyLinked];
    }

    /** @param array<string, string> $body */
    #[Test]
    #[DataProvider('refusedReplacements')]
    public function aRefusedReplacementKeepsTheUnverifiedNumber(array $body, ErrorCode $refusal): void
    {
        $this->onboarded();
        $this->verifiedPrimary();
        $failed = $this->added(self::LAGOS);

        $this->call('POST', '/api/auth/phones', [...$body, 'replaces' => $failed]);

        self::assertSame($refusal->type(), $this->last()['type']);
        self::assertSame(['+447400123456', '+2348035550142'], $this->phones());
    }

    #[Test]
    public function aVerifiedNumberIsNeverReplaced(): void
    {
        $this->onboarded();
        $primary = $this->verifiedPrimary();

        $this->call('POST', '/api/auth/phones', ['countryCode' => 'GB', 'number' => '07400 123457', 'replaces' => $primary]);

        self::assertSame(ErrorCode::Conflict->type(), $this->last()['type']);
        self::assertSame(['+447400123456'], $this->phones());
    }

    #[Test]
    public function anotherAccountsNumberCannotBeReplaced(): void
    {
        $this->onboarded();
        $theirs = $this->heldByAnother(verified: false);

        $this->call('POST', '/api/auth/phones', ['countryCode' => 'GB', 'number' => '07400 123457', 'replaces' => $theirs]);

        self::assertSame(404, $this->client->getResponse()->getStatusCode());
        self::assertSame(['+12015550123'], $this->phones());
    }

    private function assertUndeliverable(): void
    {
        self::assertSame(422, $this->client->getResponse()->getStatusCode());
        self::assertSame(ErrorCode::PhoneCodeUndeliverable->type(), $this->last()['type']);
    }

    private function closed(string $countries, string $smsOnly = 'US'): void
    {
        [$texts, $whatsApp] = [self::service(RecordingTextMessageSender::class), $this->whatsApp()];
        // A service already in use cannot be replaced, so the change of configuration is a new boot, keeping what was sent.
        self::$kernel?->shutdown();
        self::$kernel?->boot();
        self::getContainer()->set(RecordingTextMessageSender::class, $texts);
        self::getContainer()->set(RecordingWhatsAppSender::class, $whatsApp);
        self::getContainer()->set(PhoneCodeChannels::class, new PhoneCodeChannels(true, $smsOnly, $countries));
    }

    /** Settings is out of reach until the details are in. */
    private function onboarded(): void
    {
        $this->call('PATCH', '/api/auth/complete-profile', ['name' => 'Ada', 'organisationName' => 'Ada Events', 'countryCode' => 'GB', 'timezone' => 'Europe/London']);
        self::assertSame(200, $this->client->getResponse()->getStatusCode());
    }

    /** @param array<string, string> $number */
    private function added(array $number): string
    {
        $this->call('POST', '/api/auth/phones', $number);

        return Type\shape(['id' => Type\string()], true)->coerce($this->last())['id'];
    }

    private function verifiedPrimary(): string
    {
        $phone = new PhoneNumber($this->person('phone@example.com'), '+447400123456', true, 'GB');
        $phone->setVerifiedAt(new DateTimeImmutable());
        self::em()->persist($phone);
        self::em()->flush();

        return $phone->getId()->toRfc4122();
    }

    private function heldByAnother(bool $verified): string
    {
        $other = self::service(UserRegistrar::class)->register('other@example.com', 'Other', self::PASSWORD)->user;
        $phone = new PhoneNumber($other, '+12015550123', true, 'US');
        $phone->setVerifiedAt($verified ? new DateTimeImmutable() : null);
        self::em()->persist($phone);
        self::em()->flush();

        return $phone->getId()->toRfc4122();
    }

    private function person(string $address): User
    {
        foreach (self::em()->getRepository(User::class)->findAll() as $user) {
            if ($address === $user->getPrimaryEmailAddress()?->getAddress()) {
                return $user;
            }
        }

        self::fail('no such person');
    }

    /** @return list<string> */
    private function phones(): array
    {
        self::em()->clear();

        return Vec\sort(Vec\map(self::em()->getRepository(PhoneNumber::class)->findAll(), static fn (PhoneNumber $phone): string => $phone->getNumber()));
    }

    private function numbered(string $number): PhoneNumber
    {
        return Type\instance_of(PhoneNumber::class)->coerce(self::em()->getRepository(PhoneNumber::class)->findOneBy(['number' => $number]));
    }

    private function challenge(): VerificationChallenge
    {
        self::em()->clear();

        return Type\instance_of(VerificationChallenge::class)->coerce(self::em()->getRepository(VerificationChallenge::class)->findOneBy([], ['id' => 'DESC']));
    }

    private function whatsApp(): RecordingWhatsAppSender
    {
        return self::service(RecordingWhatsAppSender::class);
    }

    /** @return list<string> */
    private function texts(): array
    {
        return Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $text): string => $text['body']);
    }

    private function sent(): int
    {
        return Iter\count($this->texts()) + Iter\count($this->whatsApp()->sent);
    }

    private function whatsAppCode(): string
    {
        return Iter\last($this->whatsApp()->sent)['code'] ?? self::fail('nothing was sent on WhatsApp');
    }

    private function textedCode(): string
    {
        return Regex\first_match(Iter\last($this->texts()) ?? '', '/(\d{6})/')[1] ?? self::fail('nothing was texted');
    }

    private function sentAgo(int $seconds): void
    {
        self::service(EntityManagerInterface::class)->getConnection()->executeStatement(
            'UPDATE verification_challenges SET created_at = :at',
            ['at' => new DateTimeImmutable('-' . $seconds . ' seconds')->format('Y-m-d H:i:s')],
        );
        self::em()->clear();
    }

    private function fallBack(): void
    {
        $tester = new CommandTester(new Application(self::$kernel ?? self::fail('no kernel'))->find('app:phone-codes:fall-back'));
        self::assertSame(0, $tester->execute([]));
        self::em()->clear();
    }

    private function report(string $status): void
    {
        $body = Json\encode(['entry' => [['changes' => [['value' => ['statuses' => [['id' => Iter\last($this->whatsApp()->sent)['id'] ?? '', 'status' => $status]]]]]]]]);

        $this->client->request('POST', '/api/webhooks/whatsapp', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_HUB_SIGNATURE_256' => 'sha256=' . \hash_hmac('sha256', $body, 'development-app-secret'),
        ], content: $body);
        self::em()->clear();
    }

    /** @return array{route: string|null, textAvailable: bool, whatsAppFailed: bool, cooldownSeconds: int, ...} */
    private function opening(): array
    {
        $this->call('GET', '/api/auth/verify/phone/resend');

        return Type\shape(['route' => Type\nullable(Type\string()), 'textAvailable' => Type\bool(), 'whatsAppFailed' => Type\bool(), 'cooldownSeconds' => Type\int()], true)->coerce($this->last());
    }

    /** @param array<string, string> $body */
    private function call(string $method, string $path, array $body = []): void
    {
        $this->client->request($method, $path, server: ['CONTENT_TYPE' => 'application/json'], content: 'GET' === $method ? null : Json\encode([] === $body ? new stdClass() : $body));
        self::em()->clear();
    }

    /** @return array<array-key, mixed> */
    private function last(): array
    {
        return Type\mixed_dict()->coerce(Json\decode((string) $this->client->getResponse()->getContent()));
    }
}
