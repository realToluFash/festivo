<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use Psl\File;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Console\Tester\CommandTester;

/** @phpstan-require-extends KernelTestCase */
trait LoadsRateCards
{
    private const string STAND_IN = __DIR__ . '/../../config/billing/whatsapp-rates/stand-in.json';

    private static function putStandIn(): void
    {
        self::assertSame(0, self::ran('app:dev:whatsapp-rates')[0]);
    }

    /**
     * @param array<string, mixed> $input
     *
     * @return array{int, string} the exit code, and what it printed with the console's wrapping undone
     */
    private static function ran(string $command, array $input = []): array
    {
        $tester = new CommandTester(new Application(self::$kernel ?? self::fail('no kernel'))->find($command));
        $exit = $tester->execute($input);

        return [$exit, Str\trim(Regex\replace(Regex\replace($tester->getDisplay(), '/ *\n {2,}/', ' '), '/ +/', ' '))];
    }

    /** The stand-in's markets, every price times `$times`, written to a file of their own. */
    private static function cardAt(int $times): string
    {
        $card = Json\typed(File\read(self::STAND_IN), Type\shape(['markets' => Type\vec(Type\shape([
            'name' => Type\string(),
            'utility' => Type\num(),
            'marketing' => Type\num(),
            'countries' => Type\optional(Type\vec(Type\string())),
        ]))]));

        foreach ($card['markets'] as &$market) {
            $market['utility'] *= $times;
            $market['marketing'] *= $times;
        }

        return self::cardFile($card);
    }

    private static function cardFile(mixed $card): string
    {
        return self::rawCardFile(Json\encode($card));
    }

    /** @return non-empty-string */
    private static function rawCardFile(string $written): string
    {
        $file = Type\non_empty_string()->coerce(\tempnam(\sys_get_temp_dir(), 'rate-card-'));
        File\write($file, $written, File\WriteMode::Truncate);

        return $file;
    }

    /** @return array{int, string} */
    private static function load(string $file, string $date): array
    {
        return self::ran('app:whatsapp-rates:load', ['file' => $file, 'effective-date' => $date, '--agent' => 'Ada at Soirely', '--note' => 'For this test']);
    }
}
