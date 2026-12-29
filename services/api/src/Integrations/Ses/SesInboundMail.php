<?php

declare(strict_types=1);

namespace App\Integrations\Ses;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Domain\Messaging\Interfaces\InboundMailStoreInterface;
use AsyncAws\Core\Exception\Exception as AwsException;
use AsyncAws\S3\S3Client;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/** The bucket SES's receipt rule writes to. It is AWS's own, apart from the storage the product keeps files in. */
final readonly class SesInboundMail implements InboundMailStoreInterface
{
    public function __construct(
        private SesAccount $sesAccount,
        private HttpClientInterface $httpClient,
        #[Autowire(env: 'MAIL_INBOUND_BUCKET')]
        private string $bucket,
    ) {
    }

    public function read(string $key)
    {
        if ('' === $this->bucket || !$this->sesAccount->isConfigured()) {
            throw new MailProviderUnavailable('No bucket is set for the mail received.');
        }

        try {
            return new S3Client($this->sesAccount->configuration(), null, $this->httpClient)
                ->getObject(['Bucket' => $this->bucket, 'Key' => $key])
                ->getBody()
                ->getContentAsResource();
        } catch (AwsException $failed) {
            throw new MailProviderUnavailable('The mail received could not be read from its bucket.', 0, $failed);
        }
    }
}
