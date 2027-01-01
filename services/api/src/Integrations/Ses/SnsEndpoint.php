<?php

declare(strict_types=1);

namespace App\Integrations\Ses;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Domain\Messaging\Interfaces\SnsEndpointInterface;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

final readonly class SnsEndpoint implements SnsEndpointInterface
{
    /** SNS gives up on an answer after 15 seconds. */
    private const int GIVE_UP_SECONDS = 5;

    private const int KEPT_SECONDS = 86_400;

    public function __construct(
        private HttpClientInterface $httpClient,
        private CacheInterface $cache,
    ) {
    }

    public function certificate(string $url): string
    {
        return $this->cache->get('sns_certificate_' . \hash('sha256', $url), function (ItemInterface $item) use ($url): string {
            $item->expiresAfter(self::KEPT_SECONDS);

            return $this->fetch($url);
        });
    }

    public function confirm(string $url): void
    {
        $this->fetch($url);
    }

    private function fetch(string $url): string
    {
        try {
            return $this->httpClient->request('GET', $url, ['max_duration' => self::GIVE_UP_SECONDS, 'max_redirects' => 0])->getContent();
        } catch (ExceptionInterface $failed) {
            throw new MailProviderUnavailable('Amazon SNS could not be reached.', 0, $failed);
        }
    }
}
