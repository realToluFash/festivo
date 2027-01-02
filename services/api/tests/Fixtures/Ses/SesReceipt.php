<?php

declare(strict_types=1);

namespace App\Tests\Fixtures\Ses;

use Psl\Encoding\Base64;

/** SES's notice of a mail it received, as its developer guide lays it out ("Contents of notifications for Amazon SES email receiving"). */
final readonly class SesReceipt
{
    /** @return array<string, mixed> with the mail inside, as the SNS action sends it */
    public static function of(string $raw, string $to, string $messageId, string $spam = 'PASS', string $virus = 'PASS'): array
    {
        return self::notice($to, $messageId, $spam, $virus, ['type' => 'SNS', 'topicArn' => SnsPost::INBOUND, 'encoding' => 'BASE64']) + ['content' => Base64\encode($raw)];
    }

    /** @return array<string, mixed> with the mail left in the bucket, as the S3 action sends it */
    public static function stored(string $key, string $to, string $messageId, string $spam = 'PASS'): array
    {
        return self::notice($to, $messageId, $spam, 'PASS', ['type' => 'S3', 'topicArn' => SnsPost::INBOUND, 'bucketName' => 'mail-inbound', 'objectKeyPrefix' => '', 'objectKey' => $key]);
    }

    /**
     * @param array<string, string> $action
     *
     * @return array<string, mixed>
     */
    private static function notice(string $to, string $messageId, string $spam, string $virus, array $action): array
    {
        return [
            'notificationType' => 'Received',
            'mail' => ['timestamp' => '2026-12-29T12:00:00.000Z', 'source' => 'guest@example.test', 'messageId' => $messageId, 'destination' => [$to], 'headersTruncated' => false],
            'receipt' => [
                'timestamp' => '2026-12-29T12:00:00.000Z',
                'processingTimeMillis' => 574,
                'recipients' => [$to],
                'spamVerdict' => ['status' => $spam],
                'virusVerdict' => ['status' => $virus],
                'spfVerdict' => ['status' => 'PASS'],
                'dkimVerdict' => ['status' => 'PASS'],
                'dmarcVerdict' => ['status' => 'PASS'],
                'action' => $action,
            ],
        ];
    }
}
