<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Export;

use App\Entity\PreparedFile;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Storage\ObjectStore;
use App\Storage\ReadProgress;
use AsyncAws\Core\Exception\Exception as StoreException;
use AsyncAws\S3\Exception\NoSuchKeyException;
use Psl\Filesystem;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use RuntimeException;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Contracts\HttpClient\Exception\TransportExceptionInterface;
use Throwable;

/** How a PreparedFile is written, kept, refused and handed over; neither the file nor its download is ever held in memory whole. */
final readonly class PreparedFiles
{
    private const array REFUSED = ['/' => '-', '\\' => '-', ':' => '-', '*' => '-', '?' => '-', '<' => '-', '>' => '-', '|' => '-', '"' => ''];

    /** Inside the 60 seconds deploy/Caddyfile waits for an answer to begin. */
    private const int FETCH_SECONDS = 50;

    private const int CHUNK = 16 * 1024;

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
     * Anyone but the person who asked is told it isn't there.
     *
     * @template T of PreparedFile
     *
     * @param T|null $file
     *
     * @return T
     */
    public function asked(?PreparedFile $file, User $by): PreparedFile
    {
        return null !== $file && $file->isAskedBy($by) ? $file : throw ApiException::notFound('access.not_found');
    }

    /**
     * The file asked() finds, and nothing is given before it is ready.
     *
     * @template T of PreparedFile
     *
     * @param T|null $file
     *
     * @return T
     */
    public function ready(?PreparedFile $file, User $by): PreparedFile
    {
        $file = $this->asked($file, $by);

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

    /**
     * Call before recording the download or sending anything: a store that fails must leave the link usable, never a short file under a 200.
     *
     * @return resource
     */
    public function fetched(PreparedFile $file, string $expired)
    {
        $key = $file->getFileKey() ?? throw new RuntimeException('The prepared file has no key.');

        if (0 !== (int) \ini_get('max_execution_time')) {
            \set_time_limit(self::FETCH_SECONDS);
        }

        try {
            return $this->objectStore->fetchKept($key);
        } catch (NoSuchKeyException) {
            throw new ApiException(ErrorCode::ExportExpired, $expired);
        } catch (StoreException|TransportExceptionInterface $e) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $e);
        }
    }

    /**
     * @param resource          $file from fetched()
     * @param ?callable(): void $sent told once the last byte is handed over, and never for a download broken off before it
     */
    public function response($file, string $contentType, string $name, string $fallback, ?callable $sent = null): StreamedResponse
    {
        $size = \fstat($file)['size'] ?? throw new RuntimeException('The prepared file has no size.');
        $response = new StreamedResponse(static function () use ($file, $sent): void {
            // The request's max_execution_time counts the wait on a slow reader, and would cut the file short under a 200 already sent.
            \set_time_limit(0);
            $output = \fopen('php://output', 'wb') ?: throw new RuntimeException('No output for a prepared file.');

            while (!\feof($file)) {
                $chunk = \fread($file, self::CHUNK);

                if (false === $chunk) {
                    throw new RuntimeException('The prepared file could not be read back.');
                }

                \fwrite($output, $chunk);
                \flush();
            }

            \fclose($output);
            \fclose($file);

            if (null !== $sent) {
                $sent();
            }
        });
        $response->headers->add([...self::headers($contentType, $name, $fallback), 'Content-Length' => (string) $size]);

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
