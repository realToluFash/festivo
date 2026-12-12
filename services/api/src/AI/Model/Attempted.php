<?php

declare(strict_types=1);

namespace App\AI\Model;

use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Exception\AssistantSwitchedOff;
use App\AI\Exception\AssistantUnavailable;

final readonly class Attempted
{
    public function __construct(
        public Setting $setting,
        public bool $fellBack,
        private Answer|AssistantSwitchedOff|AssistantUnavailable|AssistantRefused|AssistantFailed $result,
    ) {
    }

    public function failure(): AssistantSwitchedOff|AssistantUnavailable|AssistantRefused|AssistantFailed|null
    {
        return $this->result instanceof Answer ? null : $this->result;
    }

    /** @throws AssistantSwitchedOff|AssistantUnavailable|AssistantRefused|AssistantFailed */
    public function answer(): Answer
    {
        return $this->result instanceof Answer ? $this->result : throw $this->result;
    }
}
