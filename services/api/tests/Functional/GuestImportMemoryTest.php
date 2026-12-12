<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Guest\Import\GuestImportRules;
use App\Tests\FunctionalTestCase;
use Doctrine\DBAL\DriverManager;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\File;
use Psl\Filesystem;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use SensitiveParameter;

/** A file at the row limit, each row with a companion (10,000 people), imported by the production kernel in its own process at three quarters of production's 128 MB (sc-127076). */
final class GuestImportMemoryTest extends FunctionalTestCase
{
    private const string SETUP = __DIR__ . '/../Fixtures/Memory/guest-import-setup.php';

    private const string IMPORT = __DIR__ . '/../Fixtures/Memory/guest-import.php';

    private const string LIMIT = '96M';

    private const int TIME_LIMIT = 15;

    /** @var list<array{address: string, userId: string, organisationId: string, eventId: string}> */
    private static array $made = [];

    protected function tearDown(): void
    {
        $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());

        foreach (self::$made as $made) {
            $elsewhere->executeStatement('DELETE FROM scheduled_notifications WHERE audience -> \'conditions\' ->> \'address\' IN (SELECT address FROM email_addresses WHERE user_id = ?)', [$made['userId']]);
            $elsewhere->executeStatement('DELETE FROM audit_entries WHERE actor_id = ? OR subject_id IN (?, ?, ?) OR subject_id IN (SELECT id FROM guests WHERE event_id = ?)', [$made['userId'], $made['userId'], $made['organisationId'], $made['eventId'], $made['eventId']]);
            $elsewhere->executeStatement("DELETE FROM scheduled_notifications WHERE audience->'conditions'->>'address' IN (SELECT address FROM email_addresses WHERE user_id = ?)", [$made['userId']]);
            $elsewhere->executeStatement('DELETE FROM organisations WHERE id = ?', [$made['organisationId']]);
            $elsewhere->executeStatement('DELETE FROM billing_accounts WHERE contact_email IN (SELECT address FROM email_addresses WHERE user_id = ?)', [$made['userId']]);
            $elsewhere->executeStatement('DELETE FROM users WHERE id = ?', [$made['userId']]);
            $elsewhere->executeStatement("DELETE FROM scheduled_notifications WHERE audience->'conditions'->>'address' = ?", [$made['address']]);
        }
        self::$made = [];
        $elsewhere->close();
        parent::tearDown();
    }

    #[Test]
    public function theFileAtItsLimitIsAnsweredCreatedInProductionModeAt96Megabytes(): void
    {
        $made = Type\shape(['token' => Type\string(), 'address' => Type\string(), 'userId' => Type\string(), 'organisationId' => Type\string(), 'eventId' => Type\string()])
            ->coerce(Json\decode((string) \shell_exec(\escapeshellcmd('php ' . self::SETUP) . ' 2>/dev/null')));
        self::$made[] = ['address' => $made['address'], 'userId' => $made['userId'], 'organisationId' => $made['organisationId'], 'eventId' => $made['eventId']];

        $out = $this->import($made['eventId'], $made['token']);
        self::assertJson($out, $out);
        $answer = Type\shape(['status' => Type\int(), 'created' => Type\int(), 'seconds' => Type\float(), 'answered' => Type\int(), 'peak' => Type\int()], true)->coerce(Json\decode($out));

        self::assertSame(201, $answer['status'], $out);
        self::assertLessThan(self::TIME_LIMIT, $answer['seconds'], $out);
        self::assertSame(GuestImportRules::ROWS_MOST, $answer['created'], $out);
        $connection = self::em()->getConnection();
        self::assertSame(2 * GuestImportRules::ROWS_MOST, Type\int()->coerce($connection->fetchOne('SELECT COUNT(*) FROM guests WHERE event_id = ? AND removed_at IS NULL', [$made['eventId']])), 'every guest and companion created');
        $hosts = Type\vec(Type\string())->coerce($connection->fetchFirstColumn('SELECT full_name FROM guests WHERE event_id = ? AND removed_at IS NULL AND host_id IS NULL', [$made['eventId']]));
        self::assertCount(GuestImportRules::ROWS_MOST, $hosts);
        self::assertSame([], Dict\filter(Dict\count_values($hosts), static fn (int $times): bool => $times > 1), 'nobody created twice');
    }

    /** What the import process printed, or how it died: the request's peak with its live update, under the limit it ran at. */
    private function import(string $eventId, #[SensitiveParameter] string $token): string
    {
        $params = self::em()->getConnection()->getParams();
        $database = Str\format(
            'postgresql://%s:%s@%s:%d/%s?serverVersion=17&charset=utf8',
            \rawurlencode(Type\string()->coerce($params['user'] ?? '')),
            \rawurlencode(Type\string()->coerce($params['password'] ?? '')),
            Type\string()->coerce($params['host'] ?? ''),
            Type\int()->coerce($params['port'] ?? 5432),
            Type\string()->coerce($params['dbname'] ?? ''),
        );
        $errors = Filesystem\create_temporary_file(prefix: 'guest-import-errors-');
        $handle = \proc_open(
            ['php', '-d', 'opcache.enable_cli=1', self::IMPORT, $eventId, $token, self::LIMIT],
            [1 => ['pipe', 'w'], 2 => ['file', $errors, 'w']],
            $pipes,
            null,
            [...\getenv(), 'DATABASE_URL' => $database, 'APP_ENV' => 'prod', 'APP_DEBUG' => '0'],
        );
        self::assertIsResource($handle);
        $stdout = $pipes[1] ?? self::fail('no pipe to read the import from');
        $out = Str\trim((string) \stream_get_contents($stdout));
        \fclose($stdout);
        \proc_close($handle);
        $written = File\read($errors);
        $died = Str\Byte\slice($written, Math\maxva(0, Str\Byte\length($written) - 2000));
        Filesystem\delete_file($errors);

        return '' === $out ? 'the import printed nothing: ' . $died : $out;
    }
}
