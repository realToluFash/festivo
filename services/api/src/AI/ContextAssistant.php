<?php

declare(strict_types=1);

namespace App\AI;

use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Exception\AssistantSwitchedOff;
use App\AI\Exception\AssistantUnavailable;
use App\AI\Exception\TurnStopped;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Interfaces\FragmentWriterInterface;
use App\AI\Model\Ask;
use App\AI\Model\Attempted;
use App\AI\Model\Setting;

final readonly class ContextAssistant
{
    public function __construct(
        private AssistantInterface $assistant,
    ) {
    }

    /** A primary that had already written part of its answer is not followed by the fallback, which would write it again from the start (sc-3988). */
    public function answer(Ask $ask, ?FragmentWriterInterface $writer = null): Attempted
    {
        $primary = $this->attempt($ask, Setting::primary($ask->context), false, $writer);

        if (!$primary->failure() instanceof AssistantUnavailable || true === $writer?->hasWritten()) {
            return $primary;
        }

        $busy = $primary->failure();
        $fallback = $this->attempt($ask, Setting::fallback($ask->context), true, $writer);
        $second = $fallback->failure();

        if ($busy instanceof AssistantUnavailable && $second instanceof AssistantUnavailable && null === $second->retryAfter && null !== $busy->retryAfter) {
            return new Attempted($fallback->setting, true, new AssistantUnavailable($second->getMessage(), 0, $second, $busy->retryAfter));
        }

        return $fallback;
    }

    private function attempt(Ask $ask, Setting $setting, bool $fellBack, ?FragmentWriterInterface $writer): Attempted
    {
        try {
            return new Attempted($setting, $fellBack, $this->assistant->chat($ask, $setting, $writer));
        } catch (AssistantSwitchedOff|AssistantUnavailable|AssistantRefused|AssistantFailed|TurnStopped $e) {
            return new Attempted($setting, $fellBack, $e);
        }
    }
}
