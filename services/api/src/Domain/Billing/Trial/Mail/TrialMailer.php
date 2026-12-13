<?php

declare(strict_types=1);

namespace App\Domain\Billing\Trial\Mail;

use App\Domain\Billing\PlanAsk\OwnerAddresses;
use App\Domain\User\Mail\MailTiming;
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

    /** On the one clock, due 3 days before the end and too late at it; scheduled again when an extension moves the end, keyed to the new one. */
    public function scheduleEndingSoon(Trial $trial): void
    {
        $this->cancelEndingSoon($trial);
        $endsAt = $trial->getEndsAt();
        $timing = new MailTiming($endsAt->modify(Str\format('-%d days', self::ENDING_NOTICE_DAYS)), self::endingKey($trial), $endsAt);

        $this->toOwners($trial, AccountMail::TrialEnding, 'trial.ending', Str\format('trial-ending:%s:%d', $trial->getId()->toRfc4122(), $endsAt->getTimestamp()), $timing);
    }

    public function cancelEndingSoon(Trial $trial): void
    {
        $this->userMailer->cancel(self::endingKey($trial));
    }

    private static function endingKey(Trial $trial): string
    {
        return Str\format('trial-ending:%s', $trial->getId()->toRfc4122());
    }

    private function toOwners(Trial $trial, AccountMail $mail, string $key, string $source, ?MailTiming $timing = null): void
    {
        $organisation = $trial->getOrganisation();

        foreach ($this->ownerAddresses->of($organisation) as [$owner, $address]) {
            $locale = $this->userMailer->localeFor($owner);
            $named = ['organisation' => $organisation->getName(), 'endDate' => $this->userMailer->day($trial->getEndsAt(), $owner, $locale, year: true), 'days' => (string) self::ENDING_NOTICE_DAYS];

            $this->userMailer->send($mail, $address, $locale, $key . '.subject', [
                $this->userMailer->line($key . '.line', $locale, $named),
                $this->userMailer->line('trial.afterwards', $locale, $named),
                $this->userMailer->line('trial.keep', $locale),
            ], $named, source: Str\format('%s:%s', $source, Str\lowercase($address)), timing: $timing);
        }
    }
}
