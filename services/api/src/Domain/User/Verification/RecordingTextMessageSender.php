<?php

declare(strict_types=1);

namespace App\Domain\User\Verification;

use App\Domain\User\Interfaces\TextMessageSenderInterface;
use Psl\Iter;
use Psl\Str;

/** The suite's stand-in: what would have been texted, kept so a test can read the code. */
final class RecordingTextMessageSender implements TextMessageSenderInterface
{
    /** @var list<array{to: string, body: string, statusCallback: string|null, from: string|null}> */
    public array $sent = [];

    /** A test's own sender for the call, to answer as a provider that refuses or is silent would. */
    public ?TextMessageSenderInterface $through = null;

    public function send(string $to, string $body, ?string $statusCallback = null, ?string $from = null): ?string
    {
        if (null !== $this->through) {
            return $this->through->send($to, $body, $statusCallback, $from);
        }

        $this->sent[] = ['to' => $to, 'body' => $body, 'statusCallback' => $statusCallback, 'from' => $from];

        return 'SM' . Str\pad_left((string) Iter\count($this->sent), 32, '0');
    }
}
