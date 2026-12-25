<?php

declare(strict_types=1);

namespace App\Http\Access;

use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\PlanFeature;
use App\Http\Access\Interfaces\EventDirectoryInterface;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Interfaces\OnboardingGateInterface;
use App\Http\Access\Interfaces\PlanFeaturesInterface;
use App\Http\Access\Interfaces\SupportDirectoryInterface;
use App\Http\Access\Policy\Authenticated;
use App\Http\Access\Policy\InEvent;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Access\Policy\Policy;
use App\Http\Access\Policy\PublicAccess;
use App\Http\Access\Policy\SupportStaff;
use App\Http\Exception\ApiException;
use LogicException;
use Psl\Str;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\ControllerEvent;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

#[AsEventListener(event: KernelEvents::CONTROLLER)]
final readonly class AccessListener
{
    /** The event an InEvent route resolved, for loading its sub-resources through it. */
    public const string EVENT = '_access_event';

    /** On the security token of a session given only to delete the account it names (sc-206806). */
    public const string DELETION_ONLY = '_deletion_only';

    public function __construct(
        private Security $security,
        private OnboardingGateInterface $onboardingGate,
        private MembershipDirectoryInterface $membershipDirectory,
        private EventDirectoryInterface $eventDirectory,
        private TranslatorInterface $translator,
        private SupportDirectoryInterface $supportDirectory,
        private PlanFeaturesInterface $planFeatures,
        private PaddleReviewAccess $paddleReviewAccess,
    ) {
    }

    public function __invoke(ControllerEvent $event): void
    {
        $request = $event->getRequest();
        $route = (string) $request->attributes->get('_route', '');

        if (!$event->isMainRequest() || FrameworkRoutes::isPublic($route)) {
            return;
        }

        $policy = $this->policyOf($event, $route);
        $this->requireOpenToDeletion($event);
        $this->paddleReviewAccess->requireRoute($route, $policy instanceof PublicAccess);

        match (true) {
            $policy instanceof PublicAccess => null,
            $policy instanceof Authenticated => $this->account($route, false),
            $policy instanceof InOrganisation => $this->inOrganisation($request, $route, $policy),
            $policy instanceof InEvent => $this->inEvent($request, $route, $policy),
            $policy instanceof SupportStaff => $this->supportStaff($route, $policy),
            default => throw new LogicException(Str\format('Route "%s" has a policy nothing enforces.', $route)),
        };
    }

    private function supportStaff(string $route, SupportStaff $policy): void
    {
        if (!$this->supportDirectory->holds($this->account($route, false), $policy->permission)) {
            throw self::notFound();
        }
    }

    private function inOrganisation(Request $request, string $route, InOrganisation $policy): void
    {
        $organisationId = self::uuid($request, $policy->parameter);
        $user = $this->account($route, false);

        if ($policy->orOnAnEvent && null !== $policy->permission) {
            $scope = $this->membershipDirectory->eventScopeIn($user, $organisationId);

            if (null === $scope) {
                if ($this->membershipDirectory->isOutsideIn($user, $organisationId)) {
                    throw ApiException::permissionRequired($policy->permission);
                }

                throw self::notFound();
            }

            $this->check($request, $organisationId, $scope->organisation, $scope->anywhere($policy->permission) ? null : $policy->permission, $policy->feature);

            return;
        }

        // Not a member reads as not found: a 403 would confirm the organisation exists.
        $grants = $this->membershipDirectory->grantsIn($user, $organisationId) ?? throw self::notFound();

        if ($policy->featureHeldByLiveEvents && null !== $policy->feature && $this->planFeatures->heldByALiveEvent($organisationId, $policy->feature)) {
            $grants = $grants->alsoUnlocking($policy->feature);
        }

        $this->check($request, $organisationId, $grants, $policy->permission, $policy->feature, $policy->featureLocksReading);
    }

    /** The event is found first, then the caller's grants on it: a Member with no role on it gets the same 404 as an event that does not exist (sc-29912). */
    private function inEvent(Request $request, string $route, InEvent $policy): void
    {
        $eventId = self::uuid($request, $policy->parameter);
        $user = $this->account($route, true);
        $organisationId = $this->eventDirectory->organisationOf($eventId) ?? throw self::notFound();

        $grants = $this->membershipDirectory->grantsOnEvent($user, $organisationId, $eventId) ?? throw $this->noGrantOn($user, $eventId, $policy);
        $opens = null !== $policy->orHolding && $grants->holds($policy->orHolding) ? $policy->orHolding : $policy->permission;
        $this->check($request, $organisationId, $grants, $opens, $policy->feature, $policy->featureLocksReading);

        $request->attributes->set(self::EVENT, $eventId);
    }

    private function noGrantOn(User $user, Uuid $eventId, InEvent $policy): ApiException
    {
        return null !== $policy->endedLink && $this->membershipDirectory->linkEndedWithTheEvent($user, $eventId)
            ? new ApiException(ErrorCode::EventConcluded, $this->translator->trans($policy->endedLink))
            : self::notFound();
    }

    private function check(Request $request, Uuid $organisationId, Grants $grants, ?Permission $permission, ?PlanFeature $feature = null, bool $featureLocksReading = false): void
    {
        if ($grants->isHeldForTwoFactor()) {
            throw new ApiException(ErrorCode::OrganisationTwoFactorOverdue, 'access.two_factor_overdue');
        }

        if ($grants->isReadOnly() && !$request->isMethodSafe()) {
            throw new ApiException(ErrorCode::OAuthOnlyUnlinked, 'access.provider_only_unlinked');
        }

        if (null !== $permission) {
            $grants->require($permission);
        }

        if (null !== $feature && ($featureLocksReading || !$request->isMethodSafe()) && !$grants->unlocks($feature)) {
            throw ApiException::planRequired($feature, $this->planFeatures->availableOn($organisationId, $feature));
        }
    }

    /** Signed in, and through the onboarding gate unless the route is on its exempt list. */
    private function account(string $route, bool $onAnEvent): User
    {
        $user = $this->security->getUser();

        if (!$user instanceof User) {
            throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in', [], null, [
                'WWW-Authenticate' => 'Bearer',
            ]);
        }

        $this->paddleReviewAccess->requireAccount($user);

        if (null !== $user->getDeletionAcceptedAt()) {
            throw new ApiException(ErrorCode::Unauthenticated, 'sign_in.session_ended', headers: ['WWW-Authenticate' => 'Bearer']);
        }

        $refusal = $this->onboardingGate->refusalFor($user, $route, $onAnEvent);

        if (null !== $refusal) {
            throw new ApiException($refusal, $this->translator->trans(match (true) {
                ErrorCode::AccountUnverified !== $refusal => 'gate.details',
                // The title is the same for every occurrence (RFC 9457 §3.1.3); the detail names what is unverified.
                true !== $user->getPrimaryEmailAddress()?->isVerified() => 'gate.email_unverified',
                default => 'gate.phone_unverified',
            }));
        }

        return $user;
    }

    private function requireOpenToDeletion(ControllerEvent $event): void
    {
        if (true === $this->security->getToken()?->hasAttribute(self::DELETION_ONLY) && [] === $event->getAttributes(OpenToAccountDeletion::class)) {
            throw ApiException::forbidden();
        }
    }

    private function policyOf(ControllerEvent $event, string $route): Policy
    {
        $resourceClass = $event->getRequest()->attributes->get('_api_resource_class');

        return PolicyReader::forRoute($event->getController(), $resourceClass)
            ?? throw new LogicException(Str\format('Route "%s" has no access policy.', $route));
    }

    private static function uuid(Request $request, string $parameter): Uuid
    {
        $value = $request->attributes->get($parameter);

        if (!\is_string($value) || !Uuid::isValid($value)) {
            throw self::notFound();
        }

        return Uuid::fromString($value);
    }

    private static function notFound(): ApiException
    {
        return ApiException::notFound('access.not_found');
    }
}
