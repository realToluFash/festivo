<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Billing\UnpaidForAccountRemover;
use App\Tests\FunctionalTestCase;
use Doctrine\DBAL\DriverManager;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** sc-3966: two hosts pressing Resend to the not reached at the same moment, each in its own process, send it once. */
final class ResendRaceTest extends FunctionalTestCase
{
    private const string SETUP = __DIR__ . '/../../Fixtures/Concurrency/resend-race-setup.php';

    private const string RESEND = __DIR__ . '/../../Fixtures/Concurrency/resend-race.php';

    /** @var ?array{userId: string, organisationId: string, eventId: string, messageId: string, token: string} */
    private ?array $made = null;

    protected function tearDown(): void
    {
        if (null !== $this->made) {
            $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
            $notifications = 'SELECT id FROM scheduled_notifications WHERE organisation_id = :organisation OR audience -> \'conditions\' ->> \'address\' IN (SELECT address FROM email_addresses WHERE user_id = :user)';
            $ids = ['organisation' => $this->made['organisationId'], 'user' => $this->made['userId'], 'event' => $this->made['eventId']];
            $elsewhere->executeStatement('DELETE FROM notification_deliveries WHERE event_id = :event OR scheduled_notification_id IN (' . $notifications . ')', $ids);
            $elsewhere->executeStatement('DELETE FROM scheduled_notifications WHERE id IN (' . $notifications . ')', $ids);
            $elsewhere->executeStatement('DELETE FROM audit_entries WHERE actor_id = ? OR subject_id IN (?, ?, ?)', [$this->made['userId'], $this->made['userId'], $this->made['organisationId'], $this->made['eventId']]);
            $elsewhere->executeStatement('DELETE FROM organisations WHERE id = ?', [$this->made['organisationId']]);
            $elsewhere->executeStatement('DELETE FROM users WHERE id = ?', [$this->made['userId']]);
            new UnpaidForAccountRemover($elsewhere)->remove();
            $elsewhere->close();
            $this->made = null;
        }

        parent::tearDown();
    }

    #[Test]
    public function twoResendsPressedTogetherSendOnce(): void
    {
        $out = \shell_exec(\escapeshellcmd('php ' . self::SETUP) . ' 2>/dev/null');
        $this->made = Type\shape(['userId' => Type\string(), 'organisationId' => Type\string(), 'eventId' => Type\string(), 'messageId' => Type\string(), 'token' => Type\string()])->coerce(Json\decode((string) $out));
        $made = $this->made;

        // Long enough for both processes to boot their kernels before the instant they press at.
        $startAt = (string) (\microtime(true) + 30);
        $processes = Vec\map([1, 2], fn (): array => $this->start($startAt, $made['eventId'], $made['messageId'], $made['token']));
        $answers = Vec\map($processes, static function (array $process): string {
            [$handle, $pipes] = $process;
            $out = Str\trim((string) \stream_get_contents($pipes[1]));
            \fclose($pipes[1]);
            \proc_close($handle);

            return $out;
        });

        self::assertFalse(Iter\contains($answers, 'late'), 'a process missed the instant, so the presses were not parallel');
        self::assertSame(['202', '409'], Vec\sort($answers));
        self::assertSame(1, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT count(*) FROM notification_deliveries WHERE source_id = ? AND round > 0', [$made['messageId']])));
    }

    /** @return array{0: resource, 1: array<int, resource>} */
    private function start(string ...$arguments): array
    {
        $handle = \proc_open(['php', self::RESEND, ...$arguments], [1 => ['pipe', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
        self::assertIsResource($handle);

        return [$handle, $pipes];
    }
}
