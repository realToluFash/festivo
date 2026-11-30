<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Model\WhatsAppAgreement;
use App\Entity\Guest;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\GuestChannel;
use App\Enum\WhatsAppConsentHow;
use App\Enum\WhatsAppConsentSource;
use App\Http\Exception\ApiException;
use App\Locale\SupportedLocales;
use App\Locale\VisibleText;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Str;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * A guest's agreement to an organisation's WhatsApp (sc-3950), per number as an opt-out is. It is in force from its record until the number is opted out; the guest's own agreement lifts an opt-out, and a host's record never does.
 */
final readonly class WhatsAppConsents
{
    private const int WORDS_MAXIMUM = 400;

    public function __construct(
        private Connection $connection,
        private GuestSuppressions $guestSuppressions,
        private ClockInterface $clock,
        private TranslatorInterface $translator,
    ) {
    }

    /** @return Type\TypeInterface<array{label: string, line: string, language: string}> the words beside the box or the switch, exactly as the guest saw them */
    public static function shown(): Type\TypeInterface
    {
        return Type\shape(['label' => Type\string(), 'line' => Type\string(), 'language' => Type\string()]);
    }

    public function inForce(Guest $guest): ?WhatsAppAgreement
    {
        $number = self::number($guest);
        $organisation = $guest->getEvent()->getOrganisation()->getId();

        if (null === $number || null !== $this->guestSuppressions->since($organisation, GuestChannel::WhatsApp, $number)) {
            return null;
        }

        $row = $this->connection->fetchAssociative(
            'SELECT source, how, recorded_by_name, recorded_at FROM guest_whatsapp_consents WHERE organisation_id = :organisation AND number_hash = :hash ORDER BY recorded_at DESC, id DESC LIMIT 1',
            ['organisation' => $organisation->toRfc4122(), 'hash' => $this->guestSuppressions->hashOf($number)],
        );

        if (false === $row) {
            return null;
        }

        return new WhatsAppAgreement(
            new DateTimeImmutable(Type\string()->coerce($row['recorded_at'])),
            WhatsAppConsentSource::from(Type\string()->coerce($row['source'])),
            WhatsAppConsentHow::tryFrom(Type\nullable(Type\string())->coerce($row['how']) ?? ''),
            Type\nullable(Type\string())->coerce($row['recorded_by_name']),
        );
    }

    /** The guest page's tick shows to a guest with a number and no agreement in force: never agreed, or stopped since. */
    public function offered(Guest $guest): bool
    {
        return null !== self::number($guest) && null === $this->inForce($guest);
    }

    /**
     * The guest's own word, with the words they agreed to as shown: it lifts an opt-out, and an agreement already in force records nothing more. Refused 422 without the words or in a language Soirely does not show.
     *
     * @param array{label: string, line: string, language: string} $shown
     */
    public function byGuest(Guest $guest, WhatsAppConsentSource $source, array $shown): void
    {
        $this->assertShown($shown);
        $number = self::number($guest);

        if (null === $number) {
            return;
        }

        $this->guestSuppressions->lift($guest->getEvent()->getOrganisation()->getId(), GuestChannel::WhatsApp, $number);

        if (null === $this->inForce($guest)) {
            $this->insert($guest, $number, $source, null, null, Str\trim($shown['label']), Str\trim($shown['line']), SupportedLocales::narrow($shown['language']));
        }
    }

    /** What the guest told a host, refused 409 once the number is opted out, since only the guest can agree again. */
    public function byHost(Guest $guest, User $by, WhatsAppConsentHow $how): void
    {
        $number = self::number($guest);

        if (null === $number) {
            return;
        }

        if (null !== $this->guestSuppressions->since($guest->getEvent()->getOrganisation()->getId(), GuestChannel::WhatsApp, $number)) {
            throw new ApiException(ErrorCode::WhatsAppOptedOut, 'guest.whatsapp_opted_out');
        }

        if (null === $this->inForce($guest)) {
            $this->insert($guest, $number, WhatsAppConsentSource::Host, $how, $by, null, null, null);
        }
    }

    /** @param array{label: string, line: string, language: string} $shown */
    public function assertShown(array $shown): void
    {
        $blank = static fn (string $words): bool => '' === Str\trim($words) || VisibleText::tooLong($words, self::WORDS_MAXIMUM);

        if ($blank($shown['label']) || $blank($shown['line']) || !SupportedLocales::supports($shown['language'])) {
            throw ApiException::validation([[
                'propertyPath' => 'whatsApp',
                'message' => $this->translator->trans('validation.whatsapp_consent_words'),
                'code' => ErrorCode::ValidationFailed->value,
            ]]);
        }
    }

    public static function number(Guest $guest): ?string
    {
        $number = $guest->getMobile();

        return null === $number || '' === Str\trim($number) ? null : $number;
    }

    private function insert(Guest $guest, string $number, WhatsAppConsentSource $source, ?WhatsAppConsentHow $how, ?User $by, ?string $label, ?string $line, ?string $language): void
    {
        $this->connection->insert('guest_whatsapp_consents', [
            'id' => Uuid::v7()->toRfc4122(),
            'organisation_id' => $guest->getEvent()->getOrganisation()->getId()->toRfc4122(),
            'number_hash' => $this->guestSuppressions->hashOf($number),
            'guest_id' => $guest->getId()->toRfc4122(),
            'source' => $source->value,
            'how' => $how?->value,
            'recorded_by_id' => $by?->getId()->toRfc4122(),
            'recorded_by_name' => $by?->getName(),
            'label' => $label,
            'line' => $line,
            'language' => $language,
            'recorded_at' => $this->clock->now(),
        ], ['recorded_at' => Types::DATETIME_IMMUTABLE]);
    }
}
