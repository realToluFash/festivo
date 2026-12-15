<?php

declare(strict_types=1);

namespace App\Domain\Billing\Support\Mail;

use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\User\Mail\UserMailer;
use App\Entity\SupportOverride;
use App\Entity\User;
use App\Enum\CatalogueLimit;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Locale\LocaleNumbers;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Str;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** An organisation's owners hear when support starts an override, 3 days before it ends, and when support ends it early (sc-147454): Account & security email, on the one queue (sc-4332). */
final readonly class SupportOverrideNotice implements NotificationTypeInterface
{
    public const string NAME = 'billing.support_override';

    public const string STARTED = 'started';

    public const string ENDING = 'ending';

    public const string ENDED = 'ended';

    private const string STORAGE = 'limit.' . CatalogueLimit::StorageBytes->value;

    public function __construct(
        private UserMailer $userMailer,
        private EntityManagerInterface $entityManager,
        private LocaleNumbers $localeNumbers,
        private string $webOrigin,
    ) {
    }

    /** @return array<string, mixed> */
    public static function payload(string $email, SupportOverride $override): array
    {
        $organisation = $override->getOrganisation();

        return [
            'email' => $email,
            'override' => $override->getId()->toRfc4122(),
            'organisation' => $organisation->getName(),
            'organisationId' => $organisation->getId()->toRfc4122(),
            'what' => self::what($override),
            'value' => $override->getValue(),
            'endsAt' => $override->getEndsAt()->format(\DATE_ATOM),
        ];
    }

    /** The catalogue key it lifts, as `limit.email` or `feature.branding`. */
    public static function what(SupportOverride $override): string
    {
        $limit = $override->getLimit();

        return null === $limit ? 'feature.' . ($override->getFeature()?->value ?? '') : 'limit.' . $limit->value;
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
        return NotificationCategory::AccountSecurity;
    }

    public function priority(): NotificationPriority
    {
        return NotificationPriority::Info;
    }

    public function channels(): array
    {
        return [NotificationChannel::Email];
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

    /** The reminder is not sent for an override support has already ended. */
    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        $notice = self::shape($payload);

        if (self::ENDING !== $notice['email']) {
            return true;
        }

        $override = $this->entityManager->find(SupportOverride::class, Uuid::fromString($notice['override']));

        return null !== $override && null === $override->getEndedAt();
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $notice = self::shape($payloads[0]);
        $owner = $this->entityManager->find(User::class, $recipient->id) ?? throw new LogicException('A recipient is an account.');
        $locale = $recipient->locale;
        $prefix = 'supportOverride.' . $notice['email'];
        $named = [
            '{organisation}' => $notice['organisation'],
            '{what}' => $this->userMailer->line('supportOverride.what.' . $notice['what'], $locale),
        ];
        $lastMinute = new DateTimeImmutable($notice['endsAt'])->modify('-1 minute');
        $value = match (true) {
            null === $notice['value'] => $this->userMailer->line('supportOverride.on', $locale),
            self::STORAGE === $notice['what'] => $this->localeNumbers->size($notice['value'], $locale),
            default => $this->userMailer->line('supportOverride.amount', $locale, ['amount' => $notice['value']]),
        };

        return new RenderedNotification($this->userMailer->line($prefix . '.subject', $locale, $named), Str\join([
            $this->userMailer->line($prefix . '.body', $locale, [...$named, '{value}' => $value, '{ends}' => $this->userMailer->deadline($lastMinute, $owner, $locale)]),
            $this->userMailer->line($prefix . (null === $notice['value'] ? '.after.feature' : '.after'), $locale, $named),
            $this->userMailer->line('supportOverride.see', $locale, ['{link}' => Str\trim_right($this->webOrigin, '/') . '/app/settings/plan-and-billing?organisation=' . $notice['organisationId']]),
            '--',
            $this->userMailer->line('supportOverride.footer', $locale, $named),
        ], "\n\n"));
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return array{email: string, override: string, organisation: string, organisationId: string, what: string, value: ?int, endsAt: string}
     */
    private static function shape(array $payload): array
    {
        return Type\shape([
            'email' => Type\string(),
            'override' => Type\string(),
            'organisation' => Type\string(),
            'organisationId' => Type\string(),
            'what' => Type\string(),
            'value' => Type\nullable(Type\int()),
            'endsAt' => Type\string(),
        ])->coerce($payload);
    }
}
