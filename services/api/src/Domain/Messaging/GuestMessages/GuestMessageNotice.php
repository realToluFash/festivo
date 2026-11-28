<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\GuestReplies\GuestReplyWording;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\Sms\SmsNoticeText;
use App\Domain\Messaging\Sms\SmsSenders;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Enum\GuestChannel;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Repository\GuestMessageRepository;
use App\Repository\GuestRepository;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use LogicException;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Soirely's notice that the hosts have written, with the guest's own link (sc-3942): never the Subject or the Message, which go only on the guest's page. */
final readonly class GuestMessageNotice implements NotificationTypeInterface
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
        private Connection $connection,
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
        return [NotificationChannel::Email, NotificationChannel::Sms];
    }

    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::HostMessage;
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

    /** Which addresses a guest's message skips is decided per organisation and per guest when it is queued (GuestReach), not by the account-wide list. */
    public function reachesSuppressed(): bool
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

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $message = $this->message($payloads[0]) ?? throw new LogicException('A guest message rendered after it was deleted.');
        $event = $message->getEvent();

        $guest = $this->guestRepository->findOneInEvent($event->getId(), $recipient->id);

        return NotificationChannel::Sms === $channel
            ? $this->text($message, $guest, $recipient)
            : $this->notice($event, $guest, $recipient->name, $recipient->locale);
    }

    /** The notice as a text (sc-3946); the recipient's address is the mobile number it goes to. */
    private function text(GuestMessage $message, ?Guest $guest, Recipient $recipient): RenderedNotification
    {
        $event = $message->getEvent();
        $number = $recipient->emailAddress ?? throw new LogicException('A text needs a number.');
        $token = $guest?->getLinkToken() ?? throw new LogicException('A text needs the guest\'s page.');
        $hosts = [] === $event->getHosts() ? $event->getOrganisation()->getName() : $this->guestReplyWording->names(Vec\values($event->getHosts()), $recipient->locale);
        $origin = Str\trim_right($this->webOrigin, '/');
        $from = $this->smsSenders->to($number);
        $stopLink = $origin . GuestEmailUnsubscribe::TEXTS_PAGE . $this->guestEmailUnsubscribe->token($guest->getId(), $event->getOrganisation()->getId(), GuestChannel::Texts);
        $body = $this->smsNoticeText->of($hosts, $event->getName(), $origin . Guest::PAGE_PATH . $token, $recipient->locale, $from, !$this->textedBefore($message, $recipient, $number), $stopLink);

        return new RenderedNotification('', $body, senderName: $from->sender);
    }

    /** Texts held for quiet hours count, but only those queued before this one. */
    private function textedBefore(GuestMessage $message, Recipient $recipient, string $number): bool
    {
        return false !== $this->connection->fetchOne(
            <<<'SQL'
                SELECT 1
                FROM notification_deliveries d
                JOIN events e ON e.id = d.event_id
                LEFT JOIN notification_deliveries own
                    ON own.type = d.type AND own.source_id = :message AND own.recipient_kind = d.recipient_kind AND own.recipient_id = :recipient AND own.channel = d.channel
                WHERE d.channel = :sms AND d.address = :number AND e.organisation_id = :organisation
                    AND (d.status = :sent OR (d.status = :pending AND own.id IS NOT NULL AND (d.created_at, d.id) < (own.created_at, own.id)))
                LIMIT 1
                SQL,
            [
                'sms' => NotificationChannel::Sms->value,
                'number' => $number,
                'sent' => NotificationDeliveryStatus::Sent->value,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'organisation' => $message->getEvent()->getOrganisation()->getId()->toRfc4122(),
                'message' => $message->getId()->toRfc4122(),
                'recipient' => $recipient->id->toRfc4122(),
            ],
        );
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
        $lines[] = $this->trans('guest_message.notice.footer', ['hosts' => $hosts], $locale);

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
