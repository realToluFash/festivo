<?php

declare(strict_types=1);

namespace App\Tests\Double\Messaging;

use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\RawMessage;

final readonly class RefusingMailer implements MailerInterface
{
    public function __construct(
        private TransportExceptionInterface $refusal,
    ) {
    }

    public function send(RawMessage $message, ?Envelope $envelope = null): void
    {
        throw $this->refusal;
    }
}
