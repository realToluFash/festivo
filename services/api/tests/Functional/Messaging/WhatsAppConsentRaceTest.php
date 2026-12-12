<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Tests\FunctionalTestCase;
use Doctrine\DBAL\DriverManager;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** sc-3950: agreements recorded at the same moment, each in its own process, by the guest's tick or the host's Save, record one agreement. */
final class WhatsAppConsentRaceTest extends FunctionalTestCase
{
    private const string SETUP = __DIR__ . '/../../Fixtures/Concurrency/whatsapp-consent-race-setup.php';

    private const string AGREE = __DIR__ . '/../../Fixtures/Concurrency/whatsapp-consent-race.php';

    /** @var ?array{userId: string, organisationId: string, eventId: string, guestId: string} */
    private ?array $made = null;

    protected function tearDown(): void
    {
        if (null !== $this->made) {
            $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
            $notifications = 'SELECT id FROM scheduled_notifications WHERE organisation_id = :organisation OR audience -> \'conditions\' ->> \'address\' IN (SELECT address FROM email_addresses WHERE user_id = :user)';
            $ids = ['organisation' => $this->made['organisationId'], 'user' => $this->made['userId'], 'event' => $this->made['eventId']];
            $elsewhere->executeStatement('DELETE FROM notification_deliveries WHERE event_id = :event OR scheduled_notification_id IN (' . $notifications . ')', $ids);
            $elsewhere->executeStatement('DELETE FROM scheduled_notifications WHERE id IN (' . $notifications . ')', $ids);
            $elsewhere->executeStatement('DELETE FROM guest_whatsapp_consents WHERE organisation_id = ?', [$this->made['organisationId']]);
            $elsewhere->executeStatement('DELETE FROM audit_entries WHERE actor_id = ? OR subject_id IN (?, ?, ?)', [$this->made['userId'], $this->made['userId'], $this->made['organisationId'], $this->made['eventId']]);
            $elsewhere->executeStatement('DELETE FROM organisations WHERE id = ?', [$this->made['organisationId']]);
            $elsewhere->executeStatement('DELETE FROM billing_accounts WHERE contact_email IN (SELECT address FROM email_addresses WHERE user_id = ?)', [$this->made['userId']]);
            $elsewhere->executeStatement('DELETE FROM users WHERE id = ?', [$this->made['userId']]);
            $elsewhere->close();
            $this->made = null;
        }

        parent::tearDown();
    }

    #[Test]
    public function threeTicksSentTogetherRecordOneAgreement(): void
    {
        $this->race('guest', 'guest', 'guest');
    }

    #[Test]
    public function hostsSavingAsTheGuestTicksRecordOneAgreement(): void
    {
        $this->race('host', 'guest', 'host', 'host');
    }

    private function race(string ...$who): void
    {
        $out = \shell_exec(\escapeshellcmd('php ' . self::SETUP) . ' 2>/dev/null');
        $this->made = Type\shape(['userId' => Type\string(), 'organisationId' => Type\string(), 'eventId' => Type\string(), 'guestId' => Type\string()])->coerce(Json\decode((string) $out));
        $made = $this->made;

        // Long enough for every process to boot its kernel before the instant they all agree at.
        $startAt = (string) (\microtime(true) + 30);
        $processes = Vec\map($who, fn (string $one): array => $this->start($startAt, $made['guestId'], $one, $made['userId']));
        $answers = Vec\map($processes, static function (array $process): string {
            [$handle, $pipes] = $process;
            $out = Str\trim((string) \stream_get_contents($pipes[1]));
            \fclose($pipes[1]);
            \proc_close($handle);

            return $out;
        });

        self::assertFalse(Iter\contains($answers, 'late'), 'a process missed the instant, so the calls were not parallel');
        self::assertSame(Vec\fill(Iter\count($who), 'done'), $answers);
        self::assertSame(1, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT count(*) FROM guest_whatsapp_consents WHERE guest_id = ?', [$made['guestId']])));
    }

    /** @return array{0: resource, 1: array<int, resource>} */
    private function start(string ...$arguments): array
    {
        $handle = \proc_open(['php', self::AGREE, ...$arguments], [1 => ['pipe', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
        self::assertIsResource($handle);

        return [$handle, $pipes];
    }
}
