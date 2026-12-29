<?php

declare(strict_types=1);

namespace App\Enum;

// A case added here without a key in all four translation files fails
// ErrorCodeCatalogueTest. The set being closed is what lets the test walk it.
enum ErrorCode: string
{
    case BadRequest = 'bad_request';
    case ValidationFailed = 'validation_failed';
    case MethodNotAllowed = 'method_not_allowed';
    case NotFound = 'not_found';
    case Conflict = 'conflict';
    case PhoneTaken = 'phone_taken';
    case OwnEventRole = 'own_event_role';
    case LastOwner = 'last_owner';
    case OwnerRequired = 'owner_required';
    case GrantNotHeld = 'grant_not_held';
    case TableNotYours = 'table_not_yours';
    case TrayNotYours = 'tray_not_yours';
    case TrayGiven = 'tray_given';
    case TeamMoved = 'team_moved';
    case StationNotWorked = 'station_not_worked';
    case PlateStageInvalid = 'plate_stage_invalid';
    case RequestNotTaken = 'request_not_taken';
    case RequestNotClosed = 'request_not_closed';
    case RequestAlreadyClosed = 'request_already_closed';
    case DishNotForGuest = 'dish_not_for_guest';
    case ItemRunOut = 'item_run_out';
    case ItemNotRunOut = 'item_not_run_out';
    case ItemNotForGuest = 'item_not_for_guest';
    case PlateEmpty = 'plate_empty';
    case TableNothingToServe = 'table_nothing_to_serve';
    case TrayCheckIncomplete = 'tray_check_incomplete';
    case UndoExpired = 'undo_expired';
    case ServiceChanged = 'service_changed';
    case ExpectedRequired = 'expected_required';
    case EventNotHappening = 'event_not_happening';
    case ServiceNotStarted = 'service_not_started';
    case ServiceEnded = 'service_ended';
    case ServiceNotEnded = 'service_not_ended';
    case ServiceNoMenu = 'service_no_menu';
    case ServiceLastCourse = 'service_last_course';
    case CourseFired = 'course_fired';
    case LevelNotAllowedForCode = 'level_not_allowed_for_code';
    case AlreadyLinked = 'already_linked';
    case AddressLimitReached = 'address_limit_reached';
    case AddressNotVerified = 'address_not_verified';
    case PrimaryAddress = 'primary_address';
    case LastVerifiedAddress = 'last_verified_address';
    case ProviderTaken = 'provider_taken';
    case LastSignInMethod = 'last_sign_in_method';
    case ProviderKeptByRule = 'provider_kept_by_rule';
    case UnsupportedMediaType = 'unsupported_media_type';
    case PreconditionFailed = 'precondition_failed';
    case PreconditionRequired = 'precondition_required';
    case EventCurrencyInUse = 'event_currency_in_use';
    case EventStateInvalid = 'event_state_invalid';
    case EventConcluded = 'event_concluded';
    case EventPaused = 'event_paused';
    case EventHostRequired = 'event_host_required';
    case EventCallOffFirst = 'event_call_off_first';
    case EnquiryHasEvent = 'enquiry_has_event';
    case EnquiryNotOpen = 'enquiry_not_open';
    case BudgetLineCurrencyChanged = 'budget_line_currency_changed';
    case BudgetChangedSinceDraft = 'budget_changed_since_draft';
    case BudgetHasCosts = 'budget_has_costs';
    case BudgetHasNoCosts = 'budget_has_no_costs';
    case VendorAlreadyQuoted = 'vendor_already_quoted';
    case QuoteUnchanged = 'quote_unchanged';
    case PaymentsAlreadyScheduled = 'payments_already_scheduled';
    case VendorOwed = 'vendor_owed';
    case PayerLimit = 'payer_limit';
    case PayerCoversCosts = 'payer_covers_costs';
    case PaymentAlreadyPaid = 'payment_already_paid';
    case PaymentCancelled = 'payment_cancelled';
    case PlanLimitReached = 'plan_limit_reached';
    case DraftingOff = 'drafting_off';
    case FloorPlanCredits = 'floor_plan_credits';
    case EventCapacityReached = 'event_capacity_reached';
    case PlanRequired = 'plan_required';
    case BillingReadOnly = 'billing_read_only';
    case MessagesStopped = 'messages_stopped';
    case PlanSoldByContract = 'plan_sold_by_contract';
    case PlanNotPriced = 'plan_not_priced';
    case NothingPaidThroughProvider = 'nothing_paid_through_provider';
    case PlanChangeUnavailable = 'plan_change_unavailable';
    case PlanRenewing = 'plan_renewing';
    case PaymentRefused = 'payment_refused';
    case BillingManageRequired = 'billing_manage_required';
    case AlreadyOnAccount = 'already_on_account';
    case OnContract = 'on_contract';
    case NoPaymentMethod = 'no_payment_method';
    case OpenPayment = 'open_payment';
    case NothingWaiting = 'nothing_waiting';
    case OnlyOrganisation = 'only_organisation';
    case AlreadyStaying = 'already_staying';
    case PaidSeparately = 'paid_separately';
    case SeatingPlanExists = 'seating_plan_exists';
    case SeatingSectionLimit = 'seating_section_limit';
    case SeatingLayoutLimit = 'seating_layout_limit';
    case SeatingItemsOutside = 'seating_items_outside';
    case SeatingPlanTooDense = 'seating_plan_too_dense';
    case SeatingTableFull = 'seating_table_full';
    case SeatingTableShort = 'seating_table_short';
    case SeatingSeatTaken = 'seating_seat_taken';
    case SeatingUndoStale = 'seating_undo_stale';
    case SeatingTableGone = 'seating_table_gone';
    case SeatingGuestsSeated = 'seating_guests_seated';
    case SeatingGuestNotWaiting = 'seating_guest_not_waiting';
    case SeatingNoteInvalid = 'seating_note_invalid';
    case SeatingNoteSame = 'seating_note_same';
    case SeatingNoteReplaces = 'seating_note_replaces';
    case SeatingProposalChanged = 'seating_proposal_changed';
    case SeatingListChanged = 'seating_list_changed';
    case SeatingNoProposal = 'seating_no_proposal';
    case ScheduleItemLimit = 'schedule_item_limit';
    case ScheduleHasItems = 'schedule_has_items';
    case ScheduleSourceChanged = 'schedule_source_changed';
    case ItemStarted = 'item_started';
    case PlaceNotOffered = 'place_not_offered';
    case MoveOutside = 'move_outside';
    case MoveUndoStale = 'move_undo_stale';
    case ItemNotStarted = 'item_not_started';
    case ItemFinished = 'item_finished';
    case TrackBusy = 'track_busy';
    case IdempotencyKeyRequired = 'idempotency_key_required';
    case IdempotencyKeyReused = 'idempotency_key_reused';
    case GuestAlreadyListed = 'guest_already_listed';
    case AudienceNameTaken = 'audience_name_taken';
    case AudiencesFull = 'audiences_full';
    case GuestArrived = 'guest_arrived';
    case ImportNotReversible = 'import_not_reversible';
    case ImportReversed = 'import_reversed';
    case GuestErased = 'guest_erased';
    case CoveredRecordsChanged = 'covered_records_changed';
    case TermsNotAccepted = 'terms_not_accepted';
    case ContactRequired = 'contact_required';
    case ContactInvalid = 'contact_invalid';
    case CheckInClosed = 'check_in_closed';
    case StaffNumberShared = 'staff_number_shared';
    case StaffBatchChanged = 'staff_batch_changed';
    case StaffJobStaffed = 'staff_job_staffed';
    case StaffJobWorked = 'staff_job_worked';
    case StaffShiftWorked = 'staff_shift_worked';
    /** The fixed retention run erased this event's staffing (sc-206777), so nothing of it can be written again. */
    case StaffingErased = 'staffing_erased';
    case StaffShiftStarted = 'staff_shift_started';
    case StaffShiftFull = 'staff_shift_full';
    case StaffWorksAs = 'staff_works_as';
    case StaffShiftOverlap = 'staff_shift_overlap';
    case StaffOnShifts = 'staff_on_shifts';
    case RepliesClosed = 'replies_closed';
    case RepliesOpen = 'replies_open';
    case GuestReplied = 'guest_replied';
    case ReplyIsTheirs = 'reply_is_theirs';
    case GuestNotHousehold = 'guest_not_household';
    case ReplyChanged = 'reply_changed';
    case WhatsAppOptedOut = 'whatsapp_opted_out';
    case WhatsAppWindowClosed = 'whatsapp_window_closed';
    case GuestNotMarkedByHand = 'guest_not_marked_by_hand';
    case DishNameShared = 'dish_name_shared';
    case DishInUse = 'dish_in_use';
    case MenuCourseLimit = 'menu_course_limit';
    case MenuCoursePicked = 'menu_course_picked';
    case MenuCourseLinked = 'menu_course_linked';
    case MenuDishOnCourse = 'menu_dish_on_course';
    case MenuSameOneDish = 'menu_same_one_dish';
    case VariantLimit = 'variant_limit';
    case VariantLastEveryone = 'variant_last_everyone';
    case ChoiceLimit = 'choice_limit';
    case MealPicksClosed = 'meal_picks_closed';
    case MealPickRuledOut = 'meal_pick_ruled_out';
    case MenuIsDefault = 'menu_is_default';
    case MenuDefaultMove = 'menu_default_move';
    case MenuChangeAsks = 'menu_change_asks';
    case MenuEventOver = 'menu_event_over';

    case AlreadyAMember = 'already_a_member';
    case DoorCodeInvalid = 'door_code_invalid';
    case EmailTaken = 'email_taken';
    case InvitationNotFound = 'invitation_not_found';
    case InvitationExpired = 'invitation_expired';
    case InvitationRevoked = 'invitation_revoked';
    case InvitationAccepted = 'invitation_accepted';
    case InvitationDeclined = 'invitation_declined';
    case InvitationNotYours = 'invitation_not_yours';
    case InvitationNeedsEmail = 'invitation_needs_email';
    case PhoneAlternative = 'phone_alternative';
    case JoinOfferUnavailable = 'join_offer_unavailable';
    case RequestLinkDead = 'request_link_dead';
    case JoinRequestWaiting = 'join_request_waiting';
    case JoinRequestCoolingOff = 'join_request_cooling_off';
    case JoinRequestAnswered = 'join_request_answered';
    case OrganisationDeleted = 'organisation_deleted';
    case ExportNotReady = 'export_not_ready';
    case ExportUsed = 'export_used';
    case ExportExpired = 'export_expired';
    case RestoreNeedsAddress = 'restore_needs_address';
    case OwnerClaimAddress = 'owner_claim_address';
    case OwnerClaimManaged = 'owner_claim_managed';
    case OwnerClaimOpen = 'owner_claim_open';
    case OwnerClaimClosed = 'owner_claim_closed';
    case OwnerClaimEnded = 'owner_claim_ended';
    case OwnerClaimUnavailable = 'owner_claim_unavailable';
    case OwnerClaimOwn = 'owner_claim_own';
    case EmailDomainTaken = 'email_domain_taken';
    case AuditExportTooMany = 'audit_export_too_many';
    case SsoUntested = 'sso_untested';
    case SsoNotOn = 'sso_not_on';
    case SsoRequiredOn = 'sso_required_on';
    case SsoSignInRequired = 'sso_sign_in_required';
    case SsoDomainUnproved = 'sso_domain_unproved';
    case DomainManaged = 'domain_managed';

    case Unauthenticated = 'unauthenticated';
    case InvalidCredentials = 'invalid_credentials';
    case InvalidRefreshToken = 'invalid_refresh_token';
    case OAuthTokenInvalid = 'oauth_token_invalid';
    case ResetLinkInvalid = 'reset_link_invalid';
    case ResetLinkUsed = 'reset_link_used';
    case ResetLinkExpired = 'reset_link_expired';
    case RegistrationExpired = 'registration_expired';
    case TwoFactorChallengeInvalid = 'two_factor_challenge_invalid';
    case Forbidden = 'forbidden';
    case SignupClosed = 'signup_closed';
    case PermissionRequired = 'permission_required';
    case AccountUnverified = 'account_unverified';
    case ProfileIncomplete = 'profile_incomplete';
    case TooManyAttempts = 'too_many_attempts';

    case VerificationCodeInvalid = 'verification_code_invalid';
    case VerificationCodeExpired = 'verification_code_expired';
    case VerificationCodeExhausted = 'verification_code_exhausted';
    /** No open channel carries a code to where this number is (sc-201615). */
    case PhoneCodeUndeliverable = 'phone_code_undeliverable';

    case TwoFactorCodeInvalid = 'two_factor_code_invalid';
    case RecoveryCodeUsed = 'recovery_code_used';
    case TwoFactorAlreadyOn = 'two_factor_already_on';
    case TwoFactorNotEnrolled = 'two_factor_not_enrolled';
    case TwoFactorOff = 'two_factor_off';
    case TwoFactorRequired = 'two_factor_required';
    case ProofRequired = 'proof_required';
    case AccountBeingDeleted = 'account_being_deleted';
    case NoSuchAccount = 'no_such_account';
    case OwnershipFirst = 'ownership_first';
    case AppleConfirmationRequired = 'apple_confirmation_required';
    case OAuthOnly = 'oauth_only';
    case OAuthOnlyUnlinked = 'oauth_only_unlinked';
    case OrganisationTwoFactorRequired = 'organisation_two_factor_required';
    case OrganisationTwoFactorOverdue = 'organisation_two_factor_overdue';
    case TwoFactorKeptByRule = 'two_factor_kept_by_rule';
    case TwoFactorLastFactor = 'two_factor_last_factor';
    case PasskeyRefused = 'passkey_refused';
    case PasskeyLimit = 'passkey_limit';
    case PasskeysNotOffered = 'passkeys_not_offered';
    case SessionTimedOut = 'session_timed_out';
    case RecoveryNobodyToApprove = 'recovery_nobody_to_approve';
    case RecoveryRequestInvalid = 'recovery_request_invalid';
    case RecoveryRequestClosed = 'recovery_request_closed';
    case RecoveryRequestProved = 'recovery_request_proved';
    case RecoveryRequestReplaced = 'recovery_request_replaced';

    case InternalError = 'internal_error';
    case ServiceUnavailable = 'service_unavailable';

    case AssistantUnavailable = 'assistant_unavailable';
    case AssistantBusy = 'assistant_busy';
    case AssistantRefused = 'assistant_refused';
    case AssistantOff = 'assistant_off';
    case AssistantNotOffered = 'assistant_not_offered';

    public function status(): int
    {
        // @mago-expect analysis:match-not-exhaustive mago stops counting an enum's cases at 200; ErrorCodeCatalogueTest calls this for every case
        return match ($this) {
            self::BadRequest, self::IdempotencyKeyRequired, self::ExpectedRequired => 400,
            self::ValidationFailed => 422,
            self::MethodNotAllowed => 405,
            self::NotFound, self::ResetLinkInvalid, self::NoSuchAccount => 404,
            self::ResetLinkUsed, self::ResetLinkExpired, self::RegistrationExpired => 410,
            self::Conflict, self::WhatsAppWindowClosed, self::PhoneTaken, self::ProviderTaken, self::LastSignInMethod, self::ProviderKeptByRule, self::TwoFactorAlreadyOn, self::TwoFactorNotEnrolled, self::TwoFactorOff, self::TwoFactorKeptByRule => 409,
            self::TwoFactorLastFactor, self::PasskeyLimit, self::PasskeysNotOffered => 409,
            self::RecoveryNobodyToApprove, self::RecoveryRequestClosed, self::RecoveryRequestProved, self::RecoveryRequestReplaced => 409,
            self::LastOwner, self::OwnershipFirst, self::AppleConfirmationRequired, self::TrayGiven, self::TeamMoved => 409,
            self::AlreadyLinked, self::AddressLimitReached, self::AddressNotVerified, self::PrimaryAddress, self::LastVerifiedAddress => 409,
            self::RecoveryRequestInvalid => 404,
            self::InvitationNeedsEmail, self::PhoneAlternative => 409,
            self::AlreadyAMember, self::EmailTaken, self::InvitationAccepted, self::InvitationDeclined, self::JoinOfferUnavailable, self::RestoreNeedsAddress => 409,
            self::InvitationNotFound, self::RequestLinkDead, self::DoorCodeInvalid => 404,
            self::JoinRequestWaiting, self::JoinRequestCoolingOff, self::JoinRequestAnswered => 409,
            self::OwnerClaimAddress, self::OwnerClaimManaged, self::OwnerClaimOpen, self::OwnerClaimClosed, self::OwnerClaimEnded, self::OwnerClaimUnavailable, self::OwnerClaimOwn, self::EmailDomainTaken, self::DomainManaged => 409,
            self::InvitationExpired, self::InvitationRevoked, self::OrganisationDeleted, self::BudgetLineCurrencyChanged => 410,
            self::ExportNotReady, self::TermsNotAccepted => 409,
            self::ExportUsed, self::ExportExpired => 410,
            self::InvitationNotYours => 403,
            self::UnsupportedMediaType => 415,
            self::PreconditionFailed => 412,
            self::PreconditionRequired => 428,
            self::MessagesStopped => 409,
            self::EventCurrencyInUse, self::EventStateInvalid, self::EventConcluded, self::EventPaused, self::EventHostRequired, self::EventCallOffFirst, self::EnquiryHasEvent, self::EnquiryNotOpen => 409,
            self::StaffShiftStarted, self::StaffingErased, self::StaffBatchChanged => 409,
            self::BudgetHasCosts, self::BudgetHasNoCosts, self::BudgetChangedSinceDraft, self::VendorAlreadyQuoted, self::QuoteUnchanged, self::PaymentsAlreadyScheduled, self::VendorOwed, self::PaymentAlreadyPaid, self::PaymentCancelled, self::PayerLimit, self::PayerCoversCosts => 409,
            self::PlanLimitReached, self::DraftingOff, self::FloorPlanCredits, self::EventCapacityReached, self::PlanRequired, self::BillingReadOnly => 403,
            self::PlanSoldByContract, self::PlanNotPriced, self::NothingPaidThroughProvider, self::PlanChangeUnavailable, self::PlanRenewing, self::PaymentRefused => 409,
            self::AlreadyOnAccount, self::OnContract, self::NoPaymentMethod, self::OpenPayment, self::NothingWaiting, self::OnlyOrganisation, self::AlreadyStaying, self::PaidSeparately => 409,
            self::BillingManageRequired => 403,
            self::SeatingPlanExists, self::SeatingSectionLimit, self::SeatingLayoutLimit, self::SeatingItemsOutside, self::SeatingPlanTooDense, self::SeatingTableFull, self::SeatingTableShort, self::SeatingSeatTaken, self::SeatingUndoStale, self::SeatingTableGone, self::SeatingGuestsSeated, self::SeatingGuestNotWaiting, self::SeatingNoteSame, self::SeatingNoteReplaces, self::SeatingProposalChanged, self::SeatingListChanged, self::SeatingNoProposal, self::ScheduleItemLimit, self::ScheduleHasItems, self::ScheduleSourceChanged, self::ItemStarted, self::PlaceNotOffered, self::MoveUndoStale, self::ItemNotStarted, self::ItemFinished, self::TrackBusy, self::GuestAlreadyListed, self::AudienceNameTaken, self::AudiencesFull, self::GuestArrived, self::ImportNotReversible, self::ImportReversed, self::CheckInClosed, self::StaffNumberShared, self::StaffJobStaffed, self::StaffJobWorked, self::StaffShiftWorked, self::StaffShiftFull, self::StaffWorksAs, self::StaffShiftOverlap, self::StaffOnShifts, self::RepliesClosed, self::RepliesOpen, self::GuestReplied, self::ReplyIsTheirs, self::ReplyChanged, self::WhatsAppOptedOut, self::GuestNotMarkedByHand, self::DishNameShared, self::DishInUse, self::MenuCourseLimit, self::MenuCoursePicked, self::MenuCourseLinked, self::MenuDishOnCourse, self::MenuSameOneDish, self::VariantLimit, self::VariantLastEveryone, self::ChoiceLimit, self::MealPicksClosed, self::MealPickRuledOut, self::MenuIsDefault, self::MenuDefaultMove, self::MenuChangeAsks, self::MenuEventOver => 409,
            self::Unauthenticated, self::InvalidCredentials, self::InvalidRefreshToken, self::OAuthTokenInvalid, self::TwoFactorChallengeInvalid, self::SessionTimedOut => 401,
            self::Forbidden, self::SignupClosed, self::PermissionRequired, self::GrantNotHeld, self::TableNotYours, self::TrayNotYours, self::OwnEventRole, self::AccountUnverified, self::ProfileIncomplete, self::TwoFactorRequired, self::ProofRequired, self::AccountBeingDeleted => 403,
            self::OAuthOnly, self::OAuthOnlyUnlinked, self::SsoSignInRequired, self::OrganisationTwoFactorRequired, self::OrganisationTwoFactorOverdue, self::OwnerRequired, self::AssistantOff, self::AssistantNotOffered => 403,
            self::TooManyAttempts => 429,
            self::VerificationCodeInvalid, self::VerificationCodeExpired => 422,
            self::VerificationCodeExhausted, self::PhoneCodeUndeliverable => 422,
            self::TwoFactorCodeInvalid, self::RecoveryCodeUsed, self::PasskeyRefused => 422,
            self::InternalError => 500,
            self::ServiceUnavailable => 503,
            self::AssistantUnavailable, self::AssistantBusy => 503,

            self::AssistantRefused, self::IdempotencyKeyReused => 422,
            self::MoveOutside => 422,
            self::AuditExportTooMany, self::SeatingNoteInvalid => 422,
            self::ContactRequired, self::ContactInvalid => 422,
            self::GuestErased, self::CoveredRecordsChanged => 409,
            self::LevelNotAllowedForCode, self::StationNotWorked => 422,
            self::GuestNotHousehold => 422,
            self::PlateStageInvalid, self::PlateEmpty, self::TableNothingToServe, self::TrayCheckIncomplete, self::UndoExpired, self::ServiceChanged, self::RequestNotTaken, self::RequestNotClosed, self::RequestAlreadyClosed, self::DishNotForGuest, self::ItemRunOut, self::ItemNotRunOut, self::ItemNotForGuest => 409,
            self::EventNotHappening, self::ServiceNotStarted, self::ServiceEnded, self::ServiceNotEnded, self::ServiceNoMenu, self::ServiceLastCourse, self::CourseFired => 409,
            self::SsoUntested, self::SsoNotOn, self::SsoRequiredOn, self::SsoDomainUnproved => 409,
        };
    }

    public const DOMAIN = 'errors';

    public function translationKey(): string
    {
        return $this->value;
    }

    public function type(): string
    {
        return 'https://soirely.com/errors/' . $this->value;
    }

    public static function fromType(string $type): ?self
    {
        $prefix = 'https://soirely.com/errors/';
        $value = \str_starts_with($type, $prefix) ? \substr($type, \strlen($prefix)) : $type;

        return self::tryFrom($value);
    }

    public static function forStatus(int $status): self
    {
        foreach (self::cases() as $case) {
            if ($case->status() === $status) {
                return $case;
            }
        }

        return $status >= 500 ? self::InternalError : self::BadRequest;
    }
}
