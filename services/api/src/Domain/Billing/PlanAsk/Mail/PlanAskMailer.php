<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk\Mail;

use App\Domain\Billing\PlanAsk\Model\AskedBy;
use App\Domain\Billing\PlanAsk\Model\LockedPage;
use App\Domain\User\Mail\UserMailer;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\AccountMail;
use App\Enum\CatalogueLimit;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use DateTimeImmutable;
use Psl\Str;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\Translation\TranslatorInterface;

final readonly class PlanAskMailer
{
    public function __construct(
        private UserMailer $userMailer,
        private TranslatorInterface $translator,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    /** @param ?array{planAllowed: int, endsAt: DateTimeImmutable} $raised */
    public function send(
        User $owner,
        string $address,
        Organisation $organisation,
        AskedBy $asker,
        CatalogueLimit $limit,
        string $plan,
        int $used,
        int $allowed,
        ?Event $event,
        ?array $raised,
        ?Plan $lift = null,
    ): void {
        $locale = $this->userMailer->localeFor($owner);

        if ($asker->invitee) {
            $refusal = $this->userMailer->line('planAsk.title.accept', $locale, ['organisation' => $organisation->getName()]);
        } else {
            $prefix = null === $raised ? 'planAsk.' : 'planAsk.raised.';
            $planName = Plan::from($plan)->label($this->translator, $locale);
            $figure = ['used' => $used, 'allowed' => $allowed];
            $refusal = Str\join([
                $this->userMailer->line($prefix . 'title.' . $limit->value, $locale, ['allowed' => $allowed]),
                ...(null === $raised ? [] : [$this->userMailer->line('planAsk.raised.until', $locale, [
                    'until' => $this->userMailer->deadline($raised['endsAt']->modify('-1 minute'), $owner, $locale),
                    'plan' => $planName,
                    'planAllowed' => $raised['planAllowed'],
                ])]),
                ...(null === $event ? [] : [$this->userMailer->line('planAsk.event', $locale, ['event' => $event->getName()])]),
                $this->userMailer->line($prefix . 'figure.' . $limit->value, $locale, null === $raised ? [...$figure, 'plan' => $planName] : $figure),
            ], "\n");
        }

        if (null !== $lift) {
            $refusal = Str\join([$refusal, $this->userMailer->line('planAsk.lift', $locale, [
                'plan' => $lift->label($this->translator, $locale),
            ])], "\n");
        }

        $this->deliver($owner, $address, $organisation, $asker, $refusal, $lift?->value ?? $limit->value);
    }

    /** One owner's copy of Ask an owner from a locked Enterprise page, naming the page (sc-72241). */
    public function aboutEnterprise(User $owner, string $address, Organisation $organisation, User $asker, LockedPage $page): void
    {
        $locale = $this->userMailer->localeFor($owner);
        $title = $this->userMailer->line('planAsk.title.enterprise.' . $page->value, $locale);

        $this->deliver($owner, $address, $organisation, AskedBy::member($asker), $title, 'enterprise');
    }

    public function aboutFeature(User $owner, string $address, Organisation $organisation, User $asker, PlanFeature $feature, Plan $plan): void
    {
        $locale = $this->userMailer->localeFor($owner);
        $title = $this->userMailer->line('planAsk.title.feature.' . $feature->value, $locale, [
            'plan' => $plan->label($this->translator, $locale),
        ]);

        $this->deliver($owner, $address, $organisation, AskedBy::member($asker), $title, $plan->value);
    }

    /** One owner's copy of Ask an owner past too few credits, naming the event, with the link to Plan and billing itself (sc-114844). */
    public function aboutCredits(User $owner, string $address, Organisation $organisation, User $asker, Event $event): void
    {
        $locale = $this->userMailer->localeFor($owner);

        $this->userMailer->send(
            AccountMail::PlanAsk,
            $address,
            $locale,
            'creditAsk.subject',
            [
                $this->userMailer->line('creditAsk.opening', $locale, ['name' => $asker->getName()]),
                $this->userMailer->line('creditAsk.event', $locale, ['event' => $event->getName()]),
                $this->userMailer->line('creditAsk.link', $locale, [
                    'label' => $this->userMailer->line('creditAsk.linkLabel', $locale),
                    'url' => $this->planAndBilling($organisation),
                ]),
            ],
            ['organisation' => $organisation->getName()],
            naming: [$asker],
        );
    }

    private function deliver(User $owner, string $address, Organisation $organisation, AskedBy $asker, string $refusal, string $inView): void
    {
        $locale = $this->userMailer->localeFor($owner);
        $named = ['organisation' => $organisation->getName()];

        $url = $this->planAndBilling($organisation) . '&plans=compare&limit=' . $inView;

        $this->userMailer->send(
            AccountMail::PlanAsk,
            $address,
            $locale,
            'planAsk.subject',
            [
                $this->userMailer->line('planAsk.opening', $locale, ['name' => $asker->name]),
                $refusal,
                $this->userMailer->line('planAsk.link', $locale, [
                    'label' => $this->userMailer->line('planAsk.linkLabel', $locale),
                    'url' => $url,
                ]),
            ],
            $named,
            naming: [$asker->user],
        );
    }

    /** The organisation goes with the address so its reader is switched to it. */
    private function planAndBilling(Organisation $organisation): string
    {
        return Str\trim_right($this->webOrigin, '/') . '/app/settings/plan-and-billing?organisation=' . $organisation->getId()->toRfc4122();
    }
}
