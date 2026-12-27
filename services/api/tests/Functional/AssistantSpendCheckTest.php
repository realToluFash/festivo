<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\SpendChecker;
use App\Entity\AssistantInteraction;
use App\Enum\Actor;
use App\Tests\Double\RecordingLogger;
use App\Tests\FunctionalTestCase;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Str;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Uid\Uuid;

final class AssistantSpendCheckTest extends FunctionalTestCase
{
    use ClockSensitiveTrait;

    private const string NOW = '2027-01-20 15:55:00';

    private const string TODAY = '2027-01-20 09:00:00';

    private RecordingLogger $logger;

    protected function setUp(): void
    {
        parent::setUp();
        $this->logger = new RecordingLogger();
    }

    #[Test]
    public function everyRunOnADayAboveBothFiguresWritesALineWithTheTotalAsItStands(): void
    {
        $this->spend('2027-01-19 12:00:00', 40);
        $this->spend('2027-01-15 12:00:00', 20);
        $this->spend(self::TODAY, 120);

        self::assertEqualsWithDelta(120.0, $this->check(), 1e-6);
        $this->spend('2027-01-20 16:10:00', 25);
        self::assertEqualsWithDelta(145.0, $this->check('2027-01-20 16:55:00'), 1e-6);

        $line = ['level' => 'critical', 'message' => "The assistant's spend today is far above normal."];
        self::assertSame([$line, $line], $this->logger->records);
        self::assertSame([
            ['day' => '2027-01-20', 'total_usd' => 120.0, 'seven_day_mean_usd' => 30.0],
            ['day' => '2027-01-20', 'total_usd' => 145.0, 'seven_day_mean_usd' => 30.0],
        ], $this->logger->contexts);
    }

    #[Test]
    public function aRunAfterMidnightCountsOnlyTheNewDaysSpend(): void
    {
        $this->spend(self::TODAY, 120);
        $this->check();

        self::assertSame(0.0, $this->check('2027-01-21 00:55:00'));
        self::assertCount(1, $this->logger->records);

        $this->spend('2027-01-21 01:00:00', 400);
        $this->check('2027-01-21 01:55:00');

        self::assertSame(['2027-01-20', '2027-01-21'], Vec\map($this->logger->contexts, static fn (array $context): mixed => $context['day']));
    }

    #[Test]
    public function aDayUnderThreeTimesTheMeanWritesNothing(): void
    {
        $this->spend('2027-01-19 12:00:00', 60);
        $this->spend(self::TODAY, 160);

        $this->check();

        self::assertSame([], $this->logger->records);
    }

    #[Test]
    public function aDayAboveThreeTimesTheMeanButUnderTheFloorWritesNothing(): void
    {
        $this->spend('2027-01-19 12:00:00', 4);
        $this->spend(self::TODAY, 80);

        $this->check();

        self::assertSame([], $this->logger->records);
    }

    #[Test]
    public function aDayAtEitherFigureWritesNothing(): void
    {
        $this->spend(self::TODAY, 100);
        $this->check();

        $this->spend('2027-01-19 12:00:00', 40);
        $this->spend(self::TODAY, 20);
        $this->check();

        self::assertSame([], $this->logger->records);
    }

    #[Test]
    public function withNoTurnsInTheSevenDaysBeforeOnlyTheFloorApplies(): void
    {
        $this->spend('2027-01-12 23:59:59', 1000);
        $this->spend('2027-01-19 12:00:00', 1000, provider: 'scripted');
        $this->spend(self::TODAY, 120);

        $this->check();

        self::assertSame([['day' => '2027-01-20', 'total_usd' => 120.0, 'seven_day_mean_usd' => null]], $this->logger->contexts);
    }

    #[Test]
    public function theSevenDaysRunFromTheFirstToTheLastSecondInUtc(): void
    {
        $this->spend('2027-01-13 00:00:00', 20);
        $this->spend('2027-01-19 23:59:59', 40);
        $this->spend('2027-01-20 00:00:00', 120);

        $this->check('2027-01-21 00:30:00 +01:00');

        self::assertSame([['day' => '2027-01-20', 'total_usd' => 120.0, 'seven_day_mean_usd' => 30.0]], $this->logger->contexts);
    }

    #[Test]
    #[DataProvider('models')]
    public function eachRowIsPricedAtItsOwnModelsRates(?string $model, float $usd): void
    {
        $this->turn(self::TODAY, $model, 10_000, 20_000, 30_000, 40_000);

        self::assertEqualsWithDelta($usd, $this->check(), 1e-9);
    }

    /** @return iterable<string, array{?string, float}> */
    public static function models(): iterable
    {
        yield 'Opus 5.5' => ['claude-opus-5-5', 0.04 + 0.4 + 0.15 + 0.008];
        yield 'Sonnet 5.5' => ['claude-sonnet-5-5', 0.02 + 0.2 + 0.075 + 0.004];
        yield 'Haiku 5.5' => ['claude-haiku-5-5', 0.001 + 0.01 + 0.00375 + 0.0004];
        yield 'a model with no rate, as Opus 5.5' => ['claude-next-6', 0.04 + 0.4 + 0.15 + 0.008];
        yield 'no model, as Opus 5.5' => [null, 0.04 + 0.4 + 0.15 + 0.008];
    }

    #[Test]
    public function haikusLongPromptRatesTurnOnEachRowsOwnPrompt(): void
    {
        $this->turn(self::TODAY, 'claude-haiku-5-5', 60_000);
        $this->turn(self::TODAY, 'claude-haiku-5-5', 60_000);
        self::assertEqualsWithDelta(0.012, $this->check(), 1e-9);

        $this->turn(self::TODAY, 'claude-haiku-5-5', 60_000, 0, 0, 60_000);
        self::assertEqualsWithDelta(0.012 + 0.03 + 0.003, $this->check(), 1e-9);
    }

    #[Test]
    public function scriptedTurnsAndRefusedOnesCountForNothing(): void
    {
        $this->spend(self::TODAY, 1000, provider: 'scripted');
        $this->spend(self::TODAY, 1000, provider: null);

        self::assertSame(0.0, $this->check());
        self::assertSame([], $this->logger->records);
    }

    #[Test]
    public function theCommandPrintsTheDaysSpendAndChangesNoTurn(): void
    {
        self::mockTime(new DateTimeImmutable(self::NOW));
        $this->spend(self::TODAY, 120);
        $connection = self::service(Connection::class);
        $before = $connection->fetchAllAssociative('SELECT * FROM assistant_interactions ORDER BY id');

        $tester = new CommandTester(new Application(self::$kernel ?? self::fail('no kernel'))->find('app:assistant-spend:check'));
        $tester->execute([]);

        self::assertSame(0, $tester->getStatusCode());
        self::assertSame('The assistant has spent USD 120.00 today (UTC).', Str\trim($tester->getDisplay()));
        self::assertSame($before, $connection->fetchAllAssociative('SELECT * FROM assistant_interactions ORDER BY id'));
    }

    private function check(string $at = self::NOW): float
    {
        return new SpendChecker(self::service(Connection::class), new MockClock($at), $this->logger)->check();
    }

    private function spend(string $at, int $usd, ?string $provider = 'anthropic'): void
    {
        $this->turn($at, 'claude-opus-5-5', $usd * 250_000, provider: $provider);
    }

    private function turn(string $at, ?string $model, int $input, int $output = 0, int $cacheCreation = 0, int $cacheRead = 0, ?string $provider = 'anthropic'): void
    {
        $turn = new AssistantInteraction(
            actorType: Actor::User,
            actorId: Uuid::v7(),
            actorLabel: null,
            sessionId: null,
            organisationId: null,
            eventId: null,
            context: 'organiser',
            usageFeature: 'assistant.organiser',
            provider: $provider,
            model: $model,
            locale: 'en',
            outcome: 'answered',
            systemPrompt: null,
            userPrompt: null,
            resourceContext: null,
            toolsOffered: [],
            inputTokens: $input,
            outputTokens: $output,
            cacheCreationInputTokens: $cacheCreation,
            cacheReadInputTokens: $cacheRead,
        );
        $entityManager = self::service(EntityManagerInterface::class);
        $entityManager->persist($turn);
        $entityManager->flush();
        $entityManager->getConnection()->update('assistant_interactions', ['occurred_at' => $at], ['id' => $turn->getId()->toRfc4122()]);
    }
}
