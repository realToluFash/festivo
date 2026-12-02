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
use Psl\Str;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** `plan_ask`: one owner's copy of Ask an owner, in their language, in the refusal's own words and the server's figures (sc-100169). */
final readonly class PlanAskMailer
{
    public function __construct(
        private UserMailer $userMailer,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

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
    ): void {
        $locale = $this->userMailer->localeFor($owner);
        $named = ['organisation' => $organisation->getName()];

        // An invitee's refusal gives a title naming the organisation and no figure line.
        $refusal = $asker->invitee
            ? [$this->userMailer->line('planAsk.title.accept', $locale, $named)]
            : [
                $this->userMailer->line('planAsk.title.' . $limit->value, $locale, ['allowed' => $allowed]),
                ...(null === $event ? [] : [$this->userMailer->line('planAsk.event', $locale, ['event' => $event->getName()])]),
                $this->userMailer->line('planAsk.figure.' . $limit->value, $locale, [
                    'used' => $used,
                    'allowed' => $allowed,
                    'plan' => Str\capitalize($plan),
                ]),
            ];

        // The limit goes with the link so Compare plans shows the same card Change plan does.
        $this->deliver($owner, $address, $organisation, $asker->name, Str\join($refusal, "\n"), $limit->value);
    }

    /** One owner's copy of Ask an owner from a locked Enterprise page, naming the page (sc-72241). */
    public function aboutEnterprise(User $owner, string $address, Organisation $organisation, string $asker, LockedPage $page): void
    {
        $locale = $this->userMailer->localeFor($owner);
        $title = $this->userMailer->line('planAsk.title.enterprise.' . $page->value, $locale);

        $this->deliver($owner, $address, $organisation, $asker, $title, 'enterprise');
    }

    /** One owner's copy of Ask an owner past too few credits, naming the event, with the link to Plan and billing itself (sc-114844). */
    public function aboutCredits(User $owner, string $address, Organisation $organisation, string $asker, Event $event): void
    {
        $locale = $this->userMailer->localeFor($owner);

        $this->userMailer->send(
            AccountMail::PlanAsk,
            $address,
            $locale,
            'creditAsk.subject',
            [
                $this->userMailer->line('creditAsk.opening', $locale, ['name' => $asker]),
                $this->userMailer->line('creditAsk.event', $locale, ['event' => $event->getName()]),
                $this->userMailer->line('creditAsk.link', $locale, [
                    'label' => $this->userMailer->line('creditAsk.linkLabel', $locale),
                    'url' => $this->planAndBilling($organisation),
                ]),
            ],
            ['organisation' => $organisation->getName()],
        );
    }

    private function deliver(User $owner, string $address, Organisation $organisation, string $asker, string $refusal, string $inView): void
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
                $this->userMailer->line('planAsk.opening', $locale, ['name' => $asker]),
                $refusal,
                $this->userMailer->line('planAsk.link', $locale, [
                    'label' => $this->userMailer->line('planAsk.linkLabel', $locale),
                    'url' => $url,
                ]),
            ],
            $named,
        );
    }

    /** The organisation goes with the address so its reader is switched to it. */
    private function planAndBilling(Organisation $organisation): string
    {
        return Str\trim_right($this->webOrigin, '/') . '/app/settings/plan-and-billing?organisation=' . $organisation->getId()->toRfc4122();
    }
}
