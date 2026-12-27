<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Controller;

use App\Domain\Organisation\Interfaces\SamlSignOnInterface;
use App\Domain\Organisation\SingleSignOn\SingleSignIn;
use App\Domain\Organisation\SingleSignOn\TestSignOn;
use App\Domain\User\TokenIssuer;
use App\Enum\SsoProtocol;
use App\Http\Access\Policy\PublicAccess;
use App\Http\Exception\ApiException;
use App\Repository\OrganisationRepository;
use App\Repository\SsoAttemptRepository;
use App\Repository\SsoProviderRepository;
use Psl\Str;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;

/** Where the identity provider sends the browser back (sc-610, sc-107455). Anybody may arrive: only a state we issued does anything, and the way on is configured, never sent. */
#[PublicAccess]
final readonly class SingleSignOnCallbackController
{
    private const string APP_RETURN = 'soirely://sign-in/sso';

    public function __construct(
        private OrganisationRepository $organisationRepository,
        private TestSignOn $testSignOn,
        private SingleSignIn $singleSignIn,
        private SsoAttemptRepository $ssoAttemptRepository,
        private SsoProviderRepository $ssoProviderRepository,
        private SamlSignOnInterface $samlSignOn,
        private RateLimiterFactoryInterface $ssoUnansweredLimiter,
        private string $webOrigin,
    ) {
    }

    #[Route('/api/sso/oidc/{organisationId}/callback', name: 'sso_oidc_callback', requirements: ['organisationId' => '[0-9a-f-]{36}'], methods: ['GET'])]
    public function oidc(Request $request, string $organisationId): RedirectResponse
    {
        $organisation = $this->organisationRepository->find($organisationId) ?? throw ApiException::notFound('access.not_found');
        $query = static function (string $name) use ($request): ?string {
            $value = $request->query->all()[$name] ?? null;

            return \is_string($value) && '' !== $value ? $value : null;
        };
        $state = $query('state') ?? '';
        $said = $query('error_description') ?? $query('error');
        $attempt = $this->ssoAttemptRepository->findOneBy(['stateHash' => TokenIssuer::hash($state)]);

        if (null !== $attempt && SsoProtocol::Oidc !== $attempt->getProvider()->getProtocol()) {
            $attempt = null;
            $state = '';
        }

        if (null !== $attempt?->getClientChallenge() && $attempt->getProvider()->getOrganisation()->getId()->equals($organisation->getId())) {
            return $this->signedIn($state, $attempt->isForDeletion(), $this->singleSignIn->receive($attempt, $query('code'), $said, $request));
        }

        $this->testSignOn->answer($organisation, $state, $query('code'), $said);

        return $this->tested($state);
    }

    /** The HTTP-POST binding: the provider's form posts the response, with the state as its RelayState. */
    #[Route('/api/sso/saml/{organisationId}/acs', name: 'sso_saml_acs', requirements: ['organisationId' => '[0-9a-f-]{36}'], methods: ['POST'])]
    public function saml(Request $request, string $organisationId): RedirectResponse
    {
        $organisation = $this->organisationRepository->find($organisationId) ?? throw ApiException::notFound('access.not_found');
        $field = static function (string $name) use ($request): string {
            $value = $request->request->all()[$name] ?? null;

            return \is_string($value) ? $value : '';
        };
        $state = $field('RelayState');
        $samlResponse = $field('SAMLResponse');
        $attempt = '' === $state ? null : $this->ssoAttemptRepository->findOneBy(['stateHash' => TokenIssuer::hash($state)]);

        if (null === $attempt || SsoProtocol::Saml !== $attempt->getProvider()->getProtocol() || !$attempt->getProvider()->getOrganisation()->getId()->equals($organisation->getId())) {
            $live = SsoProtocol::Saml === $this->ssoProviderRepository->findLive($organisation)?->getProtocol();
            if ($live && $this->ssoUnansweredLimiter->create($organisation->getId()->toRfc4122() . '|' . ($request->getClientIp() ?? ''))->consume()->isAccepted()) {
                // A RelayState names a sign-in we started; one that is gone was answered already, or pruned.
                $this->singleSignIn->refuseUnanswerable($organisation, '' !== $state);
            }

            return $this->onTo('/sign-in/sso?' . \http_build_query(['error' => 'failed']));
        }

        if (null !== $attempt->getClientChallenge()) {
            return $this->signedIn($state, $attempt->isForDeletion(), $this->singleSignIn->receiveSaml($attempt, $samlResponse, $request));
        }

        $this->testSignOn->answerSaml($organisation, $state, $samlResponse);

        return $this->tested($state);
    }

    /** What the Owner gives the provider: Soirely's entity ID, and the Reply URL to post to. */
    #[Route('/api/sso/saml/{organisationId}/metadata', name: 'sso_saml_metadata', requirements: ['organisationId' => '[0-9a-f-]{36}'], methods: ['GET'])]
    public function metadata(string $organisationId): Response
    {
        $organisation = $this->organisationRepository->find($organisationId) ?? throw ApiException::notFound('access.not_found');

        return new Response($this->samlSignOn->metadata($organisation), Response::HTTP_OK, ['Content-Type' => 'application/samlmetadata+xml']);
    }

    private function signedIn(string $state, bool $forDeletion, ?string $handle): RedirectResponse
    {
        $answered = '?' . \http_build_query(null === $handle ? ['error' => 'failed'] : ['handle' => $handle]);

        // A fixed address, never a sent one; the handle is no use without the verifier the app kept.
        return SingleSignIn::isForApp($state)
            ? new RedirectResponse(self::APP_RETURN . $answered, Response::HTTP_SEE_OTHER)
            : $this->onTo(($forDeletion ? '/delete-account' : '/sign-in/sso') . $answered);
    }

    private function tested(string $state): RedirectResponse
    {
        return SingleSignIn::isForApp($state)
            ? new RedirectResponse(self::APP_RETURN, Response::HTTP_SEE_OTHER)
            : $this->onTo('/app/settings/sign-in-rules/single-sign-on');
    }

    private function onTo(string $path): RedirectResponse
    {
        return new RedirectResponse(Str\trim_right($this->webOrigin, '/') . $path, Response::HTTP_SEE_OTHER);
    }
}
