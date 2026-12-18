<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Domain\Billing\Interfaces\BillingReadOnlyInterface;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Enum\ErrorCode;
use App\Enum\EventStatus;
use App\Enum\SubscriptionStatus;
use App\Http\Exception\ApiException;
use App\Repository\SubscriptionRepository;
use Symfony\Contracts\Translation\TranslatorInterface;

final readonly class BillingReadOnly implements BillingReadOnlyInterface
{
    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private TranslatorInterface $translator,
    ) {
    }

    public function requireNewWork(Organisation $organisation): void
    {
        if (SubscriptionStatus::ReadOnly === $this->subscriptionRepository->findCurrentOf($organisation->getId())->getStatus()) {
            throw new ApiException(
                ErrorCode::BillingReadOnly,
                $this->translator->trans('billing.read_only', ['organisation' => $organisation->getName()]),
            );
        }
    }

    public function requireNewWorkOn(Event $event): void
    {
        if (EventStatus::Live !== $event->getStatus()) {
            $this->requireNewWork($event->getOrganisation());
        }
    }
}
