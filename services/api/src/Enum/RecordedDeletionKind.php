<?php

declare(strict_types=1);

namespace App\Enum;

/** What is deleted that the record of deletions holds, so a restore from a backup can delete it again (sc-156088). */
enum RecordedDeletionKind: string
{
    case Organisation = 'organisation';
    case Event = 'event';
    case Enquiry = 'enquiry';
    case Guest = 'guest';
    case Companion = 'companion';
    case Invitation = 'invitation';
    case StaffMember = 'staff_member';
    case OrganisationExport = 'organisation_export';
}
