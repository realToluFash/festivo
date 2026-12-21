<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits\Mail;

use App\Domain\User\Mail\UserMailer;
use App\Entity\CreditCorrection;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\AccountMail;
use App\Enum\SupportPermission;
use App\Repository\SupportGrantRepository;
use Psl\Str;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** `credit_approval`: every other staff member holding the billing permission hears that a correction waits for them, in their own language, with a link to the organisation's Billing page (sc-147455). */
final readonly class CreditApprovalMailer
{
    public function __construct(
        private UserMailer $userMailer,
        private SupportGrantRepository $supportGrantRepository,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    public function send(CreditCorrection $correction, Organisation $organisation, User $asker): void
    {
        foreach ($this->supportGrantRepository->holdersOf(SupportPermission::Billing) as $staff) {
            $address = $staff->getPrimaryEmailAddress()?->getAddress();

            if (null === $address || $staff->getId()->equals($asker->getId())) {
                continue;
            }

            $locale = $this->userMailer->localeFor($staff);
            $named = ['organisation' => $organisation->getName()];
            $prefix = 'creditApproval.' . $correction->getKind()->value;

            $this->userMailer->send(AccountMail::CreditApproval, $address, $locale, $prefix . '.subject', [
                $this->userMailer->line($prefix . '.body', $locale, [...$named, 'credits' => $correction->getCredits(), 'agent' => $correction->getAskedByName(), 'reason' => $correction->getReason()]),
                $this->userMailer->line('creditApproval.link', $locale, [
                    'label' => $this->userMailer->line('creditApproval.linkLabel', $locale),
                    'url' => Str\trim_right($this->webOrigin, '/') . '/support/organisations/' . $organisation->getId()->toRfc4122() . '/billing',
                ]),
                '--',
                $this->userMailer->line('creditApproval.footer', $locale),
            ], $named);
        }
    }
}
