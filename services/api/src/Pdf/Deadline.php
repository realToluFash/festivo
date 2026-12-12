<?php

declare(strict_types=1);

namespace App\Pdf;

use App\Pdf\Exception\PdfNotMade;
use App\Pdf\Interfaces\PdfMakerInterface;
use Psl\Async\CancellationTokenInterface;
use Psl\Async\TimeoutCancellationToken;
use Psl\DateTime\Duration;
use Psl\Math;
use Psl\Str;
use Symfony\Component\HttpFoundation\Request;

/** The moment a print is given up (sc-144347): one for the whole request, so laying out the plan, the render service and drawing the Image's pages share PHP's 30 seconds rather than each having its own. */
final readonly class Deadline
{
    /** Set by Caddy to the millisecond it read the request (the Dockerfile), before it waits for a PHP thread: a container short of CPU kept a print waiting there for seconds that REQUEST_TIME_FLOAT, set once PHP takes it, never counts (sc-144347). */
    public const string ARRIVED = 'X-Request-Start';

    private function __construct(
        private float $at,
    ) {
    }

    /** The request's limit less the seconds its answer needs, counted from the earliest moment the server saw the request. */
    public static function of(Request $request): self
    {
        $now = \microtime(true);
        $started = $now;
        $arrived = Str\to_int($request->headers->get(self::ARRIVED) ?? '');
        foreach ([$request->server->get('REQUEST_TIME_FLOAT'), null === $arrived ? null : Duration::milliseconds($arrived)->getTotalSeconds()] as $moment) {
            if (\is_float($moment) && $moment < $started) {
                $started = $moment;
            }
        }

        return new self($started + PdfMakerInterface::PATIENCE);
    }

    public static function in(float $seconds): self
    {
        return new self(\microtime(true) + $seconds);
    }

    public function sooner(self $other): self
    {
        return $this->at <= $other->at ? $this : $other;
    }

    public function left(): float
    {
        return Math\maxva(0.0, $this->at - \microtime(true));
    }

    /** @throws PdfNotMade once the moment has passed */
    public function check(): void
    {
        if ($this->left() <= 0.0) {
            throw new PdfNotMade('the print ran out of time');
        }
    }

    public function cancellation(): CancellationTokenInterface
    {
        return new TimeoutCancellationToken(Duration::microseconds((int) ($this->left() * 1_000_000)));
    }
}
