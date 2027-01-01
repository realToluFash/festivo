<?php

declare(strict_types=1);

namespace App\Integrations\Ses;

use App\Domain\Messaging\Interfaces\SnsEndpointInterface;
use Psl\File;

/** Development and tests only (services.yaml): trusts the key in config/sns-stand-in, which is public, so mail events can be posted without AWS. */
final readonly class StandInSnsEndpoint implements SnsEndpointInterface
{
    public const string CERTIFICATE_URL = 'https://sns.eu-west-1.amazonaws.com/SimpleNotificationService-00000000000000000000000000000000.pem';

    /** @param non-empty-string $certificateFile */
    public function __construct(
        private SnsEndpointInterface $real,
        private string $certificateFile,
    ) {
    }

    public function certificate(string $url): string
    {
        return self::CERTIFICATE_URL === $url ? File\read($this->certificateFile) : $this->real->certificate($url);
    }

    public function confirm(string $url): void
    {
        $this->real->confirm($url);
    }
}
