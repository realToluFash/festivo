<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Mail;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Domain\Messaging\Interfaces\MailTenantProvidingInterface;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;
use Psl\Type;
use Psr\Log\LoggerInterface;

/** Gives every organisation without one a mail tenant, those older than the move to SES and those made since (sc-218916). */
final readonly class MailTenantProvisioner
{
    /** The provider takes about one such call a second, and each tenant is three. */
    public const int AT_ONCE = 15;

    public function __construct(
        private Connection $connection,
        private MailTenantProvidingInterface $mailTenantProviding,
        private LoggerInterface $logger,
    ) {
    }

    /** @return array{made: int, failed: int} */
    public function run(): array
    {
        if (!$this->mailTenantProviding->hasTenants()) {
            return ['made' => 0, 'failed' => 0];
        }

        // Newest first, so an organisation the provider keeps refusing never holds back one that has just signed up.
        $waiting = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT id FROM organisations WHERE mail_tenant IS NULL AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT :most',
            ['most' => self::AT_ONCE],
            ['most' => ParameterType::INTEGER],
        ));
        $made = 0;
        $failed = 0;

        foreach ($waiting as $organisation) {
            $tenant = 'org-' . $organisation;

            try {
                $this->mailTenantProviding->provide($tenant);
            } catch (MailProviderUnavailable $refused) {
                ++$failed;
                $this->logger->error('An organisation has no mail tenant, so its guests get no email: {reason}', ['organisation' => $organisation, 'reason' => $refused->getMessage()]);

                continue;
            }

            $this->connection->executeStatement('UPDATE organisations SET mail_tenant = :tenant WHERE id = :id AND mail_tenant IS NULL', ['tenant' => $tenant, 'id' => $organisation]);
            ++$made;
        }

        return ['made' => $made, 'failed' => $failed];
    }
}
