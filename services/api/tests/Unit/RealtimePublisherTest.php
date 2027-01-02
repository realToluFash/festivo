<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Enum\RealtimeTopic;
use App\Realtime\RealtimePublisher;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Double\RecordingLogger;
use Lcobucci\JWT\Signer\InvalidKeyProvided;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Json;
use Psl\Vec;
use Psr\Log\LogLevel;
use RuntimeException;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mercure\Exception\InvalidArgumentException;
use Symfony\Component\Mercure\Exception\RuntimeException as HubRefused;
use Symfony\Component\Mercure\Hub;
use Symfony\Component\Mercure\Jwt\FactoryTokenProvider;
use Symfony\Component\Mercure\Jwt\LcobucciFactory;
use Symfony\Component\Mercure\Jwt\StaticTokenProvider;
use Symfony\Component\Mercure\Jwt\TokenProviderInterface;
use Symfony\Component\Mercure\ProtocolVersion;

/** A failed publish is one log line naming the topic, never the write's failure, except for a caller that retries (sc-81423). */
final class RealtimePublisherTest extends TestCase
{
    #[Test]
    public function aRefusedPublishIsOneWarningNamingTheTopicAndNoneOfTheUpdate(): void
    {
        $hub = new RecordingHub();
        $hub->failuresLeft = 1;
        $logger = new RecordingLogger();

        new RealtimePublisher($hub, $logger)->publish(RealtimeTopic::EventGuests, 'the-event', ['name' => 'Adaeze Okafor', 'amount' => 125000]);

        self::assertSame([['level' => LogLevel::WARNING, 'message' => 'The hub refused an update; its subscribers catch up on their next fetch.']], $logger->records);
        self::assertSame([['topic' => 'events/the-event/guests', 'exception' => RuntimeException::class]], $logger->contexts);
        self::assertStringNotContainsString('Adaeze', Json\encode($logger->contexts));
        self::assertSame([], $hub->published);
    }

    /** @return iterable<string, array{TokenProviderInterface, MockResponse, LogLevel::*, class-string}> */
    public static function failures(): iterable
    {
        $signed = new StaticTokenProvider('header.claims.signature');
        $taken = new MockResponse('urn:uuid:taken');

        yield 'a key too short to sign with' => [new FactoryTokenProvider(new LcobucciFactory('too-short', protocolVersion: ProtocolVersion::Legacy)), $taken, LogLevel::ERROR, InvalidKeyProvided::class];
        yield 'a token that is not one' => [new StaticTokenProvider('not a token'), $taken, LogLevel::ERROR, InvalidArgumentException::class];
        yield 'a token the hub does not know' => [$signed, new MockResponse('Unauthorized', ['http_code' => 401]), LogLevel::ERROR, HubRefused::class];
        yield 'a token without the right to publish' => [$signed, new MockResponse('Forbidden', ['http_code' => 403]), LogLevel::ERROR, HubRefused::class];
        yield 'a hub that fails' => [$signed, new MockResponse('', ['http_code' => 503]), LogLevel::WARNING, HubRefused::class];
        yield 'a hub that is down' => [$signed, new MockResponse('', ['error' => 'Connection refused']), LogLevel::WARNING, HubRefused::class];
    }

    /** @param class-string $exception */
    #[Test]
    #[DataProvider('failures')]
    public function aFailureThatStaysUntilSomebodyFixesItIsAnErrorAndAnOutageAWarning(TokenProviderInterface $provider, MockResponse $answer, string $level, string $exception): void
    {
        $hub = new Hub('http://mercure.test/.well-known/mercure', $provider, httpClient: new MockHttpClient($answer), protocolVersion: ProtocolVersion::Legacy);
        $logger = new RecordingLogger();

        new RealtimePublisher($hub, $logger)->publish(RealtimeTopic::EventGuests, 'the-event', ['name' => 'Adaeze Okafor']);

        self::assertSame([$level], Vec\map($logger->records, static fn (array $record): mixed => $record['level']));
        self::assertSame([['topic' => 'events/the-event/guests', 'exception' => $exception]], $logger->contexts);
    }

    #[Test]
    public function aPublishTheHubTakesLogsNothing(): void
    {
        $hub = new RecordingHub();
        $logger = new RecordingLogger();

        new RealtimePublisher($hub, $logger)->publish(RealtimeTopic::EventGuests, 'the-event', []);

        self::assertCount(1, $hub->published);
        self::assertSame([], $logger->records);
    }

    #[Test]
    public function aCallerThatRetriesStillSeesTheRefusal(): void
    {
        $hub = new RecordingHub();
        $hub->failuresLeft = 1;
        $logger = new RecordingLogger();

        $this->expectException(RuntimeException::class);

        try {
            new RealtimePublisher($hub, $logger)->publishOrFail(RealtimeTopic::UserNotifications, 'someone', []);
        } finally {
            self::assertSame([], $logger->records);
        }
    }
}
