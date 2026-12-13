<?php

declare(strict_types=1);

namespace App\AI;

use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Exception\AssistantSwitchedOff;
use App\AI\Exception\AssistantUnavailable;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Model\Ask;
use App\AI\Model\Attempted;
use App\AI\Model\Setting;

final readonly class ContextAssistant
{
    public function __construct(
        private AssistantInterface $assistant,
    ) {
    }

    public function answer(Ask $ask): Attempted
    {
        $primary = $this->attempt($ask, Setting::primary($ask->context), false);

        if (!$primary->failure() instanceof AssistantUnavailable) {
            return $primary;
        }

        $busy = $primary->failure();
        $fallback = $this->attempt($ask, Setting::fallback($ask->context), true);
        $second = $fallback->failure();

        if ($busy instanceof AssistantUnavailable && $second instanceof AssistantUnavailable && null === $second->retryAfter && null !== $busy->retryAfter) {
            return new Attempted($fallback->setting, true, new AssistantUnavailable($second->getMessage(), 0, $second, $busy->retryAfter));
        }

        return $fallback;
    }

    private function attempt(Ask $ask, Setting $setting, bool $fellBack): Attempted
    {
        try {
            return new Attempted($setting, $fellBack, $this->assistant->chat($ask, $setting));
        } catch (AssistantSwitchedOff|AssistantUnavailable|AssistantRefused|AssistantFailed $e) {
            return new Attempted($setting, $fellBack, $e);
        }
    }
}
