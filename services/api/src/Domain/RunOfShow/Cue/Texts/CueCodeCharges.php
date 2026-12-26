<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Domain\Billing\Meter\Exception\ReservationRefused;
use App\Domain\Billing\Meter\Exception\Unpriced;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\Interfaces\NumberTextsInterface;
use App\Domain\User\Interfaces\PhoneCodeTextGateInterface;
use App\Entity\CueTextCode;
use App\Entity\CueTextNumber;
use App\Entity\TextableContact;
use App\Enum\GuestChannel;
use App\Enum\TextPayer;
use App\Enum\UsageKind;
use App\Enum\UsageLine;
use App\Repository\CueTextCodeRepository;
use Closure;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;

/**
 * A cue link's code on the organisation's credits (sc-14611). Its SMS goes only when the credits cover it then (sc-3929), and the code is charged once, under its own id on both channels: for the channel that delivered first or, when neither did, for the SMS unless it failed; once both have reported, or after 24 hours. The charge comes out of that channel's hold, and the other hold is given back at once. A code is handed off as it is held, so the meter's 24-hour release never takes its holds (sc-127811).
 */
final readonly class CueCodeCharges implements PhoneCodeTextGateInterface, NumberTextsInterface
{
    public const int CHARGE_AFTER_HOURS = 24;

    private const string STATUS_PATH = '/api/webhooks/sms/status';

    public function __construct(
        private CueTextCodeRepository $cueTextCodeRepository,
        private CueTextUses $cueTextUses,
        private UsageMeter $usageMeter,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
        /** @var Closure(): CueTexts resolved at a STOP, since CueTexts sends its codes through sc-750, which this gates */
        #[AutowireServiceClosure(CueTexts::class)]
        private Closure $cueTexts,
        #[Autowire(env: 'DEFAULT_URI')]
        private string $apiOrigin,
    ) {
    }

    public function mayText(TextableContact $phone, bool $whatsAppFailed): bool
    {
        $code = $this->codeOf($phone);

        if (null === $code || !$phone instanceof CueTextNumber) {
            return true;
        }

        if ($whatsAppFailed) {
            $code->whatsAppReported(false, $this->clock->now());
        }

        if (null !== $code->getSmsHold() || $code->wentBySms()) {
            return true;
        }

        $parts = $this->cueTextUses->codeParts($phone->getLocale());

        try {
            $hold = $this->usageMeter->reserve($phone->getLink()->getEvent()->getOrganisation()->getId(), new MeteredUse(UsageKind::Sms, $parts, $code->getCountry(), line: UsageLine::Cues));
        } catch (ReservationRefused) {
            if ($whatsAppFailed) {
                $code->refusedForCredits();
            }

            $this->entityManager->flush();

            return false;
        } catch (Unpriced) {
            // No text can go: WhatsApp failed too, so the number reads unreachable, never short of credits.
            if ($whatsAppFailed) {
                $code->smsReported(false, $this->clock->now());
            }

            $this->entityManager->flush();

            return false;
        }

        $this->usageMeter->handOff($hold->reservationId);
        $code->heldOnSms($hold->reservationId, $parts);
        $this->entityManager->flush();

        return true;
    }

    /** The code's hold on the channel it goes by first; throws ReservationRefused when the credits do not cover it. */
    public function holdCode(CueTextCode $code, GuestChannel $channel, string $locale): void
    {
        $use = $this->cueTextUses->code($channel, $code->getCountry(), $locale);
        $hold = $this->usageMeter->reserve($code->getLink()->getEvent()->getOrganisation()->getId(), $use);
        $this->usageMeter->handOff($hold->reservationId);

        if (GuestChannel::WhatsApp === $channel) {
            $code->heldOnWhatsApp($hold->reservationId);
        } else {
            $code->heldOnSms($hold->reservationId, $use->quantity);
        }
    }

    public function payer(TextableContact $phone): TextPayer
    {
        return $phone instanceof CueTextNumber ? TextPayer::Organisation : TextPayer::Soirely;
    }

    public function statusCallback(TextableContact $phone): ?string
    {
        return $phone instanceof CueTextNumber ? Str\trim_right($this->apiOrigin, '/') . self::STATUS_PATH : null;
    }

    public function texted(TextableContact $phone, ?string $sid): void
    {
        $this->codeOf($phone)?->texted($sid);
    }

    /** A cue code's SMS the provider would not take failed as a report would say, so the card shows the number unreachable (4c), but it was never sent: the texts stay on the code's other channel. */
    public function textRefused(TextableContact $phone): bool
    {
        $code = $this->codeOf($phone);

        if (null === $code) {
            return false;
        }

        $code->smsReported(false, $this->clock->now());
        $this->chargeIfSettled($code, final: false);

        return true;
    }

    public function sentByWhatsApp(TextableContact $phone, string $messageId): void
    {
        $this->codeOf($phone)?->sentByWhatsApp($messageId);
    }

    public function whatsAppReported(string $messageId, string $status): void
    {
        $code = $this->cueTextCodeRepository->findByWhatsAppMessage($messageId);

        if (null === $code || !Iter\contains(['delivered', 'read', 'failed'], $status)) {
            return;
        }

        $code->whatsAppReported('failed' !== $status, $this->clock->now());
        $this->chargeIfSettled($code, final: false);
    }

    public function stopped(string $number, ?DateTimeImmutable $at = null): void
    {
        ($this->cueTexts)()->stoppedByNumber($number, $at);
    }

    /** Twilio's report on a code's SMS; false when it names no cue code. */
    public function smsReported(string $sid, string $status): bool
    {
        $code = $this->cueTextCodeRepository->findBySmsSid($sid);

        if (null === $code || !Iter\contains(['delivered', 'undelivered', 'failed'], $status)) {
            return null !== $code;
        }

        $code->smsReported('delivered' === $status, $this->clock->now());
        $this->chargeIfSettled($code, final: false);

        return true;
    }

    /** @return int how many codes 24 hours old were charged with what they had */
    public function chargeLapsed(): int
    {
        $lapsed = $this->cueTextCodeRepository->findUnchargedSince($this->clock->now()->modify('-' . self::CHARGE_AFTER_HOURS . ' hours'));

        foreach ($lapsed as $code) {
            $this->chargeIfSettled($code, final: true);
        }

        return Iter\count($lapsed);
    }

    public function chargeIfSettled(CueTextCode $code, bool $final): void
    {
        if (null !== $code->getChargedAt()) {
            $this->releaseLateHolds($code);

            return;
        }

        $whatsAppOut = null !== $code->getWhatsAppMessageId() && null === $code->getWhatsAppDeliveredAt() && !$code->isWhatsAppFailed();
        $smsOut = $code->wentBySms() && null === $code->getSmsDeliveredAt() && !$code->isSmsFailed();
        // A WhatsApp code still silent may yet fall back to SMS; once delivered, the SMS it might still take is charged nothing.
        $settled = $final || (!$whatsAppOut && !$smsOut && (null !== $code->getWhatsAppDeliveredAt() || $code->wentBySms() || $code->isSmsFailed() || $code->isWhatsAppFailed()));

        if (!$settled) {
            $this->entityManager->flush();

            return;
        }

        $channel = self::chargedFor($code);
        $whatsAppHold = $code->getWhatsAppHold();
        $smsHold = $code->getSmsHold();
        $key = $code->getId()->toRfc4122();

        if (GuestChannel::WhatsApp === $channel && null !== $whatsAppHold) {
            $this->usageMeter->settle($whatsAppHold, $key, $this->cueTextUses->text(GuestChannel::WhatsApp, $code->getCountry()));
        } elseif (GuestChannel::Texts === $channel && null !== $smsHold) {
            $this->usageMeter->settle($smsHold, $key, new MeteredUse(UsageKind::Sms, $code->getSmsParts() ?? 1, $code->getCountry(), line: UsageLine::Cues));
        }

        foreach ([GuestChannel::WhatsApp === $channel ? null : $whatsAppHold, GuestChannel::Texts === $channel ? null : $smsHold] as $other) {
            if (null !== $other) {
                $this->usageMeter->release($other);
            }
        }

        $code->charged($this->clock->now());
        $this->entityManager->flush();
    }

    /** Which channel a code is charged for, or null for none: the one that delivered first, else the SMS unless it failed. */
    public static function chargedFor(CueTextCode $code): ?GuestChannel
    {
        $whatsApp = $code->getWhatsAppDeliveredAt();
        $sms = $code->getSmsDeliveredAt();

        return match (true) {
            null !== $whatsApp && (null === $sms || $whatsApp <= $sms) => GuestChannel::WhatsApp,
            null !== $sms => GuestChannel::Texts,
            $code->wentBySms() && !$code->isSmsFailed() => GuestChannel::Texts,
            default => null,
        };
    }

    /** A hold taken after the code was charged, for an SMS "Text it to me instead" sent: the code is charged once. */
    private function releaseLateHolds(CueTextCode $code): void
    {
        foreach ([$code->getWhatsAppHold(), $code->getSmsHold()] as $hold) {
            if (null !== $hold) {
                $this->usageMeter->release($hold);
            }
        }

        $code->charged($code->getChargedAt() ?? $this->clock->now());
        $this->entityManager->flush();
    }

    private function codeOf(TextableContact $phone): ?CueTextCode
    {
        return $phone instanceof CueTextNumber ? $this->cueTextCodeRepository->findOneBy(['number' => $phone], ['id' => 'DESC']) : null;
    }
}
