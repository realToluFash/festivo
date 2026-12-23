<?php

declare(strict_types=1);

namespace App\Integrations\Sentry;

use App\Domain\Billing\Interfaces\OwnerAlertSenderInterface;
use Psl\Filesystem;
use Psl\Iter;
use Psr\Log\LoggerInterface;

final readonly class SentryOwnerAlertSender implements OwnerAlertSenderInterface
{
    /** @param non-empty-string $qaCapturePauseFile */
    public function __construct(
        private SentryHandler $sentryHandler,
        private LoggerInterface $billingAlertCaptureLogger,
        private string $appEnv,
        private string $deployKind,
        private string $paddleApiBase,
        private string $qaCapturePauseFile,
    ) {
    }

    public function enabled(): bool
    {
        return $this->live() || ('qa' === $this->deployKind && Iter\contains(['https://sandbox-api.paddle.com', 'http://smocker:8080/paddle'], $this->paddleApiBase));
    }

    public function send(string $message, string $eventId): bool
    {
        if ($this->live()) {
            return $this->sentryHandler->sendOwnerAlert($message, $eventId);
        }

        if (!$this->enabled() || Filesystem\is_file($this->qaCapturePauseFile)) {
            return false;
        }

        $this->billingAlertCaptureLogger->info($message);

        return true;
    }

    private function live(): bool
    {
        return 'prod' === $this->appEnv && 'production' === $this->deployKind && 'https://api.paddle.com' === $this->paddleApiBase;
    }
}
