<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\Interfaces\ReplacesBellContextInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Entity\CreditsWarning;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Dict;
use Psl\Str;
use Psl\Type;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Not enough credits for an automatic message (sc-163882): a Messages item in the bell, with push and email as the member's Messages switches have them, to whoever manages billing and to the member who made the event live. */
final readonly class CreditsWarningNotice implements ReplacesBellContextInterface
{
    public const string NAME = 'messages.credits_warning';

    public const string BILLING = 'billing';

    public const string MADE_LIVE = 'madeLive';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SendDate $sendDate,
        private TranslatorInterface $translator,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    /** @return array<string, mixed> */
    public static function payload(Uuid $warningId, string $reader): array
    {
        return ['warningId' => $warningId->toRfc4122(), 'reader' => $reader];
    }

    public function name(): string
    {
        return self::NAME;
    }

    public function audienceKind(): NotificationAudienceKind
    {
        return NotificationAudienceKind::Member;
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
        return [NotificationChannel::InApp, NotificationChannel::Push, NotificationChannel::Email];
    }

    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::Automatic;
    }

    public function canBeSwitchedOff(): bool
    {
        return true;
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

    public function reachesSuppressed(): bool
    {
        return false;
    }

    public function isGuestMessage(): bool
    {
        return false;
    }

    public function collapseKey(array $payload): ?string
    {
        return null;
    }

    /** A cleared warning tells nobody. */
    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        $warning = $this->warning(self::shape($payload)['warningId']);

        return null !== $warning && null === $warning->getClearedAt();
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $shape = self::shape($payloads[0]);
        $warning = $this->warning($shape['warningId']) ?? throw new LogicException('A credits warning rendered after it was removed.');
        $event = $warning->getEvent();
        $locale = $recipient->locale;
        $message = $this->trans(BeforeYouComes::ROW === $warning->getAutomaticMessage() ? 'credits_warning.message.before_you_come' : 'credits_warning.message.reminders', [], $locale);
        $date = $this->sendDate->words($warning->getSendsAt(), $event->getTimeZone(), $locale);
        $title = $this->trans('credits_warning.title', ['message' => $message], $locale);
        $messages = '/app/events/' . $event->getId()->toRfc4122() . '/messages';

        if (NotificationChannel::Email !== $channel) {
            $line = $this->bellLine($warning, $locale);

            return new RenderedNotification($title, $line, [$line], $messages);
        }

        $billing = self::BILLING === $shape['reader'];
        $organisation = $event->getOrganisation();
        $origin = Str\trim_right($this->webOrigin, '/');
        $link = $billing
            ? ['label' => $this->trans('credits_warning.email.add_credits', [], $locale), 'url' => $origin . '/app/settings/plan-and-billing?organisation=' . $organisation->getId()->toRfc4122()]
            : ['label' => $this->trans('credits_warning.email.open_messages', [], $locale), 'url' => $origin . $messages];

        $body = Str\join([
            $this->trans('credits_warning.email.heading', [], $locale),
            '',
            $this->trans('credits_warning.email.body', ['message' => $message, 'event' => $event->getName(), 'date' => $date, 'count' => $warning->getCredits()], $locale),
            $this->trans($billing ? 'credits_warning.email.then_billing' : 'credits_warning.email.then_other', [], $locale),
            '',
            $this->trans('payment_reminder.email.link', $link, $locale),
            '',
            $billing
                ? $this->trans('credits_warning.email.footer.billing', ['organisation' => $organisation->getName()], $locale)
                : $this->trans('credits_warning.email.footer.madeLive', ['event' => $event->getName(), 'organisation' => $organisation->getName()], $locale),
        ], "\n");

        return new RenderedNotification(
            $this->trans('credits_warning.email.subject', ['message' => $message, 'event' => $event->getName()], $locale),
            $body,
            headed: true,
            preview: $this->trans('credits_warning.email.preview', ['date' => $date], $locale),
        );
    }

    /** The bell item's line, which the checker writes again when the send's date moves. */
    public function bellLine(CreditsWarning $warning, string $locale): string
    {
        $event = $warning->getEvent();

        return $this->trans('credits_warning.bell_line', ['event' => $event->getName(), 'date' => $this->sendDate->words($warning->getSendsAt(), $event->getTimeZone(), $locale)], $locale);
    }

    private function warning(string $id): ?CreditsWarning
    {
        return Uuid::isValid($id) ? $this->entityManager->find(CreditsWarning::class, Uuid::fromString($id)) : null;
    }

    /** @param array<string, mixed> $parameters */
    private function trans(string $key, array $parameters, string $locale): string
    {
        return $this->translator->trans($key, $parameters, 'messages', $locale);
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return array{warningId: string, reader: string}
     */
    private static function shape(array $payload): array
    {
        return Type\shape(['warningId' => Type\string(), 'reader' => Type\string()])->coerce(Dict\select_keys($payload, ['warningId', 'reader']));
    }
}
