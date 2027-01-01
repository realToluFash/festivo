<?php

declare(strict_types=1);

namespace App\Domain\User\Verification;

use App\Enum\TextPayer;
use Psl\Iter;
use Psl\Str;

/** The suite's stand-in: what would have been texted, and from whose account, kept so a test can read the code. */
final class RecordingTextMessageSender
{
    /** @var list<array{to: string, body: string, statusCallback: string|null, from: string|null, payer: TextPayer}> */
    public array $sent = [];

    public function send(TextPayer $payer, string $to, string $body, ?string $statusCallback = null, ?string $from = null): string
    {
        $this->sent[] = ['to' => $to, 'body' => $body, 'statusCallback' => $statusCallback, 'from' => $from, 'payer' => $payer];

        return 'SM' . Str\pad_left((string) Iter\count($this->sent), 32, '0');
    }
}
