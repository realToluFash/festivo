<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Tests\ApiTestCase;
use PHPUnit\Framework\Attributes\Test;
use Psl\Filesystem;
use Psl\Str;
use Psl\Type;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

/** Each refusal sends nothing, writes no report, says why in one line and exits non-zero (sc-3986). */
final class AssistantEvalCommandTest extends ApiTestCase
{
    private string|false $ci = false;

    protected function setUp(): void
    {
        parent::setUp();
        $this->ci = \getenv('CI');
        \putenv('CI');
    }

    protected function tearDown(): void
    {
        \putenv(false === $this->ci ? 'CI' : 'CI=' . $this->ci);
        parent::tearDown();
    }

    #[Test]
    public function noContextIsRefusedNamingTheContextsThatExist(): void
    {
        self::assertRefused('No context named "". The contexts are: organiser, overview, seating, messages, schedule, budget, enquiry_event, floor_plan.', ['context' => '']);
    }

    #[Test]
    public function anUnknownContextIsRefusedNamingTheContextsThatExist(): void
    {
        self::assertRefused('No context named "planner". The contexts are: organiser, overview, seating, messages, schedule, budget, enquiry_event, floor_plan.', ['context' => 'planner'], 'sk-a-key');
    }

    #[Test]
    public function anEmptyKeyIsRefused(): void
    {
        self::assertRefused('No assistant test key was given on standard input.', ['context' => 'organiser'], "  \n");
    }

    #[Test]
    public function aQuestionToSendTwiceThatTheSetLacksIsRefused(): void
    {
        self::assertRefused('No question named "nope" in the organiser set.', ['context' => 'organiser', '--twice' => 'nope'], 'sk-a-key');
    }

    #[Test]
    public function aProjectionWithNoCeilingIsRefused(): void
    {
        self::assertRefused('A projection needs a ceiling to project against: give --ceiling with --project.', ['context' => 'organiser', '--project' => '3'], 'sk-a-key');
    }

    #[Test]
    public function anUnknownEffortIsRefusedNamingTheEfforts(): void
    {
        self::assertRefused('No effort named "huge". The efforts are: low, medium, high, xhigh, max.', ['context' => 'organiser', '--effort' => 'huge'], 'sk-a-key');
    }

    #[Test]
    public function aRunInCiIsRefused(): void
    {
        \putenv('CI=true');

        self::assertRefused('Evaluation runs never run in CI.', ['context' => 'organiser'], 'sk-a-key');
    }

    /** @param array<string, string> $arguments */
    private static function assertRefused(string $line, array $arguments, string $key = ''): void
    {
        $reports = Type\string()->assert(self::getContainer()->getParameter('kernel.project_dir')) . '/evaluations/reports';
        $before = Filesystem\is_directory($reports) ? Filesystem\read_directory($reports) : [];
        $application = new Application(self::$kernel ?? self::bootKernel());
        $tester = new CommandTester($application->find('app:assistant-eval'));
        $tester->setInputs([$key]);

        self::assertSame(Command::FAILURE, $tester->execute($arguments, ['capture_stderr_separately' => true]));
        self::assertSame($line, Str\trim($tester->getErrorOutput()));
        self::assertSame('', $tester->getDisplay());
        self::assertSame($before, Filesystem\is_directory($reports) ? Filesystem\read_directory($reports) : []);
    }
}
