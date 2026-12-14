<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Controller;

use App\Domain\RunOfShow\Cue\Texts\CueTexts;
use App\Domain\RunOfShow\EventLinks;
use App\Entity\EventLink;
use App\Enum\LinkPurpose;
use App\Http\Access\Policy\PublicAccess;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Locale\SupportedLocales;
use Psl\Type;
use SensitiveParameter;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Text me before I'm on (sc-14611), on a cue link with no sign-in: the token travels in the body, as on the page. A replaced link, or one no item names, has none of it. */
final readonly class CueTextsController
{
    public function __construct(
        private EventLinks $eventLinks,
        private CueTexts $cueTexts,
    ) {
    }

    #[Route('/api/cue-links/texts/code', name: 'cue_texts_send_code', methods: ['POST'])]
    #[PublicAccess]
    public function sendCode(Request $request): Response
    {
        $body = Input::body($request, Type\shape([
            'token' => Type\string(),
            'number' => Type\string(),
            'countryCode' => Type\string(),
            'locale' => Type\optional(Type\string()),
        ]));
        $this->cueTexts->sendCode($this->link($body['token']), $body['number'], $body['countryCode'], SupportedLocales::narrow($body['locale'] ?? null));

        return $this->answered();
    }

    #[Route('/api/cue-links/texts/code/resend', name: 'cue_texts_resend', methods: ['POST'])]
    #[PublicAccess]
    public function resend(Request $request): Response
    {
        $this->cueTexts->resend($this->linkOf($request));

        return $this->answered();
    }

    #[Route('/api/cue-links/texts/verify', name: 'cue_texts_verify', methods: ['POST'])]
    #[PublicAccess]
    public function verify(Request $request): Response
    {
        $body = Input::body($request, Type\shape(['token' => Type\string(), 'code' => Type\string()]));
        $this->cueTexts->prove($this->link($body['token']), $body['code']);

        return $this->answered();
    }

    #[Route('/api/cue-links/texts/keep', name: 'cue_texts_keep', methods: ['POST'])]
    #[PublicAccess]
    public function keep(Request $request): Response
    {
        $this->cueTexts->keep($this->linkOf($request));

        return $this->answered();
    }

    #[Route('/api/cue-links/texts/stop', name: 'cue_texts_stop', methods: ['POST'])]
    #[PublicAccess]
    public function stop(Request $request): Response
    {
        $this->cueTexts->stop($this->linkOf($request));

        return $this->answered();
    }

    /** Whether a country's code goes by WhatsApp first, for the line by Send code. */
    #[Route('/api/cue-links/texts/channel', name: 'cue_texts_channel', methods: ['POST'])]
    #[PublicAccess]
    public function channel(Request $request): JsonResponse
    {
        $body = Input::body($request, Type\shape(['token' => Type\string(), 'countryCode' => Type\string()]));
        $this->link($body['token']);

        return new JsonResponse(['whatsAppFirst' => $this->cueTexts->whatsAppFirst($body['countryCode'])]);
    }

    private function linkOf(Request $request): EventLink
    {
        return $this->link(Input::body($request, Type\shape(['token' => Type\string()]))['token']);
    }

    private function link(#[SensitiveParameter] string $token): EventLink
    {
        $link = $this->eventLinks->find(LinkPurpose::Cues, $token);

        if (null === $link || null !== $link->getReplacedAt()) {
            throw ApiException::notFound('access.not_found');
        }

        return $link;
    }

    private function answered(): Response
    {
        $response = new Response(null, Response::HTTP_NO_CONTENT);
        $response->headers->set('Referrer-Policy', 'no-referrer');

        return $response;
    }
}
