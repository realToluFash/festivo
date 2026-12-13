<?php

declare(strict_types=1);

namespace App\Domain\Billing\Trial\Mail;

use App\Domain\Billing\PlanAsk\OwnerAddresses;
use App\Domain\User\Mail\UserMailer;
use App\Entity\Trial;
use App\Enum\AccountMail;
use Psl\Str;

/** The owners' emails about an Enterprise trial, each in their account language: when it starts, with its end date, and 3 days before it ends (sc-147457). */
final readonly class TrialMailer
{
    public const int ENDING_NOTICE_DAYS = 3;

    public function __construct(
        private UserMailer $userMailer,
        private OwnerAddresses $ownerAddresses,
    ) {
    }

    public function started(Trial $trial): void
    {
        $this->toOwners($trial, AccountMail::TrialStarted, 'trial.started', Str\format('trial-started:%s', $trial->getId()->toRfc4122()));
    }

    /** Once for each end: an extension that moves it sends it again, keyed to the new end. */
    public function endingSoon(Trial $trial): void
    {
        $this->toOwners($trial, AccountMail::TrialEnding, 'trial.ending', Str\format('trial-ending:%s:%d', $trial->getId()->toRfc4122(), $trial->getEndsAt()->getTimestamp()));
    }

    private function toOwners(Trial $trial, AccountMail $mail, string $key, string $source): void
    {
        $organisation = $trial->getOrganisation();

        foreach ($this->ownerAddresses->of($organisation) as [$owner, $address]) {
            $locale = $this->userMailer->localeFor($owner);
            $named = ['organisation' => $organisation->getName(), 'endDate' => $this->userMailer->day($trial->getEndsAt(), $owner, $locale, year: true), 'days' => (string) self::ENDING_NOTICE_DAYS];

            $this->userMailer->send($mail, $address, $locale, $key . '.subject', [
                $this->userMailer->line($key . '.line', $locale, $named),
                $this->userMailer->line('trial.afterwards', $locale, $named),
                $this->userMailer->line('trial.keep', $locale),
            ], $named, source: Str\format('%s:%s', $source, Str\lowercase($address)));
        }
    }
}
