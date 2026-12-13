<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Integrations\Hibp\HibpBreachedPasswordChecker;
use App\Tests\Double\RecordingLogger;
use App\Tests\Traits\RunsReplayServer;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Str;
use Symfony\Component\HttpClient\HttpClient;

/** The real HTTP client against a local corpus, since what is under test is how the transport gives up. */
final class HibpBreachedPasswordCheckerTest extends TestCase
{
    use RunsReplayServer;

    private const string UNREACHABLE = 'Breach corpus unreachable; password accepted unchecked';

    private static int $port;

    private RecordingLogger $log;

    public static function setUpBeforeClass(): void
    {
        self::$port = self::startReplay(\dirname(__DIR__) . '/Fixtures/Hibp/corpus.php');
    }

    public static function tearDownAfterClass(): void
    {
        self::stopReplay();
    }

    protected function setUp(): void
    {
        $this->log = new RecordingLogger();
    }

    /** Never idle for long, so only a limit on the whole call stops it: the corpus sends for ten seconds. */
    #[Test]
    public function anAnswerTooSlowToFinishIsCutOffAtTheLimitAndThePasswordAccepted(): void
    {
        $started = \microtime(true);

        self::assertFalse($this->checker('trickle')->isBreached('a long enough new password'));

        self::assertLessThan(HibpBreachedPasswordChecker::GIVE_UP_SECONDS + 1, \microtime(true) - $started);
        self::assertSame([self::UNREACHABLE], \array_column($this->log->records, 'message'));
    }

    #[Test]
    #[DataProvider('errorStatuses')]
    public function anErrorStatusIsTheCorpusUnreachable(int $status): void
    {
        self::assertFalse($this->checker('status' . $status)->isBreached('passwordpassword'));

        self::assertSame([self::UNREACHABLE], \array_column($this->log->records, 'message'));
    }

    /** @return iterable<string, array{int}> */
    public static function errorStatuses(): iterable
    {
        yield 'rate limited' => [429];
        yield 'unavailable' => [503];
        yield 'not found' => [404];
    }

    #[Test]
    public function aPasswordInTheAnswerIsBreachedAndOneNotInItIsNot(): void
    {
        $checker = $this->checker('answer');

        self::assertTrue($checker->isBreached('passwordpassword'));
        self::assertFalse($checker->isBreached('a long enough new password'));
        self::assertSame([], $this->log->records);
    }

    private function checker(string $behaviour): HibpBreachedPasswordChecker
    {
        return new HibpBreachedPasswordChecker(HttpClient::create(), $this->log, true, Str\format('http://127.0.0.1:%d/%s/range/', self::$port, $behaviour));
    }
}
