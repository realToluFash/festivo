<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Controller;

use App\Domain\Organisation\DomainJoining\DomainSuspender;
use App\Domain\Organisation\Http\OrganisationSerialiser;
use App\Domain\Organisation\Members\MemberSuspension;
use App\Domain\Organisation\OrganisationCreator;
use App\Domain\Organisation\OrganisationRules;
use App\Domain\Organisation\OwnerClaims\OwnerClaimDescriber;
use App\Domain\Organisation\SignInRules\SignInRules;
use App\Entity\Membership;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Grants;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Policy\Authenticated;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\MembershipRepository;
use App\Repository\OrganisationRepository;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

final readonly class OrganisationController
{
    public function __construct(
        private Security $security,
        private MembershipRepository $membershipRepository,
        private OrganisationRepository $organisationRepository,
        private OrganisationRules $organisationRules,
        private EntityManagerInterface $entityManager,
        private MembershipDirectoryInterface $membershipDirectory,
        private SignInRules $signInRules,
        private OrganisationCreator $organisationCreator,
        private DomainSuspender $domainSuspender,
        private MemberSuspension $memberSuspension,
        private OwnerClaimDescriber $ownerClaimDescriber,
        private OrganisationSerialiser $organisationSerialiser,
    ) {
    }

    /** Each organisation the caller is an active member of, with their role in it, and those their access to is paused in (sc-564), with any claim to own it a suspended Owner may stop (sc-6640). */
    #[Route('/api/orgs', name: 'orgs_list', methods: ['GET'])]
    #[Authenticated]
    public function list(): JsonResponse
    {
        $user = $this->security->getUser();

        if ($user instanceof User) {
            $this->domainSuspender->removeExpired(user: $user);
        }

        $memberships = $user instanceof User ? $this->membershipRepository->findActiveFor($user) : [];

        return new JsonResponse([
            'organisations' => Vec\map($memberships, fn (Membership $membership): array => $this->organisationSerialiser->membership(
                $membership,
                $this->membershipDirectory->grantsIn($membership->getUser(), $membership->getOrganisation()->getId()) ?? Grants::only([]),
                $this->signInRules->twoFactorDue($membership),
                $this->membershipDirectory->eventScopeIn($membership->getUser(), $membership->getOrganisation()->getId())?->onAnEvent() ?? [],
            )),
            'paused' => Vec\map(
                $user instanceof User ? $this->membershipRepository->findPausedFor($user) : [],
                fn (Membership $membership): array => [
                    ...$this->organisationSerialiser->organisation($membership->getOrganisation()),
                    'suspension' => $user instanceof User ? $this->memberSuspension->describe($membership, $user) : null,
                    'ownerClaim' => $user instanceof User ? $this->ownerClaimDescriber->forSuspendedOwner($membership->getOrganisation(), $user) : null,
                ],
            ),
        ]);
    }

    /** A further organisation, the caller its Owner; listed as `list()` lists it. */
    #[Route('/api/orgs', name: 'orgs_create', methods: ['POST'])]
    #[Authenticated]
    public function create(Request $request): JsonResponse
    {
        $user = $this->security->getUser();

        if (!$user instanceof User) {
            throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
        }

        $body = Input::body($request, Type\shape([
            'name' => Type\string(),
            'countryCode' => Type\string(),
            'timezone' => Type\optional(Type\string()),
            // The effective date of the Terms Ready to create it? showed over its button (sc-150522).
            'termsAccepted' => Type\optional(Type\nullable(Type\string())),
        ]), ['countryCode' => 'validation.country_invalid']);

        $organisation = $this->organisationCreator->create($user, $body['name'], $body['countryCode'], $body['timezone'] ?? '', $body['termsAccepted'] ?? null);
        $membership = $this->membershipRepository->findActive($user, $organisation->getId())
            ?? throw new LogicException('A created organisation has its creator as a member.');

        return new JsonResponse(['organisation' => $this->organisationSerialiser->membership(
            $membership,
            $this->membershipDirectory->grantsIn($user, $organisation->getId()) ?? Grants::only([]),
            $this->signInRules->twoFactorDue($membership),
            [],
        )], Response::HTTP_CREATED);
    }

    /** Any of the six fields; those left out keep their value. */
    #[Route('/api/orgs/{organisationId}', name: 'orgs_update', methods: ['PATCH'])]
    #[InOrganisation(Permission::OrganisationManage)]
    public function update(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisationRepository->find($organisationId)
            ?? throw ApiException::notFound('access.not_found');

        $body = Input::body($request, Type\shape([
            'name' => Type\optional(Type\string()),
            'countryCode' => Type\optional(Type\string()),
            'currency' => Type\optional(Type\string()),
            'timezone' => Type\optional(Type\string()),
            'contactAddress' => Type\optional(Type\string()),
            'locale' => Type\optional(Type\string()),
        ]), ['countryCode' => 'validation.country_invalid']);

        $unreleased = $this->organisationRules->unreleased($body['countryCode'] ?? '', $organisation->getCountryCode());

        if (null !== $unreleased) {
            throw ApiException::validation([$unreleased]);
        }

        $fields = $this->organisationRules->check([
            'name' => $body['name'] ?? $organisation->getName(),
            'countryCode' => $body['countryCode'] ?? $organisation->getCountryCode(),
            'currency' => $body['currency'] ?? $organisation->getCurrency(),
            'timezone' => $body['timezone'] ?? $organisation->getTimezone(),
            'contactAddress' => $body['contactAddress'] ?? $organisation->getContactAddress(),
            'locale' => $body['locale'] ?? $organisation->getLocale(),
        ], $organisation->getCurrency());

        $organisation->setName($fields['name']);
        $organisation->setCountryCode($fields['countryCode']);
        $organisation->setCurrency($fields['currency']);
        $organisation->setTimezone($fields['timezone']);
        $organisation->setContactAddress($fields['contactAddress']);
        $organisation->setLocale($fields['locale']);
        $this->entityManager->flush();

        return new JsonResponse($this->organisationSerialiser->organisation($organisation));
    }
}
