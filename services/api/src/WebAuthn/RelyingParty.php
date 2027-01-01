<?php

declare(strict_types=1);

namespace App\WebAuthn;

use Psl\Encoding\Base64;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Vec;

/** None set, an IP address (WebAuthn Level 3 §5.1.3), or a host the origin is not on: the browser refuses every sheet. */
final readonly class RelyingParty
{
    public ?string $id;

    /** @var list<string> */
    private array $origins;

    /**
     * @param string $androidCertificates the app's SHA-256 signing fingerprints, hex, commas between, as assetlinks.json lists them
     */
    public function __construct(
        string $relyingPartyId,
        public string $origin,
        string $androidCertificates = '',
    ) {
        $id = Str\lowercase(Str\trim($relyingPartyId));
        $host = Str\lowercase((string) \parse_url($origin, \PHP_URL_HOST));
        $onIt = $host === $id || Str\ends_with($host, '.' . $id);

        $this->id = '' === $id || !$onIt || false !== \filter_var(Str\trim($id, '[]'), \FILTER_VALIDATE_IP) ? null : $id;

        // The iOS app signs for https://<relying party>; an Android app for its signing certificate (sc-86888).
        $this->origins = null === $this->id ? [$origin] : [
            $origin,
            'https://' . $this->id,
            ...Vec\filter_nulls(Vec\map(Str\split($androidCertificates, ','), self::apkKeyHash(...))),
        ];
    }

    public function accepts(string $origin): bool
    {
        return Iter\contains($this->origins, $origin);
    }

    private static function apkKeyHash(string $fingerprint): ?string
    {
        $hex = Str\replace_every(Str\trim($fingerprint), [':' => '', ' ' => '']);

        if (!Regex\matches($hex, '/^[0-9a-fA-F]{64}$/')) {
            return null;
        }

        return 'android:apk-key-hash:' . Base64\encode((string) \hex2bin($hex), Base64\Variant::UrlSafe, padding: false);
    }
}
