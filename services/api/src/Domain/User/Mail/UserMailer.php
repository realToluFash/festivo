<?php

declare(strict_types=1);

namespace App\Domain\User\Mail;

use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\MailAttachment;
use App\Domain\Messaging\NotificationScheduler;
use App\Entity\User;
use App\Enum\AccountMail;
use App\Locale\SupportedLocales;
use App\Locale\TwoDigitHour;
use Closure;
use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use Psl\Math;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A plain-text email to one person, in their locale, from Soirely's one sender: queued on the notification path, never sent from the request (sc-4332). */
final readonly class UserMailer
{
    private const string DOMAIN = 'emails';

    /** Names the address, so every send to it is one person's: a newer code supersedes theirs, and a bounce suppresses it. */
    private const string ADDRESS_NAMESPACE = '6f1d3f0e-3a59-4c1c-9b8e-4b2f0f7c5a11';

    /** @param Closure(): NotificationScheduler $notificationScheduler a closure: the registry's types use this class's dates, and the scheduler needs the registry */
    public function __construct(
        #[AutowireServiceClosure(NotificationScheduler::class)]
        private Closure $notificationScheduler,
        private TranslatorInterface $translator,
        private AccountLanguage $accountLanguage,
        private ClockInterface $clock,
    ) {
    }

    /**
     * Written in the caller's transaction, with the words it will carry; the worker hands it to the provider.
     *
     * @param list<string>          $paragraphs        already in the person's locale, joined by a blank line
     * @param array<string, string> $subjectParameters
     * @param ?string               $source            what it is about, when a second queueing of it must not send again
     * @param ?MailAttachment       $attachment        held in the queued payload until the worker sends it
     * @param bool                  $headed            the first paragraph is the email's heading line
     * @param ?Uuid                 $organisation      the organisation it speaks for, when a stop of its messages holds it back
     * @param ?MailTiming           $timing            due later rather than now, under a key that cancels it while it waits
     * @param list<?User>           $naming            whoever else its words name, so that deleting their account takes them out of the stored copy
     */
    public function send(AccountMail $mail, string $address, ?string $locale, string $subjectKey, array $paragraphs, array $subjectParameters = [], ?MailCode $code = null, ?string $source = null, ?MailAttachment $attachment = null, bool $headed = false, ?Uuid $organisation = null, ?MailTiming $timing = null, array $naming = []): void
    {
        ($this->notificationScheduler)()->scheduleForPerson(
            $mail->typeName(),
            match (true) {
                null !== $source => $source,
                null !== $code => \hash('sha256', $address . "\0" . $code->code),
                default => Uuid::v7()->toRfc4122(),
            },
            Audience::person(self::person($address), $address, $locale ?? SupportedLocales::DEFAULT),
            [
                'subject' => $this->line($subjectKey, $locale, $subjectParameters),
                'body' => Str\join($paragraphs, "\n\n"),
                ...(null === $attachment ? [] : ['attachment' => $attachment->stored()]),
                ...(null === $code ? [] : ['code' => $code->code]),
                ...($headed ? ['headed' => true] : []),
                ...NamedPeople::stored($naming),
            ],
            null === $code ? $timing?->sendBy : $this->clock->now()->modify(Str\format('+%d minutes', $code->lifetimeMinutes)),
            $organisation,
            $timing?->dueAt,
            $timing?->cancellationKey,
        );
    }

    /** Takes back every email still waiting under a `MailTiming` key. */
    public function cancel(string $cancellationKey): void
    {
        ($this->notificationScheduler)()->cancel($cancellationKey);
    }

    /** Every send to one address is to one person, whatever account holds it then. */
    public static function person(string $address): Uuid
    {
        return Uuid::v5(Uuid::fromString(self::ADDRESS_NAMESPACE), Str\lowercase(Str\trim($address)));
    }

    /**
     * To the person's primary address, or to nobody when they have none.
     *
     * @param list<string> $paragraphs
     */
    public function sendTo(AccountMail $mail, User $user, string $subjectKey, array $paragraphs, ?string $asked = null, ?MailCode $code = null, bool $headed = false): void
    {
        $address = $user->getPrimaryEmailAddress()?->getAddress();

        if (null !== $address) {
            $this->send($mail, $address, $this->localeFor($user, $asked), $subjectKey, $paragraphs, code: $code, headed: $headed);
        }
    }

    /** The account's own language, or else the one the request that led to this email was made in. */
    public function localeFor(User $user, ?string $asked = null): string
    {
        return $this->accountLanguage->of($user, $asked);
    }

    /** The tag a server-written date on a screen is in: the language the request asked for, with the device's region while the device speaks it (sc-65714), else the account's (sc-9267). */
    public function formattingLocaleFor(User $user): string
    {
        return $this->accountLanguage->shown($user);
    }

    /** The language of a date inside the API's own sentence, which is the sentence's (sc-11329). */
    public function answeredLocale(): string
    {
        return $this->accountLanguage->answered();
    }

    /** The same, with the device's region while the device speaks it, for a sentence a screen quotes (sc-65714). */
    public function answeredFormattingLocale(): string
    {
        return $this->accountLanguage->answeredFormatting();
    }

    /** A time for a person (sc-868), in the zone and with the label `deadline()` shares: their zone, else UTC, named as `zone()` names it. */
    public function moment(DateTimeImmutable $at, User $user, string $locale): string
    {
        $local = self::local($at, $user);
        $label = self::zone($local, $user, $locale);
        $formatter = IntlDateFormatter::create(SupportedLocales::dates($locale), IntlDateFormatter::LONG, IntlDateFormatter::SHORT, $local->getTimezone()->getName());

        if (null === $formatter) {
            return $local->format('Y-m-d H:i') . ' ' . $label;
        }

        $formatter->setPattern(TwoDigitHour::pattern($formatter->getPattern()));

        return ($formatter->format($local) ?: $local->format('Y-m-d H:i')) . ' ' . $label;
    }

    /** A deadline in the house order for English (sc-6758), "Saturday 24 Oct at 14:20 GMT+1"; a tag with a region writes the date part in its order (sc-65714). */
    public function deadline(DateTimeImmutable $at, User $user, string $locale): string
    {
        $local = self::local($at, $user);

        return $this->dateAt($local, self::zone($local, $user, $locale), $locale);
    }

    /** The reader's own day for an instant, with no time, in the house order `deadline()` writes it: "Saturday 14 Mar". */
    public function day(DateTimeImmutable $at, User $user, string $locale, bool $year = false): string
    {
        $local = self::local($at, $user);
        $dates = SupportedLocales::dates($locale);
        $pattern = new IntlDatePatternGenerator($dates)->getBestPattern($year ? 'EEEEyMMMd' : 'EEEEMMMd') ?: ($year ? 'EEEE d MMM y' : 'EEEE d MMM');
        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $local->getTimezone()->getName(), null, $pattern);

        return $formatter?->format($local) ?: $local->format('Y-m-d');
    }

    /** To the second, with the year and the zone, as an audit entry's detail states it (sc-611): "Thursday 5 Nov 2026 at 14:20:07 GMT+1". */
    public function stamp(DateTimeImmutable $at, User $user, string $locale): string
    {
        $local = self::local($at, $user);

        return $this->dateAt($local, self::zone($local, $user, $locale), $locale, 'EEEEyMMMd', 'H:i:s');
    }

    /** The reader's own day and 24-hour time for an instant, in their zone or UTC (sc-868). @return array{0: string, 1: string} */
    public static function dayAndTime(DateTimeImmutable $at, User $user): array
    {
        $local = self::local($at, $user);

        return [$local->format('Y-m-d'), $local->format('H:i')];
    }

    /** The same words in UTC, for a `detail` read raw from anywhere (sc-12379): "Monday 26 Oct at 16:32 UTC". */
    public function deadlineInUtc(DateTimeImmutable $at, string $locale): string
    {
        return $this->dateAt($at->setTimezone(new DateTimeZone('UTC')), 'UTC', $locale);
    }

    private function dateAt(DateTimeImmutable $local, string $label, string $locale, string $skeleton = 'EEEEMMMd', string $time = 'H:i'): string
    {
        $dates = SupportedLocales::dates($locale);
        $pattern = new IntlDatePatternGenerator($dates)->getBestPattern($skeleton) ?: 'EEEE d MMM';
        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $local->getTimezone()->getName(), null, $pattern);

        return $this->line('time.dateAt', SupportedLocales::narrow($locale), [
            '{date}' => $formatter?->format($local) ?: $local->format('Y-m-d'),
            '{time}' => $local->format($time),
            '{hour}' => (int) $local->format('G'),
            '{zone}' => $label,
        ]);
    }

    private static function local(DateTimeImmutable $at, User $user): DateTimeImmutable
    {
        return $at->setTimezone(new DateTimeZone($user->getTimezone() ?? 'UTC'));
    }

    /** CLDR's name in the date's own locale, as the clients write it (sc-138899); never the tz database's abbreviation. */
    private static function zone(DateTimeImmutable $local, User $user, string $locale): string
    {
        if (null === $user->getTimezone()) {
            return 'UTC';
        }

        $dates = SupportedLocales::dates($locale);
        $named = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $local->getTimezone()->getName(), null, 'z')
            ?? IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, 'GMT' . $local->format('P'), null, 'z');

        return $named?->format($local) ?: self::offset($local);
    }

    /** "GMT", "GMT+1", "GMT+5:30", as ICU writes an offset it cannot name. */
    private static function offset(DateTimeImmutable $local): string
    {
        $seconds = $local->getOffset();
        if (0 === $seconds) {
            return 'GMT';
        }

        $minutes = Math\div(Math\abs($seconds), 60);
        $hours = Math\div($minutes, 60);
        $rest = $minutes % 60;

        return 'GMT' . ($seconds < 0 ? '-' : '+') . $hours . (0 === $rest ? '' : ':' . Str\format('%02d', $rest));
    }

    /**
     * To every verified address the account holds, each in the account's language.
     *
     * @param list<string> $paragraphs
     */
    public function sendToEveryVerified(AccountMail $mail, User $user, string $subjectKey, array $paragraphs, bool $headed = false): void
    {
        foreach ($user->getEmailAddresses() as $address) {
            if ($address->isVerified()) {
                $this->send($mail, $address->getAddress(), $this->localeFor($user), $subjectKey, $paragraphs, headed: $headed);
            }
        }
    }

    /** @param array<string, int|string> $parameters a count is an int, for a catalogue's plural */
    public function line(string $key, ?string $locale, array $parameters = []): string
    {
        return $this->translator->trans($key, $parameters, self::DOMAIN, $locale);
    }

    /** The device as the devices card names its row (sc-55): readable when it can be, else the user agent as it came. */
    public function named(?string $userAgent, string $locale): string
    {
        return $this->agentName($userAgent, $locale) ?? match (true) {
            null === $userAgent || '' === Str\trim($userAgent) => $this->line('password.device.unknown', $locale),
            default => Str\trim($userAgent),
        };
    }

    /** As the devices card words a row: no place, and no claim that either part was checked. */
    public function device(?string $userAgent, ?string $ipAddress, string $locale): string
    {
        $named = $this->named($userAgent, $locale);

        return null === $ipAddress || '' === $ipAddress
            ? $named
            : $this->line('password.device.from', $locale, ['{device}' => $named, '{address}' => $ipAddress]);
    }

    /** The device as the devices card names its row, or null for a user agent neither the app's format nor the browser rules can read. */
    public function agentName(?string $userAgent, string $locale): ?string
    {
        $agent = ReadableAgent::of($userAgent);

        return match (AppDevice::of($userAgent)) {
            AppDevice::IPhone => $this->line('password.device.appIPhone', $locale),
            AppDevice::IPad => $this->line('password.device.appIPad', $locale),
            AppDevice::Phone => $this->line('password.device.appAndroidPhone', $locale),
            AppDevice::Tablet => $this->line('password.device.appAndroidTablet', $locale),
            null => null === $agent ? null : $this->line('password.device.agent', $locale, ['{browser}' => $agent->browser, '{platform}' => $agent->platform]),
        };
    }
}
