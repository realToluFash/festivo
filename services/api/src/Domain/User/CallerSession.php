<?php

declare(strict_types=1);

namespace App\Domain\User;

use App\Entity\User;
use App\Http\Access\AccessListener;
use App\Repository\RefreshTokenRepository;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Event\JWTAuthenticatedEvent;
use Lexik\Bundle\JWTAuthenticationBundle\Events;
use Lexik\Bundle\JWTAuthenticationBundle\Security\Authenticator\Token\JWTPostAuthenticationToken;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\Uid\Uuid;

/** The session the request's access token belongs to: its own claim, not an id the client names. */
final readonly class CallerSession
{
    public function __construct(
        private Security $security,
        private RefreshTokenRepository $refreshTokenRepository,
        private TokenIssuer $tokenIssuer,
    ) {
    }

    /** Taken from the payload already decoded: parsing the token again checks the revoked-session list again (sc-147177). */
    #[AsEventListener(event: Events::JWT_AUTHENTICATED)]
    public function remember(JWTAuthenticatedEvent $event): void
    {
        $session = $event->getPayload()[TokenIssuer::SESSION_CLAIM] ?? null;

        if (\is_string($session) && Uuid::isValid($session)) {
            $event->getToken()->setAttribute(TokenIssuer::SESSION_CLAIM, $session);
        }

        if (true === ($event->getPayload()[TokenIssuer::DELETION_CLAIM] ?? null)) {
            $event->getToken()->setAttribute(AccessListener::DELETION_ONLY, true);
        }
    }

    public function chain(): ?Uuid
    {
        $token = $this->security->getToken();

        if (!$token instanceof JWTPostAuthenticationToken || !$token->hasAttribute(TokenIssuer::SESSION_CLAIM)) {
            return null;
        }

        return Uuid::fromString(Type\string()->coerce($token->getAttribute(TokenIssuer::SESSION_CLAIM)));
    }

    /** When the caller's session ends, if it is one that ends with its account's grants (sc-4235). */
    public function endsAt(User $user): ?DateTimeImmutable
    {
        $chain = $this->chain();

        return $this->tokenIssuer->endsAt(null === $chain ? null : $this->refreshTokenRepository->findOneBy(['chainId' => $chain]), $user);
    }
}
