<?php

declare(strict_types=1);

namespace App\Tests\Fixtures\Ses;

/** SES's event records, as its developer guide lays them out ("Examples of event data that Amazon SES publishes to Amazon SNS"). */
final readonly class SesEvent
{
    /** @return array<string, mixed> */
    public static function delivery(string $delivery, string $address, ?string $organisation = null): array
    {
        return self::event('Delivery', $delivery, $address, $organisation) + ['delivery' => ['timestamp' => '2026-12-29T12:00:01.000Z', 'processingTimeMillis' => 546, 'recipients' => [$address], 'smtpResponse' => '250 ok']];
    }

    /** @return array<string, mixed> */
    public static function bounce(string $delivery, string $address, ?string $organisation = null, string $type = 'Permanent', string $subType = 'General', ?string $at = null): array
    {
        return self::event('Bounce', $delivery, $address, $organisation) + ['bounce' => [
            'bounceType' => $type,
            'bounceSubType' => $subType,
            'bouncedRecipients' => [['emailAddress' => $at ?? $address, 'action' => 'failed', 'status' => '5.1.1', 'diagnosticCode' => 'smtp; 550 5.1.1 user unknown']],
            'timestamp' => '2026-12-29T12:00:01.000Z',
            'feedbackId' => '01000157c44f053b-61b59c11-9236-11e6-8f96-7be8aexample-000000',
        ]];
    }

    /** @return array<string, mixed> */
    public static function complaint(string $delivery, string $address, ?string $organisation = null, ?string $subType = null, string $feedback = 'abuse'): array
    {
        return self::event('Complaint', $delivery, $address, $organisation) + ['complaint' => [
            'complainedRecipients' => [['emailAddress' => $address]],
            'timestamp' => '2026-12-29T12:00:01.000Z',
            'feedbackId' => '01000157c44f053b-61b59c11-9236-11e6-8f96-7be8aexample-000000',
            'complaintSubType' => $subType,
            'complaintFeedbackType' => $feedback,
        ]];
    }

    /** @return array<string, mixed> */
    private static function event(string $type, string $delivery, string $address, ?string $organisation): array
    {
        return ['eventType' => $type, 'mail' => [
            'timestamp' => '2026-12-29T12:00:00.000Z',
            'source' => 'no-reply@mail.soirely.com',
            'messageId' => 'EXAMPLE7c191be45-e9aedb9a-02f9-4d12-a87d-dd0099a07f8a-000000',
            'destination' => [$address],
            'headersTruncated' => false,
            'tags' => ['ses:configuration-set' => ['guests'], 'ses:from-domain' => ['mail.soirely.com'], 'delivery' => [$delivery]] + (null === $organisation ? [] : ['organisation' => [$organisation]]),
        ]];
    }
}
