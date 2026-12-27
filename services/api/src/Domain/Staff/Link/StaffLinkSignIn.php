<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link;

use App\Domain\User\Mail\AccountLanguage;
use App\Domain\User\Model\IssuedChallenge;
use App\Domain\User\Model\IssuedTokens;
use App\Domain\User\PhoneSignIn\AdultConfirmation;
use App\Domain\User\PhoneSignIn\PhoneSignIns;
use App\Domain\User\TwoFactor\SignInGate;
use App\Entity\PhoneSignIn;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use SensitiveParameter;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Signing in at the end of a person's own link (sc-4235): one code to the number on their roster entry, which the person never types. */
final readonly class StaffLinkSignIn
{
    public function __construct(
        private StaffLinks $staffLinks,
        private PhoneSignIns $phoneSignIns,
        private SignInGate $signInGate,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        private AdultConfirmation $adultConfirmation,
    ) {
    }

    /** @return string the handle the code step answers with */
    public function send(StaffMember $entry, mixed $adultConfirmed, Request $request): string
    {
        $this->refuseOutsideWindow($entry);
        $mobile = $entry->getMobile() ?? throw new ApiException(ErrorCode::Conflict, $this->translator->trans('staff.link_needs_mobile'));
        $this->adultConfirmation->require($adultConfirmed);
        $handle = PhoneSignIns::newHandle();
        $signIn = PhoneSignIn::throughLink(PhoneSignIns::hash($handle), $entry, $mobile, null, AccountLanguage::fromRequest(AccountLanguage::askedIn($request)), $this->clock->now());
        $signIn->confirmAdult();
        $this->phoneSignIns->send($signIn);

        return $handle;
    }

    /** @return array{user: User, admission: IssuedTokens|IssuedChallenge} */
    public function signIn(StaffMember $entry, #[SensitiveParameter] string $handle, #[SensitiveParameter] string $code, Request $request, bool $inBrowser): array
    {
        $signIn = $this->phoneSignIns->find($handle);

        if (true !== $signIn->getStaffMember()?->getId()->equals($entry->getId()) || $signIn->getNumber() !== $entry->getMobile()) {
            throw new ApiException(ErrorCode::VerificationCodeExpired, 'code.expired');
        }

        $this->refuseOutsideWindow($entry);
        $user = $this->phoneSignIns->prove($signIn, $code, $entry->getFullName(), $request)['user'];

        return ['user' => $user, 'admission' => $this->signInGate->admit($user, $request, null, $signIn, $inBrowser)];
    }

    /** Before the link opens as well, so the person can say they can't make a shift (sc-112434); the sign-in opens no night until the window does. */
    private function refuseOutsideWindow(StaffMember $entry): void
    {
        $window = $this->staffLinks->window($entry);

        if (!$window->open && null === $window->clockUntil && ($window->ended || null === $window->from)) {
            throw ApiException::notFound('access.not_found');
        }
    }
}
