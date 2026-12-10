<?php

declare(strict_types=1);

namespace App\Integrations\Twilio;

use App\Domain\User\Exception\TextMessageRefused;
use App\Domain\User\Interfaces\TextMessageSenderInterface;
use Psl\Str;
use SensitiveParameter;
use Symfony\Contracts\HttpClient\Exception\DecodingExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Symfony\Contracts\HttpClient\ResponseInterface;

/** Twilio's Messages API, authenticated with the account's restricted API key rather than its auth token (sc-556). In development the same request reaches the SMS mock, which answers as Twilio does. */
final readonly class TwilioTextMessageSender implements TextMessageSenderInterface
{
    public function __construct(
        private HttpClientInterface $http,
        private string $apiBase,
        private string $accountSid,
        private string $apiKeySid,
        #[SensitiveParameter]
        private string $apiKeySecret,
        private string $from,
    ) {
    }

    public function send(string $to, string $body, ?string $statusCallback = null, ?string $from = null): ?string
    {
        $response = $this->http->request(
            'POST',
            Str\trim_right($this->apiBase, '/') . '/2010-04-01/Accounts/' . \rawurlencode($this->accountSid) . '/Messages.json',
            [
                'auth_basic' => [$this->apiKeySid, $this->apiKeySecret],
                'body' => ['To' => $to, 'From' => $from ?? $this->from, 'Body' => $body] + (null === $statusCallback ? [] : ['StatusCallback' => $statusCallback]),
                'timeout' => 10,
            ],
        );

        if ($response->getStatusCode() >= 300) {
            throw new TextMessageRefused($response->getStatusCode(), self::errorCode($response));
        }

        $sid = $response->toArray(false)['sid'] ?? null;

        return \is_string($sid) && '' !== $sid ? $sid : null;
    }

    /** The `code` of Twilio's error body; a proxy's error page or an empty body has none. */
    private static function errorCode(ResponseInterface $response): ?string
    {
        try {
            $code = $response->toArray(false)['code'] ?? null;
        } catch (DecodingExceptionInterface) {
            return null;
        }

        return \is_int($code) ? (string) $code : null;
    }
}
