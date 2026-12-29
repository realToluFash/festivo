<?php

declare(strict_types=1);

namespace App\Integrations\Ses;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use AsyncAws\Core\AbstractApi;
use AsyncAws\Core\Exception\Exception as AwsException;
use AsyncAws\Core\Exception\Http\HttpException;
use AsyncAws\Core\Request;
use AsyncAws\Core\Stream\StreamFactory;
use Override;
use Psl\Json;
use Psl\Str;

/** SES's tenant calls, which async-aws/ses does not have. */
final class SesTenantClient extends AbstractApi
{
    private const string ALREADY_THERE = 'AlreadyExistsException';

    /** @throws MailProviderUnavailable */
    public function makeTenant(string $name): void
    {
        $this->post('/v2/email/tenants', [
            'TenantName' => $name,
            'SuppressionAttributes' => ['SuppressionScope' => 'TENANT', 'SuppressedReasons' => ['BOUNCE', 'COMPLAINT']],
        ]);
    }

    /** @throws MailProviderUnavailable */
    public function allow(string $tenant, string $resourceArn): void
    {
        $this->post('/v2/email/tenants/resources', ['TenantName' => $tenant, 'ResourceArn' => $resourceArn]);
    }

    /** @return array{endpoint: string, signRegion: string, signService: string, signVersions: list<string>} */
    #[Override]
    protected function getEndpointMetadata(?string $region): array
    {
        return [
            'endpoint' => 'https://email.' . SesAccount::REGION . '.amazonaws.com',
            'signRegion' => SesAccount::REGION,
            'signService' => 'ses',
            'signVersions' => ['v4'],
        ];
    }

    /** @param array<string, mixed> $body */
    private function post(string $path, array $body): void
    {
        $headers = ['Content-Type' => 'application/json', 'Accept' => 'application/json'];

        try {
            $this->getResponse(new Request('POST', $path, [], $headers, StreamFactory::create(Json\encode($body))))->resolve();
        } catch (HttpException $refused) {
            if (self::ALREADY_THERE !== $refused->getAwsCode()) {
                throw new MailProviderUnavailable(Str\format('SES refused %s: %s.', $path, $refused->getAwsCode() ?? 'no code'), $refused->getResponse()->getStatusCode(), $refused);
            }
        } catch (AwsException $failed) {
            throw new MailProviderUnavailable('SES could not be reached.', 0, $failed);
        }
    }
}
