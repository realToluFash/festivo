<?php

declare(strict_types=1);

namespace App\Domain\Budget\Controller;

use App\Domain\Budget\Share\ShareOpener;
use App\Http\Access\Policy\PublicAccess;
use App\Http\Exception\ApiException;
use App\Http\Input;
use Psl\Type;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** A budget share link opened with no account (sc-94). The token is a credential, so it travels in the body, never the URL. */
final readonly class SharedBudgetController
{
    /** Never indexed, and the page's address never sent on as a referrer, whatever the answer: a 404 and a 429 too. */
    private const array PRIVATE_PAGE = ['X-Robots-Tag' => 'noindex, nofollow', 'Referrer-Policy' => 'no-referrer'];

    public function __construct(
        private ShareOpener $shareOpener,
    ) {
    }

    /** The passphrase's gate, or the share; 404 for every link that opens nothing, 429 with Retry-After once ten wrong passphrases in 15 minutes lock it. */
    #[Route('/api/budget-shares/page', name: 'budget_shares_page', methods: ['POST'])]
    #[PublicAccess]
    public function page(Request $request): JsonResponse
    {
        try {
            $sent = Input::body($request, Type\shape([
                'token' => Type\string(),
                'passphrase' => Type\optional(Type\nullable(Type\string())),
            ]));

            return new JsonResponse($this->shareOpener->open($sent['token'], $sent['passphrase'] ?? null), headers: self::PRIVATE_PAGE);
        } catch (ApiException $refusal) {
            throw new ApiException($refusal->errorCode, $refusal->getMessage(), $refusal->violations, $refusal, [...$refusal->headers, ...self::PRIVATE_PAGE], $refusal->members, $refusal->parameters);
        }
    }
}
