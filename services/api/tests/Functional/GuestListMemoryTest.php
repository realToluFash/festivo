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
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;

/** Guests at an event of 10,000 people read, and a guest with a companion added to make it 10,000 again, by the production kernel in its own process at three quarters of production's 128 MB (sc-131206). */
final class GuestListMemoryTest extends FunctionalTestCase
{
    private const string SETUP = __DIR__ . '/../Fixtures/Memory/guest-import-setup.php';

    private const string IMPORT = __DIR__ . '/../Fixtures/Memory/guest-import.php';

    private const string REQUEST = __DIR__ . '/../Fixtures/Memory/guest-list.php';

    private const string LIMIT = '96M';

    /** @var list<array{address: string, userId: string, organisationId: string, eventId: string}> */
    private static array $made = [];

    private string $logged = '';

    protected function tearDown(): void
    {
        $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());

        foreach (self::$made as $made) {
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
    public function guestsAtTenThousandPeopleAreReadAndAddedToInProductionModeAt96Megabytes(): void
    {
        $made = Type\shape(['token' => Type\string(), 'address' => Type\string(), 'userId' => Type\string(), 'organisationId' => Type\string(), 'eventId' => Type\string()])
            ->coerce(Json\decode((string) \shell_exec(\escapeshellcmd('php ' . self::SETUP) . ' 2>/dev/null')));
        self::$made[] = ['address' => $made['address'], 'userId' => $made['userId'], 'organisationId' => $made['organisationId'], 'eventId' => $made['eventId']];
        $imported = $this->inProcess(self::IMPORT, [$made['eventId'], $made['token'], '256M']);
        self::assertJson($imported, $imported);
        self::assertSame(201, Type\shape(['status' => Type\int()], true)->coerce(Json\decode($imported))['status'], $imported . "\n" . $this->logged);

        $listed = $this->answer('list', $made);
        self::assertSame(200, $listed['status'], 'the list at 96M, peak ' . $listed['peak'] . "\n" . $this->logged);
        $guests = Type\shape(['guests' => Type\vec(Type\shape(['id' => Type\string(), 'email' => Type\nullable(Type\string()), 'companions' => Type\vec(Type\shape(['id' => Type\string()], true))], true))], true)->coerce($listed['body'])['guests'];
        $ids = [...Vec\map($guests, static fn (array $guest): string => $guest['id']), ...Vec\flat_map($guests, static fn (array $guest): array => Vec\map($guest['companions'], static fn (array $companion): string => $companion['id']))];
        self::assertCount(2 * GuestImportRules::ROWS_MOST, $ids, 'every guest and companion');
        self::assertSame([], Dict\filter(Dict\count_values($ids), static fn (int $times): bool => $times > 1), 'nobody listed twice');
        self::assertTrue(Iter\all($guests, static fn (array $guest): bool => null !== $guest['email']), 'with their contacts');

        $connection = self::em()->getConnection();
        $elsewhere = DriverManager::getConnection($connection->getParams());
        $elsewhere->executeStatement("DELETE FROM guests WHERE event_id = ? AND host_id IS NULL AND full_name = 'Guest Number 1'", [$made['eventId']]);
        $elsewhere->close();
        $added = $this->answer('add', $made);
        self::assertSame(201, $added['status'], 'the guest added at 96M, peak ' . $added['peak'] . "\n" . $this->logged);
        $guest = Type\shape(['guest' => Type\shape(['fullName' => Type\string(), 'email' => Type\nullable(Type\string()), 'companions' => Type\vec(Type\shape(['fullName' => Type\string()], true))], true)], true)->coerce($added['body'])['guest'];
        self::assertSame('One More Guest', $guest['fullName']);
        self::assertSame('one.more@example.com', $guest['email']);
        self::assertSame(['Their Companion'], Vec\map($guest['companions'], static fn (array $companion): string => $companion['fullName']));
        self::assertSame(2 * GuestImportRules::ROWS_MOST, Type\int()->coerce($connection->fetchOne('SELECT COUNT(*) FROM guests WHERE event_id = ? AND removed_at IS NULL', [$made['eventId']])));
    }

    /**
     * @param array{token: string, eventId: string, ...} $made
     *
     * @return array{status: int, body: mixed, peak: int}
     */
    private function answer(string $what, #[SensitiveParameter] array $made): array
    {
        $out = $this->inProcess(self::REQUEST, [$what, $made['eventId'], $made['token'], self::LIMIT]);
        self::assertJson($out, $out);

        return Type\shape(['status' => Type\int(), 'body' => Type\mixed(), 'peak' => Type\int()])->coerce(Json\decode($out));
    }

    /**
     * What the process printed, or how it died; the end of what it logged is kept for a failure's message.
     *
     * @param list<string> $arguments
     */
    private function inProcess(string $script, #[SensitiveParameter] array $arguments): string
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
        $errors = Filesystem\create_temporary_file(prefix: 'guest-list-errors-');
        $handle = \proc_open(
            ['php', '-d', 'opcache.enable_cli=1', $script, ...$arguments],
            [1 => ['pipe', 'w'], 2 => ['file', $errors, 'w']],
            $pipes,
            null,
            [...\getenv(), 'DATABASE_URL' => $database, 'APP_ENV' => 'prod', 'APP_DEBUG' => '0'],
        );
        self::assertIsResource($handle);
        $stdout = $pipes[1] ?? self::fail('no pipe to read the process from');
        $out = Str\trim((string) \stream_get_contents($stdout));
        \fclose($stdout);
        \proc_close($handle);
        $written = File\read($errors);
        $died = Str\Byte\slice($written, Math\maxva(0, Str\Byte\length($written) - 4000));
        $this->logged = $died;
        Filesystem\delete_file($errors);

        return '' === $out ? 'the process printed nothing: ' . $died : $out;
    }
}
