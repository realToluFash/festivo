<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\ChangeNotices\ChangeLine;
use App\Domain\Messaging\ChangeNotices\ChangeNoticeWording;
use App\Domain\Messaging\ChangeNotices\UntoldChanges;
use App\Domain\Messaging\Conversations\EventReplyAddresses;
use App\Domain\Messaging\GuestReplies\GuestReplyWording;
use App\Domain\Messaging\Interfaces\EventRuleByPayloadInterface;
use App\Domain\Messaging\Interfaces\FollowsDeliveryInterface;
use App\Domain\Messaging\Interfaces\GuestInvitingInterface;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Interfaces\RendersForDeliveryInterface;
use App\Domain\Messaging\Interfaces\UsageLineInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\Sms\FirstTexts;
use App\Domain\Messaging\Sms\Model\SmsPreview;
use App\Domain\Messaging\Sms\SmsNoticeText;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\Sms\SmsSenders;
use App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage;
use App\Domain\Messaging\WhatsApp\WhatsAppAnswerButtons;
use App\Domain\Messaging\WhatsApp\WhatsAppChangeTemplate;
use App\Domain\Messaging\WhatsApp\WhatsAppInvitationTemplate;
use App\Domain\Messaging\WhatsApp\WhatsAppNoticeTemplate;
use App\Domain\Messaging\WhatsApp\WhatsAppParameter;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Enum\DeliveryNotSentReason;
use App\Enum\GuestChannel;
use App\Enum\GuestMessageKind;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Enum\UsageLine;
use App\Enum\WhatsAppCategory;
use App\Locale\GuestLanguage;
use App\Repository\GuestMessageRepository;
use App\Repository\GuestRepository;
use Closure;
use DateTimeImmutable;
use LogicException;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Soirely's notice that the hosts have written, with the guest's own link (sc-3942): never the Subject or the Message, which go only on the guest's page. An invitation goes as Soirely's invitation instead (sc-3971), and makes each guest a channel sent it to Invited. */
final readonly class GuestMessageNotice implements NotificationTypeInterface, FollowsDeliveryInterface, UsageLineInterface, EventRuleByPayloadInterface, RendersForDeliveryInterface
{
    public const string NAME = 'guests.host_message';

    public function __construct(
        private GuestMessageRepository $guestMessageRepository,
        private GuestRepository $guestRepository,
        private TranslatorInterface $translator,
        private GuestEmailUnsubscribe $guestEmailUnsubscribe,
        private GuestReplyWording $guestReplyWording,
        private SmsNoticeText $smsNoticeText,
        private SmsSenders $smsSenders,
        private WhatsAppNoticeTemplate $whatsAppNoticeTemplate,
        private WhatsAppChangeTemplate $whatsAppChangeTemplate,
        private WhatsAppInvitationTemplate $whatsAppInvitationTemplate,
        private WhatsAppAnswerButtons $whatsAppAnswerButtons,
        private FirstTexts $firstTexts,
        private InvitationWording $invitationWording,
        private EventReplyAddresses $eventReplyAddresses,
        private GuestReach $guestReach,
        private ChangeNoticeWording $changeNoticeWording,
        private UntoldChanges $untoldChanges,
        /** @var Closure(): GuestInvitingInterface resolved only once an invitation has gone, so the registry builds without the guest list it publishes to */
        #[AutowireServiceClosure(GuestInvitingInterface::class)]
        private Closure $guestInvitations,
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
        return NotificationAudienceKind::Guest;
    }

    public function category(): NotificationCategory
    {
        return NotificationCategory::Messages;
    }

    public function priority(): NotificationPriority
    {
        return NotificationPriority::Normal;
    }

    public function channels(): array
    {
        return [NotificationChannel::Email, NotificationChannel::Sms, NotificationChannel::WhatsApp];
    }

    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::HostMessage;
    }

    public function eventRuleFor(array $payload): NotificationEventRule
    {
        $message = $this->message($payload);

        return null !== $message && self::isDeletionNotice($message) ? NotificationEventRule::DeletionNotice : $this->eventRule();
    }

    private static function isDeletionNotice(GuestMessage $message): bool
    {
        return GuestMessageKind::Change === $message->getKind()
            && Iter\any(ChangeLine::kindsOf($message), static fn (string $kind): bool => Iter\contains(ChangeLine::EXEMPT, $kind));
    }

    public function canBeSwitchedOff(): bool
    {
        return false;
    }

    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return null;
    }

    public function carriesCode(): bool
    {
        return false;
    }

    public function supersedesEarlier(): bool
    {
        return false;
    }

    /** GuestReach records the reason when planning the send, so the worker's generic cancellation would hide it. */
    public function reachesSuppressed(): bool
    {
        return true;
    }

    public function usageLine(array $payload): UsageLine
    {
        return UsageLine::Guests;
    }

    public function isGuestMessage(): bool
    {
        return true;
    }

    public function collapseKey(array $payload): ?string
    {
        return null;
    }

    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        return null !== $this->message($payload);
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    /**
     * A change the guest is told whatever the hour: their text is not held for the morning at hand-over (sc-4330).
     *
     * @param array<string, mixed> $payload
     */
    public function goesAtOnce(array $payload, Uuid $recipient, DateTimeImmutable $now): bool
    {
        $message = $this->message($payload);

        return null !== $message
            && GuestMessageKind::Change === $message->getKind()
            && ChangeLine::goesAtOnce(ChangeLine::toldBy($message, $recipient->toRfc4122()), $message->getEvent(), $now);
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        return $this->renderGuestMessage($channel, $recipient, $payloads);
    }

    public function renderForDelivery(NotificationChannel $channel, Recipient $recipient, array $payloads, string $deliveryId): RenderedNotification
    {
        return $this->renderGuestMessage($channel, $recipient, $payloads, $deliveryId);
    }

    /** @param list<array<string, mixed>> $payloads */
    private function renderGuestMessage(NotificationChannel $channel, Recipient $recipient, array $payloads, ?string $deliveryId = null): RenderedNotification
    {
        $message = $this->message($payloads[0]) ?? throw new LogicException('A guest message rendered after it was deleted.');
        $event = $message->getEvent();

        $guest = $this->guestRepository->findOneInEvent($event->getId(), $recipient->id);

        if ($message->isChange() && NotificationChannel::Sms !== $channel) {
            $guest ??= throw new LogicException('A change needs the guest\'s page.');
            $lines = ChangeLine::toldBy($message, $guest->getId()->toRfc4122());
            if ([] === $lines) {
                throw new LogicException('A change with nothing to tell.');
            }

            return NotificationChannel::WhatsApp === $channel
                ? $this->changeWhatsApp($event, $guest, $lines, $recipient->locale)
                : $this->changeNoticeWording->email($event, $guest, $lines, $recipient->locale);
        }

        if ($message->isInvitation()) {
            $guest ??= throw new LogicException('An invitation needs the guest\'s page.');

            return match ($channel) {
                NotificationChannel::Sms => $this->text($message, $guest, $recipient),
                NotificationChannel::WhatsApp => $this->invitationWhatsApp($event, $guest, $recipient->locale, delivery: $deliveryId),
                default => $this->invitationWording->email($event, $guest, $recipient->locale)->withReplyTo($this->eventReplyAddresses->addressOf($event)),
            };
        }

        return match ($channel) {
            NotificationChannel::Sms => $this->text($message, $guest, $recipient),
            NotificationChannel::WhatsApp => $this->whatsAppFor($message, $guest ?? throw new LogicException('A WhatsApp message needs the guest\'s page.'), $recipient),
            default => $this->notice($event, $guest, $recipient->name, $recipient->locale)->withReplyTo($this->eventReplyAddresses->addressOf($event)),
        };
    }

    private function whatsAppFor(GuestMessage $message, Guest $guest, Recipient $recipient): RenderedNotification
    {
        $event = $message->getEvent();

        if (GuestMessageKind::Answer !== $message->getKind()) {
            return $this->whatsApp($event, $guest, $recipient->locale);
        }

        if (null !== $recipient->emailAddress && $this->guestReach->whatsAppSessionOpen($event, $guest->getId(), $recipient->emailAddress)) {
            $token = $guest->getLinkToken() ?? throw new LogicException('A WhatsApp message needs the guest\'s page.');
            $url = Str\trim_right($this->webOrigin, '/') . Guest::PAGE_PATH . $token;
            $body = $this->trans('guest_message.notice.body', ['hosts' => $this->hostsOf($event, $recipient->locale), 'event' => $event->getName()], $recipient->locale);
            $link = $this->trans('guest_message.notice.link', ['label' => $this->trans('guest_message.notice.read', [], $recipient->locale), 'url' => $url], $recipient->locale);

            return new RenderedNotification('', $body . "\n" . $link, whatsAppSession: true, whatsAppRate: WhatsAppCategory::Utility);
        }

        if (!$this->whatsAppNoticeTemplate->available($recipient->locale)) {
            return new RenderedNotification('', '', notSent: DeliveryNotSentReason::WhatsAppNoticeUnavailable);
        }

        return $this->whatsApp($event, $guest, $recipient->locale, rate: WhatsAppCategory::Utility);
    }

    /**
     * The notice as Soirely's approved WhatsApp template (sc-110578): the hosts and the event as its body's parameters, the guest's own link at its button, and never the hosts' text. `body` is its words as WhatsApp shows them.
     *
     * @param bool $preview the button's link stops at the page's path
     */
    public function whatsApp(Event $event, Guest $guest, string $locale, bool $preview = false, ?WhatsAppCategory $rate = null): RenderedNotification
    {
        $hosts = WhatsAppParameter::of($this->hostsOf($event, $locale));
        $name = WhatsAppParameter::of($event->getName());
        $token = $preview ? '…' : ($guest->getLinkToken() ?? throw new LogicException('A WhatsApp message needs the guest\'s page.'));

        return new RenderedNotification(
            $this->trans('guest_message.notice.read', [], $locale),
            $this->trans('guest_message.notice.body', ['hosts' => $hosts, 'event' => $name], $locale),
            whatsApp: new WhatsAppTemplateMessage($this->whatsAppNoticeTemplate->name, $locale, [$hosts, $name], $token),
            whatsAppRate: $rate,
        );
    }

    /** @param bool $preview the button's link stops at the page's path */
    public function invitationWhatsApp(Event $event, Guest $guest, string $locale, bool $preview = false, ?string $delivery = null): RenderedNotification
    {
        $template = $this->whatsAppInvitationTemplate->forGuest(null === $event->getReplyBy(), $locale, $preview);
        $buttons = !$template['answers'] || $preview ? [] : $this->whatsAppAnswerButtons->references($delivery ?? throw new LogicException('An invitation with answers needs its delivery.'));

        return $this->invitationWording->whatsApp($event, $guest, $locale, $template['name'], $template['category'], $preview, $template['answers'], $buttons);
    }

    public function isWhatsAppChange(WhatsAppTemplateMessage $message): bool
    {
        return $message->name === $this->whatsAppChangeTemplate->name;
    }

    public function changeHasUtilityAtHandOver(string $language): ?bool
    {
        return $this->whatsAppChangeTemplate->hasUtilityAtHandOver($language);
    }

    /** @param non-empty-list<ChangeLine> $lines */
    private function changeWhatsApp(Event $event, Guest $guest, array $lines, string $locale): RenderedNotification
    {
        $change = $this->changeNoticeWording->whatsAppParameter($event, $lines, $locale);

        return new RenderedNotification(
            $this->trans('change_notice.open_your_page', [], $locale),
            $change,
            whatsApp: new WhatsAppTemplateMessage(
                $this->whatsAppChangeTemplate->name,
                $locale,
                [$this->hostsOf($event, $locale), $event->getName(), $change],
                button: $guest->getLinkToken() ?? throw new LogicException('A change needs the guest\'s page.'),
                category: WhatsAppCategory::Utility,
            ),
        );
    }

    private function hostsOf(Event $event, string $locale): string
    {
        return [] === $event->getHosts() ? $event->getOrganisation()->getName() : $this->guestReplyWording->names(Vec\values($event->getHosts()), $locale);
    }

    /** The notice as a text (sc-3946); the recipient's address is the mobile number it goes to. */
    private function text(GuestMessage $message, ?Guest $guest, Recipient $recipient): RenderedNotification
    {
        $number = $recipient->emailAddress ?? throw new LogicException('A text needs a number.');
        $guest ??= throw new LogicException('A text needs the guest\'s page.');
        $first = $this->firstTexts->isFirst($message->getEvent()->getOrganisation()->getId(), $number);

        return new RenderedNotification('', $this->smsBody($message->getEvent(), $guest, $recipient->locale, $number, $first, false, $message->getKind(), $message), senderName: $this->smsSenders->to($number)->sender);
    }

    /** Each guest an invitation's email or text was sent to becomes Invited by Soirely's message; a delivery not sent leaves them as they were. WhatsApp reports delivery, so only its Delivered or Read does (sc-45251). */
    public function finished(array $payload, NotificationDeliveryStatus $status, ?Uuid $recipient = null, ?NotificationChannel $channel = null): void
    {
        if (NotificationDeliveryStatus::Sent === $status && NotificationChannel::WhatsApp !== $channel && null !== $recipient) {
            $this->invited($payload, $recipient);
        }
    }

    /** @param array<string, mixed> $payload */
    public function invited(array $payload, Uuid $recipient): void
    {
        $message = $this->message($payload);

        if (null === $message || !$message->isInvitation()) {
            return;
        }

        $guest = $this->guestRepository->findOneInEvent($message->getEvent()->getId(), $recipient);

        if (null !== $guest && null === $guest->getHost()) {
            ($this->guestInvitations)()->byMessage($guest);
        }
    }

    /** The invitation one guest would get, as the preview shows it (sc-3971): its email, and its text when they have a mobile number. */
    public function invitationPreview(Event $event, Guest $guest, string $locale): RenderedNotification
    {
        return $this->invitationWording->email($event, $guest, $locale, preview: true);
    }

    /** The text one guest with a mobile number would get, as the preview shows it: the guest's own links stop at their path, and the count is of the text as it would be sent (sc-3946). */
    /** @param ?list<ChangeLine> $lines */
    public function smsPreview(Event $event, Guest $guest, string $locale, GuestMessageKind $kind = GuestMessageKind::Message, ?GuestMessage $message = null, ?array $lines = null, ?string $number = null): ?SmsPreview
    {
        $number ??= $guest->getMobile();

        if (null === $number || '' === $number) {
            return null;
        }

        $first = $this->firstTexts->isFirst($event->getOrganisation()->getId(), $number);
        $sent = $this->smsBody($event, $guest, $locale, $number, $first, false, $kind, $message, $lines);

        return new SmsPreview($this->smsBody($event, $guest, $locale, $number, $first, true, $kind, $message, $lines), SmsSegmentCounter::count($sent), $first);
    }

    /**
     * @param list<Guest> $guests
     *
     * @return array<string, string> by guest id, the text Try SMS instead would send each one with a mobile number about the message, their own link whole: what Tell on WhatsApp writes in the host's WhatsApp (sc-115363)
     */
    public function smsTexts(GuestMessage $message, array $guests): array
    {
        $event = $message->getEvent();
        $numbered = Vec\filter($guests, static fn (Guest $guest): bool => null !== $guest->getMobile() && '' !== $guest->getMobile());
        $first = $this->firstTexts->among($event->getOrganisation()->getId(), Vec\map($numbered, static fn (Guest $guest): string => (string) $guest->getMobile()));
        $texts = [];

        foreach ($numbered as $guest) {
            $number = (string) $guest->getMobile();
            $texts[$guest->getId()->toRfc4122()] = $this->smsBody($event, $guest, GuestLanguage::forMessage($guest), $number, $first[$number] ?? true, false, $message->getKind(), $message);
        }

        return $texts;
    }

    /** @param ?list<ChangeLine> $lines */
    private function smsBody(Event $event, Guest $guest, string $locale, string $number, bool $first, bool $preview, GuestMessageKind $kind = GuestMessageKind::Message, ?GuestMessage $message = null, ?array $lines = null): string
    {
        if (GuestMessageKind::Invitation === $kind) {
            return $this->invitationWording->text($event, $guest, $locale, $this->smsSenders->to($number), $first, $preview);
        }

        if (GuestMessageKind::Change === $kind) {
            $lines ??= null === $message ? $this->untoldChanges->forGuest($event, $guest->getId()->toRfc4122()) : ChangeLine::toldBy($message, $guest->getId()->toRfc4122());

            return $this->changeNoticeWording->text($event, $guest, [] === $lines ? throw new LogicException('A change with nothing to tell.') : $lines, $locale, $this->smsSenders->to($number), $first, $preview);
        }

        $token = $guest->getLinkToken() ?? throw new LogicException('A text needs the guest\'s page.');
        $hosts = [] === $event->getHosts() ? $event->getOrganisation()->getName() : $this->guestReplyWording->names(Vec\values($event->getHosts()), $locale);
        $origin = Str\trim_right($this->webOrigin, '/');
        $stopToken = $preview ? '…' : $this->guestEmailUnsubscribe->token($guest->getId(), $event->getOrganisation()->getId(), GuestChannel::Texts);

        return $this->smsNoticeText->of($hosts, $event->getName(), $origin . Guest::PAGE_PATH . ($preview ? '…' : $token), $locale, $this->smsSenders->to($number), $first, $origin . GuestEmailUnsubscribe::TEXTS_PAGE . $stopToken);
    }

    /**
     * The email that tells one guest, as sent and as the preview shows it (sc-3960): {greeting} is their Greet as or full name, {hosts} the event's hosts in their language.
     *
     * @param bool $preview the link stops at the page's path, since the guest's own link is not the writer's to see
     */
    public function notice(Event $event, ?Guest $guest, string $name, string $locale, bool $preview = false): RenderedNotification
    {
        $hosts = [] === $event->getHosts() ? $event->getOrganisation()->getName() : $this->guestReplyWording->names(Vec\values($event->getHosts()), $locale);
        $token = $guest?->getLinkToken();
        $link = null === $token ? null : Str\trim_right($this->webOrigin, '/') . Guest::PAGE_PATH . ($preview ? '…' : $token);
        $subject = $this->trans('guest_message.notice.subject', ['event' => $event->getName(), 'hosts' => $hosts], $locale);

        $lines = [
            $this->trans('guest_message.notice.dear', ['greeting' => $guest?->greeting() ?? $name], $locale),
            '',
            $this->trans('guest_message.notice.body', ['hosts' => $hosts, 'event' => $event->getName()], $locale),
        ];

        if (null !== $link) {
            $lines[] = '';
            $lines[] = $this->trans('guest_message.notice.link', ['label' => $this->trans('guest_message.notice.read', [], $locale), 'url' => $link], $locale);
        }

        $lines[] = '';
        $lines[] = $this->trans('guest_message.notice.page_reply', ['hosts' => $hosts], $locale);

        if (null !== $guest) {
            $lines[] = '';
            $lines[] = $this->trans('guest_message.notice.link', ['label' => $this->trans('guest_message.notice.unsubscribe_label', ['organisation' => $event->getOrganisation()->getName()], $locale), 'url' => $preview ? Str\trim_right($this->webOrigin, '/') . GuestEmailUnsubscribe::PAGE . '…' : $this->guestEmailUnsubscribe->url($guest)], $locale);
        }

        return new RenderedNotification(
            $subject,
            Str\join($lines, "\n"),
            unsubscribe: null === $guest ? null : $this->guestEmailUnsubscribe->url($guest),
            senderName: $this->trans('guest_message.notice.from', ['organisation' => $event->getOrganisation()->getName()], $locale),
        );
    }

    /** @param array<string, mixed> $payload */
    private function message(array $payload): ?GuestMessage
    {
        $id = Type\string()->coerce($payload['message'] ?? '');

        return Uuid::isValid($id) ? $this->guestMessageRepository->find($id) : null;
    }

    /** @param array<string, mixed> $parameters */
    private function trans(string $key, array $parameters, string $locale): string
    {
        return $this->translator->trans($key, $parameters, 'messages', $locale);
    }
}
