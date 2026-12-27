<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Export;

use App\Entity\PreparedFile;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Storage\ObjectStore;
use App\Storage\ReadProgress;
use AsyncAws\S3\Exception\NoSuchKeyException;
use Psl\Filesystem;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use RuntimeException;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

/** How a PreparedFile is written, kept, refused and handed over; neither the file nor its download is ever held in memory whole. */
final readonly class PreparedFiles
{
    private const array REFUSED = ['/' => '-', '\\' => '-', ':' => '-', '*' => '-', '?' => '-', '<' => '-', '>' => '-', '|' => '-', '"' => ''];

    public function __construct(
        private ObjectStore $objectStore,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * @param callable(resource): void $write     fills the temporary file the kept one is uploaded from
     * @param ?callable(): void        $uploading told as the upload starts, and as it goes on, every ReadProgress::EVERY bytes
     */
    public function keep(string $key, string $contentType, callable $write, ?callable $uploading = null): void
    {
        $this->keepAt($key, $contentType, static function (string $path) use ($write): void {
            $file = \fopen($path, 'wb') ?: throw new RuntimeException('No temporary file for a prepared file.');

            try {
                $write($file);
            } finally {
                \fclose($file);
            }
        }, $uploading);
    }

    /**
     * @param callable(string): void $write     writes the file at the temporary path given, which is uploaded from where it stands
     * @param ?callable(): void      $uploading told as the upload starts, and as it goes on, every ReadProgress::EVERY bytes
     */
    public function keepAt(string $key, string $contentType, callable $write, ?callable $uploading = null): void
    {
        $path = Filesystem\create_temporary_file(prefix: 'prepared-file-');

        try {
            $write($path);
            $file = \fopen($path, 'rb') ?: throw new RuntimeException('The prepared file could not be read back.');

            if (null !== $uploading) {
                ReadProgress::watch($file, $uploading);
            }

            try {
                $this->objectStore->keepFile($key, $file, $contentType);
            } finally {
                \fclose($file);
            }
        } finally {
            Filesystem\delete_file($path);
        }
    }

    public function discard(string $key): void
    {
        $this->objectStore->discardKept($key);
    }

    /** For a file app:prune-prepared-exports deletes on its next run if the store refuses now. */
    public function discardUnfinished(string $key): void
    {
        try {
            $this->discard($key);
        } catch (Throwable $e) {
            $this->logger->error('A prepared export file could not be deleted; the next prune tries again.', ['key' => $key, 'exception' => $e::class]);
        }
    }

    /**
     * Anyone but the person who asked is told it isn't there, and nothing is given before the file is ready.
     *
     * @template T of PreparedFile
     *
     * @param T|null $file
     *
     * @return T
     */
    public function ready(?PreparedFile $file, User $by): PreparedFile
    {
        if (null === $file || !$file->isAskedBy($by)) {
            throw ApiException::notFound('access.not_found');
        }

        if (!$file->isReady() || null === $file->getFileKey() || null === $file->expiresAt()) {
            throw new ApiException(ErrorCode::ExportNotReady, 'organisation.export_not_ready');
        }

        return $file;
    }

    public function unexpired(PreparedFile $file, string $expired): void
    {
        $expiresAt = $file->expiresAt();

        if (null === $expiresAt || $this->clock->now() >= $expiresAt) {
            throw new ApiException(ErrorCode::ExportExpired, $expired);
        }
    }

    /** @return iterable<string> the kept file in pieces; asking for it is already refused as expired for a file no longer kept */
    public function chunks(PreparedFile $file, string $expired): iterable
    {
        try {
            return $this->objectStore->streamKept($file->getFileKey() ?? throw new RuntimeException('The prepared file has no key.'));
        } catch (NoSuchKeyException) {
            throw new ApiException(ErrorCode::ExportExpired, $expired);
        }
    }

    /** @param iterable<string> $chunks */
    public function response(iterable $chunks, string $contentType, string $name, string $fallback): StreamedResponse
    {
        $response = new StreamedResponse(static function () use ($chunks): void {
            // The request's max_execution_time counts the wait on a slow reader, and would cut the file short under a 200 already sent.
            \set_time_limit(0);
            $output = \fopen('php://output', 'wb') ?: throw new RuntimeException('No output for a prepared file.');

            foreach ($chunks as $chunk) {
                \fwrite($output, $chunk);
                \flush();
            }

            \fclose($output);
        });
        $response->headers->add(self::headers($contentType, $name, $fallback));

        return $response;
    }

    /** @return array<string, string> a download named as given, with each character a common file system refuses read as a dash, and each quote taken out */
    public static function headers(string $contentType, string $name, string $fallback): array
    {
        return [
            'Content-Type' => $contentType,
            'Content-Disposition' => HeaderUtils::makeDisposition(HeaderUtils::DISPOSITION_ATTACHMENT, Str\replace_every($name, self::REFUSED), $fallback),
            'Cache-Control' => 'no-store',
        ];
    }
}
