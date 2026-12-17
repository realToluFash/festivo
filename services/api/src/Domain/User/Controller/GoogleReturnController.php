<?php

declare(strict_types=1);

namespace App\Domain\User\Controller;

use App\Domain\User\Provider\ProviderAppReturn;
use App\Enum\IdentityProvider;
use App\Http\Access\Policy\PublicAccess;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

// Google answers Android's Confirm it's you here, since its clients refuse the app's scheme. Only the app starts a
// run that returns here, so every answer goes back by the App Link: a one-time handle, a cancel, or `expired` for a
// state the API no longer holds, which the app shows as a failure.
#[PublicAccess]
final readonly class GoogleReturnController
{
    public function __construct(
        private string $googleAppLink,
        private ProviderAppReturn $providerAppReturn,
    ) {
    }

    #[Route('/api/auth/oauth/google/return', name: 'auth_oauth_google_return', methods: ['GET'])]
    public function return(Request $request): RedirectResponse
    {
        $state = $request->query->get('state');
        $code = $request->query->get('code');

        $appLinkQuery = \is_string($state) && '' !== $state
            ? $this->providerAppReturn->receive(IdentityProvider::Google, $state, \is_string($code) ? $code : null)
            : null;

        return new RedirectResponse($this->googleAppLink . '?' . \http_build_query($appLinkQuery ?? ['error' => 'expired']), Response::HTTP_SEE_OTHER);
    }
}
