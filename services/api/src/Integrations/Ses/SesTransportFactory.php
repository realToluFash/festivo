<?php

declare(strict_types=1);

namespace App\Integrations\Ses;

use App\Domain\Messaging\Mail\OrganisationMailTenants;
use AsyncAws\Ses\SesClient;
use Psr\Log\LoggerInterface;
use SensitiveParameter;
use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;
use Symfony\Component\Mailer\Transport\AbstractTransportFactory;
use Symfony\Component\Mailer\Transport\Dsn;
use Symfony\Component\Mailer\Transport\TransportInterface;
use Symfony\Contracts\EventDispatcher\EventDispatcherInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

#[AutoconfigureTag('mailer.transport_factory')]
final class SesTransportFactory extends AbstractTransportFactory
{
    public function __construct(
        private readonly OrganisationMailTenants $organisationMailTenants,
        ?EventDispatcherInterface $dispatcher = null,
        ?HttpClientInterface $client = null,
        ?LoggerInterface $logger = null,
    ) {
        parent::__construct($dispatcher, $client, $logger);
    }

    public function create(#[SensitiveParameter] Dsn $dsn): TransportInterface
    {
        return new SesTransport(
            new SesClient(SesAccount::configurationOf($dsn), null, $this->client, $this->logger),
            $this->organisationMailTenants,
            $this->dispatcher,
            $this->logger,
        );
    }

    protected function getSupportedSchemes(): array
    {
        return SesAccount::SCHEMES;
    }
}
