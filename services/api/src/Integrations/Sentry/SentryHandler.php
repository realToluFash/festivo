<?php

declare(strict_types=1);

namespace App\Integrations\Sentry;

use Monolog\Formatter\JsonFormatter;
use Monolog\Handler\AbstractHandler;
use Monolog\Level;
use Monolog\LogRecord;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Sentry\ClientBuilder;
use Sentry\ClientInterface;
use Sentry\Event;
use Sentry\EventId;
use Sentry\Severity;
use Sentry\Transport\ResultStatus;
use Sentry\Transport\TransportInterface;
use Throwable;

/** Sentry receives the line and nothing more: no request, user, breadcrumbs or traces (sc-86645). */
final class SentryHandler extends AbstractHandler
{
    /** Each wait on Sentry, so a request that writes a critical line answers at most this much later when Sentry does not. */
    public const float TIMEOUT_SECONDS = 0.4;

    private ?ClientInterface $client = null;

    private readonly JsonFormatter $formatter;

    public function __construct(
        private readonly string $dsn,
        private readonly string $environment,
        private readonly string $container,
        private readonly SendWindow $window,
        private readonly ?TransportInterface $transport = null,
    ) {
        parent::__construct(Level::Critical, true);
        $this->formatter = new JsonFormatter();
    }

    public function handle(LogRecord $record): bool
    {
        if ('' === $this->dsn || !$this->isHandling($record)) {
            return false;
        }

        $exception = $record->context['exception'] ?? null;
        $message = $exception instanceof Throwable ? self::withoutExceptionText($record->message, $exception) : $record->message;
        $kind = LineKind::of($message);
        if (!$this->window->claim($kind, $record->datetime)) {
            return false;
        }

        try {
            $this->client()->captureEvent($this->event($record, $message, $kind, $exception instanceof Throwable ? $exception : null));
        } catch (Throwable) {
            // Docker's log has the line whatever Sentry does.
        }

        return false;
    }

    public function sendOwnerAlert(string $message, string $eventId): bool
    {
        if ('' === $this->dsn) {
            return false;
        }

        $event = Event::createEvent(new EventId(Str\replace($eventId, '-', '')));
        $event->setMessage($message);
        $event->setLevel(Severity::fatal());
        $event->setFingerprint(['first-us-subscription-payment']);
        $event->setEnvironment($this->environment);
        $event->setTags(['container' => $this->container]);

        return ResultStatus::success() === $this->clientBuilder()->getTransport()->send($event)->getStatus();
    }

    /** The framework's critical lines quote the exception's text, which can hold a guest's data. */
    private static function withoutExceptionText(string $message, Throwable $exception): string
    {
        for ($cause = $exception; null !== $cause; $cause = $cause->getPrevious()) {
            if ('' !== $cause->getMessage()) {
                $message = Str\replace($message, $cause->getMessage(), '…');
            }
        }

        return $message;
    }

    private function event(LogRecord $record, string $message, string $kind, ?Throwable $exception): Event
    {
        $context = null === $exception
            ? Type\shape(['context' => Type\mixed()], true)->coerce(Json\decode($this->formatter->format($record)))['context']
            : ['exception' => ['class' => $exception::class, 'file' => $exception->getFile(), 'line' => $exception->getLine()]];

        $event = Event::createEvent();
        $event->setMessage($message);
        $event->setLevel(Severity::fatal());
        $event->setLogger($record->channel);
        $event->setTimestamp($record->datetime->getTimestamp() + $record->datetime->getMicrosecond() / 1_000_000);
        $event->setFingerprint([$kind]);
        $event->setTags(['container' => $this->container]);
        $event->setExtra(['context' => $context]);

        return $event;
    }

    private function client(): ClientInterface
    {
        return $this->client ??= $this->clientBuilder()->getClient();
    }

    private function clientBuilder(): ClientBuilder
    {
        $builder = ClientBuilder::create([
            'dsn' => $this->dsn,
            'environment' => $this->environment,
            'server_name' => $this->container,
            'default_integrations' => false,
            'integrations' => [],
            'send_default_pii' => false,
            'attach_stacktrace' => false,
            'max_breadcrumbs' => 0,
            'enable_logs' => false,
            'enable_metrics' => false,
            'traces_sample_rate' => null,
            'profiles_sample_rate' => null,
            'http_connect_timeout' => self::TIMEOUT_SECONDS,
            'http_timeout' => self::TIMEOUT_SECONDS,
            'before_send' => static fn (Event $event): Event => $event->setRequest([])->setUser(null)->setBreadcrumb([]),
        ]);
        if (null !== $this->transport) {
            $builder->setTransport($this->transport);
        }

        return $builder;
    }
}
