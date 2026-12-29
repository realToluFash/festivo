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
    /** An account whose owner asked for it to be deleted, at the moment that was accepted; its removal is Account (sc-206806). */
    case AccountClosing = 'account_closing';
    case Account = 'account';
    case OrganisationExport = 'organisation_export';
    case GuestDataExport = 'guest_data_export';
}
