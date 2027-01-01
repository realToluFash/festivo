<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\Conversations\Model\InboundMail;
use App\Domain\User\EmailAddressNormaliser;
use EmailReplyParser\Parser\EmailParser;
use Psl\Regex;
use Psl\Str;
use SensitiveParameter;
use ZBateson\MailMimeParser\Header\AddressHeader;
use ZBateson\MailMimeParser\Header\HeaderConsts;
use ZBateson\MailMimeParser\MailMimeParser;

/** Reads a guest's reply as it arrived (RFC 5322): the sender, the words as text without the mail quoted under them, and how many attachments were left behind. */
final readonly class InboundMailReader
{
    /** Read before the quoted mail is cut off: InboundRecorder keeps far less. */
    private const int READ_CHARACTERS = 100_000;

    /** Only the usual delimiter (RFC 3676, section 4.3) and a phone's own line. The library's default also drops a last line that begins with a dash. */
    private const string SIGNATURE = '/^-- ?$|^Sent from my (?:\w+\s*){1,4}$/s';

    /** @param resource|string $raw */
    public static function read($raw, #[SensitiveParameter] string $token, string $providerId): ?InboundMail
    {
        $mail = new MailMimeParser()->parse($raw, true);
        $header = $mail->getHeader(HeaderConsts::FROM);
        $from = EmailAddressNormaliser::normalise($header instanceof AddressHeader ? $header->getEmail() ?? '' : '');

        if ('' === $from) {
            return null;
        }

        return new InboundMail($token, $from, self::text($mail->getTextContent(), $mail->getHtmlContent()), $mail->getAttachmentCount(), $providerId);
    }

    private static function text(?string $text, ?string $html): string
    {
        $written = null !== $text && '' !== Str\trim($text) ? $text : self::plain($html ?? '');
        $written = Str\trim(Str\slice(Str\Byte\replace($written, "\r\n", "\n"), 0, self::READ_CHARACTERS));
        $parser = new EmailParser();
        $parser->setSignatureRegex(self::SIGNATURE);
        $reply = Str\trim($parser->parse($written)->getVisibleText());

        return '' === $reply ? $written : $reply;
    }

    private static function plain(string $html): string
    {
        $body = Regex\replace($html, '#<(head|style|script)\b[^>]*>.*?</\1>#is', '');
        $lines = Regex\replace($body, '#<(br|/p|/div|/li|/tr|/h[1-6])\b[^>]*>#i', "\n");
        $plain = \html_entity_decode(\strip_tags($lines), \ENT_QUOTES | \ENT_HTML5, 'UTF-8');

        return Str\trim(Regex\replace($plain, "/\n{3,}/", "\n\n"));
    }
}
