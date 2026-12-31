<?php

declare(strict_types=1);

namespace App\Tests\Fixtures\Ses;

use App\Integrations\Ses\StandInSnsEndpoint;
use Psl\Encoding\Base64;
use Psl\File;
use Psl\Json;
use RuntimeException;

/** What Amazon SNS posts, signed with the stand-in key the suite's API trusts. */
final readonly class SnsPost
{
    public const string EVENTS = 'arn:aws:sns:eu-west-1:000000000000:mail-events';

    public const string INBOUND = 'arn:aws:sns:eu-west-1:000000000000:mail-inbound';

    private const string KEY = __DIR__ . '/../../../config/sns-stand-in/key.pem';

    /**
     * @param array<string, mixed>  $message
     * @param array<string, string> $changed fields replaced once it is signed
     */
    public static function notification(array $message, string $topic, array $changed = []): string
    {
        return self::signed(['Message' => Json\encode($message), 'MessageId' => '22b80b92-fdea-4c2c-8f9d-bdfb0c7bf324', 'Timestamp' => '2026-12-29T12:00:00.000Z', 'TopicArn' => $topic, 'Type' => 'Notification'], $changed);
    }

    /** @mago-expect lint:no-literal-password */
    public static function subscription(string $url, string $topic = self::EVENTS): string
    {
        return self::signed(['Message' => 'You have chosen to subscribe.', 'MessageId' => '165545c9-2a5c-472c-8df2-7ff2be2b3b1b', 'SubscribeURL' => $url, 'Timestamp' => '2026-12-29T12:00:00.000Z', 'Token' => '2336412f37', 'TopicArn' => $topic, 'Type' => 'SubscriptionConfirmation'], []);
    }

    /**
     * @param array<string, string> $fields  in the order they are signed
     * @param array<string, string> $changed
     */
    private static function signed(array $fields, array $changed): string
    {
        $text = '';

        foreach ($fields as $name => $value) {
            $text .= $name . "\n" . $value . "\n";
        }

        $signature = '';

        if (!\openssl_sign($text, $signature, File\read(self::KEY), \OPENSSL_ALGO_SHA256)) {
            throw new RuntimeException('The stand-in key did not sign.');
        }

        return Json\encode($changed + $fields + ['SignatureVersion' => '2', 'Signature' => Base64\encode($signature), 'SigningCertURL' => StandInSnsEndpoint::CERTIFICATE_URL]);
    }
}
