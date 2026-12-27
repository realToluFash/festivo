<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Domain\Billing\Meter\Exception\ReservationRefused;
use App\Domain\Billing\Meter\Exception\Unpriced;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UnitPricer;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\RunOfShow\Cue\OwnerCues;
use App\Domain\RunOfShow\Screen\ScreenSignal;
use App\Domain\User\Phone\PhoneNumberParser;
use App\Domain\User\Verification\ContactVerifier;
use App\Domain\User\Verification\PhoneCodeChannels;
use App\Domain\User\Verification\PhoneCodeDispatch;
use App\Domain\User\Verification\ResendCooldown;
use App\Domain\User\Verification\VerificationCodeIssuer;
use App\Entity\CueText;
use App\Entity\CueTextCode;
use App\Entity\CueTextNumber;
use App\Entity\EventLink;
use App\Entity\VerificationChallenge;
use App\Enum\ErrorCode;
use App\Enum\GuestChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\PriceGap;
use App\Http\AfterResponse;
use App\Http\Exception\ApiException;
use App\Locale\SupportedLocales;
use App\Repository\CueTextCodeRepository;
use App\Repository\CueTextNumberRepository;
use App\Repository\CueTextRepository;
use App\Repository\VerificationChallengeRepository;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;

/** "Text me 10 minutes before I'm on" on a cue link (sc-14611): one number per link, proved by sc-62's code, on the organisation's credits. */
final readonly class CueTexts
{
    public const int LEAD_MINUTES = 10;

    public const int CODES_A_DAY = 5;

    public const int CODES_A_LINK = 10;

    public function __construct(
        private CueTextNumberRepository $cueTextNumberRepository,
        private CueTextCodeRepository $cueTextCodeRepository,
        private CueTextRepository $cueTextRepository,
        private VerificationChallengeRepository $verificationChallengeRepository,
        private VerificationCodeIssuer $verificationCodeIssuer,
        private ContactVerifier $contactVerifier,
        private ResendCooldown $resendCooldown,
        private PhoneCodeDispatch $phoneCodeDispatch,
        private PhoneCodeChannels $phoneCodeChannels,
        private PhoneNumberParser $phoneNumberParser,
        private GuestSuppressions $guestSuppressions,
        private CueCodeCharges $cueCodeCharges,
        private CueTextUses $cueTextUses,
        private CueTextRefusals $cueTextRefusals,
        private CueTextQueue $cueTextQueue,
        private UsageMeter $usageMeter,
        private UnitPricer $unitPricer,
        private OwnerCues $ownerCues,
        private ScreenSignal $screenSignal,
        private AfterResponse $afterResponse,
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    /** @return array<string, mixed> never the number itself, only its country code and last four digits */
    public function state(EventLink $link): array
    {
        $now = $this->clock->now();
        $on = $this->cueTextNumberRepository->findOnFor($link);
        $pending = $this->cueTextNumberRepository->findPendingFor($link);
        $newest = $this->cueTextCodeRepository->findNewestFor($link);
        $texts = null === $on ? [] : Vec\filter($this->cueTextRepository->findFor($on), static fn (CueText $text): bool => null !== $text->getItem());
        $waiting = null === $on ? [] : $this->cueTextQueue->waiting($on);
        $byItem = [];

        foreach ($texts as $text) {
            $wait = $waiting[$text->getId()->toRfc4122()] ?? null;
            $byItem[$text->getItem()?->getId()->toRfc4122() ?? ''] = match (true) {
                null === $wait => self::textState($text),
                $wait['tooLate'] => 'none',
                default => 'waiting',
            };
        }

        $cues = Vec\map(
            Vec\filter($this->ownerCues->of($link, $now), static fn (array $cue): bool => !$cue['running']),
            static fn (array $cue): array => [
                'id' => $cue['item']->getId()->toRfc4122(),
                'title' => $cue['item']->getTitle(),
                'startsAt' => $cue['startsAt']->format(\DATE_ATOM),
                'text' => $byItem[$cue['item']->getId()->toRfc4122()] ?? null,
            ],
        );
        $event = $link->getEvent();

        return [
            'cues' => $cues,
            'running' => Iter\any($this->ownerCues->of($link, $now), static fn (array $cue): bool => $cue['running']),
            'country' => $event->getVenueCountryCode() ?? $event->getOrganisation()->getCountryCode(),
            'host' => $event->getOrganisation()->getName(),
            'on' => null === $on ? null : ['number' => $on->masked(), 'channel' => $on->getChannel()?->value],
            'code' => null === $pending ? null : $this->codeState($pending, $newest, null !== $on),
            'refused' => null === $pending && $this->isStillRefused($link, $newest) ? 'credits' : null,
        ];
    }

    /** @return array<string, mixed> */
    public static function previewState(): array
    {
        return ['cues' => [], 'running' => false, 'country' => null, 'host' => null, 'on' => null, 'code' => null, 'refused' => null, 'preview' => true];
    }

    public function whatsAppFirst(string $country): bool
    {
        return GuestChannel::WhatsApp === $this->firstChannel(Str\uppercase($country));
    }

    /** Refused with nothing sent: over a cap, a number stopped on the code's first channel, a country no text can be priced for (sc-148721), or credits short of the code and a text per cue. */
    public function sendCode(EventLink $link, string $typed, string $countryCode, string $locale): void
    {
        $phone = $this->phoneNumberParser->parse($typed, $countryCode);
        $this->refuseOverCaps($link);
        $on = $this->cueTextNumberRepository->findOnFor($link);
        $channel = $this->firstChannel($phone->countryCode);
        $organisation = $link->getEvent()->getOrganisation()->getId();

        if (null !== $this->guestSuppressions->since($organisation, $channel, $phone->number)) {
            throw self::textsRefused('cue_texts.number_stopped');
        }

        $this->refuseUncovered($link, $channel, $phone->countryCode, $locale, $on);
        $this->erasePending($link);

        $number = new CueTextNumber($link, $phone->number, $phone->countryCode, $locale);

        // The code must go by the channel it is priced and held on.
        if (GuestChannel::Texts === $channel && $this->phoneCodeChannels->whatsAppFirst($phone->countryCode)) {
            $number->chooseCodesByText();
        }

        $this->entityManager->persist($number);
        $this->clearRefusal($link);
        $this->send($link, $number, $channel);
    }

    public function resend(EventLink $link): void
    {
        $number = $this->cueTextNumberRepository->findPendingFor($link) ?? throw ApiException::conflict('code.expired');
        $left = $this->resendCooldown->secondsLeftFor($number);

        if ($left > 0) {
            throw new ApiException(ErrorCode::TooManyAttempts, 'code.wait', [], null, ['Retry-After' => (string) $left]);
        }

        $this->refuseOverCaps($link);
        $channel = $number->wantsCodesByText() ? GuestChannel::Texts : $this->firstChannel($number->getCountryCode());
        $this->refuseUncovered($link, $channel, $number->getCountryCode(), $number->getLocale(), $this->cueTextNumberRepository->findOnFor($link));
        $this->send($link, $number, $channel);
    }

    /** A new number takes the place of the one on only once its texts are set aside; one whose texts do not fit is erased. */
    public function prove(EventLink $link, #[SensitiveParameter] string $code): void
    {
        $number = $this->cueTextNumberRepository->findPendingFor($link) ?? throw new ApiException(ErrorCode::VerificationCodeExpired, 'code.expired');
        $challenge = $this->verificationChallengeRepository->findLiveFor($number) ?? throw new ApiException(ErrorCode::VerificationCodeInvalid, 'code.mismatch');
        // Checked here and not by ContactVerifier::attempt, which would mark the number proved while the one on still holds the link's place.
        $this->contactVerifier->check($challenge, $code);
        $challenge->setRevokedAt($this->clock->now());
        $this->entityManager->flush();

        $sent = $this->cueTextCodeRepository->findOneBy(['number' => $number], ['id' => 'DESC']);
        $channel = null === $sent || $sent->wentBySms() || null === $sent->getWhatsAppMessageId() ? GuestChannel::Texts : GuestChannel::WhatsApp;
        $on = $this->cueTextNumberRepository->findOnFor($link);
        $gap = $this->unitPricer->gaps($this->cueTextUses->text($channel, $number->getCountryCode()))[0] ?? null;

        if (null !== $gap) {
            $this->erase($number);
            $this->signal($link);

            throw self::unpriced($gap);
        }

        $cues = OwnerCues::textable($this->ownerCues->of($link, $this->clock->now()), $this->clock->now(), self::LEAD_MINUTES);
        $holds = $this->holdTexts($link, $channel, $number->getCountryCode(), Iter\count($cues));

        $organisation = $link->getEvent()->getOrganisation()->getId();
        $uses = Vec\fill(Iter\count($cues), $this->cueTextUses->text($channel, $number->getCountryCode()));

        // The credits the number on has set aside count as available for the new one, and are given back only once they are known to cover it.
        if (null === $holds && null !== $on && [] !== $uses && $this->coveredWithHeld($on, $organisation, $uses)) {
            $this->borrowTexts($on);
            $holds = $this->holdTexts($link, $channel, $number->getCountryCode(), Iter\count($cues));

            if (null === $holds) {
                $this->holdAgain($on);
            }
        }

        if (null === $holds) {
            throw $this->refusedForCredits($link, $number->getCountryCode(), $number->getLocale(), $on);
        }

        $this->entityManager->wrapInTransaction(function () use ($on, $number, $channel, $cues, $holds): void {
            if (null !== $on) {
                $this->erase($on);
            }

            $number->setVerifiedAt($this->clock->now());
            $number->turnOn($channel);

            foreach ($cues as $index => $item) {
                $this->entityManager->persist(new CueText($number, $item, $holds[$index]));
            }

            $this->entityManager->flush();
        });

        $this->signal($link);
    }

    public function keep(EventLink $link): void
    {
        $this->erasePending($link);
        $this->clearRefusal($link);
        $this->signal($link);
    }

    public function stop(EventLink $link): void
    {
        foreach ($this->cueTextNumberRepository->findBy(['link' => $link]) as $number) {
            $this->erase($number);
        }

        $this->clearRefusal($link);
        $this->signal($link);
    }

    /** @param ?DateTimeImmutable $at a number asked for or proved after then stays */
    public function stoppedByNumber(string $number, ?DateTimeImmutable $at = null): void
    {
        foreach ($this->cueTextNumberRepository->findByNumber($number) as $held) {
            if (null !== $at && ($held->getVerifiedAt() ?? $held->getCreatedAt()) > $at) {
                continue;
            }

            $link = $held->getLink();
            $this->erase($held);
            // A WhatsApp STOP can run inside a transaction, and a screen told before the commit reads the old row.
            $this->afterResponse->defer(fn () => $this->signal($link));
        }
    }

    public function erase(CueTextNumber $number): void
    {
        $this->giveBackTexts($number);
        $this->cancelQueued($number);

        foreach ($this->cueTextCodeRepository->findBy(['number' => $number]) as $code) {
            $code->forgetNumber();
        }

        $this->forget($number);
    }

    /** Through the unit of work, not the foreign keys alone: its challenge and texts are managed too, and would reach it again at the next flush. */
    private function forget(CueTextNumber $number): void
    {
        foreach ([...$this->verificationChallengeRepository->findBy(['cueTextNumber' => $number]), ...$this->cueTextRepository->findFor($number)] as $held) {
            $this->entityManager->remove($held);
        }

        $this->entityManager->remove($number);
        $this->entityManager->flush();
    }

    private function cancelQueued(CueTextNumber $number): void
    {
        $queued = $this->connection->fetchAllAssociative(
            <<<'SQL'
                WITH queued AS (
                    SELECT id, usage_reservation_id FROM notification_deliveries
                    WHERE type IN (:types) AND recipient_id = :number AND status = :pending AND (claimed_until IS NULL OR claimed_until < :now)
                    FOR UPDATE
                )
                UPDATE notification_deliveries d
                SET status = :cancelled, finished_at = :now, usage_reservation_id = NULL, address = NULL, claimed_until = NULL
                FROM queued
                WHERE d.id = queued.id
                RETURNING queued.usage_reservation_id AS hold
                SQL,
            [
                'cancelled' => NotificationDeliveryStatus::Cancelled->value,
                'now' => $this->clock->now(),
                'types' => [CueTextNotice::NAME, CueCorrectionNotice::NAME],
                'number' => $number->getId()->toRfc4122(),
                'pending' => NotificationDeliveryStatus::Pending->value,
            ],
            ['now' => Types::DATETIME_IMMUTABLE, 'types' => ArrayParameterType::STRING],
        );

        foreach ($queued as $row) {
            if (\is_string($row['hold'])) {
                $this->usageMeter->release(Uuid::fromString($row['hold']));
            }
        }
    }

    public function giveBack(CueText $text): void
    {
        $hold = $text->getHold();

        if (null !== $hold) {
            $this->usageMeter->release($hold);
        }

        $text->givenBack($this->clock->now());
    }

    public function signal(EventLink $link): void
    {
        $this->screenSignal->send($link->getEvent());
    }

    private function send(EventLink $link, CueTextNumber $number, GuestChannel $channel): void
    {
        $code = new CueTextCode($link, $number, $number->getCountryCode(), $this->clock->now());

        try {
            $this->cueCodeCharges->holdCode($code, $channel, $number->getLocale());
        } catch (ReservationRefused|Unpriced $refused) {
            $this->forget($number);

            throw $refused instanceof Unpriced
                ? self::unpriced($refused->gap)
                : $this->refusedForCredits($link, $number->getCountryCode(), $number->getLocale(), $this->cueTextNumberRepository->findOnFor($link));
        }

        $this->entityManager->persist($code);
        $issued = $this->verificationCodeIssuer->issueFor($number);
        $this->entityManager->flush();
        $this->phoneCodeDispatch->send($number, $issued);
        $this->signal($link);
    }

    /** Every code sent for the link counts towards both caps; the life cap's refusal wins when both apply. */
    private function refuseOverCaps(EventLink $link): void
    {
        $sent = $this->cueTextCodeRepository->sentFor($link);

        if (Iter\count($sent) >= self::CODES_A_LINK) {
            throw self::textsRefused('cue_texts.link_codes_spent', ErrorCode::TooManyAttempts);
        }

        $since = $this->clock->now()->modify('-24 hours');
        $today = Vec\filter($sent, static fn (DateTimeImmutable $at): bool => $at > $since);
        $count = Iter\count($today);

        if ($count >= self::CODES_A_DAY) {
            $frees = $today[$count - self::CODES_A_DAY]->modify('+24 hours');
            $seconds = Math\maxva(1, $frees->getTimestamp() - $this->clock->now()->getTimestamp());

            throw self::textsRefused('cue_texts.codes_today', ErrorCode::TooManyAttempts, ['Retry-After' => (string) $seconds]);
        }
    }

    private function refuseUncovered(EventLink $link, GuestChannel $channel, string $country, string $locale, ?CueTextNumber $on): void
    {
        $cues = OwnerCues::textable($this->ownerCues->of($link, $this->clock->now()), $this->clock->now(), self::LEAD_MINUTES);

        if ([] === $cues) {
            throw self::textsRefused('cue_texts.too_close');
        }

        $uses = [$this->cueTextUses->code($channel, $country, $locale), ...Vec\fill(Iter\count($cues), $this->cueTextUses->text($channel, $country))];
        $organisation = $link->getEvent()->getOrganisation()->getId();

        $forecast = $this->usageMeter->forecast($organisation, $uses);

        if ([] !== $forecast->unpriced) {
            throw self::unpriced($forecast->unpriced[0]);
        }

        if (!Iter\contains($forecast->covered, false)) {
            return;
        }

        if (null !== $on && $this->coveredWithHeld($on, $organisation, $uses)) {
            return;
        }

        throw $this->refusedForCredits($link, $country, $locale, $on);
    }

    /** Nothing refused can still turn texts on: the number waiting for its code goes with it, and Text me starts afresh once the credits return (sc-209954). */
    private function refusedForCredits(EventLink $link, string $country, string $locale, ?CueTextNumber $on): ApiException
    {
        $this->erasePending($link);
        $this->clearRefusal($link);
        $this->cueTextRefusals->record($link, $country, $locale);
        $this->signal($link);

        return self::textsRefused(null === $on ? 'cue_texts.no_credits' : 'cue_texts.cannot_move');
    }

    private function erasePending(EventLink $link): void
    {
        $pending = $this->cueTextNumberRepository->findPendingFor($link);

        if (null !== $pending) {
            $this->erase($pending);
        }
    }

    /** @param list<MeteredUse> $uses */
    private function coveredWithHeld(CueTextNumber $on, Uuid $organisation, array $uses): bool
    {
        return !Iter\contains($this->usageMeter->forecast($organisation, $uses, $this->heldFor($on))->covered, false);
    }

    /** @return list<Uuid> */
    private function heldFor(CueTextNumber $number): array
    {
        $holds = [];

        foreach ($this->cueTextRepository->findFor($number) as $text) {
            $hold = $text->getHold();

            if (null !== $hold && $text->isOpen()) {
                $holds[] = $hold;
            }
        }

        return $holds;
    }

    /** @return list<Uuid>|null one hold per text, or null with none kept when they do not all fit */
    private function holdTexts(EventLink $link, GuestChannel $channel, string $country, int $count): ?array
    {
        $organisation = $link->getEvent()->getOrganisation()->getId();
        $holds = [];

        try {
            for ($index = 0; $index < $count; ++$index) {
                $holds[] = $this->usageMeter->reserve($organisation, $this->cueTextUses->text($channel, $country), untilDue: true)->reservationId;
            }
        } catch (ReservationRefused|Unpriced) {
            foreach ($holds as $hold) {
                $this->usageMeter->release($hold);
            }

            return null;
        }

        return $holds;
    }

    private function giveBackTexts(CueTextNumber $number): void
    {
        foreach ($this->cueTextRepository->findFor($number) as $text) {
            if ($text->isOpen() || $text->isBorrowed()) {
                $this->giveBack($text);
            }
        }

        $this->entityManager->flush();
    }

    private function borrowTexts(CueTextNumber $number): void
    {
        foreach ($this->cueTextRepository->findFor($number) as $text) {
            $hold = $text->getHold();

            if (null !== $hold && $text->isOpen()) {
                $this->usageMeter->release($hold);
                $text->borrow();
            }
        }

        $this->entityManager->flush();
    }

    private function holdAgain(CueTextNumber $number): void
    {
        $channel = $number->getChannel() ?? GuestChannel::Texts;
        $organisation = $number->getLink()->getEvent()->getOrganisation()->getId();

        foreach ($this->cueTextRepository->findFor($number) as $text) {
            if (!$text->isBorrowed()) {
                continue;
            }

            try {
                $text->heldAgain($this->usageMeter->reserve($organisation, $this->cueTextUses->text($channel, $number->getCountryCode()), untilDue: true)->reservationId);
            } catch (ReservationRefused|Unpriced) {
                $text->heldAgain(null);
            }
        }

        $this->entityManager->flush();
    }

    /** WhatsApp only where it has a price: with no rate card in force, a country the unit costs leave out gets its code and its texts by SMS, at the formula's price (sc-148721, sc-149052). */
    private function firstChannel(string $country): GuestChannel
    {
        return $this->phoneCodeChannels->whatsAppFirst($country) && [] === $this->unitPricer->gaps($this->cueTextUses->text(GuestChannel::WhatsApp, $country))
            ? GuestChannel::WhatsApp
            : GuestChannel::Texts;
    }

    /** Once the host tops up, a refusal stops holding Text me back: a fresh code and a text per cue are covered. A code whose own SMS was refused waits for that SMS's price. */
    private function isStillRefused(EventLink $link, ?CueTextCode $newest): bool
    {
        if (null !== $newest && $newest->isCreditsRefused()) {
            return !$this->isCovered($link, $newest->getCountry(), GuestChannel::Texts, SupportedLocales::DEFAULT);
        }

        $refusal = $this->cueTextRefusals->of($link);

        return null !== $refusal && !$this->isCovered($link, $refusal['country_code'], $this->firstChannel($refusal['country_code']), $refusal['locale']);
    }

    private function isCovered(EventLink $link, string $country, GuestChannel $codeChannel, string $locale): bool
    {
        $now = $this->clock->now();
        $cues = OwnerCues::textable($this->ownerCues->of($link, $now), $now, self::LEAD_MINUTES);
        $uses = [$this->cueTextUses->code($codeChannel, $country, $locale), ...Vec\fill(Iter\count($cues), $this->cueTextUses->text($this->firstChannel($country), $country))];

        return !Iter\contains($this->usageMeter->forecast($link->getEvent()->getOrganisation()->getId(), $uses)->covered, false);
    }

    private function clearRefusal(EventLink $link): void
    {
        $this->cueTextRefusals->forget($link);
        $newest = $this->cueTextCodeRepository->findNewestFor($link);

        if (null !== $newest && $newest->isCreditsRefused()) {
            $newest->refusedForCredits(false);
            $this->entityManager->flush();
        }
    }

    /** @return array<string, mixed> */
    private function codeState(CueTextNumber $pending, ?CueTextCode $newest, bool $changing): array
    {
        $sent = null !== $newest && $newest->getNumber() === $pending ? $newest : null;
        $live = $this->verificationChallengeRepository->findLiveFor($pending);

        return [
            'number' => $pending->masked(),
            'changing' => $changing,
            'channel' => null === $sent || $sent->wentBySms() || null === $sent->getWhatsAppMessageId() ? GuestChannel::Texts->value : GuestChannel::WhatsApp->value,
            'cooldownSeconds' => $this->resendCooldown->secondsLeftFor($pending),
            'codeState' => $this->contactVerifier->codeState($pending)->value,
            'unreachable' => null !== $sent && self::unreachable($sent),
            'expiresAt' => $live?->getExpiresAt()->format(\DATE_ATOM),
            'length' => VerificationChallenge::CODE_LENGTH,
        ];
    }

    private static function unreachable(CueTextCode $code): bool
    {
        return null === $code->getWhatsAppDeliveredAt()
            && null === $code->getSmsDeliveredAt()
            && (null === $code->getWhatsAppMessageId() || $code->isWhatsAppFailed())
            && $code->isSmsFailed();
    }

    private static function textState(CueText $text): string
    {
        return match (true) {
            $text->wasSent() => 'sent',
            $text->isOpen() => 'held',
            $text->isUncovered() => 'uncovered',
            default => 'none',
        };
    }

    /** A number in a country with no price is refused in its own words, never as short of credits; one whose price could not be read is Soirely's failure to answer (RFC 9110 §15.6.4). */
    private static function unpriced(PriceGap $gap): ApiException
    {
        return PriceGap::NonePublished === $gap ? self::textsRefused('cue_texts.no_country_price') : new ApiException(ErrorCode::ServiceUnavailable);
    }

    /** @param array<string, string> $headers */
    private static function textsRefused(string $key, ErrorCode $code = ErrorCode::Conflict, array $headers = []): ApiException
    {
        $reason = Str\strip_prefix($key, 'cue_texts.');

        return new ApiException($code, $key, [], null, $headers, ['reason' => $reason]);
    }
}
