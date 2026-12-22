<?php

declare(strict_types=1);

namespace App\Domain\User\Verification;

use App\Domain\User\Exception\TextMessageRefused;
use App\Domain\User\Interfaces\PhoneCodeTextGateInterface;
use App\Domain\User\Interfaces\WhatsAppSenderInterface;
use App\Domain\User\Mail\AccountLanguage;
use App\Domain\User\Model\IssuedVerificationCode;
use App\Domain\User\TwoFactor\SecretBox;
use App\Entity\PhoneCodeDelivery;
use App\Entity\TextableContact;
use App\Entity\VerificationChallenge;
use App\Enum\ErrorCode;
use App\Enum\PhoneCodeRoute;
use App\Enum\TextPayer;
use App\Http\Exception\ApiException;
use App\Repository\VerificationChallengeRepository;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use libphonenumber\PhoneNumberUtil;
use Psl\Type;
use Psr\Log\LoggerInterface;
use SensitiveParameter;
use Throwable;

/** Where a phone code goes (sc-750): WhatsApp first by country, else SMS; the same code texted if WhatsApp fails. */
final readonly class PhoneCodeDispatch
{
    public const int FALLBACK_SECONDS = 30;

    public function __construct(
        private WhatsAppSenderInterface $whatsAppSender,
        private VerificationCodeTexter $verificationCodeTexter,
        private PhoneCodeChannels $phoneCodeChannels,
        private SecretBox $secretBox,
        private AccountLanguage $accountLanguage,
        private VerificationChallengeRepository $verificationChallengeRepository,
        private EntityManagerInterface $entityManager,
        private LoggerInterface $logger,
        private PhoneCodeTextGateInterface $phoneCodeTextGate,
    ) {
    }

    public function send(TextableContact $phone, IssuedVerificationCode $issued): void
    {
        $country = self::countryOf($phone);

        if ($phone->wantsCodesByText() || !$this->phoneCodeChannels->whatsAppFirst($country)) {
            if ($this->textsClosed($phone)) {
                throw PhoneCodeChannels::undeliverable();
            }

            $this->text($phone, $issued->challenge, $issued->code, $phone->wantsCodesByText() ? PhoneCodeRoute::SmsPreferred : PhoneCodeRoute::SmsOnly);

            return;
        }

        try {
            $messageId = $this->whatsAppSender->sendCode(Type\non_empty_string()->assert($phone->getNumber()), $issued->code, $this->accountLanguage->ofContact($phone));
        } catch (Throwable $e) {
            // Refused outright (no WhatsApp account, a bad template): the text goes now, not in 30 seconds.
            $this->logger->warning('WhatsApp refused a phone code; it is texted instead where texts are open.', ['exception' => $e]);
            $this->record($country, PhoneCodeRoute::WhatsApp);

            if ($this->textsClosed($phone)) {
                $issued->challenge->refusedByWhatsApp($this->secretBox->seal($issued->code));
                $this->entityManager->flush();

                return;
            }

            $this->text($phone, $issued->challenge, $issued->code, PhoneCodeRoute::SmsFallback, whatsAppFailed: true);

            return;
        }

        $issued->challenge->sentByWhatsApp($messageId, $this->secretBox->seal($issued->code));
        $this->phoneCodeTextGate->sentByWhatsApp($phone, $messageId);
        $this->record($country, PhoneCodeRoute::WhatsApp);
        $this->entityManager->flush();
    }

    /** @return bool whether the text went now: WhatsApp failed, or 30 seconds passed with no word it arrived */
    public function fallBackIfDue(TextableContact $phone): bool
    {
        $live = $this->verificationChallengeRepository->findLiveFor($phone);

        return null !== $live && $this->fallBack($live, failed: false);
    }

    /** "Text it to me instead": the same code once, for as long as it is live, and later codes by text too. */
    public function textInstead(TextableContact $phone): void
    {
        $live = $this->verificationChallengeRepository->findLiveFor($phone);
        $sent = null !== $live && $this->underLock($live, function (VerificationChallenge $challenge) use ($phone): bool {
            if (!$challenge->mayBeTexted()) {
                return false;
            }

            if ($this->textsClosed($phone)) {
                throw PhoneCodeChannels::undeliverable();
            }

            if (!$this->text($phone, $challenge, $this->openCode($challenge), PhoneCodeRoute::SmsChosen)) {
                return false;
            }

            $phone->chooseCodesByText();

            return true;
        });

        if (!$sent) {
            throw new ApiException(ErrorCode::Conflict, 'code.not_on_whatsapp');
        }
    }

    /** Meta's report, for the code it names and only while that code is live: never a newer one. */
    public function reported(string $messageId, string $status): void
    {
        $challenge = $this->verificationChallengeRepository->findOneBy(['whatsAppMessageId' => $messageId]);

        if (null !== $challenge && 'failed' === $status) {
            $this->fallBack($challenge, failed: true);
        } elseif (null !== $challenge && ('delivered' === $status || 'read' === $status)) {
            $this->underLock($challenge, static function (VerificationChallenge $locked): bool {
                $locked->deliveredByWhatsApp();

                return true;
            });
        }

        // Kept after its challenge has gone: a cue link's code is charged by the reports on it (sc-14611).
        $this->phoneCodeTextGate->whatsAppReported($messageId, $status);
    }

    /** @return int how many waiting past the 30 seconds were texted: the backstop when no screen is polling */
    public function fallBackAllDue(): int
    {
        $due = $this->verificationChallengeRepository->findAwaitingWhatsAppSince(new DateTimeImmutable('-' . self::FALLBACK_SECONDS . ' seconds'));
        $texted = 0;

        foreach ($due as $challenge) {
            try {
                $texted += $this->fallBack($challenge, failed: false) ? 1 : 0;
            } catch (Throwable $e) {
                $this->logger->error('A silent phone code could not be texted; the rest go on.', ['challenge' => $challenge->getId()->toRfc4122(), 'exception' => $e::class]);
            }
        }

        $this->verificationChallengeRepository->forgetLapsedCodes();

        return $texted;
    }

    public function routeOf(TextableContact $phone): ?PhoneCodeRoute
    {
        return $this->verificationChallengeRepository->findNewestFor($phone)?->getRoute();
    }

    /** @return array{route: ?string, textAvailable: bool, whatsAppFailed: bool} how the newest code went, and whether a text may still follow it */
    public function deliveryOf(TextableContact $phone): array
    {
        $newest = $this->verificationChallengeRepository->findNewestFor($phone);
        $onWhatsApp = PhoneCodeRoute::WhatsApp === $newest?->getRoute();

        return [
            'route' => $newest?->getRoute()?->value,
            'textAvailable' => !$this->textsClosed($phone) && (!$onWhatsApp || null !== $newest->getSealedCode()),
            'whatsAppFailed' => $onWhatsApp && $newest->isWhatsAppFailed(),
        ];
    }

    /** Under the challenge's row lock, so a poll, a report and the backstop text it once between them. */
    private function fallBack(VerificationChallenge $challenge, bool $failed): bool
    {
        $phone = $challenge->getTextable();
        $silentSince = new DateTimeImmutable('-' . self::FALLBACK_SECONDS . ' seconds');

        return null !== $phone && $this->underLock($challenge, function (VerificationChallenge $locked) use ($phone, $failed, $silentSince): bool {
            if ($failed) {
                $locked->failedOnWhatsApp();
            }

            if (!$locked->fallbackDue($failed, $silentSince) || $this->textsClosed($phone)) {
                return false;
            }

            return $this->text($phone, $locked, $this->openCode($locked), PhoneCodeRoute::SmsFallback, $failed);
        });
    }

    /** @param callable(VerificationChallenge): bool $step */
    private function underLock(VerificationChallenge $challenge, callable $step): bool
    {
        $connection = $this->entityManager->getConnection();
        $connection->beginTransaction();

        try {
            $this->entityManager->refresh($challenge, LockMode::PESSIMISTIC_WRITE);
            $done = $step($challenge);
            $this->entityManager->flush();
            $connection->commit();

            return $done;
        } catch (Throwable $e) {
            $connection->rollBack();

            throw $e;
        }
    }

    /** @return bool false when nothing went: the gate held it back, or the provider refused a WhatsApp code's text for good */
    private function text(TextableContact $phone, VerificationChallenge $challenge, #[SensitiveParameter] string $code, PhoneCodeRoute $route, bool $whatsAppFailed = false): bool
    {
        if (!$this->phoneCodeTextGate->mayText($phone, $whatsAppFailed)) {
            return false;
        }

        try {
            $sid = $this->verificationCodeTexter->send($phone, $code, $this->phoneCodeTextGate->payer($phone), $this->phoneCodeTextGate->statusCallback($phone));
        } catch (TextMessageRefused $refused) {
            if (!$refused->isFinal()) {
                throw $refused;
            }

            if ($this->phoneCodeTextGate->textRefused($phone)) {
                $challenge->texted($route);
                $this->record(self::countryOf($phone), $route);
                $this->entityManager->flush();

                return true;
            }

            if (!$challenge->mayBeTexted()) {
                throw $refused;
            }

            $this->logger->error('The SMS provider refused a phone code for good; it stays on WhatsApp and is not texted again.', ['challenge' => $challenge->getId()->toRfc4122(), 'status' => $refused->status, 'providerCode' => $refused->providerCode]);
            $challenge->textRefused();
            $this->entityManager->flush();

            return false;
        }

        $challenge->texted($route);
        $this->phoneCodeTextGate->texted($phone, $sid);
        $this->record(self::countryOf($phone), $route);
        $this->entityManager->flush();

        return true;
    }

    /** Only the account that sends Soirely's own codes: a cue link's code goes from the organisations' (sc-556). */
    private function textsClosed(TextableContact $phone): bool
    {
        return TextPayer::Soirely === $this->phoneCodeTextGate->payer($phone) && !$this->phoneCodeChannels->textsOpen($phone->getNumber());
    }

    private function openCode(VerificationChallenge $challenge): string
    {
        return $this->secretBox->open((string) $challenge->getSealedCode());
    }

    private function record(?string $country, PhoneCodeRoute $route): void
    {
        $this->entityManager->persist(new PhoneCodeDelivery($country, $route, new DateTimeImmutable()));
    }

    private static function countryOf(TextableContact $phone): ?string
    {
        if (null !== $phone->getCountryCode()) {
            return $phone->getCountryCode();
        }

        try {
            $util = PhoneNumberUtil::getInstance();

            return $util->getRegionCodeForNumber($util->parse($phone->getNumber()));
        } catch (Throwable) {
            return null;
        }
    }
}
