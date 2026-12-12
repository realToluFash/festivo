<?php

declare(strict_types=1);

namespace App\Domain\Enquiry;

use App\Domain\Enquiry\Model\EnquiryViewer;
use App\Domain\User\EmailAddressNormaliser;
use App\Domain\User\Phone\PhoneNumberParser;
use App\Entity\Organisation;
use App\Http\Exception\ApiException;
use App\Repository\EnquiryRepository;
use Psl\Str;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** The same client twice (sc-31226): an Open enquiry with this phone, by its E.164 form, or this email, ignoring case and the spaces around it. A warning, never a refusal. */
final readonly class SameClientFinder
{
    public function __construct(
        private EnquiryRepository $enquiryRepository,
        private PhoneNumberParser $phoneNumberParser,
    ) {
    }

    /** @return ?array{by: 'phone'|'email', enquiry: ?array{id: string, clientName: string, assignedTo: ?string}} the enquiry only to someone who may see it */
    public function find(Organisation $organisation, EnquiryViewer $viewer, ?string $phoneNumber, ?string $phoneCountryCode, ?string $email, ?string $except): ?array
    {
        $phone = $this->phone($phoneNumber, $phoneCountryCode);
        $address = '' === Str\trim($email ?? '') ? null : EmailAddressNormaliser::normalise($email ?? '');
        $match = $this->enquiryRepository->findOpenFrom($organisation, $phone, $address, null !== $except && Uuid::isValid($except) ? Uuid::fromString($except) : null);

        if (null === $match) {
            return null;
        }

        $by = null !== $phone && $match->getPhone() === $phone ? 'phone' : 'email';

        return [
            'by' => $by,
            'enquiry' => $viewer->sees($match) ? [
                'id' => $match->getId()->toRfc4122(),
                'clientName' => Type\string()->assert($match->getClientName()),
                'assignedTo' => $match->getAssignedTo()?->getUser()->getName(),
            ] : null,
        ];
    }

    private function phone(?string $typed, ?string $countryCode): ?string
    {
        if ('' === Str\trim($typed ?? '')) {
            return null;
        }

        try {
            return $this->phoneNumberParser->parse($typed ?? '', $countryCode ?? '')->number;
        } catch (ApiException) {
            return null;
        }
    }
}
