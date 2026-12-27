<?php

declare(strict_types=1);

namespace App\Storage;

use App\Enum\UploadPurpose;
use App\Storage\Model\SignedUpload;
use AsyncAws\Core\Exception\Http\NetworkException;
use AsyncAws\S3\S3Client;
use DateTimeImmutable;
use InvalidArgumentException;
use Psl\Str;
use RuntimeException;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\HttpClient\Exception\TransportExceptionInterface;

final readonly class ObjectStore
{
    /** Connections in a row that bring no byte before a fetch gives up. */
    private const int FETCH_TRIES = 3;

    public function __construct(
        private S3Client $s3,
        private string $privateBucket,
        private string $publicBucket,
        private string $publicEndpoint,
        private int $uploadTtlSeconds = 900,
        private int $downloadTtlSeconds = 300,
        private ?S3Client $fetchingS3 = null,
    ) {
    }

    /** A scope, such as an organisation's id, starts the key, so a later request can check the key is its own. */
    public function signUpload(UploadPurpose $purpose, string $contentType, string $filename, ?string $scope = null): SignedUpload
    {
        if (!$purpose->allows($contentType)) {
            throw new InvalidArgumentException(\sprintf(
                '%s does not accept %s.',
                $purpose->value,
                $contentType,
            ));
        }

        $key = $this->key($purpose, $filename, $scope);
        $bucket = $this->bucketFor($purpose);

        $request = $this->signer()->presign(
            new \AsyncAws\S3\Input\PutObjectRequest([
                'Bucket' => $bucket,
                'Key' => $key,
                'ContentType' => $contentType,
            ]),
            new DateTimeImmutable(\sprintf('+%d seconds', $this->uploadTtlSeconds)),
        );

        return new SignedUpload(
            url: $request,
            key: $key,
            bucket: $bucket,
            expiresInSeconds: $this->uploadTtlSeconds,
            maxBytes: $purpose->maxBytes(),
            contentType: $contentType,
        );
    }

    public function urlFor(string $bucket, string $key): string
    {
        if ($bucket === $this->publicBucket) {
            return \sprintf('%s/%s/%s', \rtrim($this->publicEndpoint, '/'), $bucket, $key);
        }

        return $this->signer()->presign(
            new \AsyncAws\S3\Input\GetObjectRequest(['Bucket' => $bucket, 'Key' => $key]),
            new DateTimeImmutable(\sprintf('+%d seconds', $this->downloadTtlSeconds)),
        );
    }

    public function delete(string $bucket, string $key): void
    {
        $this->s3->deleteObject(['Bucket' => $bucket, 'Key' => $key]);
    }

    public function exists(string $bucket, string $key): bool
    {
        return $this->s3->objectExists(['Bucket' => $bucket, 'Key' => $key])->isSuccess();
    }

    /** A signed upload carries no length, so what arrived is measured before anything reads it. Null when nothing did. */
    public function uploadSize(UploadPurpose $purpose, string $key): ?int
    {
        $bucket = $this->bucketFor($purpose);

        if (!$this->exists($bucket, $key)) {
            return null;
        }

        return (int) $this->s3->headObject(['Bucket' => $bucket, 'Key' => $key])->getContentLength();
    }

    public function readUpload(UploadPurpose $purpose, string $key): string
    {
        return $this->s3->getObject(['Bucket' => $this->bucketFor($purpose), 'Key' => $key])->getBody()->getContentAsString();
    }

    public function deleteUpload(UploadPurpose $purpose, string $key): void
    {
        $this->delete($this->bucketFor($purpose), $key);
    }

    /** Written by the server into the private bucket, and read back only by the server. */
    public function keep(string $key, string $bytes, string $contentType): void
    {
        $this->s3->putObject(['Bucket' => $this->privateBucket, 'Key' => $key, 'Body' => $bytes, 'ContentType' => $contentType]);
    }

    /** @param resource $file read from where it stands to its end, in pieces, so a file of any size is never held in memory whole */
    public function keepFile(string $key, $file, string $contentType): void
    {
        $this->s3->putObject(['Bucket' => $this->privateBucket, 'Key' => $key, 'Body' => $file, 'ContentType' => $contentType]);
    }

    /**
     * The kept file on local disk, whole or not at all: a connection the store drops part way is taken up again from the byte it reached.
     *
     * @return resource at its start, and deleted when closed
     */
    public function fetchKept(string $key)
    {
        $file = \tmpfile() ?: throw new RuntimeException('No temporary file for a kept file.');
        $fetched = 0;
        $etag = null;
        $failures = 0;

        while (true) {
            $from = $fetched;

            try {
                $object = ($this->fetchingS3 ?? $this->s3)->getObject([
                    'Bucket' => $this->privateBucket,
                    'Key' => $key,
                    ...(0 === $from ? [] : ['Range' => Str\format('bytes=%d-', $from), 'IfMatch' => $etag]),
                ]);
                $etag = $object->getEtag();

                foreach ($object->getBody()->getChunks() as $chunk) {
                    if (\fwrite($file, $chunk) !== Str\Byte\length($chunk)) {
                        throw new RuntimeException('A kept file does not fit on the local disk.');
                    }

                    $fetched += Str\Byte\length($chunk);
                }

                \rewind($file);

                return $file;
            } catch (NetworkException|TransportExceptionInterface $dropped) {
                $failures = $fetched > $from ? 0 : $failures + 1;

                if ($failures >= self::FETCH_TRIES) {
                    throw $dropped;
                }
            }
        }
    }

    public function readKept(string $key): string
    {
        return $this->s3->getObject(['Bucket' => $this->privateBucket, 'Key' => $key])->getBody()->getContentAsString();
    }

    /** @return list<string> the keys the private bucket holds under the prefix */
    public function keptUnder(string $prefix): array
    {
        $keys = [];

        foreach ($this->s3->listObjectsV2(['Bucket' => $this->privateBucket, 'Prefix' => $prefix])->getContents() as $object) {
            $key = $object->getKey();

            if (null !== $key) {
                $keys[] = $key;
            }
        }

        return $keys;
    }

    public function discardKept(string $key): void
    {
        $this->delete($this->privateBucket, $key);
    }

    /** Written by the server, readable by anyone at publicUrl(). */
    public function publish(string $key, string $bytes, string $contentType): void
    {
        $this->s3->putObject(['Bucket' => $this->publicBucket, 'Key' => $key, 'Body' => $bytes, 'ContentType' => $contentType]);
    }

    public function readPublished(string $key): string
    {
        return $this->s3->getObject(['Bucket' => $this->publicBucket, 'Key' => $key])->getBody()->getContentAsString();
    }

    public function copyPublished(string $from, string $to): void
    {
        $this->s3->copyObject(['Bucket' => $this->publicBucket, 'Key' => $to, 'CopySource' => $this->publicBucket . '/' . $from]);
    }

    /** The bytes the public bucket holds under the prefix, as the store reports them. */
    public function publishedBytesUnder(string $prefix): int
    {
        $bytes = 0;

        foreach ($this->s3->listObjectsV2(['Bucket' => $this->publicBucket, 'Prefix' => $prefix])->getContents() as $object) {
            $bytes += (int) $object->getSize();
        }

        return $bytes;
    }

    public function unpublish(string $key): void
    {
        $this->delete($this->publicBucket, $key);
    }

    public function publicUrl(string $key): string
    {
        return $this->urlFor($this->publicBucket, $key);
    }

    private function bucketFor(UploadPurpose $purpose): string
    {
        return $purpose->isPublic() ? $this->publicBucket : $this->privateBucket;
    }

    private function key(UploadPurpose $purpose, string $filename, ?string $scope): string
    {
        $extension = \strtolower(\pathinfo($filename, \PATHINFO_EXTENSION));
        $extension = 1 === \preg_match('/^[a-z0-9]{1,8}$/', $extension) ? '.' . $extension : '';

        return \sprintf(
            '%s/%s%s/%s%s',
            $purpose->value,
            null === $scope ? '' : $scope . '/',
            new DateTimeImmutable()->format('Y/m'),
            Uuid::v7()->toRfc4122(),
            $extension,
        );
    }

    /** A signature covers the host, so a URL a browser will call is signed for the host the browser calls, never signed for the in-network one and rewritten. */
    private function signer(): S3Client
    {
        $public = \rtrim($this->publicEndpoint, '/');

        if ('' === $public) {
            return $this->s3;
        }

        $configuration = $this->s3->getConfiguration();

        return new S3Client([
            'endpoint' => $public,
            'region' => $configuration->get('region'),
            'accessKeyId' => $configuration->get('accessKeyId'),
            'accessKeySecret' => $configuration->get('accessKeySecret'),
            'sessionToken' => $configuration->get('sessionToken'),
            'pathStyleEndpoint' => $configuration->get('pathStyleEndpoint'),
        ]);
    }
}
