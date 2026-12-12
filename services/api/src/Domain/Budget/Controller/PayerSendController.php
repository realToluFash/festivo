<?php

declare(strict_types=1);

namespace App\Domain\Budget\Controller;

use App\Domain\Budget\Http\ShareLinksSerialiser;
use App\Domain\Budget\Share\PayerSends;
use App\Entity\Payer;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\PlanFeature;
use App\Http\Access\InThisEvent;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use Psl\Str;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Send to a payer (sc-1300): budget.manage, since it makes a share link (sc-94, decided 6 Nov). A removed payer is 404 and nothing is made. */
final readonly class PayerSendController
{
    public function __construct(
        private string $webOrigin,
        private Security $security,
        private PayerSends $payerSends,
        private ShareLinksSerialiser $shareLinksSerialiser,
    ) {
    }

    /** 201 with a link just made, 200 with the payer's live link. The token is in this answer and nowhere else. */
    #[Route('/api/events/{eventId}/budget/payers/{payerId}/send', name: 'budget_payers_send', methods: ['POST'])]
    #[InEvent(Permission::BudgetManage, feature: PlanFeature::Budget)]
    public function send(#[InThisEvent('payerId')] Payer $payer): JsonResponse
    {
        $user = $this->security->getUser();

        if (!$user instanceof User) {
            throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
        }

        $sent = $this->payerSends->send($payer->getEvent(), $payer, $user);

        return new JsonResponse([
            'link' => $this->shareLinksSerialiser->one($sent->link),
            'token' => $sent->token,
            'url' => Str\trim_right($this->webOrigin, '/') . '/b/' . $sent->token,
            'made' => $sent->made,
        ], $sent->made ? Response::HTTP_CREATED : Response::HTTP_OK);
    }
}
