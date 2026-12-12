<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Interfaces\SpeaksForOrganisationInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\Sms\PlainPunctuation;
use App\Domain\Messaging\Sms\SmsNoticeText;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\Sms\SmsSenders;
use App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage;
use App\Domain\RunOfShow\EventLinks;
use App\Domain\RunOfShow\ExpectedStarts;
use App\Entity\EventLink;
use App\Entity\ScheduleItem;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Locale\SupportedLocales;
use App\Locale\TwoDigitHour;
use App\Repository\EventLinkRepository;
use App\Repository\ScheduleItemRepository;
use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use LogicException;
use Psl\Dict;
use Psl\Str;
use Psl\Type;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * The text 10 minutes before a cue (sc-14611): the host first, then the person, the cue, its place when it has one, "about" its expected start and the cue link. Never "behind", never a planned time. On SMS within 3 parts, the title shortened with "…" to fit, then the name, the place and the host; on WhatsApp as a utility template, one with a place and one without. Already set aside, so never held for credits or quiet hours (Messaging §6, G10).
 */
final readonly class CueTextNotice implements NotificationTypeInterface, SpeaksForOrganisationInterface
{
    public const string NAME = 'run_of_show.cue_soon';

    private const string ELLIPSIS = '…';

    /** What a shortened field drops before its ellipsis, so a cut never reads "Cibeles,…". */
    private const string CUT_AT = " \t\n\r,;:-–—";

    private const string PLAIN_ELLIPSIS = '...';

    private const int FIRST_ROUND_KEEPS = 10;

    public function __construct(
        private ScheduleItemRepository $scheduleItemRepository,
        private EventLinkRepository $eventLinkRepository,
        private EventLinks $eventLinks,
        private TranslatorInterface $translator,
        private SmsNoticeText $smsNoticeText,
        private SmsSenders $smsSenders,
        #[Autowire(env: 'WHATSAPP_CUE_TEMPLATE')]
        private string $whatsAppTemplate,
        #[Autowire(env: 'WHATSAPP_CUE_PLACE_TEMPLATE')]
        private string $whatsAppPlaceTemplate,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    public function name(): string
    {
        return self::NAME;
    }

    public function audienceKind(): NotificationAudienceKind
    {
        return NotificationAudienceKind::Person;
    }

    public function category(): NotificationCategory
    {
        return NotificationCategory::Messages;
    }

    public function priority(): NotificationPriority
    {
        return NotificationPriority::Urgent;
    }

    public function channels(): array
    {
        return [NotificationChannel::Sms, NotificationChannel::WhatsApp];
    }

    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::Automatic;
    }

    public function canBeSwitchedOff(): bool
    {
        return false;
    }

    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return null;
    }

    public function speaksForOrganisation(): bool
    {
        return true;
    }

    public function carriesCode(): bool
    {
        return false;
    }

    public function supersedesEarlier(): bool
    {
        return false;
    }

    public function reachesSuppressed(): bool
    {
        return true;
    }

    public function isGuestMessage(): bool
    {
        return false;
    }

    public function collapseKey(array $payload): ?string
    {
        return null;
    }

    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        return null !== $this->item($payload) && null !== $this->link($payload);
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $payload = $payloads[0];
        $item = $this->item($payload) ?? throw new LogicException('A cue text rendered after its item went.');
        $link = $this->link($payload) ?? throw new LogicException('A cue text rendered after its link went.');
        $event = $item->getEvent();
        $locale = $recipient->locale;
        $host = $event->getOrganisation()->getName();
        $name = Type\string()->coerce($payload['name']);
        $zone = new DateTimeZone($event->getTimeZone());
        $time = $this->time(ExpectedStarts::roundedDown(new DateTimeImmutable(Type\string()->coerce($payload['startsAt'])), $zone), $zone, $locale);
        $url = Str\trim_right($this->webOrigin, '/') . '/c/' . $this->eventLinks->tokenOf($link);

        if (NotificationChannel::WhatsApp === $channel) {
            $place = $item->getPlace();
            $body = $this->words($host, $name, $item->getTitle(), $place, $time, $url, $locale);
            $template = null === $place
                ? new WhatsAppTemplateMessage($this->whatsAppTemplate, $locale, [$host, $name, $item->getTitle(), $time], $this->eventLinks->tokenOf($link))
                : new WhatsAppTemplateMessage($this->whatsAppPlaceTemplate, $locale, [$host, $name, $item->getTitle(), $place, $time], $this->eventLinks->tokenOf($link));

            return new RenderedNotification('', $body, whatsApp: $template);
        }

        $number = $recipient->emailAddress ?? throw new LogicException('A text needs a number.');

        return new RenderedNotification('', $this->sms($host, $name, $item->getTitle(), $item->getPlace(), $time, $url, $locale, $number), senderName: $this->smsSenders->to($number)->sender);
    }

    /** Within sc-3946's 3 parts, its STOP line included: the title gives way first, a character at a time, ending in "…", then the name, the place and the host, which says who the text is from. A first round keeps each to its first 10 characters; only a text still over cuts them shorter, in the same order. A text that would otherwise go as GSM-7 ends them in "..." instead, since "…" would make the whole text Unicode. A cut no shorter than its field whole is not made. */
    public function sms(string $host, string $name, string $title, ?string $place, string $time, string $url, string $locale, string $number): string
    {
        $from = $this->smsSenders->to($number);
        $shown = ['title' => PlainPunctuation::of($title), 'place' => null === $place ? null : PlainPunctuation::of($place), 'host' => PlainPunctuation::of($host), 'name' => PlainPunctuation::of($name)];
        $text = fn (array $shown): string => $this->smsNoticeText->ended($this->words($shown['host'], $shown['name'], $shown['title'], $shown['place'], $time, $url, $locale), $locale, $from, true, $url);
        $ellipsis = SmsSegmentCounter::count($text($shown))->unicode ? self::ELLIPSIS : self::PLAIN_ELLIPSIS;

        $whole = $shown;
        $kept = Dict\map($whole, static fn (?string $field): int => Str\length($field ?? ''));

        foreach ([self::FIRST_ROUND_KEEPS, 1] as $floor) {
            foreach (['title', 'name', 'place', 'host'] as $field) {
                for ($length = $kept[$field] - 1; $length >= $floor && SmsSegmentCounter::count($text($shown))->parts > CueTextUses::TEXT_PARTS; --$length) {
                    $cut = Str\trim_right(Str\slice($whole[$field] ?? '', 0, Type\uint()->coerce($length)), self::CUT_AT) . $ellipsis;
                    if (Str\length($cut) < Str\length($whole[$field] ?? '')) {
                        $shown[$field] = $cut;
                        $kept[$field] = $length;
                    }
                }
            }
        }

        return $text($shown);
    }

    private function words(string $host, string $name, string $title, ?string $place, string $time, string $url, string $locale): string
    {
        return $this->translator->trans(null === $place ? 'cue_texts.text_no_place' : 'cue_texts.text', [
            'host' => $host,
            'name' => $name,
            'title' => $title,
            'place' => $place ?? '',
            'time' => $time,
            'link' => $url,
        ], 'messages', $locale);
    }

    /** In the event's time zone, formatted for the language (CLDR). */
    private function time(DateTimeImmutable $at, DateTimeZone $zone, string $locale): string
    {
        $dates = SupportedLocales::dates($locale);
        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $zone, null, TwoDigitHour::best($dates, 'HHmm', 'HH:mm'));

        return $formatter?->format($at) ?: $at->setTimezone($zone)->format('H:i');
    }

    /** @param array<string, mixed> $payload */
    private function item(array $payload): ?ScheduleItem
    {
        $id = $payload['itemId'] ?? null;

        return \is_string($id) ? $this->scheduleItemRepository->find($id) : null;
    }

    /** @param array<string, mixed> $payload */
    private function link(array $payload): ?EventLink
    {
        $id = $payload['linkId'] ?? null;
        $link = \is_string($id) ? $this->eventLinkRepository->find($id) : null;

        return null === $link || null !== $link->getReplacedAt() ? null : $link;
    }
}
