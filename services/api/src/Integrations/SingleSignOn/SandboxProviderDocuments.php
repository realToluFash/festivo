<?php

declare(strict_types=1);

namespace App\Integrations\SingleSignOn;

use App\Domain\Organisation\Interfaces\ProviderDocumentsInterface;
use App\Domain\Organisation\SingleSignOn\SignOnSandbox;
use SensitiveParameter;

/** Development only: the stack's own identity provider is reached on its private address, every other one as in production. */
final readonly class SandboxProviderDocuments implements ProviderDocumentsInterface
{
    public function __construct(
        private ProviderDocumentsInterface $public,
        private ProviderDocumentsInterface $sandbox,
        private SignOnSandbox $signOnSandbox,
    ) {
    }

    public function fetch(string $url): ?string
    {
        return $this->through($url)->fetch($url);
    }

    public function redeem(string $endpoint, string $clientId, #[SensitiveParameter] string $clientSecret, #[SensitiveParameter] array $fields): ?string
    {
        return $this->through($endpoint)->redeem($endpoint, $clientId, $clientSecret, $fields);
    }

    private function through(string $url): ProviderDocumentsInterface
    {
        return $this->signOnSandbox->allows($url) ? $this->sandbox : $this->public;
    }
}
