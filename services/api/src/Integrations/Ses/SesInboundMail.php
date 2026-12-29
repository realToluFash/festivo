<?php

declare(strict_types=1);

namespace App\Integrations\Ses;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Domain\Messaging\Interfaces\InboundMailStoreInterface;
use AsyncAws\Core\Exception\Exception as AwsException;
use AsyncAws\S3\Exception\NoSuchKeyException;
use AsyncAws\S3\S3Client;
use DateTimeImmutable;
use Psl\Str;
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
        try {
            return $this->client()->getObject(['Bucket' => $this->bucket, 'Key' => $key])->getBody()->getContentAsResource();
        } catch (NoSuchKeyException) {
            return null;
        } catch (AwsException $failed) {
            throw new MailProviderUnavailable('The mail received could not be read from its bucket.', 0, $failed);
        }
    }

    public function delete(string $key): void
    {
        try {
            $this->client()->deleteObject(['Bucket' => $this->bucket, 'Key' => $key])->resolve();
        } catch (AwsException $failed) {
            throw new MailProviderUnavailable('The mail received could not be deleted from its bucket.', 0, $failed);
        }
    }

    public function deleteReceivedBefore(DateTimeImmutable $moment): int
    {
        if (!$this->isSet()) {
            return 0;
        }

        $client = $this->client();
        $deleted = 0;
        $failed = 0;
        $why = null;

        try {
            foreach ($client->listObjectVersions(['Bucket' => $this->bucket])->getVersions() as $version) {
                $key = $version->getKey();
                $received = $version->getLastModified();

                if (null === $key || null === $received || $received >= $moment) {
                    continue;
                }

                try {
                    $client->deleteObject(['Bucket' => $this->bucket, 'Key' => $key, 'VersionId' => $version->getVersionId()])->resolve();
                    ++$deleted;
                } catch (AwsException $refused) {
                    ++$failed;
                    $why = $refused;
                }
            }
        } catch (AwsException $unlisted) {
            throw new MailProviderUnavailable('The mail received could not be listed.', 0, $unlisted);
        }

        if (0 < $failed) {
            throw new MailProviderUnavailable(Str\format('%d deleted, %d could not be.', $deleted, $failed), 0, $why);
        }

        return $deleted;
    }

    private function client(): S3Client
    {
        if (!$this->isSet()) {
            throw new MailProviderUnavailable('No bucket is set for the mail received.');
        }

        return new S3Client($this->sesAccount->configuration(), null, $this->httpClient);
    }

    private function isSet(): bool
    {
        return '' !== $this->bucket && $this->sesAccount->isConfigured();
    }
}
