<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use App\Domain\Messaging\Model\MailEvent;
use App\Domain\Messaging\Webhook\MailWebhook;
use App\Enum\MailEventKind;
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
        Type\instance_of(MailWebhook::class)->coerce(self::getContainer()->get(MailWebhook::class))->receive(new MailEvent($kind, $delivery, $address, $code));
    }
}
