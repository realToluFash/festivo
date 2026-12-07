<?php

declare(strict_types=1);

namespace App\Domain\Budget\Share;

use App\Domain\Budget\Model\IssuedShareLink;
use App\Entity\BudgetShareLink;
use App\Entity\Event;
use App\Entity\User;
use App\Http\LinkTokens;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Encoding\Base64;
use Psl\SecureRandom;
use Psr\Clock\ClockInterface;
use Symfony\Component\PasswordHasher\Hasher\PasswordHasherFactoryInterface;

/** Makes and revokes an event's share links (sc-94). */
final readonly class ShareLinkEditor
{
    /** 128 bits from the system's CSPRNG, derived from nothing about the event, the payer or the organiser. */
    private const int TOKEN_BYTES = 16;

    public function __construct(
        private ShareLinkRules $shareLinkRules,
        private PasswordHasherFactoryInterface $passwordHasherFactory,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** @param array{scope?: ?string, category?: ?string, payerId?: ?string, endsOn?: ?string, passphrase?: ?string} $sent */
    public function create(Event $event, array $sent, User $by): IssuedShareLink
    {
        $details = $this->shareLinkRules->details($event, $sent);
        $token = Base64\encode(SecureRandom\bytes(self::TOKEN_BYTES), Base64\Variant::UrlSafe, padding: false);
        $passphraseHash = null === $details->passphrase ? null : $this->passwordHasherFactory->getPasswordHasher(User::class)->hash($details->passphrase);
        $link = new BudgetShareLink($event, $details->scope, $details->category, $details->payer, LinkTokens::hash($token), $passphraseHash, $details->endsOn, $by);
        $this->entityManager->persist($link);
        $this->entityManager->flush();

        return new IssuedShareLink($link, $token);
    }

    /** At once: no cache stands between the row and the next open. A second revoke keeps the first's moment. */
    public function revoke(BudgetShareLink $link): void
    {
        if (null === $link->getRevokedAt()) {
            $link->setRevokedAt($this->clock->now());
            $this->entityManager->flush();
        }
    }
}
