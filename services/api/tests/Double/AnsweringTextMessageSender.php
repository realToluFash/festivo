<?php

declare(strict_types=1);

namespace App\Tests\Double;

use App\Domain\User\Interfaces\TextMessageSenderInterface;
use App\Integrations\Twilio\TwilioTextMessageSender;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/** The suite's sender: records each text, until a test queues the answers Twilio is to give. */
final class AnsweringTextMessageSender implements TextMessageSenderInterface
{
    private ?TwilioTextMessageSender $twilio = null;

    public function __construct(
        private readonly TextMessageSenderInterface $recorder,
    ) {
    }

    public function answerWith(MockResponse ...$answers): void
    {
        $this->twilio = new TwilioTextMessageSender(new MockHttpClient($answers), 'https://api.twilio.test', 'AC0', 'token', '+447700900999');
    }

    public function send(string $to, string $body, ?string $statusCallback = null, ?string $from = null): ?string
    {
        return ($this->twilio ?? $this->recorder)->send($to, $body, $statusCallback, $from);
    }
}
