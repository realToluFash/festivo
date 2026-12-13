<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\AI\ContextAssistant;
use App\AI\Exception\AssistantUnavailable;
use App\AI\Model\Ask;
use App\AI\Model\Setting;
use App\AI\Model\Turn;
use App\Enum\AssistantContext;
use App\Tests\Double\Assistant\CollectingWriter;
use App\Tests\Double\Assistant\RecordingAssistant;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

final class ContextAssistantTest extends TestCase
{
    #[Test]
    public function aBusyPrimaryWithNothingWrittenIsFollowedByTheFallback(): void
    {
        $assistant = new RecordingAssistant(failure: new AssistantUnavailable('busy'));

        $attempted = new ContextAssistant($assistant)->answer($this->ask(), new CollectingWriter());

        self::assertEquals([Setting::primary(AssistantContext::Organiser), Setting::fallback(AssistantContext::Organiser)], $assistant->settings);
        self::assertTrue($attempted->fellBack);
    }

    #[Test]
    public function aBusyPrimaryThatHasWrittenPartOfItsAnswerIsNotFollowedByTheFallback(): void
    {
        $assistant = new RecordingAssistant(failure: new AssistantUnavailable('busy'));
        $writer = new CollectingWriter();
        $writer->write('Forty guests ');

        $attempted = new ContextAssistant($assistant)->answer($this->ask(), $writer);

        self::assertEquals([Setting::primary(AssistantContext::Organiser)], $assistant->settings);
        self::assertFalse($attempted->fellBack);
        self::assertInstanceOf(AssistantUnavailable::class, $attempted->failure());
    }

    private function ask(): Ask
    {
        return new Ask(AssistantContext::Organiser, [Turn::user('How many said yes?')], []);
    }
}
