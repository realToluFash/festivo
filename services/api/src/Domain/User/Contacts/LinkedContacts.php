<?php

declare(strict_types=1);

namespace App\Domain\User\Contacts;

use App\Audit\Auditor;
use App\Domain\Organisation\DomainJoining\DomainSuspender;
use App\Domain\User\EmailAddressNormaliser;
use App\Domain\User\Phone\ParsedPhone;
use App\Domain\User\SignInMethods\RecentProof;
use App\Domain\User\Verification\PhoneCodeChannels;
use App\Domain\User\Verification\VerificationCodeSender;
use App\Entity\EmailAddress;
use App\Entity\PhoneNumber;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Repository\EmailAddressRepository;
use App\Repository\PhoneNumberRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** sc-113: a primary identifies, an alternative only reaches, so nothing here lets one sign anybody in. */
final readonly class LinkedContacts
{
    /** Primary included, for each kind: a row count per user is no index's to hold. */
    public const int MOST = 2;

    public function __construct(
        private EmailAddressRepository $emailAddressRepository,
        private PhoneNumberRepository $phoneNumberRepository,
        private VerificationCodeSender $verificationCodeSender,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private TranslatorInterface $translator,
        private RateLimiterFactoryInterface $contactAddAccountLimiter,
        private RecentProof $recentProof,
        private PhonePromotion $phonePromotion,
        private DomainSuspender $domainSuspender,
        private PhoneCodeChannels $phoneCodeChannels,
    ) {
    }

    public function addEmail(User $user, string $typed): EmailAddress
    {
        $address = EmailAddressNormaliser::normalise($typed);

        if (!\filter_var($address, \FILTER_VALIDATE_EMAIL)) {
            throw ApiException::validation([[
                'propertyPath' => 'address',
                'message' => $this->translator->trans('validation.email_invalid'),
                'code' => ErrorCode::ValidationFailed->value,
            ]]);
        }

        $this->spendAnAdd($user);

        return Type\instance_of(EmailAddress::class)->coerce($this->adding($user, function () use ($user, $address): EmailAddress|ApiException {
            if (Iter\count($user->getEmailAddresses()) >= self::MOST) {
                return $this->refusal(ErrorCode::AddressLimitReached, 'contacts.limit_email', ['{count}' => (string) self::MOST]);
            }

            // One answer whether it is this account's or somebody else's: anything more is an existence oracle.
            if (null !== $this->emailAddressRepository->findOneByAddress($address)) {
                return $this->refusal(ErrorCode::AlreadyLinked, 'contacts.already_linked');
            }

            $added = new EmailAddress($user, Type\non_empty_string()->assert($address));
            $this->entityManager->persist($added);
            $this->record($user, 'email.added', 'email', null, $address);

            return $added;
        }));
    }

    /** `$replaces` names an unverified number whose place the new one takes, kept as it was when the new one is refused (sc-201615). */
    public function addPhone(User $user, ParsedPhone $phone, ?Uuid $replaces = null): PhoneNumber
    {
        $this->spendAnAdd($user);

        return Type\instance_of(PhoneNumber::class)->coerce($this->adding($user, function () use ($user, $phone, $replaces): PhoneNumber|ApiException {
            $this->reread($user->getPhoneNumbers());
            $replaced = null === $replaces ? null : Iter\search($user->getPhoneNumbers(), static fn (PhoneNumber $held): bool => $held->getId()->equals($replaces) && !$held->isPending());

            if (null !== $replaces && null === $replaced) {
                return ApiException::notFound('contacts.number_not_linked');
            }

            if (true === $replaced?->isVerified()) {
                return $this->refusal(ErrorCode::Conflict, 'contacts.replaced_verified');
            }

            $linked = Vec\filter($user->getPhoneNumbers(), static fn (PhoneNumber $held): bool => !$held->isPending() && $held !== $replaced);

            if (Iter\count($linked) >= self::MOST) {
                return $this->refusal(ErrorCode::AddressLimitReached, 'contacts.limit_phone', ['{count}' => (string) self::MOST]);
            }

            if (null !== $this->phoneNumberRepository->findOneByNumber($phone->number)) {
                return $this->refusal(ErrorCode::AlreadyLinked, 'contacts.already_linked');
            }

            $undeliverable = $this->phoneCodeChannels->firstCodeRefusal($phone);

            if (null !== $undeliverable) {
                return $undeliverable;
            }

            if (null !== $replaced) {
                $user->removePhoneNumber($replaced);
                $this->entityManager->remove($replaced);
                $this->record($user, 'phone.removed', 'phone', $replaced->getNumber(), null);
                // Gone before the new row: one primary a person is an index.
                $this->entityManager->flush();
            }

            $added = new PhoneNumber($user, $phone->number, true === $replaced?->isPrimary(), $phone->countryCode);
            $user->addPhoneNumber($added);
            $this->entityManager->persist($added);
            $this->record($user, 'phone.added', 'phone', null, $phone->number);

            return $added;
        }));
    }

    /** It changes which address signs the account in and receives its recovery, so it asks for a recent proof first. */
    public function makeEmailPrimary(User $user, Uuid $id, #[SensitiveParameter] ?string $proof): EmailAddress
    {
        $this->recentProof->require($user, $proof);
        $address = $this->ownEmail($user, $id);

        if (!$address->isVerified()) {
            throw $this->refusal(ErrorCode::AddressNotVerified, 'contacts.not_verified_email');
        }

        $this->entityManager->wrapInTransaction(function () use ($user, $address): void {
            $this->lock($user);
            $this->reread($user->getEmailAddresses());
            $before = $user->getPrimaryEmailAddress();
            $before?->setPrimary(false);
            $this->entityManager->flush();
            $address->setPrimary(true);
            $this->record($user, 'email.primary', 'primary', $before?->getAddress(), $address->getAddress());
            $this->domainSuspender->addressChanged($user);
            $this->entityManager->flush();
        });

        return $address;
    }

    public function makePhonePrimary(User $user, Uuid $id): PhoneNumber
    {
        $phone = $this->ownPhone($user, $id);

        if (!$phone->isVerified()) {
            throw $this->refusal(ErrorCode::AddressNotVerified, 'contacts.not_verified_phone');
        }

        $this->phonePromotion->promote($phone);

        return $phone;
    }

    public function removeEmail(User $user, Uuid $id): void
    {
        $address = $this->ownEmail($user, $id);

        if ($address->isPrimary()) {
            throw $this->refusal(ErrorCode::PrimaryAddress, 'contacts.primary_email');
        }

        $verified = Vec\filter($user->getEmailAddresses(), static fn (EmailAddress $held): bool => $held->isVerified());

        if ($address->isVerified() && 1 === Iter\count($verified)) {
            throw $this->refusal(ErrorCode::LastVerifiedAddress, 'contacts.last_verified_email');
        }

        $this->entityManager->wrapInTransaction(function () use ($user, $address): void {
            $user->removeEmailAddress($address);
            $this->entityManager->remove($address);
            $this->record($user, 'email.removed', 'email', $address->getAddress(), null);
            $this->domainSuspender->addressChanged($user);
            $this->entityManager->flush();
        });
    }

    public function removePhone(User $user, Uuid $id): void
    {
        $phone = $this->ownPhone($user, $id);

        if ($phone->isPrimary()) {
            throw $this->refusal(ErrorCode::PrimaryAddress, 'contacts.primary_phone');
        }

        $verified = Vec\filter($user->getPhoneNumbers(), static fn (PhoneNumber $held): bool => $held->isVerified());

        if ($phone->isVerified() && 1 === Iter\count($verified)) {
            throw $this->refusal(ErrorCode::LastVerifiedAddress, 'contacts.last_verified_phone');
        }

        $user->removePhoneNumber($phone);
        $this->entityManager->remove($phone);
        $this->record($user, 'phone.removed', 'phone', $phone->getNumber(), null);
        $this->entityManager->flush();
    }

    /** Another account's id answers not_found, never forbidden: the difference would confirm the row exists. */
    private function ownEmail(User $user, Uuid $id): EmailAddress
    {
        return Iter\search($user->getEmailAddresses(), static fn (EmailAddress $held): bool => $held->getId()->equals($id))
            ?? throw ApiException::notFound('contacts.address_not_linked');
    }

    private function ownPhone(User $user, Uuid $id): PhoneNumber
    {
        return Iter\search($user->getPhoneNumbers(), static fn (PhoneNumber $held): bool => $held->getId()->equals($id) && !$held->isPending())
            ?? throw ApiException::notFound('contacts.number_not_linked');
    }

    /** @param callable(): (EmailAddress|PhoneNumber|ApiException) $add returned, not thrown: a throw closes the manager */
    private function adding(User $user, callable $add): EmailAddress|PhoneNumber
    {
        $added = $this->entityManager->wrapInTransaction(function () use ($user, $add): EmailAddress|PhoneNumber|ApiException {
            $this->lock($user);

            return $add();
        });

        if ($added instanceof ApiException) {
            throw $added;
        }

        $this->verificationCodeSender->issue($added);

        return $added;
    }

    /** Each add sends a code from our domain to an address the caller chose. */
    private function spendAnAdd(User $user): void
    {
        $limit = $this->contactAddAccountLimiter->create($user->getId()->toRfc4122())->consume();

        if (!$limit->isAccepted()) {
            throw ApiException::tooManyAttempts('limits.tries', $limit->getRetryAfter());
        }
    }

    private function lock(User $user): void
    {
        $this->entityManager->refresh($user, LockMode::PESSIMISTIC_WRITE);
    }

    /** @param list<EmailAddress|PhoneNumber> $rows read again under the lock: a promotion that committed meanwhile moved the flag */
    private function reread(array $rows): void
    {
        foreach ($rows as $row) {
            $this->entityManager->refresh($row);
        }
    }

    private function record(User $user, string $action, string $field, ?string $before, ?string $after): void
    {
        $this->auditor->record($action, 'Account', $user->getId(), Actor::User, $user->getId(), $user->getName(), [$field => [$before, $after]]);
    }

    /** @param array<string, string> $parameters */
    private function refusal(ErrorCode $code, string $key, array $parameters = []): ApiException
    {
        return new ApiException($code, $this->translator->trans($key, $parameters));
    }
}
