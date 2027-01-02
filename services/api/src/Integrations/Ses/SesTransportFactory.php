<?php

declare(strict_types=1);

namespace App\Integrations\Ses;

use AsyncAws\Ses\SesClient;
use SensitiveParameter;
use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;
use Symfony\Component\Mailer\Transport\AbstractTransportFactory;
use Symfony\Component\Mailer\Transport\Dsn;
use Symfony\Component\Mailer\Transport\TransportInterface;

#[AutoconfigureTag('mailer.transport_factory')]
final class SesTransportFactory extends AbstractTransportFactory
{
    public function create(#[SensitiveParameter] Dsn $dsn): TransportInterface
    {
        return new SesTransport(
            // Without our logger: the client logs SES's own words, which can name the address.
            new SesClient(SesAccount::configurationOf($dsn), null, $this->client),
            $this->dispatcher,
            $this->logger,
        );
    }

    protected function getSupportedSchemes(): array
    {
        return SesAccount::SCHEMES;
    }
}
