<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\GuestReplies\GuestReplyWording;
use App\Domain\Messaging\Mail\EmailColours;
use App\Domain\Messaging\Mail\EmailLayout;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\Sms\Model\SmsFrom;
use App\Domain\Messaging\Sms\PlainPunctuation;
use App\Domain\Messaging\Sms\SmsNoticeText;
use App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage;
use App\Domain\Messaging\WhatsApp\WhatsAppParameter;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\GuestChannel;
use App\Enum\GuestReply;
use App\Enum\WhatsAppCategory;
use App\Locale\SupportedLocales;
use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use LogicException;
use Psl\Dict;
use Psl\Str;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Soirely's invitation as it arrives (sc-3971): a letter from the hosts by email, with the guest's three answers, and one text with their own link. The hosts' note is never in either. */
final readonly class InvitationWording
{
    /** Each answer's label on the guest page. */
    public const array ANSWER_LABELS = [
        GuestReply::Coming->value => 'invitation.answer.coming',
        GuestReply::NotComing->value => 'invitation.answer.not_coming',
        GuestReply::Maybe->value => 'invitation.answer.maybe',
    ];

    public function __construct(
        private TranslatorInterface $translator,
        private GuestReplyWording $guestReplyWording,
        private GuestEmailUnsubscribe $guestEmailUnsubscribe,
        private SmsNoticeText $smsNoticeText,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    /** What an answer adds to a guest's link, so every message's answer opens the guest page alike. */
    public static function answerQuery(GuestReply $answer): string
    {
        return '?answer=' . $answer->value;
    }

    /** @param bool $preview the guest's own links stop at their path, since they are not the writer's to see */
    public function email(Event $event, Guest $guest, string $locale, bool $preview = false): RenderedNotification
    {
        $hosts = $this->hostsOf($event, $locale);
        $organisation = $event->getOrganisation()->getName();
        $date = $this->day($event->getStartsAt(), $event, $locale, 'EEEEdMMMMy');
        $replyBy = $this->replyBy($event, $locale, 'EEEEdMMMMy');
        $words = ['event' => $event->getName(), 'hosts' => $hosts, 'date' => $date, 'replyBy' => $replyBy ?? '', 'organisation' => $organisation, 'greeting' => $guest->greeting()];
        $noDate = null === $replyBy ? '_no_date' : '';
        $page = $this->pageLink($guest, $preview);
        $unsubscribe = $preview ? $this->origin() . GuestEmailUnsubscribe::PAGE . '…' : $this->guestEmailUnsubscribe->url($guest);

        $answers = [];

        foreach ([GuestReply::Coming, GuestReply::NotComing, GuestReply::Maybe] as $reply) {
            $answers[] = ['label' => $this->trans(self::ANSWER_LABELS[$reply->value], [], $locale), 'url' => $page . self::answerQuery($reply)];
        }

        $letter = [
            'dear' => $this->trans('guest_message.notice.dear', $words, $locale),
            'body' => $this->trans('invitation.email.body', $words, $locale),
            'ask' => $this->trans('invitation.email.ask' . $noDate, $words, $locale),
            'ownPage' => $this->trans('invitation.email.own_page', [], $locale),
            'keep' => $this->trans('invitation.email.keep', [], $locale),
            'footer' => $this->trans('invitation.email.footer', $words, $locale),
            'stop' => $this->trans('guest_message.notice.unsubscribe_label', $words, $locale),
            'preview' => $this->trans('invitation.email.preview' . $noDate, $words, $locale),
        ];

        $text = [
            $event->getName(),
            $date,
            $letter['dear'],
            $letter['body'],
            $letter['ask'],
            ...Vec\map($answers, static fn (array $answer): string => $answer['label'] . "\n" . $answer['url']),
            $letter['ownPage'],
            $letter['keep'],
            $letter['footer'],
            $letter['stop'] . "\n" . $unsubscribe,
        ];

        return new RenderedNotification(
            $this->trans('invitation.email.subject', $words, $locale),
            Str\join($text, "\n\n"),
            unsubscribe: $preview ? null : $unsubscribe,
            senderName: $this->trans('invitation.email.from', $words, $locale),
            html: self::html($event->getName(), $date, $letter, $answers, $unsubscribe, $locale),
        );
    }

    /** @param bool $preview the guest's own links stop at their path */
    public function text(Event $event, Guest $guest, string $locale, SmsFrom $from, bool $first, bool $preview): string
    {
        $replyBy = $this->replyBy($event, $locale, 'yMMMMd');
        $text = $this->trans(null === $replyBy ? 'invitation.sms_no_date' : 'invitation.sms', [
            'hosts' => PlainPunctuation::of($this->hostsOf($event, $locale)),
            'greeting' => PlainPunctuation::of($guest->greeting()),
            'event' => PlainPunctuation::of($event->getName()),
            'date' => $this->day($event->getStartsAt(), $event, $locale, 'yMMMMd'),
            'replyBy' => $replyBy ?? '',
            'link' => $this->pageLink($guest, $preview),
        ], $locale);
        $stopLink = $this->origin() . GuestEmailUnsubscribe::TEXTS_PAGE . ($preview ? '…' : $this->guestEmailUnsubscribe->token($guest->getId(), $event->getOrganisation()->getId(), GuestChannel::Texts));

        return $this->smsNoticeText->ended($text, $locale, $from, $first, $stopLink);
    }

    /**
     * Soirely's approved invitation template (sc-45251): greeting, hosts, event, date and the reply-by date as its body's parameters, the guest's own link at its one button, and never the hosts' note. `body` is its words as WhatsApp shows them, one line of the template to a line.
     *
     * @param ?WhatsAppCategory $category     the category Meta approved it in for $locale
     * @param bool              $preview      the button's link stops at the page's path
     * @param list<string>      $quickReplies
     */
    public function whatsApp(Event $event, Guest $guest, string $locale, string $template, ?WhatsAppCategory $category, bool $preview = false, bool $answers = false, array $quickReplies = []): RenderedNotification
    {
        $dateLocale = SupportedLocales::dates($locale);
        $datePattern = 'en_GB' === $dateLocale ? 'EEEE d MMMM y' : null;
        $replyBy = $this->replyBy($event, $dateLocale, 'EEEEdMMMMy', $datePattern);
        $words = Dict\map([
            'greeting' => $guest->greeting(),
            'hosts' => $this->hostsOf($event, $locale),
            'event' => $event->getName(),
            'date' => $this->day($event->getStartsAt(), $event, $dateLocale, 'EEEEdMMMMy', $datePattern),
            ...null === $replyBy ? [] : ['replyBy' => $replyBy],
        ], WhatsAppParameter::of(...));
        $token = $preview ? '…' : ($guest->getLinkToken() ?? throw new LogicException('An invitation needs the guest\'s page.'));

        $answerLabels = $answers ? [
            'yes' => $this->trans('invitation.whatsapp.answers_yes', [], $locale),
            'no' => $this->trans('invitation.whatsapp.answers_no', [], $locale),
            'maybe' => $this->trans('invitation.whatsapp.answers_maybe', [], $locale),
        ] : null;
        $ask = $answers ? 'invitation.whatsapp.answers_ask' : 'invitation.whatsapp.ask';

        return new RenderedNotification(
            $answerLabels['yes'] ?? $this->trans('invitation.whatsapp.button', [], $locale),
            Str\join([
                $this->trans('invitation.whatsapp.dear', $words, $locale),
                $this->trans('invitation.whatsapp.body', $words, $locale),
                $this->trans($ask . (null === $replyBy ? '_no_date' : ''), $words, $locale),
            ], "\n"),
            whatsApp: new WhatsAppTemplateMessage($template, $locale, Vec\values($words), $token, $category ?? WhatsAppCategory::Marketing, categoryConfirmed: null !== $category, quickReplies: $quickReplies, answerLabels: $answerLabels),
        );
    }

    private function pageLink(Guest $guest, bool $preview): string
    {
        return $this->origin() . Guest::PAGE_PATH . ($preview ? '…' : ($guest->getLinkToken() ?? throw new LogicException('An invitation needs the guest\'s page.')));
    }

    private function origin(): string
    {
        return Str\trim_right($this->webOrigin, '/');
    }

    private function hostsOf(Event $event, string $locale): string
    {
        return [] === $event->getHosts() ? $event->getOrganisation()->getName() : $this->guestReplyWording->names(Vec\values($event->getHosts()), $locale);
    }

    private function replyBy(Event $event, string $locale, string $skeleton, ?string $pattern = null): ?string
    {
        $replyBy = $event->getReplyBy();

        return null === $replyBy ? null : $this->day(new DateTimeImmutable($replyBy->format('Y-m-d'), new DateTimeZone($event->getTimeZone())), $event, $locale, $skeleton, $pattern);
    }

    private function day(DateTimeImmutable $at, Event $event, string $locale, string $skeleton, ?string $pattern = null): string
    {
        $pattern ??= IntlDatePatternGenerator::create($locale)?->getBestPattern($skeleton) ?: 'd MMMM y';
        $formatter = IntlDateFormatter::create($locale, IntlDateFormatter::NONE, IntlDateFormatter::NONE, new DateTimeZone($event->getTimeZone()), null, $pattern);

        return $formatter?->format($at) ?: $at->format('j F Y');
    }

    /**
     * One card on the page's own ground, at most 600 wide; the answers stacked, in one row from 480 where a mail app reads the width rule, and in Outlook for Windows, which draws table cells side by side whatever it is told. In a row each answer's edge stretches to the tallest, through the cell's 1px height that lets a percentage resolve.
     *
     * @param array<string, string>                   $letter
     * @param list<array{label: string, url: string}> $answers
     */
    private static function html(string $event, string $date, array $letter, array $answers, string $unsubscribe, string $locale): string
    {
        $e = static fn (string $text): string => \htmlspecialchars($text, \ENT_QUOTES | \ENT_HTML5, 'UTF-8');
        $font = EmailLayout::FONT;
        $ink = EmailColours::INK;
        $secondary = EmailColours::INK_SECONDARY;
        $line = static fn (string $text, string $style): string => '<tr><td style="padding:0 0 18px 0;' . $style . '">' . $e($text) . '</td></tr>';
        $letterStyle = "font-family:{$font};font-size:16px;line-height:24px;color:{$ink};";
        $smallStyle = "font-family:{$font};font-size:14px;line-height:20px;color:{$secondary};";

        $cells = Str\join(Vec\map($answers, static fn (array $answer): string => <<<HTML
            <td class="answer" style="display:block;padding:0 0 8px 0;" valign="top">
            <table class="answer-box" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
            <td class="answer-box" align="center" style="border:1.5px solid {$ink};border-radius:12px;background:#FFFFFF;">
            <a href="{$e($answer['url'])}" style="display:block;padding:14px 12px;font-family:{$font};font-size:15px;line-height:20px;font-weight:bold;color:{$ink};text-decoration:none;text-align:center;">{$e($answer['label'])}</a>
            </td></tr></table>
            </td>
            HTML), "\n");

        $card = EmailColours::CARD;
        $border = EmailColours::BORDER;

        return EmailLayout::document($locale, $event, $letter['preview'], <<<HTML
            <tr><td class="card" style="padding:24px 20px;background:{$card};border:1px solid {$border};border-radius:16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr><td class="name" style="padding:0 0 4px 0;font-family:{$font};font-size:26px;line-height:32px;font-weight:bold;color:{$ink};">{$e($event)}</td></tr>
            {$line($date, $letterStyle . "color:{$secondary};")}
            {$line($letter['dear'], $letterStyle)}
            {$line($letter['body'], $letterStyle)}
            {$line($letter['ask'], $letterStyle . 'font-weight:bold;')}
            <tr><td style="padding:0 0 10px 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            {$cells}
            </tr></table>
            </td></tr>
            {$line($letter['ownPage'], $smallStyle)}
            <tr><td style="{$smallStyle}">{$e($letter['keep'])}</td></tr>
            </table>
            </td></tr>
            <tr><td align="center" style="padding:20px 8px 0 8px;{$smallStyle}text-align:center;">{$e($letter['footer'])}</td></tr>
            <tr><td align="center" style="{$smallStyle}text-align:center;line-height:44px;"><a href="{$e($unsubscribe)}" style="color:{$secondary};text-decoration:underline;">{$e($letter['stop'])}</a></td></tr>
            HTML, <<<'CSS'
            @media (min-width: 480px) {
              .answer { display: table-cell !important; width: 33.33% !important; height: 1px !important; padding: 0 4px !important; }
              .answer-box { height: 100% !important; }
              .card { padding: 32px !important; }
              .name { font-size: 28px !important; line-height: 34px !important; }
            }
            CSS);
    }

    /** @param array<string, string> $parameters */
    private function trans(string $key, array $parameters, string $locale): string
    {
        return $this->translator->trans($key, $parameters, 'messages', $locale);
    }
}
