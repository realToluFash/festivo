<?php

declare(strict_types=1);

namespace App\Integrations\Ses;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Domain\Messaging\Interfaces\MailTenantProvidingInterface;
use App\Enum\MailStream;
use Psl\Regex;
use Psl\Str;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/** Each tenant may use the sending domain and the guests' configuration set, and keeps a suppression list of its own. */
final readonly class SesTenants implements MailTenantProvidingInterface
{
    public function __construct(
        private SesAccount $sesAccount,
        private HttpClientInterface $httpClient,
        #[Autowire(env: 'MAIL_SES_IDENTITY_ARN')]
        private string $identityArn,
    ) {
    }

    public function hasTenants(): bool
    {
        return $this->sesAccount->isConfigured();
    }

    public function provide(string $tenant): void
    {
        if (!Regex\matches($this->identityArn, '/^arn:aws:ses:' . SesAccount::REGION . ':\d{12}:identity\/[a-z0-9.-]+$/D')) {
            throw new MailProviderUnavailable('MAIL_SES_IDENTITY_ARN is not a sending domain in ' . SesAccount::REGION . '.');
        }

        $client = new SesTenantClient($this->sesAccount->configuration(), null, $this->httpClient);
        $client->makeTenant($tenant);
        $client->allow($tenant, $this->identityArn);
        $client->allow($tenant, (Str\before($this->identityArn, ':identity/') ?? '') . ':configuration-set/' . MailStream::Guests->value);
    }
}
