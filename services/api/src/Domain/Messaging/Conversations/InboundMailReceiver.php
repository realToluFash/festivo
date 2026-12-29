<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Domain\Messaging\Interfaces\InboundMailStoreInterface;
use Psl\Encoding\Base64;
use Psl\Encoding\Exception\ExceptionInterface as NotBase64;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psr\Log\LoggerInterface;

/** Takes the notice SES sends of a mail it received to the event its address names. The mail is fetched only once its token names an event and SES's checks have passed, and deleted once its reply is recorded; RawReplyEraser deletes the rest. */
final readonly class InboundMailReceiver
{
    /** SES could not tell on Gray, and most real replies it doubts are real. Failed and unchecked mail is dropped. */
    private const array PASSED = ['PASS', 'GRAY'];

    public function __construct(
        private EventReplyAddresses $eventReplyAddresses,
        private InboundMailStoreInterface $inboundMailStore,
        private InboundReceiver $inboundReceiver,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * @param array<array-key, mixed> $notice
     *
     * @throws MailProviderUnavailable
     * @throws Type\Exception\CoercionException
     */
    public function receive(array $notice): void
    {
        Type\shape(['notificationType' => Type\literal_scalar('Received')], true)->coerce($notice);
        $messageId = Type\shape(['mail' => Type\shape(['messageId' => Type\non_empty_string()], true)], true)->coerce($notice)['mail']['messageId'];
        $receipt = Type\shape(['receipt' => Type\dict(Type\string(), Type\mixed())], true)->coerce($notice)['receipt'];
        $action = Type\shape(['action' => Type\shape(['objectKey' => Type\optional(Type\string()), 'encoding' => Type\optional(Type\string())], true)], true)->coerce($receipt)['action'];
        $token = $this->token(Type\shape(['recipients' => Type\vec(Type\string())], true)->coerce($receipt)['recipients']);

        if (null === $token) {
            return;
        }

        $spam = self::verdict($receipt['spamVerdict'] ?? null);
        $virus = self::verdict($receipt['virusVerdict'] ?? null);

        if (!Iter\contains(self::PASSED, $spam) || !Iter\contains(self::PASSED, $virus)) {
            $this->logger->warning('A reply to an event was dropped: spam {spam}, virus {virus}.', ['spam' => $spam, 'virus' => $virus, 'mail' => $messageId]);

            return;
        }

        $key = $action['objectKey'] ?? null;

        if ($this->inboundReceiver->hasMail($messageId)) {
            $this->discard($key, $messageId);

            return;
        }

        $content = Type\shape(['content' => Type\optional(Type\string())], true)->coerce($notice)['content'] ?? null;
        $raw = match (true) {
            null !== $content => self::decoded($content, $action['encoding'] ?? null),
            null !== $key => $this->inboundMailStore->read($key),
            default => null,
        };
        $mail = null === $raw ? null : InboundMailReader::read($raw, $token, $messageId);

        if (null === $mail) {
            $this->logger->warning('A reply to an event could not be read, or was no longer held.', ['mail' => $messageId]);

            return;
        }

        $this->inboundReceiver->mail($mail);
        $this->discard($key, $messageId);
    }

    private function discard(?string $key, string $messageId): void
    {
        if (null === $key) {
            return;
        }

        try {
            $this->inboundMailStore->delete($key);
        } catch (MailProviderUnavailable) {
            // The reply is recorded, so SNS must not send it again.
            $this->logger->warning("A recorded reply's raw mail was not deleted, and waits for the hourly run.", ['mail' => $messageId]);
        }
    }

    /** @param list<string> $recipients the envelope's addresses, which a sender cannot hide as they can the To line */
    private function token(array $recipients): ?string
    {
        foreach ($recipients as $recipient) {
            $token = Regex\first_match(Str\lowercase($recipient), '/^reply\+([0-9a-f]{32})@/')[1] ?? null;

            if (null !== $token && null !== $this->eventReplyAddresses->eventOf($token)) {
                return $token;
            }
        }

        return null;
    }

    private static function verdict(mixed $verdict): string
    {
        return Type\shape(['status' => Type\string()], true)->matches($verdict) ? $verdict['status'] : 'none';
    }

    private static function decoded(string $content, ?string $encoding): ?string
    {
        if ('BASE64' !== Str\uppercase($encoding ?? '')) {
            return $content;
        }

        try {
            return Base64\decode($content);
        } catch (NotBase64) {
            return null;
        }
    }
}
