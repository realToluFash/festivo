<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use App\Domain\Messaging\Model\MailEvent;
use App\Domain\Messaging\Webhook\MailWebhook;
use App\Enum\MailEventKind;
use Doctrine\DBAL\Connection;
use Psl\Type;

/**
 * What SES says of one delivery, tagged as the SES transport tags it.
 *
 * @phpstan-require-extends \Symfony\Bundle\FrameworkBundle\Test\KernelTestCase
 */
trait ReportsMail
{
    private static function reportMail(MailEventKind $kind, string $delivery, string $address, ?string $code = null): void
    {
        $organisation = Type\instance_of(Connection::class)->coerce(self::getContainer()->get(Connection::class))->fetchOne(
            'SELECT e.organisation_id FROM notification_deliveries d JOIN events e ON e.id = d.event_id WHERE d.id = :id',
            ['id' => $delivery],
        );

        $event = new MailEvent($kind, $delivery, false === $organisation ? null : Type\string()->coerce($organisation), $address, $code);
        Type\instance_of(MailWebhook::class)->coerce(self::getContainer()->get(MailWebhook::class))->receive($event);
    }
}
