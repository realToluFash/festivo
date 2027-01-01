<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Domain\Messaging\Interfaces\NamesPeopleInterface;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Interfaces\PaidTextInterface;
use App\Domain\Messaging\Interfaces\SpeaksForOrganisationInterface;
use App\Domain\Messaging\Interfaces\UsageLineInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\Sms\PlainPunctuation;
use App\Domain\Messaging\Sms\SmsNoticeText;
use App\Domain\Messaging\Sms\SmsSenders;
use App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage;
use App\Domain\RunOfShow\Cue\OwnerCues;
use App\Domain\RunOfShow\EventLinks;
use App\Domain\RunOfShow\ExpectedStarts;
use App\Entity\EventLink;
use App\Entity\ScheduleItem;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Enum\UsageLine;
use App\Repository\CueTextRepository;
use App\Repository\EventLinkRepository;
use App\Repository\ScheduleItemRepository;
use DateTimeImmutable;
use DateTimeZone;
use LogicException;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The one correction after a cue's text (sc-14700): "{title} is now about {time}", the host first, on the text's channel and in its language, with the cue link. Not set aside: the outbox takes its credits when it goes, holds it while they do not cover it, and records it too late once its cue's expected start has passed. It goes only if the changes since the text still add up to 10 minutes later, and gives the expected start as it stands when it goes. Never held for quiet hours (Messaging §6, G10). */
final readonly class CueCorrectionNotice implements NotificationTypeInterface, NamesPeopleInterface, PaidTextInterface, SpeaksForOrganisationInterface, UsageLineInterface
{
    public const string NAME = 'run_of_show.cue_later';

    public function __construct(
        private ScheduleItemRepository $scheduleItemRepository,
        private EventLinkRepository $eventLinkRepository,
        private CueTextRepository $cueTextRepository,
        private OwnerCues $ownerCues,
        private ClockInterface $clock,
        private EventLinks $eventLinks,
        private TranslatorInterface $translator,
        private SmsNoticeText $smsNoticeText,
        private SmsSenders $smsSenders,
        #[Autowire(env: 'WHATSAPP_CUE_LATER_TEMPLATE')]
        private string $whatsAppTemplate,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    public function name(): string
    {
        return self::NAME;
    }

    public function nameKeys(): array
    {
        return ['name' => null, 'numberHash' => null];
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

    /** Weighed again when it would go: the changes since the text must still add up to 10 minutes later. */
    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        $id = $payload['textId'] ?? null;
        $text = \is_string($id) ? $this->cueTextRepository->find($id) : null;

        return null !== $text && $text->getLaterBySeconds() >= CueCorrections::LATER_MINUTES * 60 && null !== $this->item($payload) && null !== $this->link($payload);
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function releaseAt(array $payload, string $number, DateTimeImmutable $now): ?DateTimeImmutable
    {
        return null;
    }

    public function waitsForCredits(): bool
    {
        return true;
    }

    public function usageLine(array $payload): UsageLine
    {
        return UsageLine::Cues;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $payload = $payloads[0];
        $item = $this->item($payload) ?? throw new LogicException('A cue correction rendered after its item went.');
        $link = $this->link($payload) ?? throw new LogicException('A cue correction rendered after its link went.');
        $event = $item->getEvent();
        $locale = $recipient->locale;
        $host = $event->getOrganisation()->getName();
        $name = Type\string()->coerce($payload['name']);
        $zone = new DateTimeZone($event->getTimeZone());
        $time = CueTextNotice::time(ExpectedStarts::roundedDown($this->startsAt($link, $item, $payload), $zone), $zone, $locale);
        $url = Str\trim_right($this->webOrigin, '/') . '/c/' . $this->eventLinks->tokenOf($link);

        if (NotificationChannel::WhatsApp === $channel) {
            $body = $this->words($host, $name, $item->getTitle(), $time, $url, $locale);

            return new RenderedNotification('', $body, whatsApp: new WhatsAppTemplateMessage($this->whatsAppTemplate, $locale, [$host, $name, $item->getTitle(), $time], $this->eventLinks->tokenOf($link)));
        }

        $number = $recipient->emailAddress ?? throw new LogicException('A text needs a number.');

        return new RenderedNotification('', $this->sms($host, $name, $item->getTitle(), $time, $url, $locale, $number), senderName: $this->smsSenders->to($number)->sender);
    }

    /** Within sc-3946's 3 parts, its STOP line included, giving way as the text it corrects does (CueSmsFit). */
    public function sms(string $host, string $name, string $title, string $time, string $url, string $locale, string $number): string
    {
        $from = $this->smsSenders->to($number);

        return CueSmsFit::within(
            ['title' => PlainPunctuation::of($title), 'host' => PlainPunctuation::of($host), 'name' => PlainPunctuation::of($name)],
            ['title', 'name', 'host'],
            fn (array $shown): string => $this->smsNoticeText->ended($this->words($shown['host'] ?? '', $shown['name'] ?? '', $shown['title'] ?? '', $time, $url, $locale), $locale, $from, true, $url),
        );
    }

    private function words(string $host, string $name, string $title, string $time, string $url, string $locale): string
    {
        return $this->translator->trans('cue_texts.later', ['host' => $host, 'name' => $name, 'title' => $title, 'time' => $time, 'link' => $url], 'messages', $locale);
    }

    /**
     * The cue's expected start as the run view shows it when the correction goes, overrun included; failing that, as it stood when queued.
     *
     * @param array<string, mixed> $payload
     */
    private function startsAt(EventLink $link, ScheduleItem $item, array $payload): DateTimeImmutable
    {
        $id = $item->getId()->toRfc4122();
        $cue = Iter\search($this->ownerCues->of($link, $this->clock->now()), static fn (array $cue): bool => $id === $cue['item']->getId()->toRfc4122());

        return null === $cue ? new DateTimeImmutable(Type\string()->coerce($payload['startsAt'])) : $cue['startsAt'];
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
