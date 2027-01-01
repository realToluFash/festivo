<?php

declare(strict_types=1);

namespace App\Domain\Billing\Support\Controller;

use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Domain\Billing\Support\SupportOverrides;
use App\Domain\User\Mail\UserMailer;
use App\Entity\Organisation;
use App\Entity\SupportOverride;
use App\Entity\User;
use App\Enum\CatalogueLimit;
use App\Enum\ErrorCode;
use App\Enum\PlanFeature;
use App\Enum\SupportPermission;
use App\Http\Access\Policy\SupportStaff;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\SupportOverrideRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** The Overrides card on an organisation's Billing in the support console (sc-147454): what the plan can lift, the active and ended overrides, adding one and ending one now. */
final readonly class SupportOverrideController
{
    private const string PATH = '/api/support/organisations/{organisationId}/billing/overrides';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SupportOverrideRepository $supportOverrideRepository,
        private SupportOverrides $supportOverrides,
        private UserMailer $userMailer,
        private Security $security,
    ) {
    }

    #[Route(self::PATH, name: 'support_overrides', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function overrides(string $organisationId): JsonResponse
    {
        $organisation = $this->organisationOf($organisationId);
        $terms = $this->supportOverrides->planTermsOf($organisation);
        $offered = $this->supportOverrides->offered($organisation, $terms);
        $window = $this->supportOverrides->window($terms);
        $all = $this->supportOverrideRepository->findOf($organisation->getId());
        $active = Vec\filter($all, $this->supportOverrides->isActive(...));
        $ended = Vec\sort_by(
            Vec\filter($all, fn (SupportOverride $override): bool => !$this->supportOverrides->isActive($override)),
            static fn (SupportOverride $override): int => -self::endedAt($override)->getTimestamp(),
        );

        return new JsonResponse([
            'offered' => [
                'limits' => Vec\map($offered['limits'], static fn (CatalogueLimit $limit): array => ['key' => $limit->value, 'planValue' => $terms->limit($limit)->allowance->amount]),
                'features' => Vec\map($offered['features'], static fn (PlanFeature $feature): string => $feature->value),
            ],
            'window' => null === $terms->supportOverrideDays ? null : [
                'first' => $window['first']->format('Y-m-d'),
                'last' => $window['last']->format('Y-m-d'),
                'days' => $terms->supportOverrideDays,
            ],
            'active' => Vec\map($active, static fn (SupportOverride $override): array => self::row($terms, $override, true)),
            'ended' => Vec\map($ended, static fn (SupportOverride $override): array => self::row($terms, $override, false)),
        ]);
    }

    #[Route(self::PATH, name: 'support_override_add', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function add(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisationOf($organisationId);
        $body = Input::body($request, Type\shape([
            'limit' => Type\optional(Type\nullable(Type\string())),
            'feature' => Type\optional(Type\nullable(Type\string())),
            'value' => Type\optional(Type\nullable(Type\string())),
            'endsOn' => Type\optional(Type\nullable(Type\string())),
            'reason' => Type\optional(Type\nullable(Type\string())),
        ]));
        $override = $this->supportOverrides->add($organisation, $this->staff(), [
            'limit' => $body['limit'] ?? null,
            'feature' => $body['feature'] ?? null,
            'value' => $body['value'] ?? null,
            'endsOn' => $body['endsOn'] ?? null,
            'reason' => $body['reason'] ?? null,
        ], $request->getLocale(), $this->userMailer->answeredFormattingLocale());

        return new JsonResponse(self::row($this->supportOverrides->planTermsOf($organisation), $override, true), Response::HTTP_CREATED);
    }

    #[Route(self::PATH . '/{overrideId}/end', name: 'support_override_end', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function end(Request $request, string $organisationId, string $overrideId): JsonResponse
    {
        $organisation = $this->organisationOf($organisationId);
        $override = (Uuid::isValid($overrideId) ? $this->supportOverrideRepository->findOneOf($organisation->getId(), Uuid::fromString($overrideId)) : null)
            ?? throw ApiException::notFound('access.not_found');
        $body = Input::body($request, Type\shape(['reason' => Type\optional(Type\nullable(Type\string()))]));
        $this->supportOverrides->end($override, $this->staff(), $body['reason'] ?? '');

        return new JsonResponse(self::row($this->supportOverrides->planTermsOf($organisation), $override, false));
    }

    /** @return array<string, mixed> */
    private static function row(PlanTerms $terms, SupportOverride $override, bool $active): array
    {
        $limit = $override->getLimit();
        $feature = $override->getFeature();

        return [
            'id' => $override->getId()->toRfc4122(),
            'kind' => null === $limit ? 'feature' : 'limit',
            'key' => $limit?->value ?? $feature?->value,
            // The current plan's, so it follows a plan change during the override (pm, 11 Dec).
            'planValue' => null !== $limit ? $terms->limit($limit)->allowance->written() : null !== $feature && $terms->unlocks($feature),
            'value' => null === $limit ? true : $override->getValue(),
            'endsOn' => $override->getEndsAt()->modify('-1 day')->format('Y-m-d'),
            'agent' => $override->getAgentName(),
            'reason' => $override->getReason(),
            'addedAt' => $override->getAddedAt()->format(\DATE_ATOM),
            'ended' => $active ? null : [
                'by' => $override->getEndedByName(),
                'at' => self::endedAt($override)->format(\DATE_ATOM),
                'reason' => $override->getEndReason(),
            ],
        ];
    }

    private static function endedAt(SupportOverride $override): DateTimeImmutable
    {
        return $override->getEndedAt() ?? $override->getEndsAt();
    }

    private function organisationOf(string $organisationId): Organisation
    {
        return (Uuid::isValid($organisationId) ? $this->entityManager->find(Organisation::class, Uuid::fromString($organisationId)) : null)
            ?? throw new ApiException(ErrorCode::NotFound, 'access.not_found', members: ['organisation' => 'unknown']);
    }

    private function staff(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new LogicException('The access layer lets only an account through.');
    }
}
