<?php

declare(strict_types=1);

namespace App\Domain\Billing\Refund\Mail;

use App\Domain\User\Mail\UserMailer;
use App\Entity\Organisation;
use App\Entity\PaymentRefund;
use App\Entity\User;
use App\Enum\AccountMail;
use App\Enum\SupportPermission;
use App\Locale\Money;
use App\Repository\SupportGrantRepository;
use Psl\Str;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** `refund_approval`: every other staff member holding the billing permission hears that a refund waits for them, as a credit correction's approval is told (sc-147455, sc-147456). */
final readonly class RefundApprovalMailer
{
    public function __construct(
        private UserMailer $userMailer,
        private SupportGrantRepository $supportGrantRepository,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    public function send(PaymentRefund $refund, Organisation $organisation, User $asker): void
    {
        foreach ($this->supportGrantRepository->holdersOf(SupportPermission::Billing) as $staff) {
            $address = $staff->getPrimaryEmailAddress()?->getAddress();

            if (null === $address || $staff->getId()->equals($asker->getId())) {
                continue;
            }

            $locale = $this->userMailer->localeFor($staff);
            $named = ['organisation' => $organisation->getName()];

            $this->userMailer->send(AccountMail::RefundApproval, $address, $locale, 'refundApproval.subject', [
                $this->userMailer->line('refundApproval.body', $locale, [
                    ...$named,
                    'amount' => Money::written($refund->getAmount(), $refund->getCurrency()),
                    'currency' => $refund->getCurrency(),
                    'invoice' => $refund->getInvoice()->getNumber(),
                    'agent' => $refund->getAskedByName(),
                    'reason' => $refund->getReason(),
                ]),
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
