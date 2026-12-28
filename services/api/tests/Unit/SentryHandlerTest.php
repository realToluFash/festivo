<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\User\RevokedSessions;
use App\Integrations\Sentry\LineKind;
use App\Integrations\Sentry\SendWindow;
use App\Integrations\Sentry\SentryHandler;
use App\Integrations\Sentry\SentryOwnerAlertSender;
use App\Tests\Double\RecordingLogger;
use App\Tests\Double\RecordingSentryTransport;
use DateTimeImmutable;
use Monolog\Level;
use Monolog\LogRecord;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Psl\Filesystem;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Vec;
use ReflectionProperty;
use RuntimeException;
use Sentry\Severity;

final class SentryHandlerTest extends TestCase
{
    private const string DSN = 'https://public@o1.ingest.de.sentry.io/2';

    /** @var non-empty-string */
    private string $directory;

    private RecordingSentryTransport $transport;

    protected function setUp(): void
    {
        $this->directory = \sys_get_temp_dir() . '/sentry-handler-test-' . SecureRandom\string(12);
        $this->transport = new RecordingSentryTransport();
    }

    #[Test]
    public function aCriticalLineReachesSentryWithItsEnvironmentAndContainer(): void
    {
        $this->handler()->handle($this->line('Notifications are behind: 12 waiting, the oldest due at 2026-12-07T10:00:00+00:00, over 30 minutes ago.', ['waiting' => 12]));

        self::assertCount(1, $this->transport->sent);
        $event = $this->transport->sent[0];
        self::assertSame('Notifications are behind: 12 waiting, the oldest due at 2026-12-07T10:00:00+00:00, over 30 minutes ago.', $event->getMessage());
        self::assertSame('api.qa.soirely.com', $event->getEnvironment());
        self::assertSame(['container' => 'scheduler'], $event->getTags());
        self::assertSame('scheduler', $event->getServerName());
        self::assertEquals(Severity::fatal(), $event->getLevel());
        self::assertSame(['context' => ['waiting' => 12]], $event->getExtra());
        self::assertSame(['Notifications are behind: <n> waiting, the oldest due at <time>, over <n> minutes ago.'], $event->getFingerprint());
    }

    #[Test]
    #[TestWith(['prod', 'production', 'https://api.paddle.com', true, true])]
    #[TestWith(['prod', 'production', 'https://sandbox-api.paddle.com', false, false])]
    #[TestWith(['prod', 'qa', 'https://api.paddle.com', false, false])]
    #[TestWith(['prod', 'qa', 'https://sandbox-api.paddle.com', true, false])]
    #[TestWith(['dev', 'qa', 'http://smocker:8080/paddle', true, false])]
    #[TestWith(['test', 'production', 'https://api.paddle.com', false, false])]
    public function theOwnerDestinationOnlyReceivesLiveProductionAlerts(string $appEnv, string $deployKind, string $paddleBase, bool $enabled, bool $sentToSentry): void
    {
        $capture = new RecordingLogger();
        $sender = new SentryOwnerAlertSender($this->handler(), $capture, $appEnv, $deployKind, $paddleBase, $sentToSentry ? __FILE__ : $this->directory . '/pause');
        $message = 'First paid subscription from a US organisation on 2027-01-30 (UTC). See sc-201497.';
        $eventId = '00000000-0000-4000-8000-000000000001';

        self::assertSame($enabled, $sender->enabled());
        self::assertSame($enabled, $sender->send($message, $eventId));
        self::assertCount($sentToSentry ? 1 : 0, $this->transport->sent);
        self::assertCount($enabled && !$sentToSentry ? 1 : 0, $capture->records);

        if ($sentToSentry) {
            $event = $this->transport->sent[0];
            self::assertSame($message, $event->getMessage());
            self::assertSame('00000000000040008000000000000001', (string) $event->getId());
            self::assertSame(['first-us-subscription-payment'], $event->getFingerprint());
            self::assertSame([], $event->getExtra());
            self::assertSame([], $event->getRequest());
            self::assertNull($event->getUser());
        }
    }

    #[Test]
    public function qaCanPauseCaptureAndRetryWithTheSameMessage(): void
    {
        $pauseFile = Filesystem\create_temporary_file();
        $capture = new RecordingLogger();
        $sender = new SentryOwnerAlertSender($this->handler(), $capture, 'dev', 'qa', 'http://smocker:8080/paddle', $pauseFile);
        $message = 'First paid subscription from a US organisation on 2027-01-30 (UTC). See sc-201497.';
        $eventId = '00000000-0000-4000-8000-000000000001';

        try {
            self::assertTrue($sender->enabled());
            self::assertFalse($sender->send($message, $eventId));
            self::assertSame([], $capture->records);
        } finally {
            Filesystem\delete_file($pauseFile);
        }

        self::assertTrue($sender->send($message, $eventId));
        self::assertCount(1, $capture->records);
        self::assertSame([], $this->transport->sent);
    }

    #[Test]
    public function anOwnerAlertReportsTransportFailureAndReusesTheEventIdOnRetry(): void
    {
        $handler = $this->handler();
        $eventId = '00000000-0000-4000-8000-000000000001';
        $this->transport->available = false;
        self::assertFalse($handler->sendOwnerAlert('Owner alert', $eventId));

        $this->transport->available = true;
        self::assertTrue($handler->sendOwnerAlert('Owner alert', $eventId));
        self::assertCount(2, $this->transport->sent);
        self::assertSame((string) $this->transport->sent[0]->getId(), (string) $this->transport->sent[1]->getId());
    }

    #[Test]
    public function sentryReceivesNothingAboutTheRequestOrTheUser(): void
    {
        $this->handler()->handle($this->line(RevokedSessions::UNREACHABLE, ['exception' => new RuntimeException('Connection refused')]));

        $event = $this->transport->sent[0];
        self::assertSame([], $event->getRequest());
        self::assertNull($event->getUser());
        self::assertSame([], $event->getBreadcrumbs());
        self::assertSame([], $event->getContexts());
        self::assertNull($event->getStacktrace());
        self::assertSame([], $event->getExceptions());
    }

    #[Test]
    public function anUncaughtExceptionReachesSentryWithoutItsText(): void
    {
        $this->handler()->handle($this->line(...$this->uncaught('guest@example.com')));

        $event = $this->transport->sent[0];
        self::assertStringNotContainsString('guest@example.com', (string) $event->getMessage());
        self::assertStringNotContainsString('guest@example.com', Json\encode($event->getExtra()));
        self::assertSame(['context' => ['exception' => ['class' => RuntimeException::class, 'file' => __FILE__, 'line' => 7]]], $event->getExtra());
    }

    #[Test]
    public function oneUncaughtExceptionHittingManyGuestsIsOneKind(): void
    {
        $handler = $this->handler();
        $handler->handle($this->line(...$this->uncaught('one@example.com')));
        $handler->handle($this->line(...$this->uncaught('other@example.com')));

        self::assertCount(1, $this->transport->sent);
    }

    #[Test]
    public function aLineBelowCriticalStaysInDockersLogOnly(): void
    {
        $this->handler()->handle($this->line('Email bounces are at 1.2%.', [], Level::Error));

        self::assertSame([], $this->transport->sent);
    }

    #[Test]
    public function withNoDsnNothingIsSent(): void
    {
        $this->handler('')->handle($this->line(RevokedSessions::UNREACHABLE));

        self::assertSame([], $this->transport->sent);
    }

    #[Test]
    public function aKindReachesSentryAtMostOnceInTenMinutesFromOneContainer(): void
    {
        $handler = $this->handler();
        $start = new DateTimeImmutable('2026-12-07T10:00:00Z');

        for ($i = 0; $i < 100; ++$i) {
            $handler->handle($this->line(RevokedSessions::UNREACHABLE, [], Level::Critical, $start->modify("+{$i} seconds")));
        }
        $handler->handle($this->line('Notifications have stopped: 3 waiting.', [], Level::Critical, $start->modify('+2 minutes')));
        $handler->handle($this->line(RevokedSessions::UNREACHABLE, [], Level::Critical, $start->modify('+9 minutes 59 seconds')));
        $handler->handle($this->line(RevokedSessions::UNREACHABLE, [], Level::Critical, $start->modify('+10 minutes')));

        self::assertSame(
            [RevokedSessions::UNREACHABLE, 'Notifications have stopped: 3 waiting.', RevokedSessions::UNREACHABLE],
            Vec\map($this->transport->sent, static fn ($event) => $event->getMessage()),
        );
    }

    #[Test]
    public function twoLinesOfOneKindElevenMinutesApartAreTwoEventsOfOneIssue(): void
    {
        $handler = $this->handler();
        $start = new DateTimeImmutable('2026-12-07T10:00:00Z');

        $handler->handle($this->line('Notifications are behind: 12 waiting, the oldest due at 2026-12-07T09:20:00+00:00, over 30 minutes ago.', [], Level::Critical, $start));
        $handler->handle($this->line('Notifications are behind: 40 waiting, the oldest due at 2026-12-07T09:25:00+00:00, over 30 minutes ago.', [], Level::Critical, $start->modify('+11 minutes')));

        self::assertCount(2, $this->transport->sent);
        self::assertSame($this->transport->sent[0]->getFingerprint(), $this->transport->sent[1]->getFingerprint());
    }

    #[Test]
    public function anotherContainersWindowIsItsOwn(): void
    {
        $this->handler()->handle($this->line(RevokedSessions::UNREACHABLE));
        $this->directory .= '-other';
        $this->handler()->handle($this->line(RevokedSessions::UNREACHABLE));

        self::assertCount(2, $this->transport->sent);
    }

    #[Test]
    public function sentryNotAnsweringDelaysTheLineByLessThanASecond(): void
    {
        $handler = new SentryHandler('http://public@10.255.255.1:9/2', 'api.qa.soirely.com', 'api', new SendWindow($this->directory));

        $started = \microtime(true);
        $handler->handle($this->line(RevokedSessions::UNREACHABLE));

        self::assertLessThan(1.0, \microtime(true) - $started);
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function linesOfOneKind(): iterable
    {
        yield 'figures' => ['Email bounces are at 2.4% of the last 24 hours\' 1,204 sends, over the 2% threshold.', 'Email bounces are at 3.1% of the last 24 hours\' 980 sends, over the 2% threshold.'];
        yield 'dates' => ['No database backup for 2026-12-06 is in the bucket by 06:00 UTC', 'No database backup for 2026-12-07 is in the bucket by 06:00 UTC'];
        yield 'ids' => ['Billing reconciliation: subscription 0193a6f2-6c1e-7d4b-9a8e-2b9c4f0d1e5a differs from the provider, status.', 'Billing reconciliation: subscription 0193a6f2-77aa-7d4b-9a8e-2b9c4f0d1e5b differs from the provider, status.'];
        yield 'provider ids' => ['Billing: the provider gave up delivering ntf_01h8x2k3m4n5p6q7r8s9t0v1w2 after its last retry.', 'Billing: the provider gave up delivering ntf_01h9a2b3c4d5e6f7g8h9j0k1m2 after its last retry.'];
    }

    #[Test]
    #[DataProvider('linesOfOneKind')]
    public function linesThatDifferOnlyInFiguresDatesTimesAndIdsAreOneKind(string $one, string $other): void
    {
        self::assertSame(LineKind::of($one), LineKind::of($other));
    }

    #[Test]
    public function linesThatSayDifferentThingsAreTwoKinds(): void
    {
        self::assertNotSame(LineKind::of('Notifications are behind: 12 waiting.'), LineKind::of('Notifications have stopped: 12 waiting.'));
        self::assertNotSame(LineKind::of('Email bounces are at 2.4%.'), LineKind::of('Email complaints are at 2.4%.'));
    }

    /**
     * @return array{string, array<string, mixed>}
     */
    private function uncaught(string $email): array
    {
        $exception = new RuntimeException(Str\format('DETAIL: Key (email)=(%s) already exists.', $email), 0, new RuntimeException(Str\format('SQLSTATE[23505]: (email)=(%s)', $email)));
        new ReflectionProperty($exception, 'line')->setValue($exception, 7);

        return [Str\format('Uncaught PHP Exception %s: "%s" at %s line %d', $exception::class, $exception->getMessage(), $exception->getFile(), $exception->getLine()), ['exception' => $exception]];
    }

    private function handler(string $dsn = self::DSN): SentryHandler
    {
        return new SentryHandler($dsn, 'api.qa.soirely.com', 'scheduler', new SendWindow($this->directory), $this->transport);
    }

    /**
     * @param array<string, mixed> $context
     */
    private function line(string $message, array $context = [], Level $level = Level::Critical, ?DateTimeImmutable $at = null): LogRecord
    {
        return new LogRecord($at ?? new DateTimeImmutable(), 'app', $level, $message, $context);
    }
}
