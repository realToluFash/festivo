<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Mail;

use App\Domain\Messaging\Exception\MailTenantMissing;
use App\Domain\Messaging\Model\MailTenant;
use Doctrine\DBAL\Connection;
use Psl\Regex;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

final readonly class OrganisationMailTenants
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    /**
     * The tenant of the organisation whose event the delivery is for.
     *
     * @throws MailTenantMissing
     */
    public function ofDelivery(string $deliveryId): MailTenant
    {
        $row = !Uuid::isValid($deliveryId) ? false : $this->connection->fetchAssociative(
            <<<'SQL'
                SELECT o.id, o.mail_tenant
                FROM notification_deliveries d
                JOIN events e ON e.id = d.event_id
                JOIN organisations o ON o.id = e.organisation_id
                WHERE d.id = :id
                SQL,
            ['id' => $deliveryId],
        );

        if (false === $row) {
            throw new MailTenantMissing('A guest email belongs to no organisation.');
        }

        $tenant = Type\nullable(Type\string())->coerce($row['mail_tenant']);

        if (null === $tenant || !Regex\matches($tenant, '/^[A-Za-z0-9_-]{1,64}$/D')) {
            throw new MailTenantMissing(null === $tenant ? 'The organisation has no mail tenant yet.' : 'The organisation\'s mail tenant is not a tenant name.');
        }

        return new MailTenant(Type\string()->coerce($row['id']), $tenant);
    }
}
