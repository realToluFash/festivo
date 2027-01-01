<?php

declare(strict_types=1);

namespace App\Tests\Unit\Messaging;

use App\Domain\Messaging\Interfaces\SnsEndpointInterface;
use App\Domain\Messaging\Webhook\SnsGate;
use App\Integrations\Ses\StandInSnsEndpoint;
use App\Tests\Fixtures\Ses\SnsPost;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

final class SnsGateTest extends TestCase
{
    /** @return iterable<string, array{string, ?string}> */
    public static function subscriptions(): iterable
    {
        $own = 'https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription&Token=2336412f37';

        yield 'to SNS' => [$own, $own];
        yield 'to somewhere else' => ['https://sns.eu-west-1.amazonaws.com.evil.test/?Action=ConfirmSubscription', null];
        yield 'to another region' => ['https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription', null];
    }

    #[Test]
    #[DataProvider('subscriptions')]
    public function aSubscriptionIsConfirmedOnlyAtSnsInTheTopicsRegion(string $url, ?string $confirmed): void
    {
        $message = $this->gate()->admit(SnsPost::subscription($url), SnsPost::EVENTS);

        self::assertNotNull($message);
        self::assertSame(['', $confirmed], [$message->body, $message->subscribeUrl]);
    }

    #[Test]
    public function aSubscriptionToAnotherTopicIsRefused(): void
    {
        self::assertNull($this->gate()->admit(SnsPost::subscription('https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription', SnsPost::INBOUND), SnsPost::EVENTS));
    }

    private function gate(): SnsGate
    {
        return new SnsGate(new StandInSnsEndpoint($this->createStub(SnsEndpointInterface::class), __DIR__ . '/../../../config/sns-stand-in/certificate.pem'));
    }
}
