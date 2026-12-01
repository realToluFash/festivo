<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Entity\Event;
use App\Entity\Organisation;
use App\Enum\ErrorCode;
use App\Enum\EventStatus;
use App\Enum\SubscriptionStatus;
use App\Http\Exception\ApiException;
use App\Repository\SubscriptionRepository;
use Symfony\Contracts\Translation\TranslatorInterface;

/** An organisation that has not paid makes no new work, and a live event runs on untouched (sc-3937, docs/architecture/billing.md). */
final readonly class BillingReadOnly
{
    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private TranslatorInterface $translator,
    ) {
    }

    /** Refused 403 `billing_read_only`: creating an event, making a draft live, inviting a member. */
    public function requireNewWork(Organisation $organisation): void
    {
        if (SubscriptionStatus::ReadOnly === $this->subscriptionRepository->findCurrentOf($organisation->getId())->getStatus()) {
            throw new ApiException(
                ErrorCode::BillingReadOnly,
                $this->translator->trans('billing.read_only', ['organisation' => $organisation->getName()]),
            );
        }
    }

    /** Adding a guest or messaging guests: refused only on an event that is not live. */
    public function requireNewWorkOn(Event $event): void
    {
        if (EventStatus::Live !== $event->getStatus()) {
            $this->requireNewWork($event->getOrganisation());
        }
    }
}
