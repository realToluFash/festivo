<?php

declare(strict_types=1);

namespace App\Integrations\Twilio;

use App\Domain\Messaging\Interfaces\SmsRequestSignatureInterface;
use App\Enum\TextPayer;
use Psl\Dict;
use Psl\Str;
use SensitiveParameter;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpFoundation\Request;

/** Twilio's request signature: HMAC-SHA1, keyed with the token of the account that sent the text, over the URL it called and then each posted field's name and value in name order. */
final readonly class TwilioSignature implements SmsRequestSignatureInterface
{
    public function __construct(
        #[SensitiveParameter]
        #[Autowire(env: 'SMS_CODES_AUTH_TOKEN')]
        private string $codesAuthToken,
        #[SensitiveParameter]
        #[Autowire(env: 'SMS_EVENTS_AUTH_TOKEN')]
        private string $eventsAuthToken,
        #[Autowire(env: 'DEFAULT_URI')]
        private string $apiOrigin,
    ) {
    }

    /** Signed by either account (sc-556). The URL is built from our public origin, since a proxy changes the one the request arrives under. */
    public function signs(Request $request): bool
    {
        $given = $request->headers->get('X-Twilio-Signature') ?? '';

        if ('' === $given) {
            return false;
        }

        $url = $this->url($request->getRequestUri());
        $fields = $request->request->all();

        foreach (TextPayer::cases() as $payer) {
            if ('' !== $this->tokenOf($payer) && \hash_equals($this->of($url, $fields, $payer), $given)) {
                return true;
            }
        }

        return false;
    }

    /** @param array<array-key, mixed> $fields */
    public function of(string $url, array $fields, TextPayer $payer): string
    {
        $signed = $url;

        foreach (Dict\sort_by_key($fields) as $name => $value) {
            $signed .= $name . (\is_scalar($value) ? (string) $value : '');
        }

        return \base64_encode(\hash_hmac('sha1', $signed, $this->tokenOf($payer), true));
    }

    public function url(string $path): string
    {
        return Str\trim_right($this->apiOrigin, '/') . $path;
    }

    private function tokenOf(TextPayer $payer): string
    {
        return TextPayer::Organisation === $payer ? $this->eventsAuthToken : $this->codesAuthToken;
    }
}
