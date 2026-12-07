<?php

declare(strict_types=1);

namespace App\Integrations\Sentry;

use Monolog\Formatter\JsonFormatter;
use Monolog\Handler\AbstractHandler;
use Monolog\Level;
use Monolog\LogRecord;
use Psl\Json;
use Psl\Type;
use Sentry\ClientBuilder;
use Sentry\ClientInterface;
use Sentry\Event;
use Sentry\Severity;
use Sentry\Transport\TransportInterface;
use Throwable;

/**
 * Sends each critical line on to Sentry, which emails the owner its alert (sc-86645). Sentry receives the
 * line and nothing more: its message, its context as the JSON log writes it, the environment, the container
 * and the time. Every line is still written to stderr by the other handlers, whether this one sends or not.
 */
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

        $kind = LineKind::of($record->message);
        if (!$this->window->claim($kind, $record->datetime)) {
            return false;
        }

        try {
            $this->client()->captureEvent($this->event($record, $kind));
        } catch (Throwable) {
            // Docker's log has the line whatever Sentry does.
        }

        return false;
    }

    private function event(LogRecord $record, string $kind): Event
    {
        $line = Type\shape(['context' => Type\mixed()], true)->coerce(Json\decode($this->formatter->format($record)));

        $event = Event::createEvent();
        $event->setMessage($record->message);
        $event->setLevel(Severity::fatal());
        $event->setLogger($record->channel);
        $event->setTimestamp($record->datetime->getTimestamp() + $record->datetime->getMicrosecond() / 1_000_000);
        $event->setFingerprint([$kind]);
        $event->setTags(['container' => $this->container]);
        $event->setExtra(['context' => $line['context']]);

        return $event;
    }

    private function client(): ClientInterface
    {
        if (null === $this->client) {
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
            $this->client = $builder->getClient();
        }

        return $this->client;
    }
}
