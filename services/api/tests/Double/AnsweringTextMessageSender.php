<?php

declare(strict_types=1);

namespace App\Tests\Double;

use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Enum\TextPayer;
use App\Integrations\Twilio\TwilioTextMessageSender;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/** The suite's sender, behind both accounts: records each text, until a test queues the answers Twilio is to give. */
final class AnsweringTextMessageSender
{
    private ?TwilioTextMessageSender $twilio = null;

    private int $asked = 0;

    public function __construct(
        private readonly RecordingTextMessageSender $recorder,
    ) {
    }

    public function answerWith(MockResponse ...$answers): void
    {
        $this->twilio = new TwilioTextMessageSender(new MockHttpClient($answers), 'https://api.twilio.test', 'AC0', 'SK0', 'secret', '+447700900999');
    }

    /**
     * @param non-empty-string      $to
     * @param non-empty-string|null $statusCallback
     * @param non-empty-string|null $from
     */
    public function send(TextPayer $payer, string $to, string $body, ?string $statusCallback = null, ?string $from = null): ?string
    {
        if (null !== $this->twilio) {
            ++$this->asked;
        }

        return null === $this->twilio
            ? $this->recorder->send($payer, $to, $body, $statusCallback, $from)
            : $this->twilio->send($to, $body, $statusCallback, $from);
    }

    public function asked(): int
    {
        return $this->asked;
    }
}
