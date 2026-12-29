<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Webhook;

use Psl\Iter;
use Psl\Str;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\HttpFoundation\IpUtils;
use Symfony\Component\HttpFoundation\Request;

/** Postmark signs nothing: each of its webhooks needs HTTPS, its own basic-auth credentials and an address in the provider's ranges, and an unset secret or unset ranges refuse every request. */
final readonly class MailProviderGate
{
    public function __construct(
        private string $allowedRanges,
        private string $appEnv,
    ) {
    }

    public function admits(Request $request, #[SensitiveParameter] string $secret): bool
    {
        $ranges = Vec\filter(Vec\map(Str\split($this->allowedRanges, ','), Str\trim(...)), static fn (string $range): bool => '' !== $range);
        $address = $request->getClientIp();

        return ($request->isSecure() || Iter\contains(['dev', 'test'], $this->appEnv))
            && '' !== $secret
            && \hash_equals($secret, ($request->getUser() ?? '') . ':' . ($request->getPassword() ?? ''))
            && [] !== $ranges
            && null !== $address
            && IpUtils::checkIp($address, $ranges);
    }
}
