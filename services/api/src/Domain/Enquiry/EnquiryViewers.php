<?php

declare(strict_types=1);

namespace App\Domain\Enquiry;

use App\Domain\Enquiry\Model\EnquiryViewer;
use App\Entity\Enquiry;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use App\Repository\ConsultationRepository;
use App\Repository\EnquiryRepository;
use App\Repository\MembershipRepository;

/** Reads the viewer once per request, and an enquiry only through them: one a Member is neither assigned nor leads a consultation on answers 404, as an event they are not on does (sc-29859). */
final readonly class EnquiryViewers
{
    public function __construct(
        private MembershipRepository $membershipRepository,
        private MembershipDirectoryInterface $membershipDirectory,
        private EnquiryRepository $enquiryRepository,
        private ConsultationRepository $consultationRepository,
    ) {
    }

    public function of(Organisation $organisation, User $user): EnquiryViewer
    {
        $membership = $this->membershipRepository->findActive($user, $organisation->getId()) ?? throw ApiException::notFound('access.not_found');
        $grants = $this->membershipDirectory->grantsIn($user, $organisation->getId());

        return new EnquiryViewer($user, $membership, $grants?->allows(Permission::OrganisationManage) ?? false);
    }

    public function enquiry(Organisation $organisation, EnquiryViewer $viewer, string $id): Enquiry
    {
        $enquiry = $this->enquiryRepository->findOneInOrganisation($organisation, $id);

        return null !== $enquiry && $this->reads($enquiry, $viewer) ? $enquiry : throw ApiException::notFound('enquiries.not_found');
    }

    /** Whoever sees it, and a Member who only leads a consultation on it, who reads it and changes nothing (sc-31228). */
    public function reads(Enquiry $enquiry, EnquiryViewer $viewer): bool
    {
        return $viewer->sees($enquiry) || $this->consultationRepository->leadsOn($enquiry, $viewer->membership);
    }
}
