<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange\Mail;

use App\Domain\Billing\PlanChange\Model\PlanDifference;
use App\Domain\User\Mail\UserMailer;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\AccountMail;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Locale\SupportedLocales;
use DateTimeImmutable;
use DateTimeZone;
use Locale;
use Psl\Str;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** `plan_enquiry`: Talk to us, as Soirely's staff receive it, in English: the organisation, who asked, their email, the language they read (sc-121129), and what would change or when the contract ends (sc-3935). */
final readonly class PlanEnquiryMailer
{
    public function __construct(
        private UserMailer $userMailer,
        #[Autowire(env: 'SUPPORT_EMAIL')]
        private string $staffAddress,
    ) {
    }

    public function aboutPlan(Organisation $organisation, User $by, Plan $plan, PlanDifference $difference): void
    {
        $this->send($organisation, $by, $plan, $this->summary($difference));
    }

    public function aboutContract(Organisation $organisation, User $by, Plan $plan, ?DateTimeImmutable $endsAt): void
    {
        $this->send($organisation, $by, $plan, [
            null === $endsAt
                ? $this->line('planEnquiry.contractNoEnd')
                : $this->line('planEnquiry.contractEnds', ['{day}' => $endsAt->format('j F Y')]),
        ]);
    }

    /** An organisation on a staff-given trial asks as a contract one does, with the trial's end in place of the contract's, on the organisation's clock as its owners read it (sc-147457). */
    public function aboutTrial(Organisation $organisation, User $by, Plan $plan, DateTimeImmutable $endsAt): void
    {
        $this->send($organisation, $by, $plan, [$this->line('planEnquiry.trialEnds', ['{day}' => $endsAt->setTimezone(new DateTimeZone($organisation->getTimezone()))->format('j F Y')])]);
    }

    /** Where plans are not sold, the billing account's country stands where what changes would (sc-3940). */
    public function aboutCountry(Organisation $organisation, User $by, Plan $plan, string $countryCode): void
    {
        $name = Locale::getDisplayRegion('-' . $countryCode, SupportedLocales::DEFAULT);

        $this->send($organisation, $by, $plan, [
            $this->line('planEnquiry.notSold', ['{country}' => (\is_string($name) && '' !== $name ? $name : $countryCode) . ' (' . $countryCode . ')']),
        ]);
    }

    /** @param list<string> $summary */
    private function send(Organisation $organisation, User $by, Plan $plan, array $summary): void
    {
        $named = ['{organisation}' => $organisation->getName()];

        $this->userMailer->send(
            AccountMail::PlanEnquiry,
            $this->staffAddress,
            SupportedLocales::DEFAULT,
            'planEnquiry.subject',
            [
                $this->line('planEnquiry.organisation', [...$named, '{id}' => $organisation->getId()->toRfc4122()]),
                $this->line('planEnquiry.asker', [
                    '{name}' => $by->getName(),
                    '{email}' => $by->getPrimaryEmailAddress()?->getAddress() ?? '',
                ]),
                $this->language($by),
                $this->line('planEnquiry.plan', ['{plan}' => Str\capitalize($plan->value)]),
                ...$summary,
            ],
            $named,
            naming: [$by],
        );
    }

    /** @return list<string> */
    private function summary(PlanDifference $difference): array
    {
        $lines = [];

        foreach ([
            'liveEvents' => $difference->eventsOver ?? $difference->eventsFreed,
            'teamSeats' => $difference->seatsOver ?? $difference->seatsFreed,
        ] as $key => $facts) {
            if (null !== $facts) {
                $lines[] = $this->line('planEnquiry.' . $key, [
                    '{have}' => (string) $facts['have'],
                    '{allowed}' => (string) $facts['allowed'],
                ]);
            }
        }

        $people = $difference->peopleOver ?? $difference->peopleFreed;

        if (null !== $people) {
            $lines[] = $this->line('planEnquiry.peoplePerEvent', [
                '{events}' => (string) $people['events'],
                '{allowed}' => (string) $people['allowed'],
            ]);
        }

        foreach ([
            'settingsOff' => $difference->settingsOff,
            'settingsBack' => $difference->settingsBack,
            'adds' => Vec\filter($difference->adds, static fn (PlanFeature $feature): bool => $feature->isShownToBuyers()),
        ] as $key => $features) {
            if ([] !== $features) {
                $lines[] = $this->line('planEnquiry.' . $key, ['{list}' => Str\join(
                    Vec\map($features, static fn (PlanFeature $feature): string => $feature->value),
                    ', ',
                )]);
            }
        }

        return $lines;
    }

    /** The language Soirely writes to the asker in (sc-852), so staff reply in it (sc-121129). */
    private function language(User $by): string
    {
        $code = $this->userMailer->localeFor($by);
        $name = Locale::getDisplayLanguage($code, SupportedLocales::DEFAULT);

        return $this->line('planEnquiry.language', [
            '{language}' => \is_string($name) && '' !== $name ? $name : $code,
            '{code}' => $code,
        ]);
    }

    /** @param array<string, string> $parameters */
    private function line(string $key, array $parameters = []): string
    {
        return $this->userMailer->line($key, SupportedLocales::DEFAULT, $parameters);
    }
}
