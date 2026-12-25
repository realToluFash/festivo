<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\Domain\Messaging\Mail\EmailColours;
use App\Domain\Messaging\Mail\EmailLayout;
use App\Domain\Messaging\Sms\SmsSenders;
use App\Domain\User\Interfaces\TextMessageSenderInterface;
use App\Domain\User\Model\DeletionNotice;
use App\Enum\MailStream;
use App\Enum\NotificationChannel;
use Psl\Str;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Mailer\Bridge\Postmark\Transport\MessageStreamHeader;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;
use Symfony\Contracts\Translation\TranslatorInterface;
use Throwable;

/** Sent straight out and once, never through the notification path: that would store the address of an account just erased (sc-206806). */
final readonly class DeletionNoticeSender
{
    public const string APPLE_STEPS = 'https://support.apple.com/en-us/102571';

    private const string DOMAIN = 'emails';

    public function __construct(
        private MailerInterface $mailer,
        private TextMessageSenderInterface $soirelyTexts,
        private SmsSenders $smsSenders,
        private TranslatorInterface $translator,
        private LoggerInterface $logger,
        private string $mailFrom,
        #[Autowire(env: 'PRIVACY_EMAIL')]
        private string $privacyMailbox,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    public function send(DeletionNotice $notice): void
    {
        try {
            NotificationChannel::Email === $notice->channel ? $this->email($notice) : $this->text($notice);
        } catch (Throwable $refused) {
            // Its message could name the address, which is erased.
            $this->logger->error('Nobody could be told that their account was deleted; it is not tried again.', ['exception' => $refused::class]);
        }
    }

    private function text(DeletionNotice $notice): void
    {
        $this->soirelyTexts->send(
            $notice->address,
            $this->line('account_deleted.text', $notice, ['{date}' => $notice->day, '{mailbox}' => $this->privacyMailbox]),
            null,
            $this->smsSenders->alphanumericId($notice->address),
        );
    }

    private function email(DeletionNotice $notice): void
    {
        $subject = $this->line('account_deleted.subject', $notice);
        $privacy = Str\trim_right($this->webOrigin, '/') . '/privacy?lang=' . $notice->locale . '#how-long-we-keep-it';
        /** @var list<array{string, ?string, ?string, ?string}> $paragraphs the sentence, then its link's placeholder, words and address */
        $paragraphs = [
            [$this->line('account_deleted.gone', $notice, ['{date}' => $notice->day]), null, null, null],
            ...($notice->appleByHand ? [[$this->line('account_deleted.apple', $notice), '{link}', $this->line('account_deleted.apple_link', $notice), self::APPLE_STEPS]] : []),
            [$this->line('account_deleted.kept', $notice), '{link}', $this->line('account_deleted.kept_link', $notice), $privacy],
            [$this->line('account_deleted.not_you', $notice), '{mailbox}', $this->privacyMailbox, 'mailto:' . $this->privacyMailbox],
        ];
        $email = new Email()
            ->from(Address::create($this->mailFrom))
            ->to($notice->address)
            ->subject($subject)
            ->text(self::plain($paragraphs))
            ->html(self::html($notice->locale, $subject, $paragraphs));
        $email->getHeaders()->add(new MessageStreamHeader(MailStream::Account->value));
        $this->mailer->send($email);
    }

    /** @param list<array{string, ?string, ?string, ?string}> $paragraphs */
    private static function plain(array $paragraphs): string
    {
        $lines = [];

        foreach ($paragraphs as [$sentence, $placeholder, $words, $url]) {
            $lines[] = null === $placeholder ? $sentence : Str\replace($sentence, $placeholder, $words ?? '');

            if (null !== $url && !Str\starts_with($url, 'mailto:')) {
                $lines[] = $url;
            }

            $lines[] = '';
        }

        return Str\trim_right(Str\join($lines, "\n")) . "\n";
    }

    /** @param list<array{string, ?string, ?string, ?string}> $paragraphs */
    private static function html(string $locale, string $subject, array $paragraphs): string
    {
        $e = static fn (string $text): string => \htmlspecialchars($text, \ENT_QUOTES | \ENT_HTML5, 'UTF-8');
        $font = 'font-family:' . EmailLayout::FONT . ';';
        $ink = EmailColours::INK;
        $card = EmailColours::CARD;
        $border = EmailColours::BORDER;
        $body = '<h1 style="margin:0 0 18px 0;' . $font . 'font-size:26px;line-height:32px;font-weight:bold;color:' . $ink . ';">' . $e($subject) . '</h1>';

        foreach ($paragraphs as [$sentence, $placeholder, $words, $url]) {
            $link = null === $url ? '' : '<a href="' . $e($url) . '" style="color:' . $ink . ';text-decoration:underline;overflow-wrap:anywhere;">' . $e($words ?? '') . '</a>';
            $body .= '<p style="margin:0 0 18px 0;' . $font . 'font-size:16px;line-height:24px;color:' . $ink . ';overflow-wrap:anywhere;">'
                . (null === $placeholder ? $e($sentence) : Str\replace($e($sentence), $placeholder, $link)) . '</p>';
        }

        return EmailLayout::document($locale, $subject, $paragraphs[0][0] ?? null, '<tr><td style="padding:24px 20px;background:' . $card . ';border:1px solid ' . $border . ';border-radius:16px;text-align:left;">' . $body . '</td></tr>');
    }

    /** @param array<string, string> $parameters */
    private function line(string $key, DeletionNotice $notice, array $parameters = []): string
    {
        return $this->translator->trans($key, $parameters, self::DOMAIN, $notice->locale);
    }
}
