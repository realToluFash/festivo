<?php

declare(strict_types=1);

namespace App\Domain\Billing\Support\Controller;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Billing\Catalogue\Exception\CatalogueRefused;
use App\Entity\CatalogueVersion;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\CataloguePart;
use App\Enum\ErrorCode;
use App\Enum\SupportPermission;
use App\Http\Access\Policy\SupportStaff;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\CatalogueVersionRepository;
use App\Repository\SubscriptionRepository;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Support moves one organisation's subscription onto another plans version (sc-147458), from the Subscription card of its Billing page. */
final readonly class SupportPlansVersionController
{
    private const string PATH = '/api/support/organisations/{organisationId}/billing';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private CatalogueVersionRepository $catalogueVersionRepository,
        private Catalogue $catalogue,
        private CatalogueKeeper $catalogueKeeper,
        private TranslatorInterface $translator,
        private Security $security,
    ) {
    }

    /** Every published plans version, newest first; a withdrawn one is deleted, so it is never listed. */
    #[Route(self::PATH . '/plans-versions', name: 'support_billing_plans_versions', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function versions(string $organisationId): JsonResponse
    {
        $on = $this->subscriptionOf($organisationId)->getCatalogueVersion()->getName();
        $inForce = $this->catalogue->inForce()->name;

        return new JsonResponse(['versions' => Vec\map(
            $this->catalogueVersionRepository->findPlansNewestFirst(),
            static fn (CatalogueVersion $version): array => [
                'name' => $version->getName(),
                'publishedAt' => $version->getPublishedAt()->format(\DATE_ATOM),
                'inForce' => $version->getName() === $inForce,
                'on' => $version->getName() === $on,
            ],
        )]);
    }

    /** A version gone since the list loaded is a 409 carrying `version: withdrawn`, the one it is on `version: already_on`; either leaves everything as it was. */
    #[Route(self::PATH . '/plans-version', name: 'support_billing_plans_version_move', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function move(Request $request, string $organisationId): Response
    {
        $subscription = $this->subscriptionOf($organisationId);
        $sent = Input::body($request, Type\shape(['to' => Type\string(), 'reason' => Type\string()]));

        if ('' === Str\trim($sent['reason'])) {
            throw ApiException::validation([[
                'propertyPath' => 'reason',
                'message' => $this->translator->trans('support.plans_version_reason_required'),
                'code' => ErrorCode::ValidationFailed->value,
            ]]);
        }

        $to = $this->catalogueVersionRepository->findOneByName(CataloguePart::Plans, $sent['to'])
            ?? throw new ApiException(ErrorCode::Conflict, 'support.plans_version_withdrawn', members: ['plansVersion' => 'withdrawn']);

        if ($subscription->getCatalogueVersion() === $to) {
            throw new ApiException(ErrorCode::Conflict, 'support.plans_version_already_on', members: ['plansVersion' => 'already_on']);
        }

        try {
            $this->catalogueKeeper->moveOne($subscription, $to, $sent['reason'], $this->staff());
        } catch (CatalogueRefused $refused) {
            throw new ApiException(ErrorCode::Conflict, $refused->getMessage(), [], $refused);
        }

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    private function subscriptionOf(string $organisationId): Subscription
    {
        $organisation = (Uuid::isValid($organisationId) ? $this->entityManager->find(Organisation::class, Uuid::fromString($organisationId)) : null)
            ?? throw new ApiException(ErrorCode::NotFound, 'access.not_found', members: ['organisation' => 'unknown']);

        return $this->subscriptionRepository->findCurrentOf($organisation->getId());
    }

    private function staff(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new LogicException('The access layer lets only an account through.');
    }
}
