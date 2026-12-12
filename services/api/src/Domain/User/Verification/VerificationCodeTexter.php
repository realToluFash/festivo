<?php

declare(strict_types=1);

namespace App\Domain\User\Verification;

use App\Domain\Messaging\Sms\SmsSenders;
use App\Domain\User\Interfaces\TextMessageSenderInterface;
use App\Domain\User\Mail\AccountLanguage;
use App\Entity\TextableContact;
use App\Entity\VerificationChallenge;
use App\Enum\TextPayer;
use Psl\Type;
use Symfony\Contracts\Translation\TranslatorInterface;

final readonly class VerificationCodeTexter
{
    public function __construct(
        private TextMessageSenderInterface $soirelyTexts,
        private TextMessageSenderInterface $organisationTexts,
        private TranslatorInterface $translator,
        private AccountLanguage $accountLanguage,
        private SmsSenders $smsSenders,
    ) {
    }

    /** In the account's language, as the email is. */
    /**
     * @param ?non-empty-string $statusCallback
     *
     * @return ?string Twilio's SID
     */
    public function send(TextableContact $phone, string $code, TextPayer $payer, ?string $statusCallback = null): ?string
    {
        $sender = TextPayer::Organisation === $payer ? $this->organisationTexts : $this->soirelyTexts;
        $number = Type\non_empty_string()->assert($phone->getNumber());

        return $sender->send(
            $number,
            $this->translator->trans('verification.text', [
                '{code}' => $code,
                '{minutes}' => (string) VerificationChallenge::LIFETIME_MINUTES,
            ], 'emails', $this->accountLanguage->ofContact($phone)),
            $statusCallback,
            $this->smsSenders->alphanumericId($number),
        );
    }
}
