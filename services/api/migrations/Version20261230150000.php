<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;
use RuntimeException;

final class Version20261230150000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps no provider text as why an account email failed: its code where the text gives one, a listed reason, or that delivery failed (sc-220698).';
    }

    public function up(Schema $schema): void
    {
        // The three wordings are Symfony's SMTP transport, its Postmark transport and SesTransport, each after the exception's class.
        $this->addSql(<<<'SQL'
            WITH provider_text AS (
                SELECT id,
                       COALESCE(
                           substring(last_error FROM '^[A-Za-z_\\]+: Expected response code "[^"]*" but got code "([0-9]{3})"'),
                           substring(last_error FROM '^[A-Za-z_\\]+: Unable to send an email: .*\(code ([0-9]{2,4})\)\.$'),
                           CASE WHEN last_error ~ '^[A-Za-z_\\]+: SES refused the email: TooManyRequestsException\.$' THEN '429' END
                       ) AS code
                FROM   notification_deliveries
                WHERE  recipient_kind = 'person'
                  AND  channel = 'email'
                  AND  last_error NOT IN (
                           'delivery failed',
                           'address suppressed',
                           'messages stopped',
                           'No email address.',
                           'code expired',
                           'no longer due',
                           'no longer in the audience',
                           'nothing sends email yet',
                           'the event no longer takes it',
                           'too late',
                           'unregistered type'
                       )
                  AND  last_error !~ '^provider [0-9]{2,4}$'
            )
            UPDATE notification_deliveries d
            SET    last_error = CASE
                       WHEN t.code IN (
                           '10', '100', '300', '400', '401', '402', '403', '404', '405', '406', '409', '410', '411', '412', '413',
                           '421', '429', '450', '451', '452', '454', '500', '501', '502', '503', '504', '530', '534', '535', '538',
                           '550', '551', '552', '553', '554', '555', '1235'
                       ) THEN 'provider ' || t.code
                       ELSE 'delivery failed'
                   END
            FROM   provider_text t
            WHERE  t.id = d.id
            SQL);
    }

    public function down(Schema $schema): void
    {
        throw new RuntimeException('The provider text it replaced is gone, and may not be kept again.');
    }
}
