<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\Conversations\Model\InboundMail;
use App\Domain\User\EmailAddressNormaliser;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Type;

/** Reads Postmark's inbound JSON (sc-3976): the reply token, the sender, the words as text, and how many attachments were left behind. */
final readonly class InboundMailReader
{
    /** @param array<array-key, mixed> $payload */
    public static function read(array $payload): ?InboundMail
    {
        $mail = Type\shape([
            'MessageID' => Type\optional(Type\string()),
            'MailboxHash' => Type\optional(Type\string()),
            'From' => Type\optional(Type\string()),
            'FromFull' => Type\optional(Type\shape(['Email' => Type\optional(Type\string())], true)),
            'StrippedTextReply' => Type\optional(Type\nullable(Type\string())),
            'TextBody' => Type\optional(Type\nullable(Type\string())),
            'HtmlBody' => Type\optional(Type\nullable(Type\string())),
            'Attachments' => Type\optional(Type\vec(Type\mixed())),
        ], true)->coerce($payload);

        $token = Str\lowercase(Str\trim($mail['MailboxHash'] ?? ''));
        $from = EmailAddressNormaliser::normalise($mail['FromFull']['Email'] ?? $mail['From'] ?? '');

        if (!Regex\matches($token, '/^[0-9a-f]{32}$/') || '' === $from) {
            return null;
        }

        return new InboundMail($token, $from, self::text($mail['StrippedTextReply'] ?? null, $mail['TextBody'] ?? null, $mail['HtmlBody'] ?? null), Iter\count($mail['Attachments'] ?? []), $mail['MessageID'] ?? null);
    }

    /** The reply without the quoted mail under it where the provider found it, else the text part, else the HTML as text. */
    private static function text(?string $stripped, ?string $text, ?string $html): string
    {
        foreach ([$stripped, $text] as $candidate) {
            if (null !== $candidate && '' !== Str\trim($candidate)) {
                return Str\trim($candidate);
            }
        }

        if (null === $html) {
            return '';
        }

        $lines = Regex\replace($html, '#<(br|/p|/div|/li|/tr|/h[1-6])\b[^>]*>#i', "\n");
        $plain = \html_entity_decode(\strip_tags($lines), \ENT_QUOTES | \ENT_HTML5, 'UTF-8');

        return Str\trim(Regex\replace($plain, "/\n{3,}/", "\n\n"));
    }
}
