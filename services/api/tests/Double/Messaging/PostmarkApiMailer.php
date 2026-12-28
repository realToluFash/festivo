<?php

declare(strict_types=1);

namespace App\Tests\Double\Messaging;

use Psr\EventDispatcher\EventDispatcherInterface;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mailer\Transport;
use Symfony\Component\Mailer\Transport\TransportInterface;
use Symfony\Component\Mime\RawMessage;

/** Production's transport, on the application's own event dispatcher, with Postmark's HTTP answers given in turn. */
final readonly class PostmarkApiMailer implements MailerInterface
{
    private TransportInterface $transport;

    /** @param list<MockResponse> $answers */
    public function __construct(EventDispatcherInterface $eventDispatcher, array $answers)
    {
        $this->transport = Transport::fromDsn('postmark+api://token@default', $eventDispatcher, new MockHttpClient($answers));
    }

    public function send(RawMessage $message, ?Envelope $envelope = null): void
    {
        $this->transport->send($message, $envelope);
    }

    /** The words are not Postmark's own: its code alone has to be enough. */
    public static function inactive(): MockResponse
    {
        return new MockResponse('{"ErrorCode":406,"Message":"Refused: gone@inactive.test."}', ['http_code' => 422]);
    }

    public static function accepted(): MockResponse
    {
        return new MockResponse('{"ErrorCode":0,"Message":"OK","MessageID":"b7bc2f4a-e38e-4336-af7d-e6c392c2f817"}');
    }

    public static function timedOut(): MockResponse
    {
        return new MockResponse('', ['error' => 'Idle timeout reached for gone@inactive.test']);
    }
}
