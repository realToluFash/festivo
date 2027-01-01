<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\Export\OrganisationArchive;
use App\Domain\Organisation\Export\OrganisationExportMailer;
use App\Domain\Organisation\Export\OrganisationExports;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\Mail\AccountLanguage;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\EventPerson;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\OrganisationDomain;
use App\Entity\OrganisationExport;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\AccountOrigin;
use App\Enum\ContactKind;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\OrganisationExportStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Repository\OrganisationExportRepository;
use App\Storage\ObjectStore;
use App\Tests\ApiTestCase;
use App\Tests\Double\S3ClientWithAnotherTryFirst;
use App\Tests\Traits\InvitesPeople;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\ProvesDomains;
use App\Tests\Traits\PutsPeopleOnEvents;
use App\Tests\Traits\UnpacksArchives;
use AsyncAws\Core\Configuration;
use DateTimeImmutable;
use Doctrine\DBAL\DriverManager;
use Doctrine\DBAL\ParameterType;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Filesystem;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use ReflectionClassConstant;
use RuntimeException;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Mime\Email;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;
use ZipArchive;

/** Export all data (sc-612): one archive of the organisation, asked for by an Owner and downloaded once by them within 24 hours. */
final class OrganisationExportTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use InvitesPeople;
    use OnboardsAccounts;
    use ProvesDomains;
    use PutsPeopleOnEvents;
    use UnpacksArchives;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string ASKED_AT = '2026-10-17T13:20:00+00:00';

    private const array TABLES = [
        'organisation' => ['id', 'name', 'country_code', 'currency', 'timezone', 'contact_address', 'locale', 'provider_sign_in_only', 'inactivity_timeout_days', 'administrators_need_two_factor', 'sso_required_since', 'created_at'],
        'company_domains' => ['domain', 'proved_at', 'created_at'],
        'members' => ['id', 'name', 'email', 'role', 'state', 'joined_at'],
        'invitations' => ['id', 'email', 'role', 'status', 'invited_by', 'created_at', 'expires_at', 'accepted_at', 'declined_at', 'revoked_at'],
        'requests_to_join' => ['id', 'name', 'email', 'message', 'asked_at', 'expires_at'],
        'events' => ['id', 'name', 'type', 'status', 'starts_at', 'ends_at', 'time_zone', 'currency', 'venue_name', 'venue_address', 'reply_by', 'created_at', 'staffing_erased_at', 'kept_worked_minutes'],
        'event_people' => ['event_id', 'held_by', 'member_id', 'name', 'address', 'address_kind', 'role', 'job_label'],
        'guests' => ['id', 'event_id', 'host_id', 'full_name', 'email', 'mobile', 'reply', 'replied_at', 'guest_group_id', 'allergens', 'diets', 'access_needs', 'needs_note', 'created_at'],
        'guest_groups' => ['id', 'event_id', 'name', 'created_at'],
        'guest_messages' => ['id', 'event_id', 'audience', 'subject', 'body', 'created_by_name', 'created_at'],
        'inbound_messages' => ['id', 'event_id', 'guest_id', 'channel', 'kind', 'sender', 'body', 'attachments_dropped', 'received_at'],
        'saved_audiences' => ['id', 'event_id', 'name', 'conditions', 'created_at'],
        'seating_plans' => ['id', 'event_id', 'room_name', 'width_cm', 'length_cm', 'shared_at', 'share_by', 'created_at'],
        'seating_sections' => ['id', 'event_id', 'plan_id', 'name', 'colour'],
        'seating_tables' => ['id', 'event_id', 'plan_id', 'section_id', 'name', 'shape', 'seats', 'end_seats', 'unusable_seats', 'wheelchair_spaces', 'width_cm', 'length_cm', 'x_cm', 'y_cm', 'rotation'],
        'seating_features' => ['id', 'event_id', 'plan_id', 'kind', 'name', 'shape', 'width_cm', 'length_cm', 'x_cm', 'y_cm', 'rotation'],
        'seating_rows' => ['id', 'event_id', 'plan_id', 'section_id', 'label', 'seats', 'unusable_seats', 'spacing_cm', 'x_cm', 'y_cm', 'rotation'],
        'seating_seats' => ['id', 'event_id', 'plan_id', 'section_id', 'name', 'unusable', 'x_cm', 'y_cm'],
        'seat_assignments' => ['event_id', 'guest_id', 'full_name', 'table_id', 'row_id', 'seat_id', 'seat'],
        'seating_notes' => ['id', 'event_id', 'guest_id', 'other_guest_id', 'kind'],
        'seating_layouts' => ['id', 'name', 'room', 'tables', 'seats', 'saved_by', 'created_at'],
        'menu_courses' => ['id', 'event_id', 'position', 'name', 'served_time', 'guests_choose', 'skippable'],
        'menu_course_items' => ['course_id', 'position', 'name'],
        'menu_dishes' => ['id', 'course_id', 'library_dish_id', 'position', 'name', 'description', 'allergens', 'diets', 'cost_minor', 'cost_currency'],
        'menu_dish_items' => ['dish_id', 'position', 'kind', 'name', 'choice_id'],
        'menu_dish_variants' => ['id', 'dish_id', 'position', 'name', 'for_children', 'allergens', 'diets', 'cost_minor', 'cost_currency'],
        'menu_dish_choices' => ['id', 'dish_id', 'position', 'question', 'pick', 'required'],
        'menu_choice_options' => ['id', 'choice_id', 'position', 'name', 'allergens'],
        'meal_answers' => ['id', 'guest_id', 'course_id', 'kind', 'dish_id', 'variant_id', 'options', 'created_at', 'updated_at'],
        'kitchen_final_numbers' => ['event_id', 'due_on'],
        'kitchen_copies' => ['id', 'event_id', 'recorded_at', 'recorded_by_name', 'sheet'],
        'dish_library' => ['id', 'name', 'description', 'allergens', 'diets', 'last_price_minor', 'last_price_currency', 'archived_at', 'created_at'],
        'dish_library_variants' => ['id', 'dish_id', 'position', 'name', 'for_children', 'allergens', 'diets', 'last_price_minor', 'last_price_currency'],
        'vendors' => ['id', 'name', 'category', 'contact_name', 'email_address', 'phone_country_code', 'phone_number', 'website', 'address', 'note', 'archived_at', 'created_at'],
        'run_of_show' => ['id', 'event_id', 'title', 'starts_at', 'length_minutes', 'place', 'owner_name', 'owner_role', 'note', 'show_to_guests', 'skipped', 'started_at', 'ended_at'],
        'staff' => ['id', 'event_id', 'full_name', 'mobile', 'email', 'member_id', 'job_id', 'station_id', 'as_well_station_id', 'floor_lead'],
        'staff_jobs' => ['id', 'event_id', 'name', 'access', 'position', 'created_at'],
        'staff_shifts' => ['id', 'job_id', 'starts_at', 'ends_at', 'needed'],
        'staff_shift_people' => ['shift_id', 'staff_id'],
        'staff_attendance' => ['shift_id', 'staff_id', 'removed_name', 'removed_pay', 'removed_amount_minor', 'removed_amount_currency', 'clocked_in_at', 'clocked_out_at', 'corrected_in_at', 'in_corrected_by', 'corrected_out_at', 'out_corrected_by'],
        'staff_rates' => ['id', 'event_id', 'job_id', 'staff_id', 'pay', 'amount_minor', 'amount_currency', 'set_at'],
        'staff_stations' => ['id', 'event_id', 'kind', 'name', 'section_id', 'lead_id', 'position', 'walk_position'],
        'staff_item_stations' => ['course_id', 'item_key', 'station_id'],
        'cost_lines' => ['id', 'event_id', 'label', 'category', 'basis', 'price_minor', 'price_currency', 'note', 'markup_tenths', 'client_price_minor', 'client_price_currency', 'created_at', 'updated_at'],
        'cost_markups' => ['id', 'event_id', 'category', 'markup_tenths', 'created_at', 'updated_at'],
        'cost_ceilings' => ['id', 'event_id', 'category', 'amount_minor', 'amount_currency', 'created_at', 'updated_at'],
        'quotes' => ['id', 'event_id', 'vendor_id', 'covers', 'amount_minor', 'amount_currency', 'quoted_on', 'reference', 'superseded_at', 'created_at'],
        'scheduled_payments' => ['id', 'event_id', 'vendor_id', 'description', 'amount_minor', 'amount_currency', 'due_on', 'created_at'],
        'payers' => ['id', 'event_id', 'name', 'note', 'created_at', 'updated_at'],
        'cost_payers' => ['id', 'event_id', 'line_id', 'payer_id', 'split', 'value', 'value_currency', 'rest_payer_id'],
        'budget_templates' => ['id', 'name', 'type', 'currency', 'created_at', 'updated_at'],
        'budget_template_lines' => ['id', 'template_id', 'label', 'category', 'basis', 'price_minor', 'price_currency', 'markup_tenths', 'client_price_minor', 'client_price_currency'],
        'budget_template_markups' => ['id', 'template_id', 'category', 'markup_tenths'],
        'single_sign_on' => ['which', 'name', 'protocol', 'saved_at', 'switched_on_at', 'saml_metadata_url', 'saml_metadata_file_name', 'saml_entity_id', 'saml_sign_on_url', 'saml_certificates', 'oidc_issuer', 'oidc_client_id', 'oidc_authorization_endpoint', 'oidc_token_endpoint', 'oidc_jwks_uri'],
    ];

    /** In the archive only where the plan has Enquiries or the organisation holds one (sc-31226). */
    private const array ENQUIRY_TABLES = [
        'enquiries' => ['id', 'client_name', 'phone', 'email', 'best_way', 'event_type', 'date', 'guests', 'place', 'budget_minor', 'budget_currency', 'found_via', 'assigned_to_id', 'assigned_to', 'status', 'lost_reason', 'lost_line', 'created_by', 'created_at', 'changed_at', 'closed_at', 'erased_at'],
        'enquiry_notes' => ['id', 'enquiry_id', 'author', 'text', 'written_at', 'edited_at'],
        'consultations' => ['id', 'enquiry_id', 'starts_at', 'time_zone', 'minutes', 'how', 'place', 'link', 'led_by_id', 'led_by', 'booked_by', 'created_at', 'changed_at', 'cancelled_at'],
    ];

    /** Every table the archive does not read, and why: a new table fails the test below until it is in one or the other. */
    private const array NEVER = [
        'account_deletions' => "a person's own account (sc-611's rule)",
        'apple_authorisations' => "sign-in credentials (sc-611's rule)",
        'assistant_guest_references' => "the assistant's stand-ins for guest names, which mean nothing outside its conversation (sc-3984)",
        'assistant_interactions' => "the assistant's interaction log",
        'assistant_tool_calls' => "the assistant's tool call log (sc-79)",
        'audit_entries' => 'the audit log, which Settings > Audit log exports (sc-611)',
        'audit_export_pages' => "Soirely's own records: which entries an audit log export counted, kept until its file is made (sc-211662)",
        'audit_exports' => "Soirely's own records",
        'billing_account_moves' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'billing_accounts' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'budget_share_links' => 'a link that opens without signing in',
        'calendar_feeds' => 'a link that opens without signing in',
        'catalogue_versions' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'consultation_tellings' => "change history: each press of a way to tell the client a consultation, counted, like the run of show's presses (sc-37133)",
        'contract_invoices' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov); the PDFs are Paddle's",
        'contracts' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'credit_ledger_entries' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'credit_corrections' => "billing: Soirely's own records of support's corrections, which reach the organisation as ledger lines (sc-147455)",
        'credits_warnings' => 'notifications: a warning that an automatic send is short of credits (sc-163882)',
        'credit_pack_adjustments' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'credit_pack_purchases' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'contract_saves' => "billing: Soirely's own bookkeeping of a contract save in flight, settled within hours (sc-121152)",
        'contract_card_cancels' => "billing: Soirely's own bookkeeping of a card subscription's cancel in flight, kept until Paddle confirms it (sc-170199)",
        'cue_text_codes' => 'the codes texted for a cue link, kept with no number for its caps and charges (sc-14611)',
        'cue_text_numbers' => "a cue owner's own phone number, erased by the night's end (sc-14611)",
        'cue_texts' => "credits set aside for texts to a cue owner's number, gone with the number (sc-14611)",
        'cue_text_refusals' => 'that a cue link was refused for credits, kept with no number until its next step (sc-209954)',
        'cue_text_whatsapp_ids' => "the WhatsApp ID of a cue owner's own phone number, gone with the number (sc-206843)",
        'doctrine_migration_versions' => "Soirely's own records",
        'email_soft_bounces' => "Soirely's own records",
        'email_suppressions' => "Soirely's own records",
        'conversation_dones' => 'working state: which conversations a host marked done (sc-3976)',
        'conversation_senders' => 'working state: routing rules for future inbound messages (sc-3976)',
        'event_reply_addresses' => 'opaque tokens that route inbound mail to an event (sc-3976)',
        'event_changes' => 'change history',
        'event_change_notice_order' => 'working state: orders untold changes in the banner (sc-4330)',
        'event_covers' => 'photos',
        'floor_plan_uploads' => "the assistant's uploads: a venue's floor plan, kept 30 days and only to be read (sc-3996)",
        'event_links' => 'a link that opens without signing in',
        'door_code_redemptions' => 'a link that opens without signing in',
        'door_codes' => 'a link that opens without signing in',
        'event_mutes' => "notifications: one person's, or deliveries",
        'event_untold_dismissals' => 'working state: tracks which untold changes the host dismissed (sc-4330)',
        'guest_pending_notices' => 'working state: changes awaiting a decision to notify a guest (sc-4330)',
        'guest_reply_changes' => 'change history',
        'guest_told' => 'delivery bookkeeping: the last event details a guest was told (sc-4330)',
        'included_credit_grants' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'included_credit_holds' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'invoices' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'provider_app_attempts' => "sign-in credentials (sc-611's rule)",
        'support_grants' => "Soirely's own records",
        'support_overrides' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov); the audit log carries each one (sc-147454)",
        'terms_acceptances' => "Soirely's own records: its evidence of who accepted its Terms, whose contact details no endpoint returns (sc-154600)",
        'text_stops' => "Soirely's own records",
        'unsent_deletions' => "Soirely's own records: ids and times waiting for the record a restore replays (sc-156088)",
        'text_stop_lifts' => 'a keyed hash only, in no export',
        'staff_stop_links' => 'a keyed hash only, in no export: a staff text\'s stop link, which names a number, not a person (sc-77904)',
        'guest_suppressions' => 'a keyed hash only, in no export: the guest\'s details show the opt-outs of the addresses on record (pm, 25 Nov, sc-3942; sc-3969)',
        'guest_whatsapp_consents' => 'a number\'s keyed hash: the guest\'s details show the agreement in force on it (sc-3950), and the agreements linked to a guest are in their data export (sc-206754)',
        'whatsapp_identities' => 'a WhatsApp ID shared by every organisation with the number; a guest\'s own is in their data export (sc-206510)',
        'whatsapp_identity_changes' => "Soirely's own records: keyed hashes of WhatsApp IDs Meta has replaced (sc-206510)",
        'whatsapp_handled_stops' => "Soirely's own records: keyed hashes of the STOP messages already acted on (sc-206843)",
        'whatsapp_pending_stops' => 'a keyed hash only, in no export: a STOP from a WhatsApp ID no guest is known by yet (sc-206510)',
        'guest_reply_looks' => "notifications: one person's, or deliveries",
        'guest_message_looks' => 'notifications: first-open receipts for messages delivered on a guest page (sc-3978)',
        'guest_message_tolds' => 'notifications: deliveries, a guest marked as told in person standing for one (sc-3966)',
        'proposed_seats' => "Auto-seat's proposal: working state nobody has accepted, read as free chairs (sc-4019)",
        'seat_proposals' => "Auto-seat's proposal: working state nobody has accepted, read as free chairs (sc-4019)",
        'guest_requests' => "the night's service as it ran: its working state, like the run of show's presses",
        'join_offer_dismissals' => "a person's own account (sc-611's rule)",
        'known_devices' => "sign-in credentials (sc-611's rule)",
        'membership_transitions' => 'change history',
        'staff_link_texts' => "notifications: each text of a staff link, carrying the link's token only in the delivery",
        'sms_price_reads' => 'what Twilio charges to text a country, no organisation\'s data (sc-148721)',
        'whatsapp_rate_cards' => 'what Meta charges for a WhatsApp message, no organisation\'s data (sc-149052)',
        'whatsapp_subsidy_months' => "Soirely's monthly WhatsApp subsidy cap across all organisations (sc-46367)",
        'whatsapp_subsidised_messages' => "Soirely's own records of the Meta charges it covers for WhatsApp tap replies (sc-46367)",
        'shift_texts' => 'notifications: each change notice texted to a person on the staff, and where its delivery stands (sc-96965)',
        'notification_deliveries' => "notifications: one person's, or deliveries",
        'notification_items' => "notifications: one person's, or deliveries",
        'notification_preferences' => "notifications: one person's, or deliveries",
        'organisation_exports' => "Soirely's own records",
        'guest_data_exports' => "Soirely's own records: a guest's request, which hands over its own archive (sc-30193)",
        'guest_data_holds' => "Soirely's own records: which events are held back from deleting guest data, and why (sc-30194)",
        'guest_data_retentions' => "Soirely's own records: the period and when the next run is (sc-30194)",
        'guest_erasures' => "Soirely's own records: ids only, no name or contact detail (sc-30193, sc-30204)",
        'organisation_sso_attempts' => 'short-lived sign-in state',
        'organisation_sso_handoffs' => 'short-lived sign-in state',
        'owner_claims' => 'change history',
        'password_reset_tokens' => "sign-in credentials (sc-611's rule)",
        'password_set_codes' => "sign-in credentials (sc-611's rule)",
        'notice_evidence' => "billing: Soirely's own records of the evidence support keeps that a notice was sent (sc-202823)",
        'payment_adjustments' => "billing: Soirely's own records of refunds Paddle made or declined that support did not ask for (sc-202823)",
        'subscription_ends' => "billing: Soirely's own records of when Paddle ended a subscription (sc-202823)",
        'support_cancellations' => "billing: Soirely's own records of support's cancellation cases (sc-202823)",
        'payment_refunds' => "billing: Soirely's own records of support's refunds, which Paddle carries out and the invoice shows (sc-147456)",
        'payment_reminder_send_rows' => "notifications: one person's, or deliveries",
        'payment_reminder_sends' => "notifications: one person's, or deliveries",
        'guest_message_closed_attempts' => 'the keys of sends that never became a message, used only to refuse one arriving late (sc-203546)',
        'kitchen_copy_closed_attempts' => 'the keys of presses that never recorded a copy, used only to refuse one arriving late (sc-209019)',
        'pending_registrations' => "a person's own account (sc-611's rule)",
        'phone_code_deliveries' => "sign-in credentials (sc-611's rule)",
        'phone_numbers' => "a person's own account (sc-611's rule)",
        'phone_sign_ins' => "sign-in credentials (sc-611's rule)",
        'plate_changes' => "the night's service as it ran: its working state, like the run of show's presses",
        'provider_events' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'first_us_subscription_alerts' => 'billing: one operational alert containing only the payment date (sc-201645)',
        'provider_identities' => "sign-in credentials (sc-611's rule)",
        'push_targets' => "notifications: one person's, or deliveries",
        'recovery_codes' => "sign-in credentials (sc-611's rule)",
        'refresh_tokens' => "sign-in credentials (sc-611's rule)",
        'shift_absences' => "the night's service as it ran: its working state, cleared on clock-in (sc-112434)",
        'schedule_presses' => "change history: the run of show's presses",
        'seating_arrangement_saves' => 'the keys and item versions used to confirm earlier saves during Floor plan recovery (sc-5029)',
        'seating_list_saves' => "a list's key and the seats it gave, kept 24 hours so a retried list seats nobody twice; who sits where is on the seating plan (sc-214481)",
        'service_asks' => "the night's service as it ran: its working state, like the run of show's presses",
        'service_cues' => "the night's service as it ran: its working state, like the run of show's presses",
        'service_firings' => "the night's service as it ran: its working state, like the run of show's presses",
        'service_items' => "the night's service as it ran: its working state, like the run of show's presses",
        'service_plates' => "the night's service as it ran: its working state, like the run of show's presses",
        'service_plates_per_trip' => "a waiter's setting for one night's service, not a record of the event",
        'service_queues' => "the night's service as it ran: its working state, like the run of show's presses",
        'service_replacements' => "the night's service as it ran: its working state, like the run of show's presses",
        'service_runs' => "the night's service as it ran: its working state, like the run of show's presses",
        'service_section_behinds' => "the night's service as it ran: its working state, like the run of show's presses",
        'service_steps' => "the night's service as it ran: its working state, like the run of show's presses",
        'guest_imports' => "an import's run: its file's name, counts and reverse, and its key for 24 hours so a retried import creates nobody twice; the guests it made are in the archive, and who imported what in the audit log (sc-127254, sc-3783)",
        'service_taps' => 'a write\'s key and first answer, kept 24 hours so a retried tap changes nothing',
        'service_trays' => "the night's service as it ran: its working state, like the run of show's presses",
        'scheduled_notifications' => "notifications: one person's, or deliveries",
        'schema_probes' => "Soirely's own records",
        'staff_batches' => "a list's key and how many it added, kept 24 hours so a retried list adds nobody twice; the people it added are on the roster (sc-209812)",
        'staff_link_tokens' => 'a link that opens without signing in',
        'sign_in_proofs' => "sign-in credentials (sc-611's rule)",
        'passkey_challenges' => "sign-in credentials (sc-611's rule)",
        'passkeys' => "sign-in credentials (sc-611's rule)",
        'station_spells' => "the night's service as it ran: who stood where and when, for How service went (sc-4029)",
        'subscription_changes' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'subscriptions' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'trials' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'two_factor_challenges' => "sign-in credentials (sc-611's rule)",
        'two_factor_factors' => "sign-in credentials (sc-611's rule)",
        'two_factor_recoveries' => "sign-in credentials (sc-611's rule)",
        'two_factor_recovery_handles' => "sign-in credentials (sc-611's rule)",
        'verification_challenges' => "sign-in credentials (sc-611's rule)",
        'usage_hold_releases' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'usage_records' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'usage_reservations' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'usage_totals' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
        'usage_warnings' => "billing: Soirely's own records, the terms it sells on (pm, 19 Nov)",
    ];

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::ASKED_AT));
        $this->owner = $this->account('folake@ire.events', 'Folake Adeyemi', 'Africa/Lagos');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
    }

    #[Test]
    public function theArchiveHoldsEachAreasRecordsAsJsonAndAsACsvFilePerTable(): void
    {
        $admin = $this->member('julien@ire.events', 'Julien Moreau', SeededRole::Admin);
        $this->member('ada@ire.events', 'Ada Obi', SeededRole::Member, status: MembershipStatus::PendingApproval);
        self::em()->persist(new OrganisationDomain($this->fresh(), 'ire.events'));
        self::em()->flush();
        self::proveDomain($this->fresh(), 'ire.events', new DateTimeImmutable('2026-10-06T10:02:00+00:00'));
        self::invitationTo('priya@ire.events', $this->fresh(), SeededRole::Member);
        $eventId = $this->newEvent();
        self::onEvent($admin, $eventId, EventRole::Lead);
        $event = self::em()->find(Event::class, $eventId) ?? self::fail('no event');
        $caterer = $this->account('kemi@caterers.example', 'Kemi Bello', 'Africa/Lagos');
        self::em()->persist(EventPerson::outside($event, $caterer, EventRole::CanView, null, $this->owner));
        self::em()->persist(EventPerson::pending($event, 'lights@example.com', ContactKind::Email, EventRole::CanView, null, $this->owner));
        self::em()->flush();
        $this->as($this->owner, 'POST', "/api/events/{$eventId}/guests", [
            'fullName' => 'Bísí Adéwálé',
            'email' => 'bisi@example.com',
            'mobile' => ['countryCode' => 'NG', 'number' => '08031234567'],
            'companions' => [['fullName' => 'Tunde Adéwálé']],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        $reply = $this->row('inbound_messages', [
            'event_id' => $eventId,
            'channel' => 'email',
            'kind' => 'message',
            'sender' => 'bisi@example.com',
            'body' => 'Thank you for the invitation.',
            'provider_id' => 'provider-message-reference',
            'received_at' => '2026-10-17 12:00:00',
        ]);

        $files = $this->archive();

        self::assertSame(['archive.json', ...Vec\map(Vec\keys(self::TABLES), static fn (string $table): string => $table . '.csv')], Vec\keys($files));
        $json = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($files['archive.json']));
        $tables = Vec\map(Vec\keys(self::TABLES), static fn (string $table): array => Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($json[$table]));
        [$organisation, $domains, $members, $invitations, $requests, $events, $people, $guests] = Vec\slice($tables, 0, 8);

        self::assertSame('Ìrè Events', $organisation[0]['name']);
        self::assertSame(['ire.events', '2026-10-06T10:02:00Z'], [$domains[0]['domain'], $domains[0]['proved_at']]);
        self::assertSame([['Folake Adeyemi', 'folake@ire.events', 'Owner', 'active'], ['Julien Moreau', 'julien@ire.events', 'Admin', 'active']], Vec\map($members, static fn (array $row): array => [$row['name'], $row['email'], $row['role'], $row['state']]));
        self::assertSame(['priya@ire.events', 'Member', 'pending'], [$invitations[0]['email'], $invitations[0]['role'], $invitations[0]['status']]);
        self::assertSame(['Ada Obi', 'ada@ire.events'], [$requests[0]['name'], $requests[0]['email']]);
        self::assertSame(['Owambe', '2026-11-14T15:00:00Z'], [$events[0]['name'], $events[0]['starts_at']]);
        self::assertSame(
            [
                [$eventId, 'member', 'Julien Moreau', null, null, 'lead'],
                [$eventId, 'account', 'Kemi Bello', null, null, 'can_view'],
                [$eventId, 'address', null, 'lights@example.com', 'email', 'can_view'],
            ],
            Vec\map($people, static fn (array $row): array => [$row['event_id'], $row['held_by'], $row['name'], $row['address'], $row['address_kind'], $row['role']]),
        );
        self::assertSame(
            [['Bísí Adéwálé', 'bisi@example.com', '+2348031234567', null, 'noReply'], ['Tunde Adéwálé', null, null, $guests[0]['id'], 'noReply']],
            Vec\map($guests, static fn (array $row): array => [$row['full_name'], $row['email'], $row['mobile'], $row['host_id'], $row['reply']]),
        );
        self::assertSame([[
            'id' => $reply,
            'event_id' => $eventId,
            'guest_id' => null,
            'channel' => 'email',
            'kind' => 'message',
            'sender' => 'bisi@example.com',
            'body' => 'Thank you for the invitation.',
            'attachments_dropped' => 0,
            'received_at' => '2026-10-17T12:00:00Z',
        ]], $json['inbound_messages']);

        foreach (self::TABLES as $table => $columns) {
            $lines = Str\split(Str\trim(Str\strip_prefix($files[$table . '.csv'], "\u{FEFF}")), "\r\n");
            self::assertSame(Str\join($columns, ','), $lines[0], $table);
            self::assertCount(Iter\count(Type\vec(Type\mixed())->coerce($json[$table])) + 1, $lines, $table);
        }

        self::assertStringContainsString('"Bísí Adéwálé",bisi@example.com,\'+2348031234567', $files['guests.csv']);
    }

    #[Test]
    public function theArchiveHoldsGuestNeedsAndGroupsSeatingTheMenuTheRunOfShowStaffAndCostLines(): void
    {
        $eventId = $this->newEvent();
        $at = '2026-10-16 09:00:00';
        $stamps = ['created_at' => $at, 'updated_at' => $at];
        $group = $this->row('guest_groups', ['event_id' => $eventId, 'name' => 'Bride’s family', 'name_key' => 'bride’s family', ...$stamps]);
        $this->as($this->owner, 'POST', "/api/events/{$eventId}/guests", ['fullName' => 'Bísí Adéwálé', 'companions' => [['fullName' => 'Tunde Adéwálé']]]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $connection = self::em()->getConnection();
        $guest = Type\string()->coerce($connection->fetchOne('SELECT id FROM guests WHERE host_id IS NULL'));
        $connection->update('guests', ['group_id' => $group, 'other_allergy' => 'kiwi', 'needs_note' => 'Sits near the door'], ['id' => $guest]);
        foreach ([['allergen', 'peanuts'], ['allergen', 'other'], ['diet', 'halal'], ['access', 'step_free']] as [$kind, $code]) {
            $this->row('guest_needs', ['guest_id' => $guest, 'kind' => $kind, 'code' => $code]);
        }

        $plan = $this->row('seating_plans', ['event_id' => $eventId, 'room_name' => 'Hall A', 'width_cm' => 2000, 'length_cm' => 1500, ...$stamps]);
        $this->row('table_sharings', ['plan_id' => $plan, 'shared_at' => '2026-10-16 12:00:00', 'share_by' => null]);
        $section = $this->row('seating_sections', ['plan_id' => $plan, 'name' => 'Family', 'name_key' => 'family', 'colour' => 'gold', ...$stamps]);
        $table = $this->row('seating_tables', ['plan_id' => $plan, 'section_id' => $section, 'name' => 'Table 1', 'name_key' => 'table 1', 'shape' => 'round', 'seats' => 8, 'width_cm' => 180, 'length_cm' => 180, 'end_seats' => 0, 'rotation' => 0, 'x_cm' => 300, 'y_cm' => 300, 'unusable_seats' => '[3,4]', ...$stamps]);
        $this->row('seating_rows', ['plan_id' => $plan, 'section_id' => null, 'label' => 'A', 'label_key' => 'a', 'seats' => 10, 'spacing_cm' => 60, 'rotation' => 0, 'x_cm' => 100, 'y_cm' => 900, ...$stamps]);
        $this->row('seating_seats', ['plan_id' => $plan, 'section_id' => null, 'name' => 'Lectern', 'name_key' => 'lectern', 'x_cm' => 50, 'y_cm' => 50, ...$stamps]);
        $this->row('seat_assignments', ['event_id' => $eventId, 'plan_id' => $plan, 'guest_id' => $guest, 'table_id' => $table, 'place_id' => $table, 'seat' => 2]);
        $companion = Type\string()->coerce($connection->fetchOne('SELECT id FROM guests WHERE host_id = ?', [$guest]));
        $this->as($this->owner, 'POST', "/api/events/{$eventId}/guests", ['fullName' => 'Removed Guest']);
        $removed = Type\string()->coerce($connection->fetchOne("SELECT id FROM guests WHERE full_name = 'Removed Guest'"));
        $connection->update('guests', ['removed_at' => '2026-10-16 11:00:00'], ['id' => $removed]);
        $note = $this->row('seating_notes', ['event_id' => $eventId, 'guest_id' => $guest, 'other_guest_id' => $companion, 'kind' => 'together']);
        $this->row('seating_notes', ['event_id' => $eventId, 'guest_id' => $guest, 'other_guest_id' => $removed, 'kind' => 'apart']);
        $this->as($this->owner, 'POST', "/api/events/{$eventId}/guests", ['fullName' => 'Plus One Host', 'companions' => [['fullName' => null]]]);
        $unnamed = Type\string()->coerce($connection->fetchOne("SELECT c.id FROM guests c JOIN guests h ON h.id = c.host_id WHERE h.full_name = 'Plus One Host'"));
        $connection->executeStatement("UPDATE guests SET position = 1000 WHERE full_name = 'Plus One Host'");
        $this->row('seating_notes', ['event_id' => $eventId, 'guest_id' => $guest, 'other_guest_id' => $unnamed, 'kind' => 'apart']);
        $this->row('seating_layouts', ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'name' => 'Hall A, banquet', 'name_key' => 'hall a, banquet', 'room' => '{"widthCm":2000}', 'tables' => 1, 'seats' => 8, 'saved_by_id' => $this->owner->getId()->toRfc4122(), ...$stamps]);

        $library = $this->row('dishes', ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'name' => 'Moi moi', 'allergens' => '["eggs"]', 'diets' => '[]', 'last_price_minor' => 250000, 'last_price_currency' => 'NGN', 'used_by_event' => true, 'archived_at' => '2026-10-15 08:00:00', ...$stamps]);
        $this->row('dish_variants', ['dish_id' => $library, 'name' => 'Small', 'for_children' => true, 'allergens' => '["eggs"]', 'diets' => '[]', 'position' => 1, ...$stamps]);
        $course = $this->row('menu_courses', ['event_id' => $eventId, 'name' => 'Starters', 'served_at' => '19:30', 'position' => 1, 'guests_choose' => true, 'skippable' => false, 'own_items' => '["Bread roll","Butter"]', ...$stamps]);
        $dish = $this->row('menu_dishes', ['course_id' => $course, 'library_dish_id' => $library, 'name' => 'Moi moi', 'allergens' => '["eggs","fish"]', 'diets' => '["halal"]', 'position' => 1, 'cost_minor' => 180000, ...$stamps]);
        $this->row('menu_dishes', ['course_id' => $course, 'library_dish_id' => null, 'name' => 'Puff puff', 'allergens' => '[]', 'diets' => '[]', 'position' => 2, ...$stamps]);
        $this->row('menu_dish_variants', ['dish_id' => $dish, 'name' => 'Small', 'for_children' => true, 'allergens' => '["eggs"]', 'diets' => '[]', 'position' => 1, 'cost_minor' => 90000, ...$stamps]);
        $choice = $this->row('menu_dish_choices', ['dish_id' => $dish, 'question' => 'Which sauce?', 'pick' => 1, 'required' => true, 'position' => 1, ...$stamps]);
        $connection->update('menu_dishes', ['items' => Json\encode([['kind' => 'fixed', 'name' => 'Plantain'], ['kind' => 'choice', 'choiceId' => $choice], ['kind' => 'variants']])], ['id' => $dish]);
        $this->row('menu_choice_options', ['choice_id' => $choice, 'name' => 'Pepper sauce', 'allergens' => '["celery"]', 'position' => 1, ...$stamps]);

        $this->row('schedule_items', ['event_id' => $eventId, 'title' => 'First dance', 'starts_at' => '2026-11-14 18:30:00', 'length_minutes' => 10, 'show_to_guests' => true, 'started_at' => '2026-11-14 17:34:00', 'ended_at' => '2026-11-14 17:45:00', ...$stamps]);
        $job = $this->row('staff_jobs', ['event_id' => $eventId, 'name' => 'Usher', 'name_key' => 'usher', 'access' => 'check_in', 'position' => 9, ...$stamps]);
        $staff = $this->row('staff_members', ['event_id' => $eventId, 'full_name' => 'Kemi Bello', 'mobile' => '+2348030000001', 'email' => 'kemi@example.com', 'member_id' => $this->owner->getId()->toRfc4122(), 'job_id' => $job, ...$stamps]);
        $shift = $this->row('staff_shifts', ['job_id' => $job, 'starts_at' => '2026-11-14 16:00:00', 'ends_at' => '2026-11-14 23:30:00', 'needed' => 3, ...$stamps]);
        $connection->insert('staff_shift_people', ['shift_id' => $shift, 'staff_member_id' => $staff]);
        $this->row('shift_attendances', ['shift_id' => $shift, 'staff_member_id' => $staff, 'person_id' => $staff, 'clocked_in_at' => '2026-11-14 15:02:00', 'clocked_out_at' => '2026-11-14 22:41:00', 'corrected_in_at' => '2026-11-14 15:00:00', 'in_corrected_by' => 'Folake Adeyemi', 'corrected_out_at' => '2026-11-14 22:30:00', 'out_corrected_by' => 'Folake Adeyemi']);
        $rate = $this->row('staff_rates', ['event_id' => $eventId, 'job_id' => $job, 'pay' => 'hourly', 'amount_minor' => 150000, 'set_at' => '2026-10-16 09:30:00', ...$stamps]);
        $this->row('budget_lines', ['event_id' => $eventId, 'label' => 'Catering', 'category' => 'catering', 'basis' => 'per_head', 'price_minor' => 4800, 'note' => 'Three courses', 'client_price_minor' => 560000, 'created_at' => $at, 'updated_at' => '2026-10-16 10:00:00']);
        $this->row('budget_markups', ['event_id' => $eventId, 'category' => 'venue', 'markup_tenths' => 0, ...$stamps]);
        $this->row('budget_ceilings', ['event_id' => $eventId, 'category' => 'catering', 'amount_minor' => 700000, ...$stamps]);
        $this->row('budget_ceilings', ['event_id' => $eventId, 'category' => null, 'amount_minor' => 2000000, ...$stamps]);
        $this->row('budget_lines', ['event_id' => $eventId, 'label' => 'Staff', 'category' => 'staffing', 'basis' => 'per_staff_hour', 'price_minor' => null, 'note' => null, ...$stamps]);
        $currency = Type\string()->coerce($connection->fetchOne('SELECT currency FROM events WHERE id = ?', [$eventId]));
        $template = $this->row('budget_templates', ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'name' => 'Wedding, 150', 'type' => 'wedding', 'currency' => 'NGN', ...$stamps]);
        $this->row('budget_template_lines', ['template_id' => $template, 'label' => 'Catering', 'category' => 'catering', 'basis' => 'per_head', 'price_minor' => 4800, 'markup_tenths' => 150]);
        $this->row('budget_template_lines', ['template_id' => $template, 'label' => 'Staff', 'category' => 'staffing', 'basis' => 'per_staff_hour', 'price_minor' => null]);
        $this->row('budget_template_markups', ['template_id' => $template, 'category' => null, 'markup_tenths' => 200]);

        $files = $this->archive();
        $json = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($files['archive.json']));
        $table = static fn (string $name): array => Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($json[$name]);

        $guests = $table('guests');
        self::assertSame([$group, 'other: kiwi, peanuts', 'halal', 'step_free', 'Sits near the door'], [$guests[0]['guest_group_id'], $guests[0]['allergens'], $guests[0]['diets'], $guests[0]['access_needs'], $guests[0]['needs_note']]);
        self::assertSame($group, $guests[1]['guest_group_id'], 'a companion is in their host’s group');
        self::assertSame(['Bride’s family'], Vec\map($table('guest_groups'), static fn (array $row): mixed => $row['name']));
        self::assertSame(['Hall A', 2000, 1500, '2026-10-16T12:00:00Z'], [$table('seating_plans')[0]['room_name'], $table('seating_plans')[0]['width_cm'], $table('seating_plans')[0]['length_cm'], $table('seating_plans')[0]['shared_at']]);
        self::assertSame(['Family', 'gold'], [$table('seating_sections')[0]['name'], $table('seating_sections')[0]['colour']]);
        self::assertSame(['Table 1', $section, '3, 4'], [$table('seating_tables')[0]['name'], $table('seating_tables')[0]['section_id'], $table('seating_tables')[0]['unusable_seats']]);
        self::assertSame('A', $table('seating_rows')[0]['label']);
        self::assertSame('Lectern', $table('seating_seats')[0]['name']);
        self::assertSame([[$note, $eventId, $guest, $companion, 'together']], Vec\map($table('seating_notes'), static fn (array $row): array => Vec\values($row)), 'a note whose guest is removed or unnamed stays out');
        self::assertSame(['Hall A, banquet', '{"widthCm": 2000}', 1, 8, 'Folake Adeyemi'], Vec\values(Dict\take(Dict\drop($table('seating_layouts')[0], 1), 5)));
        self::assertSame([$guest, 'Bísí Adéwálé', $table('seating_tables')[0]['id'], 2], [$table('seat_assignments')[0]['guest_id'], $table('seat_assignments')[0]['full_name'], $table('seat_assignments')[0]['table_id'], $table('seat_assignments')[0]['seat']]);
        self::assertSame(['Starters', '19:30', true], [$table('menu_courses')[0]['name'], $table('menu_courses')[0]['served_time'], $table('menu_courses')[0]['guests_choose']]);
        self::assertSame(['Moi moi', $library, 'eggs, fish', 'halal'], [$table('menu_dishes')[0]['name'], $table('menu_dishes')[0]['library_dish_id'], $table('menu_dishes')[0]['allergens'], $table('menu_dishes')[0]['diets']]);
        self::assertSame([[180000, $currency], [null, null]], Vec\map($table('menu_dishes'), static fn (array $row): array => [$row['cost_minor'], $row['cost_currency']]));
        self::assertSame(
            [[$dish, 1, 'fixed', 'Plantain', null], [$dish, 2, 'choice', 'Which sauce?', $choice], [$dish, 3, 'variants', null, null]],
            Vec\map($table('menu_dish_items'), static fn (array $row): array => Vec\values($row)),
        );
        self::assertSame([[$course, 1, 'Bread roll'], [$course, 2, 'Butter']], Vec\map($table('menu_course_items'), static fn (array $row): array => Vec\values($row)));
        self::assertSame(['Small', true, 90000, $currency], [$table('menu_dish_variants')[0]['name'], $table('menu_dish_variants')[0]['for_children'], $table('menu_dish_variants')[0]['cost_minor'], $table('menu_dish_variants')[0]['cost_currency']]);
        self::assertSame(['Which sauce?', 1, true], [$table('menu_dish_choices')[0]['question'], $table('menu_dish_choices')[0]['pick'], $table('menu_dish_choices')[0]['required']]);
        self::assertSame(['Pepper sauce', 'celery'], [$table('menu_choice_options')[0]['name'], $table('menu_choice_options')[0]['allergens']]);
        self::assertSame(['Moi moi', 'eggs', 250000, 'NGN', '2026-10-15T08:00:00Z'], [$table('dish_library')[0]['name'], $table('dish_library')[0]['allergens'], $table('dish_library')[0]['last_price_minor'], $table('dish_library')[0]['last_price_currency'], $table('dish_library')[0]['archived_at']]);
        self::assertSame('Small', $table('dish_library_variants')[0]['name']);
        self::assertSame(
            ['First dance', '2026-11-14T17:30:00Z', '2026-11-14T17:34:00Z', '2026-11-14T17:45:00Z', true],
            [$table('run_of_show')[0]['title'], $table('run_of_show')[0]['starts_at'], $table('run_of_show')[0]['started_at'], $table('run_of_show')[0]['ended_at'], $table('run_of_show')[0]['show_to_guests']],
        );
        $owner = Type\string()->coerce($connection->fetchOne('SELECT id FROM memberships WHERE user_id = ?', [$this->owner->getId()->toRfc4122()]));
        self::assertSame([$staff, 'Kemi Bello', '+2348030000001', 'kemi@example.com', $owner, $job], [$table('staff')[0]['id'], $table('staff')[0]['full_name'], $table('staff')[0]['mobile'], $table('staff')[0]['email'], $table('staff')[0]['member_id'], $table('staff')[0]['job_id']]);
        $usher = Vec\values(Dict\filter($table('staff_jobs'), static fn (array $row): bool => $job === $row['id']));
        self::assertSame([[$job, $eventId, 'Usher', 'check_in', 9, '2026-10-16T09:00:00Z']], Vec\map($usher, static fn (array $row): array => Vec\values($row)));
        self::assertSame([[$shift, $job, '2026-11-14T15:00:00Z', '2026-11-14T22:30:00Z', 3]], Vec\map($table('staff_shifts'), static fn (array $row): array => Vec\values($row)));
        self::assertSame([[$shift, $staff]], Vec\map($table('staff_shift_people'), static fn (array $row): array => Vec\values($row)));
        self::assertSame(
            [[$shift, $staff, null, null, null, null, '2026-11-14T15:02:00Z', '2026-11-14T22:41:00Z', '2026-11-14T15:00:00Z', 'Folake Adeyemi', '2026-11-14T22:30:00Z', 'Folake Adeyemi']],
            Vec\map($table('staff_attendance'), static fn (array $row): array => Vec\values($row)),
        );
        self::assertSame([[$rate, $eventId, $job, null, 'hourly', 150000, $currency, '2026-10-16T09:30:00Z']], Vec\map($table('staff_rates'), static fn (array $row): array => Vec\values($row)));

        self::assertSame(
            [['Catering', 'catering', 'per_head', 4800, $currency, 'Three courses', null, 560000, $currency, '2026-10-16T09:00:00Z', '2026-10-16T10:00:00Z'], ['Staff', 'staffing', 'per_staff_hour', null, null, null, null, null, null, '2026-10-16T09:00:00Z', '2026-10-16T09:00:00Z']],
            Vec\map($table('cost_lines'), static fn (array $row): array => Vec\values(Dict\drop($row, 2))),
        );
        self::assertSame([['venue', 0]], Vec\map($table('cost_markups'), static fn (array $row): array => [$row['category'], $row['markup_tenths']]));
        self::assertSame([[null, 2000000, $currency], ['catering', 700000, $currency]], Vec\map($table('cost_ceilings'), static fn (array $row): array => [$row['category'], $row['amount_minor'], $row['amount_currency']]));
        self::assertSame([[$template, 'Wedding, 150', 'wedding', 'NGN']], Vec\map($table('budget_templates'), static fn (array $row): array => Vec\values(Dict\take($row, 4))));
        self::assertSame(
            [['Catering', 'per_head', 4800, 'NGN', 150, null, null], ['Staff', 'per_staff_hour', null, null, null, null, null]],
            Vec\map($table('budget_template_lines'), static fn (array $row): array => [$row['label'], $row['basis'], $row['price_minor'], $row['price_currency'], $row['markup_tenths'], $row['client_price_minor'], $row['client_price_currency']]),
        );
        self::assertSame([[$template, null, 200]], Vec\map($table('budget_template_markups'), static fn (array $row): array => [$row['template_id'], $row['category'], $row['markup_tenths']]));
        self::assertStringContainsString('"served_time": "19:30"', $files['archive.json']);
        foreach (self::TABLES as $name => $columns) {
            $lines = Str\split(Str\trim(Str\strip_prefix($files[$name . '.csv'], "\u{FEFF}")), "\r\n");
            self::assertSame(Str\join($columns, ','), $lines[0], $name);
            self::assertCount(Iter\count($table($name)) + 1, $lines, $name);
        }
    }

    #[Test]
    public function theArchiveHoldsTheFinalNumbersDayAndEachKitchenCopyAsItWasGiven(): void
    {
        $eventId = $this->newEvent();
        $this->row('kitchen_final_numbers', ['event_id' => $eventId, 'due_on' => '2026-11-03']);
        $sheet = Json\encode(['coming' => 2, 'names' => true, 'allergic' => [['name' => 'Bísí Adéwálé']], 'allergyCounts' => [['code' => 'peanuts', 'count' => 1]]]);
        $named = $this->row('kitchen_copies', ['event_id' => $eventId, 'recorded_at' => '2026-10-16 09:00:00', 'recorded_by_name' => 'Folake Adeyemi', 'names' => true, 'sheet' => $sheet]);
        $counted = $this->row('kitchen_copies', ['event_id' => $eventId, 'recorded_at' => '2026-10-16 10:00:00', 'recorded_by_name' => 'Julien Moreau', 'names' => false, 'sheet' => $sheet]);

        $files = $this->archive();
        $json = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($files['archive.json']));

        self::assertSame([['event_id' => $eventId, 'due_on' => '2026-11-03']], $json['kitchen_final_numbers']);
        $copies = Type\vec(Type\shape(['id' => Type\string(), 'recorded_at' => Type\string(), 'recorded_by_name' => Type\string(), 'sheet' => Type\dict(Type\string(), Type\mixed())], true))->coerce($json['kitchen_copies']);
        self::assertSame(
            [[$named, '2026-10-16T09:00:00Z', 'Folake Adeyemi'], [$counted, '2026-10-16T10:00:00Z', 'Julien Moreau']],
            Vec\map($copies, static fn (array $copy): array => [$copy['id'], $copy['recorded_at'], $copy['recorded_by_name']]),
        );
        self::assertEquals([[['name' => 'Bísí Adéwálé']], null], Vec\map($copies, static fn (array $copy): mixed => $copy['sheet']['allergic']));
        self::assertSame([true, false], Vec\map($copies, static fn (array $copy): mixed => $copy['sheet']['names']));
        self::assertEquals([['code' => 'peanuts', 'count' => 1]], $copies[1]['sheet']['allergyCounts']);
        self::assertCount(2, Str\split($files['kitchen_copies.csv'], 'Bísí'), 'the CSV names the guest in the named copy only');
    }

    #[Test]
    public function theArchiveHoldsEachSingleSignOnConnectionAndNeverItsSecretOrLastTest(): void
    {
        $organisation = $this->organisation->getId()->toRfc4122();
        self::em()->getConnection()->update('organisations', ['sso_required_since' => '2026-10-12 09:00:00'], ['id' => $organisation]);
        $sealed = Uuid::v4()->toRfc4122();
        $shared = ['organisation_id' => $organisation, 'tested_at' => '2026-10-11 09:00:00', 'tested_email' => 'tested@ire.events', 'tested_name' => 'Tested Person', 'test_failure' => 'the provider said no', 'test_failure_from_provider' => true];
        $this->row('organisation_sso_providers', [...$shared, 'standing' => 'staying', 'protocol' => 'saml', 'name' => 'Okta', 'saved_at' => '2026-10-01 09:00:00', 'switched_on_at' => '2026-10-02 09:00:00', 'metadata_file_name' => 'okta.xml', 'saml_entity_id' => 'urn:okta', 'saml_sign_on_url' => 'https://okta.example/sso', 'saml_certificates' => '["MIIBfirst","MIIBsecond"]']);
        $this->row('organisation_sso_providers', [...$shared, 'standing' => 'current', 'protocol' => 'oidc', 'name' => 'Entra', 'saved_at' => '2026-10-10 09:00:00', 'saml_certificates' => '[]', 'oidc_issuer' => 'https://id.example', 'oidc_client_id' => 'soirely', 'oidc_client_secret' => $sealed, 'oidc_authorization_endpoint' => 'https://id.example/authorize', 'oidc_token_endpoint' => 'https://id.example/token', 'oidc_jwks_uri' => 'https://id.example/keys']);

        $files = $this->archive();
        $json = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($files['archive.json']));
        $rows = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($json['single_sign_on']);

        self::assertSame(
            [
                ['newest_saved', 'Entra', 'oidc', '2026-10-10T09:00:00Z', null, null, null, null, null, null, 'https://id.example', 'soirely', 'https://id.example/authorize', 'https://id.example/token', 'https://id.example/keys'],
                ['still_signing_people_in', 'Okta', 'saml', '2026-10-01T09:00:00Z', '2026-10-02T09:00:00Z', null, 'okta.xml', 'urn:okta', 'https://okta.example/sso', 'MIIBfirst, MIIBsecond', null, null, null, null, null],
            ],
            Vec\map($rows, static fn (array $row): array => Vec\values($row)),
        );
        self::assertSame('2026-10-12T09:00:00Z', Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($json['organisation'])[0]['sso_required_since']);

        foreach ($files as $file) {
            foreach ([$sealed, 'tested@ire.events', 'Tested Person', 'the provider said no'] as $kept) {
                self::assertStringNotContainsString($kept, $file);
            }
        }
    }

    #[Test]
    public function everyTableIsEitherReadByTheArchiveOrNamedWithTheReasonItIsLeftOut(): void
    {
        $sql = Str\join(Vec\values(Type\dict(Type\string(), Type\string())->coerce(new ReflectionClassConstant(OrganisationArchive::class, 'TABLES')->getValue())), "\n");
        $read = Vec\map(Regex\every_match($sql, '/\b(?:FROM|JOIN)\s+(\w+)/') ?? [], static fn (array $match): string => $match[1]);
        $tables = Type\vec(Type\string())->coerce(self::em()->getConnection()->fetchFirstColumn(<<<'SQL'
            SELECT table_name FROM information_schema.tables
             WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'
             ORDER BY table_name
            SQL));

        self::assertSame([], Vec\values(Dict\diff($tables, $read, Vec\keys(self::NEVER))), 'a table neither in the archive nor in NEVER');
        self::assertSame([], Vec\values(Dict\intersect($read, Vec\keys(self::NEVER))), 'a table both in the archive and in NEVER');
        self::assertSame([], Vec\values(Dict\diff(Vec\keys(self::NEVER), $tables)), 'a table in NEVER that no longer exists');
    }

    #[Test]
    public function theArchiveHoldsTheOrganisationsVendorsArchivedOnesIncludedAndNoOtherOrganisations(): void
    {
        $at = '2026-10-16 09:00:00';
        $mine = $this->organisation->getId()->toRfc4122();
        $kept = $this->row('vendors', ['organisation_id' => $mine, 'name' => 'Ẹ̀wà Kitchen', 'category' => 'catering', 'contact_name' => 'Tayo Bello', 'email_address' => 'tayo@ewa.example', 'phone_number' => '08031234567', 'phone_country_code' => 'NG', 'website' => 'https://ewa.example', 'address' => '12 Allen Avenue, Ikeja', 'note' => 'Books a month ahead', 'archived_at' => null, 'created_at' => $at, 'updated_at' => $at]);
        $archived = $this->row('vendors', ['organisation_id' => $mine, 'name' => 'Bloom Florals', 'category' => 'flowers', 'archived_at' => '2026-10-15 08:00:00', 'created_at' => $at, 'updated_at' => $at]);
        $other = self::service(OrganisationFounder::class)->found($this->freshUser($this->owner), 'Ìrè Two', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->row('vendors', ['organisation_id' => $other->getId()->toRfc4122(), 'name' => 'Elsewhere Lights', 'category' => 'venue', 'created_at' => $at, 'updated_at' => $at]);

        $files = $this->archive();
        $json = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($files['archive.json']));
        $vendors = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($json['vendors']);

        self::assertSame(
            [
                [$kept, 'Ẹ̀wà Kitchen', 'catering', 'Tayo Bello', 'tayo@ewa.example', 'NG', '08031234567', 'https://ewa.example', '12 Allen Avenue, Ikeja', 'Books a month ahead', null, '2026-10-16T09:00:00Z'],
                [$archived, 'Bloom Florals', 'flowers', null, null, null, null, null, null, null, '2026-10-15T08:00:00Z', '2026-10-16T09:00:00Z'],
            ],
            Vec\map($vendors, static fn (array $row): array => Vec\values($row)),
        );
        $lines = Str\split(Str\trim(Str\strip_prefix($files['vendors.csv'], "\u{FEFF}")), "\r\n");
        self::assertCount(3, $lines);
        self::assertStringContainsString('"Bloom Florals",flowers', $lines[2]);
        self::assertStringContainsString('2026-10-15T08:00:00Z', $lines[2]);
        self::assertStringNotContainsString('Elsewhere Lights', $files['archive.json']);
        self::assertStringNotContainsString('Elsewhere Lights', $files['vendors.csv']);
    }

    #[Test]
    public function theArchiveHoldsEveryEnquiryAndItsNotesWithTheBudgetsCurrencyAndTheDateAsADay(): void
    {
        $this->moveTo(Plan::Enterprise);
        $admin = $this->member('julien@ire.events', 'Julien Moreau', SeededRole::Admin);
        $assignee = self::em()->getRepository(Membership::class)->findOneBy(['user' => $this->freshUser($admin)]) ?? self::fail('no membership');
        $mine = $this->organisation->getId()->toRfc4122();
        $owner = $this->owner->getId()->toRfc4122();
        $open = $this->row('enquiries', ['organisation_id' => $mine, 'client_name' => 'Bísí Adéwálé', 'phone' => '+2348031234567', 'phone_country_code' => 'NG', 'email' => 'bisi@example.com', 'best_way' => 'whatsapp', 'event_type' => 'wedding', 'date' => '2026-12-20', 'guests' => '250', 'place' => 'Eko Hotel', 'budget_minor' => '1500000000', 'budget_currency' => 'NGN', 'found_via' => 'instagram', 'assigned_to_id' => $assignee->getId()->toRfc4122(), 'status' => 'open', 'created_by_id' => $owner, 'created_at' => '2026-10-16 09:00:00', 'changed_at' => '2026-10-17 10:30:00']);
        $lost = $this->row('enquiries', ['organisation_id' => $mine, 'client_name' => 'Tunde Bello', 'phone' => '+2348039876543', 'status' => 'lost', 'lost_reason' => 'budget', 'lost_line' => 'Went with a cheaper planner', 'created_by_id' => $owner, 'created_at' => '2026-10-18 09:00:00', 'changed_at' => '2026-10-19 09:00:00', 'closed_at' => '2026-10-19 09:00:00', 'erased_at' => '2026-10-20 04:31:41']);
        $consultation = $this->row('consultations', ['organisation_id' => $mine, 'enquiry_id' => $open, 'starts_at' => '2026-10-20 14:00:00', 'time_zone' => 'Africa/Lagos', 'minutes' => '30', 'how' => 'phone_call', 'booked_starts_at' => '2026-10-20 14:00:00', 'booked_time_zone' => 'Africa/Lagos', 'booked_minutes' => '30', 'booked_how' => 'phone_call', 'booked_by_id' => $owner, 'created_at' => '2026-10-16 09:00:00', 'changed_at' => '2026-10-17 09:00:00', 'cancelled_at' => '2026-10-17 09:00:00', 'sequence' => '0']);
        $note = $this->row('enquiry_notes', ['enquiry_id' => $open, 'author_id' => $owner, 'text' => 'Wants a live band, "no DJ"', 'written_at' => '2026-10-16 09:00:00', 'edited_at' => '2026-10-16 11:15:00']);
        $other = self::service(OrganisationFounder::class)->found($this->freshUser($this->owner), 'Ìrè Two', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->row('enquiries', ['organisation_id' => $other->getId()->toRfc4122(), 'client_name' => 'Elsewhere Client', 'phone' => '+2348030000000', 'status' => 'open', 'created_at' => '2026-10-16 09:00:00', 'changed_at' => '2026-10-16 09:00:00']);

        $files = $this->archive();
        $json = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($files['archive.json']));
        $enquiries = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($json['enquiries']);
        $notes = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($json['enquiry_notes']);
        $consultations = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($json['consultations']);

        self::assertSame(
            [
                [$open, 'Bísí Adéwálé', '+2348031234567', 'bisi@example.com', 'whatsapp', 'wedding', '2026-12-20', 250, 'Eko Hotel', 1500000000, 'NGN', 'instagram', $assignee->getId()->toRfc4122(), 'Julien Moreau', 'open', null, null, 'Folake Adeyemi', '2026-10-16T09:00:00Z', '2026-10-17T10:30:00Z', null, null],
                [$lost, 'Tunde Bello', '+2348039876543', null, null, null, null, null, null, null, null, null, null, null, 'lost', 'budget', 'Went with a cheaper planner', 'Folake Adeyemi', '2026-10-18T09:00:00Z', '2026-10-19T09:00:00Z', '2026-10-19T09:00:00Z', '2026-10-20T04:31:41Z'],
            ],
            Vec\map($enquiries, static fn (array $row): array => Vec\values($row)),
        );
        self::assertSame([[$note, $open, 'Folake Adeyemi', 'Wants a live band, "no DJ"', '2026-10-16T09:00:00Z', '2026-10-16T11:15:00Z']], Vec\map($notes, static fn (array $row): array => Vec\values($row)));
        self::assertSame([[$consultation, '2026-10-20T14:00:00Z', '2026-10-16T09:00:00Z', '2026-10-17T09:00:00Z', '2026-10-17T09:00:00Z']], Vec\map($consultations, static fn (array $row): array => [$row['id'], $row['starts_at'], $row['created_at'], $row['changed_at'], $row['cancelled_at']]));

        foreach (self::ENQUIRY_TABLES as $table => $columns) {
            $lines = Str\split(Str\trim(Str\strip_prefix($files[$table . '.csv'], "\u{FEFF}")), "\r\n");
            self::assertSame(Str\join($columns, ','), $lines[0], $table);
        }

        self::assertStringContainsString(',2026-12-20,250,"Eko Hotel",1500000000,NGN,', $files['enquiries.csv']);
        self::assertStringNotContainsString('Elsewhere Client', $files['archive.json']);
        self::assertStringNotContainsString('Elsewhere Client', $files['enquiries.csv']);
    }

    #[Test]
    public function anOrganisationMovedToFreeStillTakesItsEnquiriesOut(): void
    {
        $this->moveTo(Plan::Enterprise);
        $enquiry = $this->row('enquiries', ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'client_name' => 'Bísí Adéwálé', 'phone' => '+2348031234567', 'status' => 'won', 'created_at' => '2026-10-16 09:00:00', 'changed_at' => '2026-10-16 09:00:00']);
        $this->moveTo(Plan::Free);

        $files = $this->archive();
        $json = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($files['archive.json']));

        self::assertSame([$enquiry], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($json['enquiries']), static fn (array $row): mixed => $row['id']));
        self::assertSame([], $json['enquiry_notes']);
        self::assertArrayHasKey('enquiry_notes.csv', $files);
    }

    #[Test]
    public function anOrganisationMovedToFreeStillTakesItsClientPricesAndMarkupsOut(): void
    {
        $this->moveTo(Plan::Enterprise);
        $eventId = $this->newEvent();
        $stamps = ['created_at' => '2026-10-16 09:00:00', 'updated_at' => '2026-10-16 09:00:00'];
        $this->row('budget_lines', ['event_id' => $eventId, 'label' => 'Flowers', 'category' => 'flowers', 'basis' => 'fixed', 'price_minor' => 80000, 'client_price_minor' => 432177, ...$stamps]);
        $this->row('budget_lines', ['event_id' => $eventId, 'label' => 'Venue', 'category' => 'venue', 'basis' => 'fixed', 'price_minor' => 250000, 'markup_tenths' => 125, ...$stamps]);
        $this->row('budget_markups', ['event_id' => $eventId, 'category' => null, 'markup_tenths' => 180, ...$stamps]);
        $template = $this->row('budget_templates', ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'name' => 'Wedding, 150', 'type' => 'wedding', 'currency' => 'NGN', ...$stamps]);
        $this->row('budget_template_lines', ['template_id' => $template, 'label' => 'Flowers', 'category' => 'flowers', 'basis' => 'fixed', 'price_minor' => 80000, 'client_price_minor' => 432177]);
        $this->row('budget_template_lines', ['template_id' => $template, 'label' => 'Venue', 'category' => 'venue', 'basis' => 'fixed', 'price_minor' => 250000, 'markup_tenths' => 125]);
        $this->row('budget_template_markups', ['template_id' => $template, 'category' => 'flowers', 'markup_tenths' => 180]);
        $enterprise = $this->clientPricesAndMarkups();

        $this->moveTo(Plan::Free);
        self::mockTime(new DateTimeImmutable('2026-10-18T14:00:00+00:00'));

        self::assertSame($enterprise, $this->clientPricesAndMarkups());
        self::assertSame([432177, 180], [$enterprise['cost_lines'][0][2], $enterprise['cost_markups'][0][1]], 'Flowers keeps its own price and the event its 18% markup');
    }

    #[Test]
    public function aFreeOrganisationThatNeverHeldAnEnquiryGetsNeitherFileNorKey(): void
    {
        $files = $this->archive();
        $json = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($files['archive.json']));

        foreach (Vec\keys(self::ENQUIRY_TABLES) as $table) {
            self::assertArrayNotHasKey($table, $json);
            self::assertArrayNotHasKey($table . '.csv', $files);
        }
    }

    #[Test]
    public function anEnterpriseOrganisationWithNoEnquiryGetsBothFilesEmpty(): void
    {
        self::mockTime(new DateTimeImmutable());
        $this->organisation = self::service(OrganisationFounder::class)->found($this->freshUser($this->owner), 'Ìrè Today', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->moveTo(Plan::Enterprise);

        $files = $this->archive();
        $json = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($files['archive.json']));

        self::assertSame([[], []], [$json['enquiries'], $json['enquiry_notes']]);
        self::assertSame(['enquiries.csv', 'enquiry_notes.csv'], Vec\values(Vec\filter(Vec\keys($files), static fn (string $name): bool => Str\starts_with($name, 'enquir'))));
    }

    /** sc-611's rule: a person's own account gives only their name and the address they belong by. */
    #[Test]
    public function noTableHoldsAnythingOfAPersonsOwnAccountBeyondTheirNameAndAddress(): void
    {
        $files = $this->archive();
        $json = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($files['archive.json']));

        foreach (self::TABLES as $table => $columns) {
            $rows = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($json[$table]);
            foreach ($rows as $row) {
                self::assertSame($columns, Vec\keys($row), $table);
            }
        }

        self::assertStringNotContainsString('password', Str\lowercase($files['archive.json']));
        self::assertStringNotContainsString('two_factor', $files['members.csv']);
    }

    #[Test]
    public function everyTimeInTheArchiveIsUtcInIso8601(): void
    {
        $this->newEvent();
        $files = $this->archive();

        $times = Regex\every_match($files['archive.json'], '/"(\w+_at|exportedAt)": "([^"]*)"/');
        self::assertNotEmpty($times);
        foreach ($times ?? [] as $time) {
            self::assertMatchesRegularExpression('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/', $time[2], $time[1]);
        }

        self::assertStringContainsString('"exportedAt": "2026-10-17T13:20:00Z"', $files['archive.json']);
    }

    #[Test]
    public function askingPreparesItAfterTheResponseAndEmailsTheOwnerALinkThatOpensSettings(): void
    {
        $asked = $this->as($this->owner, 'POST', $this->path(''));

        self::assertSame(202, $this->statusCode(), Json\encode($asked));
        $export = $this->latest();
        self::assertSame(OrganisationExportStatus::Ready, $export->getStatus());

        $body = $this->as($this->owner, 'GET', $this->path(''));
        $shown = Type\dict(Type\string(), Type\mixed())->coerce($body['export']);
        self::assertSame(['ready', true, 'Folake Adeyemi', 'Sunday 18 Oct at 14:20 GMT+1'], [$shown['state'], $shown['mine'], $shown['askedBy'], $shown['expires']]);
        self::assertSame(['2026-10-18T13:20:00+00:00', 'Sunday 18 Oct at 14:21 GMT+1'], [$body['nextAllowedAt'], $body['nextAllowed']]);

        $mail = $this->mailTo('folake@ire.events');
        self::assertSame('Your export of Ìrè Events is ready', $mail->getSubject());
        self::assertStringContainsString('which you asked for on Saturday 17 Oct at 14:20 GMT+1, is ready.', (string) $mail->getTextBody());
        self::assertStringContainsString('It downloads once, until Sunday 18 Oct at 14:20 GMT+1, and only for you, signed in.', (string) $mail->getTextBody());
        self::assertStringContainsString('/app/settings/data-and-control/export?download=' . $export->getId()->toRfc4122(), (string) $mail->getTextBody());
    }

    #[Test]
    public function theDownloadIsNamedForTheOrganisationWithAnySlashOrQuoteTakenOut(): void
    {
        $this->organisation->setName('Ìrè / Events "Lagos"');
        self::em()->flush();
        $this->as($this->owner, 'POST', $this->path(''));

        $this->download($this->owner, $this->latest()->getId()->toRfc4122());

        self::assertSame(200, $this->statusCode());
        self::assertSame("attachment; filename=export.zip; filename*=utf-8''%C3%8Cr%C3%A8%20-%20Events%20Lagos%202026-10-17.zip", $this->client->getResponse()->headers->get('Content-Disposition'));
    }

    #[Test]
    public function theDownloadWorksOnceForTheOwnerWhoAsked(): void
    {
        $this->as($this->owner, 'POST', $this->path(''));
        $id = $this->latest()->getId()->toRfc4122();

        $this->download($this->owner, $id);
        self::assertSame(200, $this->statusCode());
        self::assertSame('application/zip', $this->client->getResponse()->headers->get('Content-Type'));

        $this->download($this->owner, $id);
        self::assertSame([410, ErrorCode::ExportUsed->type()], [$this->statusCode(), $this->last()['type'] ?? null]);

        $state = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->path(''))['export']);
        self::assertSame('used', $state['state']);
    }

    #[Test]
    public function anyoneElseIsToldTheDownloadIsNotThere(): void
    {
        $admin = $this->member('julien@ire.events', 'Julien Moreau', SeededRole::Admin);
        $otherOwner = $this->member('tola@ire.events', 'Tola Ade', SeededRole::Owner);
        $this->as($this->owner, 'POST', $this->path(''));
        $id = $this->latest()->getId()->toRfc4122();

        foreach ([$admin, $otherOwner] as $someone) {
            $this->download($someone, $id);
            self::assertSame(404, $this->statusCode());
        }

        $state = Type\dict(Type\string(), Type\mixed())->coerce($this->as($admin, 'GET', $this->path(''))['export']);
        self::assertSame(['ready', false, 'Folake Adeyemi'], [$state['state'], $state['mine'], $state['askedBy']]);

        $this->download($this->owner, $id);
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function theDownloadEnds24HoursAfterTheArchiveIsReady(): void
    {
        $this->as($this->owner, 'POST', $this->path(''));
        $id = $this->latest()->getId()->toRfc4122();

        self::mockTime(new DateTimeImmutable('2026-10-18T13:20:00+00:00'));
        $this->download($this->owner, $id);

        self::assertSame([410, ErrorCode::ExportExpired->type()], [$this->statusCode(), $this->last()['type'] ?? null]);
        self::assertSame('expired', Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->path(''))['export'])['state']);
    }

    #[Test]
    public function aSecondExportWithin24HoursIsRefusedWith429AndRetryAfter(): void
    {
        $this->as($this->owner, 'POST', $this->path(''));
        self::mockTime(new DateTimeImmutable('2026-10-18T13:19:00+00:00'));

        $this->as($this->owner, 'POST', $this->path(''));

        self::assertSame([429, ErrorCode::TooManyAttempts->type()], [$this->statusCode(), $this->last()['type'] ?? null]);
        self::assertSame('Sunday 18 Oct at 14:21 GMT+1', $this->last()['retryAt'] ?? null);
        self::assertGreaterThan(0, Str\to_int((string) $this->client->getResponse()->headers->get('Retry-After')));
        self::assertCount(1, self::em()->getRepository(OrganisationExport::class)->findAll());
        self::assertSame('Sunday 18 Oct at 14:21 GMT+1', $this->as($this->owner, 'GET', $this->path(''))['nextAllowed']);

        self::mockTime(new DateTimeImmutable('2026-10-18T13:20:00+00:00'));
        $this->as($this->owner, 'POST', $this->path(''));
        self::assertSame(202, $this->statusCode());
    }

    #[Test]
    public function anExportThatDidNotFinishDoesNotCountTowardTheLimitAndEmailsNothing(): void
    {
        $export = new OrganisationExport($this->fresh(), $this->freshUser($this->owner), new DateTimeImmutable(self::ASKED_AT));
        self::em()->persist($export);
        foreach (Vec\range(1, OrganisationExport::MOST_ATTEMPTS) as $attempt) {
            $export->attempting(new DateTimeImmutable(self::ASKED_AT));
            self::em()->flush();
            self::service(OrganisationExportRepository::class)->claimFailed($export, new DateTimeImmutable(self::ASKED_AT));
            self::assertSame($attempt < OrganisationExport::MOST_ATTEMPTS ? OrganisationExportStatus::Preparing : OrganisationExportStatus::Failed, $export->getStatus());
        }

        $body = $this->as($this->owner, 'GET', $this->path(''));
        self::assertSame(['failed', null], [Type\dict(Type\string(), Type\mixed())->coerce($body['export'])['state'], $body['nextAllowedAt']]);
        self::assertSame(0, self::service(OrganisationExports::class)->prepareDue());
        self::assertSame([], Vec\filter(self::getMailerMessages(), static fn (object $message): bool => $message instanceof Email && Str\contains((string) $message->getSubject(), 'export')));

        $this->as($this->owner, 'POST', $this->path(''));
        self::assertSame(202, $this->statusCode());
    }

    #[Test]
    public function anExportStillPreparingIsTriedAgainInTheBackground(): void
    {
        $export = new OrganisationExport($this->fresh(), $this->freshUser($this->owner), new DateTimeImmutable(self::ASKED_AT));
        $export->attempting(new DateTimeImmutable(self::ASKED_AT));
        self::em()->persist($export);
        self::em()->flush();

        self::assertSame(0, self::service(OrganisationExports::class)->prepareDue());
        self::mockTime(new DateTimeImmutable('2026-10-17T13:25:00+00:00'));
        self::assertSame(1, self::service(OrganisationExports::class)->prepareDue());

        self::assertSame([OrganisationExportStatus::Ready, 2], [$export->getStatus(), $export->getAttempts()]);
        self::assertSame('Your export of Ìrè Events is ready', $this->mailTo('folake@ire.events')->getSubject());
    }

    #[Test]
    public function aTryUnderWayIsNotStartedAgainSoTheOwnerIsEmailedOnce(): void
    {
        $export = new OrganisationExport($this->fresh(), $this->freshUser($this->owner), new DateTimeImmutable(self::ASKED_AT));
        self::em()->persist($export);
        self::em()->flush();
        $first = self::em()->getConnection();
        $first->executeStatement("UPDATE organisation_exports SET attempts = 1, attempted_at = '2026-10-17 13:20:00' WHERE id = ?", [$export->getId()->toRfc4122()]);

        self::mockTime(new DateTimeImmutable('2026-10-17T13:24:00+00:00'));
        self::service(OrganisationExports::class)->prepare($export);

        self::assertSame([OrganisationExportStatus::Preparing, 1], [$this->latest()->getStatus(), $this->latest()->getAttempts()]);
        self::assertSame([], Vec\filter(self::getMailerMessages(), static fn (object $message): bool => $message instanceof Email && Str\contains((string) $message->getSubject(), 'export')));
    }

    #[Test]
    public function aTryStillWritingOrUploadingPastFiveMinutesIsNotStartedAgain(): void
    {
        $export = new OrganisationExport($this->fresh(), $this->freshUser($this->owner), new DateTimeImmutable(self::ASKED_AT));
        $export->attempting(new DateTimeImmutable(self::ASKED_AT));
        self::em()->persist($export);
        self::em()->flush();
        $repository = self::service(OrganisationExportRepository::class);
        $seen = [];
        $path = Filesystem\create_temporary_file(prefix: 'organisation-export-test-');

        try {
            self::service(OrganisationArchive::class)->write($this->fresh(), $path, static function () use ($repository, $export, &$seen): void {
                if ([] === $seen) {
                    self::mockTime(new DateTimeImmutable('2026-10-17T13:26:00+00:00'));
                    $repository->working($export, 1, new DateTimeImmutable('2026-10-17T13:26:00+00:00'));
                }

                $seen[] = self::service(OrganisationExports::class)->prepareDue();
            });
        } finally {
            Filesystem\delete_file($path);
        }

        self::assertGreaterThan(Iter\count(self::TABLES), Iter\count($seen), 'told after each table, and as the archive is packed');
        self::assertSame([0], Vec\values(Dict\unique($seen)));
        self::assertSame(1, $this->latest()->getAttempts());
    }

    #[Test]
    public function aRetryPassesOverAnExportWhoseTryIsStillWritingATableRatherThanWaitForIt(): void
    {
        $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
        [$user, $organisation, $export] = [Uuid::v7()->toRfc4122(), Uuid::v7()->toRfc4122(), Uuid::v7()->toRfc4122()];
        $at = '2026-10-17 13:20:00';
        $elsewhere->insert('users', ['id' => $user, 'name' => 'Person', 'origin' => 'self_registered', 'created_at' => $at, 'updated_at' => $at]);
        $elsewhere->insert('organisations', ['id' => $organisation, 'name' => 'Slow Events', 'country_code' => 'NG', 'currency' => 'NGN', 'timezone' => 'Africa/Lagos', 'contact_address' => 'slow@ire.events', 'locale' => 'en', 'created_at' => $at, 'updated_at' => $at]);
        $elsewhere->insert('organisation_exports', ['id' => $export, 'organisation_id' => $organisation, 'asked_by_id' => $user, 'asked_at' => $at, 'status' => 'preparing', 'attempts' => 1, 'attempted_at' => $at, 'created_at' => $at, 'updated_at' => $at]);

        try {
            $elsewhere->beginTransaction();
            $elsewhere->executeStatement("UPDATE organisation_exports SET attempted_at = '2026-10-17 13:29:00' WHERE id = ?", [$export]);
            self::em()->getConnection()->executeStatement("SET LOCAL lock_timeout = '2s'");
            $repository = self::service(OrganisationExportRepository::class);
            $stillDue = $repository->find($export) ?? self::fail('the export was not committed');

            self::assertFalse($repository->claimTry($stillDue, new DateTimeImmutable('2026-10-17T13:30:00+00:00'), new DateTimeImmutable('2026-10-17T13:25:00+00:00')));
        } finally {
            $elsewhere->rollBack();
            $elsewhere->delete('organisations', ['id' => $organisation]);
            $elsewhere->delete('users', ['id' => $user]);
            $elsewhere->close();
        }
    }

    #[Test]
    public function anUploadUnderWayIsSeenWorking(): void
    {
        $env = static fn (string $name): string => Type\string()->coerce($_SERVER[$name]);
        $slow = new S3ClientWithAnotherTryFirst(Configuration::create([
            'endpoint' => $env('STORAGE_ENDPOINT'),
            'region' => $env('STORAGE_REGION'),
            'accessKeyId' => $env('STORAGE_KEY'),
            'accessKeySecret' => $env('STORAGE_SECRET'),
            'pathStyleEndpoint' => 'true',
        ]), static function (): void {
            self::mockTime(new DateTimeImmutable('2026-10-17T13:26:00+00:00'));
        });
        self::getContainer()->set(ObjectStore::class, new ObjectStore($slow, $env('STORAGE_BUCKET_PRIVATE'), $env('STORAGE_BUCKET_PUBLIC'), $env('STORAGE_PUBLIC_ENDPOINT')));

        $this->as($this->owner, 'POST', $this->path(''));

        self::assertSame(OrganisationExportStatus::Ready, $this->latest()->getStatus());
        self::assertEquals(new DateTimeImmutable('2026-10-17T13:26:00+00:00'), $this->latest()->getAttemptedAt());
    }

    #[Test]
    public function eachTryKeepsItsOwnArchiveAndOnceOneIsReadyNoLaterTryCanFinishIt(): void
    {
        $export = new OrganisationExport($this->fresh(), $this->freshUser($this->owner), new DateTimeImmutable(self::ASKED_AT));
        $export->attempting(new DateTimeImmutable(self::ASKED_AT));
        self::em()->persist($export);
        self::em()->flush();
        self::mockTime(new DateTimeImmutable('2026-10-17T13:25:00+00:00'));
        self::service(OrganisationExports::class)->prepareDue();
        $ready = [$this->latest()->getFileKey(), $this->latest()->getReadyAt()];
        self::assertStringEndsWith(Str\format('%s-2.zip', $export->getId()->toRfc4122()), (string) $ready[0]);

        self::em()->getConnection()->executeStatement('UPDATE organisation_exports SET attempts = 3 WHERE id = ?', [$export->getId()->toRfc4122()]);
        $export = $this->latest();

        $repository = self::service(OrganisationExportRepository::class);
        self::assertFalse($repository->claimReady($export, 3, 'organisation-exports/slow.zip', new DateTimeImmutable('2026-10-17T13:31:00+00:00')));
        self::assertFalse($repository->claimFailed($export, new DateTimeImmutable('2026-10-17T13:31:00+00:00')));

        self::assertSame(OrganisationExportStatus::Ready, $this->latest()->getStatus());
        self::assertEquals($ready, [$this->latest()->getFileKey(), $this->latest()->getReadyAt()]);
    }

    #[Test]
    public function aTryThatLosesToAnotherDiscardsItsOwnArchiveAndLeavesTheWinners(): void
    {
        $export = new OrganisationExport($this->fresh(), $this->freshUser($this->owner), new DateTimeImmutable(self::ASKED_AT));
        $export->attempting(new DateTimeImmutable(self::ASKED_AT));
        self::em()->persist($export);
        self::em()->flush();
        $store = null;
        $key = static fn (int $attempt): string => Str\format('organisation-exports/%s/%s-%d.zip', $export->getOrganisation()->getId()->toRfc4122(), $export->getId()->toRfc4122(), $attempt);
        $winner = static function () use (&$store, $export, $key): void {
            $store?->keep($key(3), 'the third try', 'application/zip');
            self::em()->getConnection()->executeStatement('UPDATE organisation_exports SET attempts = 3 WHERE id = ?', [$export->getId()->toRfc4122()]);
            self::service(OrganisationExportRepository::class)->claimReady($export, 3, $key(3), new DateTimeImmutable('2026-10-17T13:25:00+00:00'));
        };
        $env = static fn (string $name): string => Type\string()->coerce($_SERVER[$name]);
        $slow = new S3ClientWithAnotherTryFirst(Configuration::create([
            'endpoint' => $env('STORAGE_ENDPOINT'),
            'region' => $env('STORAGE_REGION'),
            'accessKeyId' => $env('STORAGE_KEY'),
            'accessKeySecret' => $env('STORAGE_SECRET'),
            'pathStyleEndpoint' => 'true',
        ]), $winner);
        $store = new ObjectStore($slow, $env('STORAGE_BUCKET_PRIVATE'), $env('STORAGE_BUCKET_PUBLIC'), $env('STORAGE_PUBLIC_ENDPOINT'));
        self::getContainer()->set(ObjectStore::class, $store);
        self::mockTime(new DateTimeImmutable('2026-10-17T13:25:00+00:00'));

        self::assertSame(1, self::service(OrganisationExports::class)->prepareDue());

        self::assertSame([OrganisationExportStatus::Ready, $key(3)], [$this->latest()->getStatus(), $this->latest()->getFileKey()]);
        self::assertSame([true, false], [$store->exists($env('STORAGE_BUCKET_PRIVATE'), $key(3)), $store->exists($env('STORAGE_BUCKET_PRIVATE'), $key(2))]);
    }

    #[Test]
    public function anExportWhoseEmailFailsIsStillReadyAndTheNextOneIsPrepared(): void
    {
        $failing = new UserMailer(static fn () => throw new RuntimeException('The scheduler is down.'), self::service(TranslatorInterface::class), self::service(AccountLanguage::class), self::service(ClockInterface::class));
        self::getContainer()->set(OrganisationExportMailer::class, new OrganisationExportMailer($failing, 'https://soirely.test'));
        $exports = [];
        foreach ([$this->fresh(), self::service(OrganisationFounder::class)->found($this->freshUser($this->owner), 'Ìrè Two', 'NG', 'Africa/Lagos')] as $organisation) {
            $export = new OrganisationExport($organisation, $this->freshUser($this->owner), new DateTimeImmutable(self::ASKED_AT));
            $export->attempting(new DateTimeImmutable(self::ASKED_AT));
            self::em()->persist($export);
            $exports[] = $export;
        }
        self::em()->flush();
        self::mockTime(new DateTimeImmutable('2026-10-17T13:25:00+00:00'));

        self::assertSame(2, self::service(OrganisationExports::class)->prepareDue());

        self::assertTrue(self::em()->isOpen());
        self::assertSame([OrganisationExportStatus::Ready, OrganisationExportStatus::Ready], Vec\map($exports, static fn (OrganisationExport $export): OrganisationExportStatus => $export->getStatus()));
    }

    /** @return iterable<string, array{SeededRole}> */
    public static function notOwners(): iterable
    {
        yield 'an Admin' => [SeededRole::Admin];
        yield 'a Member' => [SeededRole::Member];
    }

    #[Test]
    #[DataProvider('notOwners')]
    public function onlyAnOwnerExports(SeededRole $role): void
    {
        $someone = $this->member('julien@ire.events', 'Julien Moreau', $role);

        $this->as($someone, 'POST', $this->path(''));

        self::assertSame([403, ErrorCode::OwnerRequired->type()], [$this->statusCode(), $this->last()['type'] ?? null]);
        self::assertSame('Only an owner can export the organisation’s data.', $this->last()['detail'] ?? null);
        self::assertCount(0, self::em()->getRepository(OrganisationExport::class)->findAll());
    }

    #[Test]
    public function aMemberCannotReadIt(): void
    {
        $member = $this->member('ana@ire.events', 'Ana Souza', SeededRole::Member);

        $this->as($member, 'GET', $this->path(''));

        self::assertSame(403, $this->statusCode());
    }

    /** One instant, written in each Owner's own zone. */
    #[Test]
    #[DataProvider('readers')]
    public function theExpiryIsTheSameInstantInEachOwnersZone(?string $zone, string $written): void
    {
        $owner = $this->freshUser($this->owner);
        $owner->setTimezone($zone);
        self::em()->flush();

        $this->as($this->owner, 'POST', $this->path(''));
        $shown = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->path(''))['export']);

        self::assertSame(['2026-10-18T13:20:00+00:00', $written], [$shown['expiresAt'], $shown['expires']]);
    }

    /** @return iterable<string, array{?string, string}> */
    public static function readers(): iterable
    {
        yield 'Lagos' => ['Africa/Lagos', 'Sunday 18 Oct at 14:20 GMT+1'];
        yield 'London' => ['Europe/London', 'Sunday 18 Oct at 14:20 BST'];
        yield 'no zone' => [null, 'Sunday 18 Oct at 13:20 UTC'];
    }

    #[Test]
    public function eachExportAskedForAndEachDownloadIsAudited(): void
    {
        $this->as($this->owner, 'POST', $this->path(''));
        $this->download($this->owner, $this->latest()->getId()->toRfc4122());

        $actions = Vec\map(
            self::em()->getRepository(AuditEntry::class)->findBy(['subjectType' => 'Organisation', 'subjectId' => $this->organisation->getId()], ['occurredAt' => 'ASC', 'id' => 'ASC']),
            static fn (AuditEntry $entry): string => $entry->getAction(),
        );

        self::assertSame([OrganisationExports::ASKED, OrganisationExports::DOWNLOADED], Vec\values(Vec\filter($actions, static fn (string $action): bool => Str\starts_with($action, 'organisation.export'))));
    }

    #[Test]
    public function anArchivesMemoryToPrepareAndToDownloadDoesNotGrowWithItsMembers(): void
    {
        $this->bulkMembers(2_000);
        [$smallPrepared, $smallDownloaded] = $this->archivePeaks(2_001);
        $this->bulkMembers(58_000);
        [$largePrepared, $largeDownloaded] = $this->archivePeaks(60_001);

        self::assertLessThan(4 * 1024 * 1024, $largePrepared['peak'] - $smallPrepared['peak'], 'some 25 MB more rows, and no more than 4 MB more memory at the peak to prepare');
        self::assertGreaterThan(8 * 1024 * 1024, $largeDownloaded['bytes'] - $smallDownloaded['bytes'], 'the larger archive is larger than the memory the test allows');
        self::assertLessThan(4 * 1024 * 1024, $largeDownloaded['peak'] - $smallDownloaded['peak'], 'no more than 4 MB more memory at the peak to download');
    }

    /** Members, each with a long name that does not compress, so the archive grows with them. */
    private function bulkMembers(int $count): void
    {
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->fresh(), 'seededAs' => SeededRole::Member]) ?? self::fail('no role');
        self::em()->getConnection()->executeStatement(<<<'SQL'
            WITH made AS (
                INSERT INTO users (id, name, origin, created_at, updated_at)
                SELECT gen_random_uuid(), md5(n || 'a') || md5(n || 'b') || md5(n || 'c') || md5(n || 'd') || md5(n || 'e') || md5(n || 'f'), :origin, NOW(), NOW()
                  FROM generate_series(1, :count) AS n
             RETURNING id
            ), addressed AS (
                INSERT INTO email_addresses (id, user_id, address, is_primary, created_at, updated_at)
                SELECT gen_random_uuid(), id, id || '@bulk.example', TRUE, NOW(), NOW() FROM made
            )
            INSERT INTO memberships (id, organisation_id, user_id, role_id, status, joined_at, created_at, updated_at)
            SELECT gen_random_uuid(), :organisation, id, :role, :status, NOW(), NOW(), NOW() FROM made
            SQL, [
            'origin' => AccountOrigin::SelfRegistered->value,
            'count' => $count,
            'organisation' => $this->organisation->getId()->toRfc4122(),
            'role' => $role->getId()->toRfc4122(),
            'status' => MembershipStatus::Active->value,
        ]);
        self::em()->getConnection()->executeStatement('ANALYZE users, email_addresses, memberships');
    }

    /** @return array{array{peak: int}, array{peak: int, bytes: int}} the memory one archive took to prepare, then to download whole */
    private function archivePeaks(int $members): array
    {
        $export = new OrganisationExport($this->fresh(), $this->freshUser($this->owner), new DateTimeImmutable());
        self::em()->persist($export);
        self::em()->flush();
        $exports = self::service(OrganisationExports::class);

        \gc_collect_cycles();
        $before = \memory_get_usage();
        \memory_reset_peak_usage();
        $exports->prepare($export);
        $prepared = ['peak' => \memory_get_peak_usage() - $before];
        self::assertSame(OrganisationExportStatus::Ready, $this->latest()->getStatus(), 'the archive of ' . $members . ' members is ready');

        \gc_collect_cycles();
        $before = \memory_get_usage();
        \memory_reset_peak_usage();
        $bytes = 0;
        $path = Filesystem\create_temporary_file(prefix: 'organisation-export-test-');

        try {
            $file = \fopen($path, 'wb') ?: self::fail('no file');

            $archive = Type\resource()->coerce($exports->download($this->fresh(), $export->getId()->toRfc4122(), $this->freshUser($this->owner))->file);

            while (!\feof($archive)) {
                $chunk = (string) \fread($archive, 16 * 1024);
                $bytes += Str\Byte\length($chunk);
                \fwrite($file, $chunk);
            }

            \fclose($file);
            $downloaded = ['peak' => \memory_get_peak_usage() - $before, 'bytes' => $bytes];
            $zip = new ZipArchive();
            self::assertTrue($zip->open($path));
            $csv = Type\string()->coerce($zip->getFromName('members.csv'));
            $zip->close();
            self::assertSame($members + 1, Iter\count(Str\Byte\split(Str\Byte\trim($csv), "\r\n")), 'a heading and a row for each member');
        } finally {
            Filesystem\delete_file($path);
        }

        return [$prepared, $downloaded];
    }

    /** @return array<string, string> each file in the archive by name, in the archive's order */
    private function archive(): array
    {
        $this->as($this->owner, 'POST', $this->path(''));
        self::assertSame(202, $this->statusCode(), Json\encode($this->last()));
        $this->download($this->owner, $this->latest()->getId()->toRfc4122());
        self::assertSame(200, $this->statusCode());

        return $this->unpacked($this->client->getInternalResponse()->getContent());
    }

    /** @return array<string, list<list<mixed>>> */
    private function clientPricesAndMarkups(): array
    {
        $json = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($this->archive()['archive.json']));
        $columns = [
            'cost_lines' => ['label', 'markup_tenths', 'client_price_minor', 'client_price_currency'],
            'cost_markups' => ['category', 'markup_tenths'],
            'budget_template_lines' => ['label', 'markup_tenths', 'client_price_minor', 'client_price_currency'],
            'budget_template_markups' => ['category', 'markup_tenths'],
        ];

        return Dict\map_with_key($columns, static fn (string $name, array $take): array => Vec\map(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($json[$name]),
            static fn (array $row): array => Vec\map($take, static fn (string $column): mixed => $row[$column]),
        ));
    }

    /** @param array<string, string|int|bool|null> $values */
    private function row(string $table, array $values): string
    {
        $id = Uuid::v7()->toRfc4122();
        self::em()->getConnection()->insert($table, ['id' => $id, ...$values], Dict\map($values, static fn (mixed $value): ParameterType => \is_bool($value) ? ParameterType::BOOLEAN : ParameterType::STRING));

        return $id;
    }

    private function latest(): OrganisationExport
    {
        self::em()->clear();

        return self::em()->getRepository(OrganisationExport::class)->findOneBy([], ['askedAt' => 'DESC', 'id' => 'DESC']) ?? self::fail('no export');
    }

    private function mailTo(string $address): Email
    {
        $mails = Vec\filter(
            self::getMailerMessages(),
            static fn (object $message): bool => $message instanceof Email && $address === $message->getTo()[0]->getAddress() && Str\contains((string) $message->getSubject(), 'export'),
        );

        return Type\instance_of(Email::class)->coerce(Iter\last($mails) ?? self::fail('no email to ' . $address));
    }

    private function newEvent(): string
    {
        $body = $this->as($this->owner, 'POST', $this->path('', '/events'), [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2026-11-14T16:00',
            'endsAt' => '2026-11-15T02:00',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function download(User $user, string $id): void
    {
        $this->as($user, 'POST', $this->path('/' . $id . '/download'));
    }

    private function moveTo(Plan $plan): void
    {
        self::service(PlanChanger::class)->change($this->fresh(), $plan, 'Ada at Soirely', 'A test needs it.');
        self::em()->flush();
    }

    private function fresh(): Organisation
    {
        return self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
    }

    private function freshUser(User $user): User
    {
        return self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
    }

    private function account(string $address, string $name, ?string $zone = null): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        $user->setTimezone($zone);
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(
        string $address,
        string $name,
        SeededRole $seeded,
        ?string $zone = 'Africa/Lagos',
        MembershipStatus $status = MembershipStatus::Active,
    ): User {
        $user = $this->account($address, $name, $zone);
        $organisation = $this->fresh();
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => $seeded]) ?? self::fail('no role');
        $membership = new Membership($organisation, $user, $role, $status->isEntry() ? $status : MembershipStatus::Active, new DateTimeImmutable());
        self::em()->persist($membership);
        self::em()->flush();

        return $user;
    }

    private function path(string $rest, string $area = '/export'): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . $area . $rest;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null): array
    {
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($this->freshUser($user)),
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();
        $type = (string) $this->client->getResponse()->headers->get('Content-Type');

        return '' === $raw || !Str\contains($type, 'json') ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
