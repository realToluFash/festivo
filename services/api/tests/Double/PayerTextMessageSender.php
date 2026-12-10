<?php

declare(strict_types=1);

namespace App\Tests\Double;

use App\Domain\User\Interfaces\TextMessageSenderInterface;
use App\Enum\TextPayer;

/** One payer's account in the suite, so a test can tell which account a text went from. */
final readonly class PayerTextMessageSender implements TextMessageSenderInterface
{
    public function __construct(
        private AnsweringTextMessageSender $answering,
        private TextPayer $payer,
    ) {
    }

    public function send(string $to, string $body, ?string $statusCallback = null, ?string $from = null): ?string
    {
        return $this->answering->send($this->payer, $to, $body, $statusCallback, $from);
    }
}
