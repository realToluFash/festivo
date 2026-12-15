<?php

declare(strict_types=1);

namespace App\Enum;

/** Every account and security email, each a registered type on the one notification path (sc-4332). */
enum AccountMail: string
{
    case VerificationCode = 'verification_code';
    case SignUpCode = 'sign_up_code';
    case AlreadyRegistered = 'already_registered';
    case PasswordCode = 'password_code';
    case PasswordChanged = 'password_changed';
    case PasswordAdded = 'password_added';
    case RecoveryLink = 'recovery_link';
    case RecoveryHowYouSignIn = 'recovery_how_you_sign_in';
    case RecoveryChanged = 'recovery_changed';
    case NewDevice = 'new_device';
    case SignInMethod = 'sign_in_method';
    case TwoFactor = 'two_factor';
    case TwoFactorRecoveryCode = 'two_factor_recovery_code';
    case TwoFactorRecovery = 'two_factor_recovery';
    case Invitation = 'invitation';
    case Ownership = 'ownership';
    case SignInRules = 'sign_in_rules';
    case OrganisationDeleted = 'organisation_deleted';
    case JoinRequest = 'join_request';
    case MemberAccess = 'member_access';
    case Handover = 'handover';
    case DomainSuspended = 'domain_suspended';
    case OwnerClaim = 'owner_claim';
    case OrganisationExport = 'organisation_export';
    case AuditExportReady = 'audit_export_ready';
    case PlanDowngraded = 'plan_downgraded';
    case PlanEnquiry = 'plan_enquiry';
    case PlanAsk = 'plan_ask';
    case DomainListingStopped = 'domain_listing_stopped';
    case DomainRecordGone = 'domain_record_gone';
    case ManagedNotice = 'managed_notice';
    case ContractInvoice = 'contract_invoice';
    case ContractRenewal = 'contract_renewal';
    case BillingAccount = 'billing_account';
    case RetentionNotice = 'retention_notice';
    case MessagesStopped = 'messages_stopped';
    case MessagesResumed = 'messages_resumed';
    case TrialStarted = 'trial_started';
    case TrialEnding = 'trial_ending';
    case CreditApproval = 'credit_approval';
    case RefundApproval = 'refund_approval';
    case ContractCard = 'contract_card';

    public function typeName(): string
    {
        return 'mail.' . $this->value;
    }

    /** Stops at the code's expiry. */
    public function carriesCode(): bool
    {
        return match ($this) {
            self::VerificationCode, self::SignUpCode, self::PasswordCode, self::RecoveryLink, self::TwoFactorRecoveryCode => true,
            default => false,
        };
    }

    /** Written to someone who is not yet a member, so a stop of the organisation's messages holds it back (sc-156159). */
    public function speaksForOrganisation(): bool
    {
        return self::Invitation === $this;
    }

    /** Gives way to a newer one for the same address: a code, and the sign-up's answer to a taken address, which writes what a code does (sc-4332). */
    public function supersedesEarlier(): bool
    {
        return $this->carriesCode() || self::AlreadyRegistered === $this;
    }

    /** Sent at most once in this long to one address, the rest recorded Cancelled; the worker decides, so the request does the same work either way. */
    public function onceIn(): ?string
    {
        return self::AlreadyRegistered === $this ? 'PT1H' : null;
    }

    /** Sent to a suppressed address all the same: the person may be trying to get back in. */
    public function isSecurity(): bool
    {
        return match ($this) {
            self::VerificationCode,
            self::SignUpCode,
            self::PasswordCode,
            self::RecoveryLink,
            self::RecoveryHowYouSignIn,
            self::RecoveryChanged,
            self::NewDevice,
            self::TwoFactor,
            self::TwoFactorRecoveryCode,
            self::TwoFactorRecovery => true,
            default => false,
        };
    }
}
