<?php

declare(strict_types=1);

namespace App\AI\Interfaces;

use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Exception\AssistantSwitchedOff;
use App\AI\Exception\AssistantUnavailable;
use App\AI\Exception\TurnStopped;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\Setting;

interface AssistantInterface
{
    public function isEnabled(): bool;

    public function provider(): string;

    /**
     * One attempt on the setting given, with no retry of its own (sc-3987); with a writer, its text goes there as it is written (sc-3988).
     *
     * @throws AssistantSwitchedOff the provider will refuse until somebody acts; the host sees the assistant as off
     * @throws AssistantUnavailable the provider is busy, unreachable or out of time; another model may answer
     * @throws AssistantRefused     the model declined; trying again will not help
     * @throws AssistantFailed      anything else, which is ours to fix
     * @throws TurnStopped          the asker stopped the stream; the provider call is cancelled
     */
    public function chat(Ask $ask, Setting $setting, ?FragmentWriterInterface $writer = null): Answer;
}
