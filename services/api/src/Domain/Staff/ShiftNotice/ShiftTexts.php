<?php

declare(strict_types=1);

namespace App\Domain\Staff\ShiftNotice;

use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\Sms\FirstTexts;
use App\Domain\Messaging\Sms\PlainPunctuation;
use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Domain\Messaging\Sms\SmsNoticeText;
use App\Domain\Messaging\Sms\SmsQuietHours;
use App\Domain\Messaging\Sms\SmsRecipientZoneResolver;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\Sms\SmsSenders;
use App\Domain\Messaging\Sms\StaffStopLinks;
use App\Domain\Staff\Link\StaffLinkIssuer;
use App\Entity\Event;
use App\Entity\StaffMember;
use DateTimeImmutable;
use DateTimeZone;
use LogicException;
use Psl\Str;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\Translation\TranslatorInterface;

/** S2, S3 and the end-of-shift reminder as a text, to a person on the staff push cannot reach (sc-96965, sc-12923): the copy in the organisation's language, their own link where the copy has one, and a first text's stop line by their own stop link. */
final readonly class ShiftTexts
{
    private const int TOKEN_LENGTH = 22;

    public function __construct(
        private TranslatorInterface $translator,
        private SmsNoticeText $smsNoticeText,
        private SmsSenders $smsSenders,
        private StaffStopLinks $staffStopLinks,
        private StaffLinkIssuer $staffLinkIssuer,
        private FirstTexts $firstTexts,
        private ShiftUrgency $shiftUrgency,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    /** @param list<DateTimeImmutable> $starts quiet hours hold an S2 unless one of these is within 24 hours */
    public function releaseAt(Event $event, array $starts, string $number, DateTimeImmutable $now): ?DateTimeImmutable
    {
        if ($this->shiftUrgency->isUrgent($starts)) {
            return null;
        }

        return SmsQuietHours::releaseAt($now, SmsRecipientZoneResolver::resolve($number, new DateTimeZone($event->getTimeZone()), $now));
    }

    /**
     * @param array<string, mixed> $parameters  besides the organisation and the event
     * @param list<string>         $lines       after the opening sentence
     * @param bool                 $linkInWords the copy places `{link}` itself, rather than ending on Your shift page
     */
    public function rendered(Event $event, Recipient $recipient, string $type, string $key, array $parameters, array $lines, ?StaffMember $linkTo, bool $linkInWords = false): RenderedNotification
    {
        $number = $recipient->emailAddress ?? throw new LogicException('A text needs a number.');
        $organisation = $event->getOrganisation();
        $from = $this->smsSenders->to($number);
        $first = $this->firstTexts->isFirst($organisation->getId(), $number);
        $stopLink = $first && !$from->takesReplies ? $this->staffStopLinks->url($organisation->getId(), $number) : null;
        $link = null === $linkTo ? null : $this->staffLinkIssuer->issue($linkTo);

        return new RenderedNotification('', $this->body($event, $number, $recipient->locale, $key, $parameters, $lines, $link, $first, $stopLink, $linkInWords), senderName: $from->sender);
    }

    /** @param array<string, mixed> $parameters what the reminder card's cost takes from the meter, its links stood in for at their length */
    public function use(StaffMember $entry, string $type, string $key, array $parameters, bool $withLink): ?MeteredUse
    {
        $number = $entry->getMobile();

        if (null === $number) {
            return null;
        }

        $event = $entry->getEvent();
        $organisation = $event->getOrganisation();
        $first = $this->firstTexts->isFirst($organisation->getId(), $number);
        $link = $withLink ? $this->webOrigin . StaffLinkIssuer::PATH . Str\repeat('x', self::TOKEN_LENGTH) : null;
        $text = $this->body($event, $number, $organisation->getLocale(), $key, $parameters, [], $link, $first, StaffStopLinks::standIn($this->webOrigin));

        return SmsMeteredUse::of($number, SmsSegmentCounter::count($text)->parts);
    }

    /** @param list<string> $lines */
    private function body(Event $event, string $number, string $locale, string $key, array $parameters, array $lines, ?string $link, bool $first, ?string $stopLink, bool $linkInWords = false): string
    {
        $words = [
            $this->translator->trans('staff.shift_text.' . $key, [
                ...$parameters,
                ...($linkInWords ? ['link' => $link ?? ''] : []),
                'organisation' => PlainPunctuation::of($event->getOrganisation()->getName()),
                'event' => PlainPunctuation::of($event->getName()),
            ], 'messages', $locale),
            ...$lines,
        ];

        if (null !== $link && !$linkInWords) {
            $words[] = $this->translator->trans('staff.shift_text.shift_page', ['link' => $link], 'messages', $locale);
        }

        return $this->smsNoticeText->ended(Str\join($words, ' '), $locale, $this->smsSenders->to($number), $first, $stopLink);
    }
}
