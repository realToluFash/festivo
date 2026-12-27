<?php

declare(strict_types=1);

namespace App\Domain\Billing\Pricing\Controller;

use App\Domain\Billing\Pricing\PublicPrices;
use App\Domain\Organisation\Regions;
use App\Enum\ErrorCode;
use App\Http\Access\Policy\PublicAccess;
use App\Http\Exception\ApiException;
use App\Http\Input;
use Psl\Type;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;

/** The public Pricing page's prices (sc-131639): nobody is signed in, so the country is the one the visitor chose. */
#[PublicAccess]
final readonly class PricingController
{
    public function __construct(
        private PublicPrices $publicPrices,
        private RateLimiterFactoryInterface $pricingLimiter,
        private RateLimiterFactoryInterface $pricingOfferLimiter,
    ) {
    }

    #[Route('/api/pricing', name: 'pricing', methods: ['GET'])]
    public function __invoke(Request $request): JsonResponse
    {
        return new JsonResponse($this->publicPrices->in($this->country($request, $this->pricingLimiter)));
    }

    #[Route('/api/pricing/offer', name: 'pricing_offer', methods: ['GET'])]
    public function offer(Request $request): JsonResponse
    {
        return new JsonResponse(['offer' => $this->publicPrices->offerIn($this->country($request, $this->pricingOfferLimiter))]);
    }

    private function country(Request $request, RateLimiterFactoryInterface $limiter): string
    {
        $limit = $limiter->create($request->getClientIp() ?? 'anonymous')->consume();

        if (!$limit->isAccepted()) {
            throw ApiException::tooManyAttempts('limits.tries', $limit->getRetryAfter());
        }

        $country = Input::query($request, Type\shape(['country' => Type\string()]))['country'];

        if (!Regions::isCountry($country)) {
            throw new ApiException(ErrorCode::BadRequest, 'validation.country_invalid');
        }

        return $country;
    }
}
