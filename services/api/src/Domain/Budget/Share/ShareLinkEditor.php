<?php

declare(strict_types=1);

namespace App\Domain\Budget\Share;

use App\Domain\Budget\Model\IssuedShareLink;
use App\Domain\Budget\Model\ShareLinkDetails;
use App\Domain\User\Mail\AccountLanguage;
use App\Entity\BudgetShareLink;
use App\Entity\Event;
use App\Entity\User;
use App\Http\LinkTokens;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Symfony\Component\PasswordHasher\Hasher\PasswordHasherFactoryInterface;

/** Makes and revokes an event's share links (sc-94). */
final readonly class ShareLinkEditor
{
    /** 128 bits of the HMAC of a 256-bit seed from the system's CSPRNG, derived from nothing about the event, the payer or the organiser. */
    private const int TOKEN_BYTES = 16;

    private const string PURPOSE = 'budget-share';

    public function __construct(
        private ShareLinkRules $shareLinkRules,
        private LinkTokens $linkTokens,
        private AccountLanguage $accountLanguage,
        private PasswordHasherFactoryInterface $passwordHasherFactory,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** @param array{scope?: ?string, category?: ?string, payerId?: ?string, endsOn?: ?string, passphrase?: ?string} $sent */
    public function create(Event $event, array $sent, User $by): IssuedShareLink
    {
        return $this->made($event, $this->shareLinkRules->details($event, $sent), $by);
    }

    public function made(Event $event, ShareLinkDetails $details, User $by): IssuedShareLink
    {
        $seed = LinkTokens::seed();
        $token = $this->token($seed);
        $passphraseHash = null === $details->passphrase ? null : $this->passwordHasherFactory->getPasswordHasher(User::class)->hash($details->passphrase);
        $link = new BudgetShareLink($event, $details->scope, $details->category, $details->payer, $seed, LinkTokens::hash($token), $this->accountLanguage->of($by), $passphraseHash, $details->endsOn, $by);
        $this->entityManager->persist($link);
        $this->entityManager->flush();

        return new IssuedShareLink($link, $token);
    }

    /** Null for a link made before its seed was kept (sc-1300). */
    public function tokenOf(BudgetShareLink $link): ?string
    {
        $seed = $link->getSeed();

        return null === $seed ? null : $this->token($seed);
    }

    /** At once: no cache stands between the row and the next open. A second revoke keeps the first's moment. */
    public function revoke(BudgetShareLink $link): void
    {
        if (null === $link->getRevokedAt()) {
            $link->setRevokedAt($this->clock->now());
            $this->entityManager->flush();
        }
    }

    private function token(string $seed): string
    {
        return $this->linkTokens->token(self::PURPOSE, $seed, self::TOKEN_BYTES);
    }
}
