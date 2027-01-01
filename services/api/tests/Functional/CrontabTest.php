<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Tests\FunctionalTestCase;
use LogicException;
use PHPUnit\Framework\Attributes\Test;
use Psl\File;
use Psl\Regex;
use Psl\Str;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Command\Command;

final class CrontabTest extends FunctionalTestCase
{
    #[Test]
    public function everyPruneRunsAtLeastOnceADay(): void
    {
        $application = new Application(self::$kernel ?? throw new LogicException('No kernel.'));
        $prunes = Vec\sort(Vec\filter(
            Vec\filter_nulls(Vec\map($application->all('app'), static fn (Command $command): ?string => $command->getName())),
            static fn (string $name): bool => Str\starts_with($name, 'app:prune-'),
        ));

        $scheduled = Vec\sort(Vec\filter_nulls(Vec\map(
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
            static fn (string $line): ?string => Regex\first_match(
                $line,
                '/^(?:\d{1,2} \d{1,2}|\*\/5 \*|\* \*) \* \* \* php \/app\/bin\/console (app:prune-[a-z-]+) --no-interaction$/',
            )[1] ?? null,
        )));

        self::assertNotEmpty($prunes);
        self::assertSame($prunes, $scheduled);
    }

    #[Test]
    public function anExpiredPhoneSignInIsDeletedWithinFiveMinutesWithItsAdultConfirmation(): void
    {
        self::assertContains(
            '*/5 * * * * php /app/bin/console app:prune-phone-sign-ins --no-interaction',
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
        );
    }

    #[Test]
    public function organisationsByCountryAreCountedOnlyOnMondaysAt8(): void
    {
        $application = new Application(self::$kernel ?? throw new LogicException('No kernel.'));
        $lines = Vec\filter(
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
            static fn (string $line): bool => Str\contains($line, 'app:organisations-by-country:count'),
        );

        self::assertTrue($application->has('app:organisations-by-country:count'));
        self::assertSame(['0 8 * * 1 php /app/bin/console app:organisations-by-country:count --no-interaction'], $lines);
    }

    #[Test]
    public function theMailRateCheckRunsEveryHour(): void
    {
        $application = new Application(self::$kernel ?? throw new LogicException('No kernel.'));

        self::assertTrue($application->has('app:mail:check-rates'));
        self::assertContains(
            '15 * * * * php /app/bin/console app:mail:check-rates --no-interaction',
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
        );
    }

    #[Test]
    public function theAssistantsSpendIsCheckedEveryHour(): void
    {
        $application = new Application(self::$kernel ?? throw new LogicException('No kernel.'));

        self::assertTrue($application->has('app:assistant-spend:check'));
        self::assertContains(
            '55 * * * * php /app/bin/console app:assistant-spend:check --no-interaction',
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
        );
    }

    #[Test]
    public function aSilentWhatsAppCodeIsTextedEveryMinuteWithoutAScreenOpen(): void
    {
        $application = new Application(self::$kernel ?? throw new LogicException('No kernel.'));

        self::assertTrue($application->has('app:phone-codes:fall-back'));
        self::assertContains(
            '* * * * * php /app/bin/console app:phone-codes:fall-back --no-interaction',
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
        );
    }

    #[Test]
    public function serviceTapKeysExpireEveryHour(): void
    {
        $application = new Application(self::$kernel ?? throw new LogicException('No kernel.'));

        self::assertTrue($application->has('app:service-taps:expire'));
        self::assertContains(
            '35 * * * * php /app/bin/console app:service-taps:expire --no-interaction',
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
        );
    }

    #[Test]
    public function guestImportKeysExpireEveryHour(): void
    {
        $application = new Application(self::$kernel ?? throw new LogicException('No kernel.'));

        self::assertTrue($application->has('app:guest-imports:expire'));
        self::assertContains(
            '40 * * * * php /app/bin/console app:guest-imports:expire --no-interaction',
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
        );
    }

    #[Test]
    public function seatingListKeysExpireEveryHour(): void
    {
        $application = new Application(self::$kernel ?? throw new LogicException('No kernel.'));

        self::assertTrue($application->has('app:seating-lists:expire'));
        self::assertContains(
            '50 * * * * php /app/bin/console app:seating-lists:expire --no-interaction',
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
        );
    }

    #[Test]
    public function unansweredRecoveriesExpireEveryFiveMinutes(): void
    {
        $application = new Application(self::$kernel ?? throw new LogicException('No kernel.'));

        self::assertTrue($application->has('app:two-factor-recovery:expire'));
        self::assertContains(
            '*/5 * * * * php /app/bin/console app:two-factor-recovery:expire --no-interaction',
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
        );
    }

    #[Test]
    public function anOverrideReachingItsDateIsRecordedEveryMinute(): void
    {
        $application = new Application(self::$kernel ?? throw new LogicException('No kernel.'));

        self::assertTrue($application->has('app:support-overrides:record-lapsed'));
        self::assertContains(
            '* * * * * php /app/bin/console app:support-overrides:record-lapsed --no-interaction',
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
        );
    }
}
