<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Controller;

use App\Domain\RunOfShow\Crew\CrewPage;
use App\Domain\RunOfShow\EventLinks;
use App\Entity\EventLink;
use App\Enum\LinkPurpose;
use App\Http\Access\Policy\PublicAccess;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Realtime\SubscriberTokenIssuer;
use Psl\Type;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** The crew link (sc-212706), in any browser with no sign-in. The token is a credential, so it travels in the body, never the URL; opening it records nothing (RFC 9110 §9.2.1). */
final readonly class CrewPageController
{
    public function __construct(
        private EventLinks $eventLinks,
        private CrewPage $crewPage,
        private SubscriberTokenIssuer $subscriberTokenIssuer,
    ) {
    }

    /** A replaced link, or one whose event is Finished or called off, answers `gone` and nothing about the event; one never issued, or a deleted event's, is 404. */
    #[Route('/api/crew-links/page', name: 'crew_links_page', methods: ['POST'])]
    #[PublicAccess]
    public function page(Request $request): JsonResponse
    {
        $response = new JsonResponse($this->crewPage->of($this->link($request)));
        $response->headers->set('Referrer-Policy', 'no-referrer');
        $response->headers->set('X-Robots-Tag', 'noindex, nofollow');

        return $response;
    }

    /** A hub token for the event's bare signal to ask again, the room screens' own; a replaced link gets none. */
    #[Route('/api/crew-links/subscriptions', name: 'crew_links_subscribe', methods: ['POST'])]
    #[PublicAccess]
    public function subscribe(Request $request): JsonResponse
    {
        $link = $this->link($request);

        if (null !== $link->getReplacedAt()) {
            throw ApiException::notFound('access.not_found');
        }

        $issued = $this->subscriberTokenIssuer->issueForEventScreens($link->getEvent()->getId());

        return new JsonResponse([
            'token' => $issued->token,
            'expiresAt' => $issued->expiresAt->format(\DATE_ATOM),
        ]);
    }

    private function link(Request $request): EventLink
    {
        $token = Input::body($request, Type\shape(['token' => Type\string()]))['token'];

        return $this->eventLinks->find(LinkPurpose::Crew, $token) ?? throw ApiException::notFound('access.not_found');
    }
}
