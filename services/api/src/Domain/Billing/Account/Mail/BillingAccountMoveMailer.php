<?php

declare(strict_types=1);

namespace App\Domain\Billing\Account\Mail;

use App\Domain\Billing\Account\Model\MoveNotice;
use App\Domain\User\Mail\UserMailer;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\AccountMail;
use App\Enum\MembershipStatus;
use App\Locale\Money;
use App\Locale\SupportedLocales;
use App\Repository\MembershipRepository;
use DateTimeImmutable;
use MessageFormatter;
use Psl\Str;
use Psl\Type;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** `billing_account`: each owner of the organisation moving and of every organisation on the account, once, in their own language (sc-3944). */
final readonly class BillingAccountMoveMailer
{
    public function __construct(
        private UserMailer $userMailer,
        private MembershipRepository $membershipRepository,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    /**
     * @param ?array{amount: int, currency: string, yearly: bool} $price  the joining subscription's new price, when its currency changes
     * @param list<Organisation>                                  $owners whose owners are told, the moving one first
     */
    public function send(MoveNotice $notice, Organisation $moving, ?DateTimeImmutable $at, ?array $price, array $owners): void
    {
        $told = [];

        foreach ($owners as $organisation) {
            foreach ($this->membershipRepository->findOwnersIn($organisation) as $owner) {
                $user = $owner->getUser();
                $address = $user->getPrimaryEmailAddress()?->getAddress();
                $id = $user->getId()->toRfc4122();

                if (MembershipStatus::Active !== $owner->getStatus() || null === $address || isset($told[$id])) {
                    continue;
                }

                $told[$id] = true;
                $this->deliver($notice, $moving, $at, $price, $user, $address, $organisation);
            }
        }
    }

    /** @param ?array{amount: int, currency: string, yearly: bool} $price */
    private function deliver(MoveNotice $notice, Organisation $moving, ?DateTimeImmutable $at, ?array $price, User $owner, string $address, Organisation $ownerOf): void
    {
        $locale = $this->userMailer->localeFor($owner);
        $named = ['organisation' => $moving->getName()];
        $day = null === $at ? '' : $this->userMailer->deadline($at, $owner, $locale);
        $key = 'billingAccount.' . $notice->value;
        $lines = [$this->userMailer->line($key . '.body', $locale, [...$named, 'day' => $day])];

        if (null !== $price) {
            $lines[] = $this->userMailer->line($price['yearly'] ? 'billingAccount.newPriceYearly' : 'billingAccount.newPrice', $locale, [
                // An ISO code, since a symbol alone can't tell one dollar from another.
                'price' => (string) MessageFormatter::formatMessage(SupportedLocales::narrow($locale), '{0,number,::currency/' . $price['currency'] . ' unit-width-iso-code}', [Type\float()->coerce(Money::written($price['amount'], $price['currency']))]),
                'currency' => $price['currency'],
                'day' => $day,
            ]);
        }

        $lines[] = $this->userMailer->line('billingAccount.link', $locale, [
            'label' => $this->userMailer->line('billingAccount.linkLabel', $locale),
            'url' => Str\trim_right($this->webOrigin, '/') . '/app/settings/plan-and-billing?organisation=' . $ownerOf->getId()->toRfc4122(),
        ]);
        $lines[] = '--';
        $lines[] = $this->userMailer->line('billingAccount.footer', $locale, ['organisation' => $ownerOf->getName()]);

        $this->userMailer->send(AccountMail::BillingAccount, $address, $locale, $key . '.subject', $lines, $named);
    }
}
