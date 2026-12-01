<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk\Mail;

use App\Domain\Billing\PlanAsk\Model\AskedBy;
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

    /** @return bool whether the owner has an address to send it to */
    public function send(
        User $owner,
        Organisation $organisation,
        AskedBy $asker,
        CatalogueLimit $limit,
        string $plan,
        int $used,
        int $allowed,
        ?Event $event,
    ): bool {
        $address = $owner->getPrimaryEmailAddress()?->getAddress();

        if (null === $address) {
            return false;
        }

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

        // The organisation goes with the address so its reader is switched to it, and the limit so Compare plans shows the same card Change plan does.
        $url =
            Str\trim_right($this->webOrigin, '/')
            . '/app/settings/plan-and-billing?organisation='
            . $organisation->getId()->toRfc4122()
            . '&plans=compare&limit='
            . $limit->value;

        $this->userMailer->send(
            AccountMail::PlanAsk,
            $address,
            $locale,
            'planAsk.subject',
            [
                $this->userMailer->line('planAsk.opening', $locale, ['name' => $asker->name]),
                Str\join($refusal, "\n"),
                $this->userMailer->line('planAsk.link', $locale, [
                    'label' => $this->userMailer->line('planAsk.linkLabel', $locale),
                    'url' => $url,
                ]),
            ],
            $named,
        );

        return true;
    }
}
