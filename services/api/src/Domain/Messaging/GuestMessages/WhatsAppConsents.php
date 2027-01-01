<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Interfaces\NumberTextsInterface;
use App\Domain\Messaging\Model\WhatsAppAgreement;
use App\Entity\Guest;
use App\Entity\User;
use App\Enum\DeliveryNotSentReason;
use App\Enum\ErrorCode;
use App\Enum\GuestChannel;
use App\Enum\GuestSuppressionReason;
use App\Enum\WhatsAppConsentHow;
use App\Enum\WhatsAppConsentSource;
use App\Http\Exception\ApiException;
use App\Locale\SupportedLocales;
use App\Locale\VisibleText;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireIterator;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A guest's agreement to an organisation's WhatsApp (sc-3950), per number as an opt-out is: in force from its record until the number opts out. */
final readonly class WhatsAppConsents
{
    private const int WORDS_MAXIMUM = 400;

    public function __construct(
        private Connection $connection,
        private GuestSuppressions $guestSuppressions,
        private ClockInterface $clock,
        private TranslatorInterface $translator,
        /** @var iterable<NumberTextsInterface> */
        #[AutowireIterator(NumberTextsInterface::TAG)]
        private iterable $numberTexts,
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

    /**
     * @param list<string> $numbers
     *
     * @return array<string, true> those of them with an agreement on record, keyed as given: whether it is in force depends on an opt-out, which the caller reads beside it
     */
    public function recordedAmong(Uuid $organisation, array $numbers): array
    {
        if ([] === $numbers) {
            return [];
        }

        $byHash = Dict\from_keys($numbers, $this->guestSuppressions->hashOf(...));
        $recorded = Dict\flip(Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT DISTINCT number_hash FROM guest_whatsapp_consents WHERE organisation_id = :organisation AND number_hash IN (:hashes)',
            ['organisation' => $organisation->toRfc4122(), 'hashes' => Vec\values($byHash)],
            ['hashes' => ArrayParameterType::STRING],
        )));

        return Dict\map(Dict\filter($byHash, static fn (string $hash): bool => isset($recorded[$hash])), static fn (): bool => true);
    }

    /** Why the number may not be sent this organisation's WhatsApp now, read again just before each one goes; null when it may. */
    public function refusal(Uuid $organisation, string $number): ?DeliveryNotSentReason
    {
        return match (true) {
            [] !== $this->guestSuppressions->among($organisation, GuestChannel::WhatsApp, [$number]) => DeliveryNotSentReason::OptedOut,
            [] === $this->recordedAmong($organisation, [$number]) => DeliveryNotSentReason::NoWhatsAppConsent,
            default => null,
        };
    }

    /**
     * STOP covers organisations that know the number, including sessions opened without consent (sc-3976).
     *
     * @param ?DateTimeImmutable $at when it was sent, for one applied later (sc-206510): what the guest agreed to or signed up for since then stands
     */
    public function stopEverywhere(string $number, ?DateTimeImmutable $at = null): void
    {
        $organisations = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            <<<'SQL'
                SELECT organisation_id FROM guest_whatsapp_consents WHERE number_hash = :hash
                UNION
                SELECT e.organisation_id
                FROM guests g
                JOIN events e ON e.id = g.event_id AND e.deleted_at IS NULL
                WHERE g.mobile = :number AND g.removed_at IS NULL
                SQL,
            ['hash' => $this->guestSuppressions->hashOf($number), 'number' => $number],
        ));
        $agreedSince = null === $at ? [] : $this->guestAgreedSince($number, $at);

        foreach (Vec\filter($organisations, static fn (string $organisation): bool => !Iter\contains($agreedSince, $organisation)) as $organisation) {
            $this->guestSuppressions->suppress(Uuid::fromString($organisation), GuestChannel::WhatsApp, $number, GuestSuppressionReason::OptedOut, $at);
        }

        foreach ($this->numberTexts as $texts) {
            $texts->stopped($number, $at);
        }
    }

    public function offered(Guest $guest): bool
    {
        return null !== self::number($guest) && null === $this->inForce($guest);
    }

    /** @param array{label: string, line: string, language: string} $shown the guest's own word lifts an opt-out and, unless one is in force, records a new agreement */
    public function byGuest(Guest $guest, WhatsAppConsentSource $source, array $shown): void
    {
        $this->assertShown($shown);
        $number = self::number($guest);

        if (null === $number) {
            return;
        }

        $this->serialised($guest, $number, function () use ($guest, $number, $source, $shown): void {
            $inForce = $this->inForce($guest);
            $this->guestSuppressions->lift($guest->getEvent()->getOrganisation()->getId(), GuestChannel::WhatsApp, $number);

            if (null === $inForce) {
                $this->insert($guest, $number, $source, null, null, Str\trim($shown['label']), Str\trim($shown['line']), SupportedLocales::narrow($shown['language']));
            }
        });
    }

    /** Refused 409 once the number is opted out: only the guest can agree again. */
    public function byHost(Guest $guest, User $by, WhatsAppConsentHow $how): void
    {
        $number = self::number($guest);

        if (null === $number) {
            return;
        }

        $this->serialised($guest, $number, function () use ($guest, $number, $by, $how): void {
            if (null !== $this->guestSuppressions->since($guest->getEvent()->getOrganisation()->getId(), GuestChannel::WhatsApp, $number)) {
                throw new ApiException(ErrorCode::WhatsAppOptedOut, 'guest.whatsapp_opted_out');
            }

            if (null === $this->inForce($guest)) {
                $this->insert($guest, $number, WhatsAppConsentSource::Host, $how, $by, null, null, null);
            }
        });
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

    /** @return list<string> the organisations the guest, not a host, let write to the number after then */
    private function guestAgreedSince(string $number, DateTimeImmutable $at): array
    {
        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT DISTINCT organisation_id FROM guest_whatsapp_consents WHERE number_hash = :hash AND source <> :host AND recorded_at > :at',
            ['hash' => $this->guestSuppressions->hashOf($number), 'host' => WhatsAppConsentSource::Host->value, 'at' => $at],
            ['at' => Types::DATETIME_IMMUTABLE],
        ));
    }

    /** One agreement per number: two sends at once would both find none in force and both record one. */
    private function serialised(Guest $guest, string $number, callable $record): void
    {
        $this->connection->transactional(function () use ($guest, $number, $record): void {
            $this->connection->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))', [
                'key' => 'whatsapp-consent:' . $guest->getEvent()->getOrganisation()->getId()->toRfc4122() . ':' . $this->guestSuppressions->hashOf($number),
            ]);
            $record();
        });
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
