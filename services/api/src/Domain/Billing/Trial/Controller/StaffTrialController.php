<?php

declare(strict_types=1);

namespace App\Domain\Billing\Trial\Controller;

use App\Domain\Billing\Trial\EnterpriseTrials;
use App\Entity\Organisation;
use App\Entity\Trial;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\SupportPermission;
use App\Http\Access\Policy\SupportStaff;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Locale\LocaleNumbers;
use App\Repository\SubscriptionRepository;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Str;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** Staff with the billing permission start an organisation's Enterprise trial and extend it (sc-147457); anybody else gets the access layer's 404. */
final readonly class StaffTrialController
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private EnterpriseTrials $enterpriseTrials,
        private Security $security,
    ) {
    }

    #[Route('/api/support/organisations/{organisationId}/trial', name: 'support_trial_start', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function start(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        $body = Input::body($request, Type\shape(['reason' => Type\nullable(Type\string())]));
        $reason = Str\trim($body['reason'] ?? '');

        $refused = self::reasonRefused($reason);

        if (null !== $refused) {
            throw ApiException::validation([$refused]);
        }

        return $this->answer($this->enterpriseTrials->start($organisation, $this->staff(), $reason), Response::HTTP_CREATED);
    }

    #[Route('/api/support/organisations/{organisationId}/trial/extension', name: 'support_trial_extend', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function extend(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        $body = Input::body($request, Type\shape([
            'days' => Type\nullable(Type\union(Type\num(), Type\string())),
            'reason' => Type\nullable(Type\string()),
        ]));
        $most = $this->enterpriseTrials->termsOf($this->subscriptionRepository->findCurrentOf($organisation->getId()))->extensionDays;
        $days = $body['days'];

        if (\is_string($days)) {
            $days = '' === Str\trim($days) ? null : LocaleNumbers::whole($days, $request->getLocale()) ?? $days;
        }
        $reason = Str\trim($body['reason'] ?? '');
        $violations = [];

        if (null === $days) {
            $violations[] = self::violation('days', 'validation.trial_days_blank', ['{most}' => $most]);
        } elseif (!\is_int($days) || $days < 1 || $days > $most) {
            $violations[] = self::violation('days', 'validation.trial_days_range', ['{most}' => $most]);
        }

        $refused = self::reasonRefused($reason);

        if (null !== $refused) {
            $violations[] = $refused;
        }

        if ([] !== $violations || !\is_int($days)) {
            throw ApiException::validation($violations);
        }

        return $this->answer($this->enterpriseTrials->extend($organisation, $this->staff(), $days, $reason), Response::HTTP_OK);
    }

    private function answer(Trial $trial, int $status): JsonResponse
    {
        return new JsonResponse([
            'startedAt' => $trial->getStartedAt()->format(\DATE_ATOM),
            'endsAt' => $trial->getEndsAt()->format(\DATE_ATOM),
            'extendedDays' => $trial->getExtendedDays(),
        ], $status);
    }

    private function organisation(string $organisationId): Organisation
    {
        return (Uuid::isValid($organisationId) ? $this->entityManager->find(Organisation::class, Uuid::fromString($organisationId)) : null)
            ?? throw ApiException::notFound('access.not_found');
    }

    private function staff(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new LogicException('The access layer lets only an account through.');
    }

    /** @return ?array{propertyPath: string, message: string, code: string, parameters: array<string, int|string>} */
    private static function reasonRefused(string $reason): ?array
    {
        return match (true) {
            '' === $reason => self::violation('reason', 'validation.trial_reason_blank'),
            Str\length($reason) > Trial::REASON_MAXIMUM => self::violation('reason', 'validation.payment_reason_too_long', ['{max}' => Trial::REASON_MAXIMUM]),
            default => null,
        };
    }

    /**
     * @param array<string, int|string> $parameters
     *
     * @return array{propertyPath: string, message: string, code: string, parameters: array<string, int|string>}
     */
    private static function violation(string $path, string $key, array $parameters = []): array
    {
        return ['propertyPath' => $path, 'message' => $key, 'code' => ErrorCode::ValidationFailed->value, 'parameters' => $parameters];
    }
}
