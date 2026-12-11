<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Integrations\Twilio\TwilioTextMessageSender;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/** sc-556: each account sends with its restricted API key, never with its auth token. */
final class TwilioTextMessageSenderTest extends TestCase
{
    #[Test]
    public function itSendsUnderTheAccountWithTheApiKeyAsTheBasicAuthUser(): void
    {
        $response = new MockResponse('{"sid":"SM1"}', ['http_code' => 201]);
        $sender = new TwilioTextMessageSender(
            new MockHttpClient($response),
            'https://api.twilio.com/',
            'ACcodes000000000000000000000000000',
            'SKcodes000000000000000000000000000',
            'key-secret',
            '+447700900998',
        );

        self::assertSame('SM1', $sender->send('+447700900123', 'Your code is 123456'));
        self::assertSame('https://api.twilio.com/2010-04-01/Accounts/ACcodes000000000000000000000000000/Messages.json', $response->getRequestUrl());
        self::assertContains('Authorization: Basic ' . \base64_encode('SKcodes000000000000000000000000000:key-secret'), $response->getRequestOptions()['headers']);
    }
}
