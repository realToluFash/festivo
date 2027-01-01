<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Enum\AuditType;
use App\Enum\DeletedKind;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Dict;
use Psl\File;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;

final class AuditTypeTest extends TestCase
{
    /** Areas about a person's own account, which the log never shows. */
    private const array PERSONAL = ['account', 'name', 'email', 'phone', 'provider', 'sessions', 'two_factor_recovery'];

    /** Areas about Soirely itself rather than an organisation. */
    private const array NOT_AN_ORGANISATION = ['catalogue', 'support', 'whatsapp_rate_card'];

    /** Codes and areas the scan finds that name something other than an audited action. */
    private const array NOT_ACTIONS = ['account_deleted', 'sign_in_rules.notice', 'budget.payment_reminder', 'billing.usage_warning', 'billing.status', 'billing.support_override', 'catalogue.versions', 'replies.close', 'example.com', 'group.id', 'group.name', 'event_changes', 'event_day', 'guest_replies', 'app',
        'guests.host_message', 'messages.credits_warning', 'guests.host_message_countdown', 'guests.host_message_later', 'guests.answer_reminder', 'guests.reply_receipt', 'guests.before_you_come', 'menu.final_numbers', 'menu.kitchen_changes', 'menu.picks_close', 'run_of_show.card', 'run_of_show.cue_soon', 'run_of_show.cue_later', 'seating.share_tables',
        'staff.link_text', 'staff.shift_absence', 'staff.shift_concluded', 'staff.shift_changed', 'staff.shift_reminder', 'staff.clock_out_reminder', 'staff.removed_from_event',
        'enquiries.consultation_notice', 'enquiries.consultation_reminder', 'c.where', 'c.link', 'c.sequence', 'validation'];

    /** Recorded codes that are also error keys, which the scan would otherwise take for translation keys. */
    private const array ALSO_KEYS = ['guest.arrived', 'run_of_show.item_started', 'run_of_show.item_finished', 'service.ended', 'organisation.messages_stopped'];

    /** Every action whose entry shows what changed on something already there: a new action goes here or on AuditType::CREATES_OR_REMOVES (#74875). */
    private const array CHANGES_A_VALUE = [
        'event.updated', 'event.cover_changed', 'event.cover_removed', 'event.thank_you_saved', 'event.thank_you_removed',
        'event.made_live', 'event.paused', 'event.resumed', 'event.ended',
        'event_person.changed', 'door_code.stopped',
        'managed_account.refused',
        'request_link.turned_on', 'request_link.turned_off', 'request_link.replaced',
        'membership.approved', 'membership.turned_down', 'membership.request_expired', 'membership.suspended', 'membership.suspension_expired',
        'membership.restored', 'membership.role_changed', 'membership.removed', 'membership.left', 'membership.work_handed_over',
        'owner_claim.found', 'owner_claim.stopped', 'owner_claim.withdrawn', 'owner_claim.lapsed', 'owner_claim.passed', 'owner_claim.ended',
        'sign_in_rules.changed', 'sign_in_rules.two_factor_held',
        'enquiry.updated', 'enquiry.assigned', 'enquiry.closed_as_lost', 'enquiry.reopened', 'enquiry.consultation_booked', 'enquiry.consultation_changed', 'enquiry.consultation_cancelled', 'enquiry.won', 'enquiry.event_deleted', 'enquiry.event_restored', 'event.made_from_enquiry',
        'email_domain.proved', 'email_domain.failed', 'email_domain.record_missing', 'email_domain.lapsed',
        'email_domain.only_ours_on', 'email_domain.only_ours_notice_sent', 'email_domain.only_ours_applied', 'email_domain.only_ours_cancelled', 'email_domain.only_ours_off',
        'sso.changed', 'sso.tested', 'sso.test_failed', 'sso.switched_on', 'sso.switched_off', 'sso.required_on', 'sso.required_off', 'sso.sign_in_failed',
        'organisation.plan_changed', 'organisation.subscription_status_changed', 'organisation.plan_change_scheduled', 'organisation.plan_change_undone', 'organisation.plan_enquiry_sent', 'organisation.contract_set_up', 'organisation.card_cancelled', 'organisation.trial_started', 'organisation.trial_extended', 'organisation.plans_version_changed', 'organisation.upgrade_asked', 'organisation.yearly_billing_asked', 'organisation.payment_reminders_changed', 'organisation.ownership_transferred', 'organisation.export_asked', 'organisation.export_downloaded', 'organisation.messages_stopped', 'organisation.messages_resumed', 'organisation.credits_granted', 'organisation.credits_grant_asked', 'organisation.credits_grant_approved', 'organisation.credits_grant_declined', 'organisation.credits_grant_withdrawn', 'organisation.credits_credited_back', 'organisation.credits_credit_back_asked', 'organisation.credits_credit_back_approved', 'organisation.credits_credit_back_declined', 'organisation.credits_credit_back_withdrawn', 'organisation.refund_requested', 'organisation.refund_asked', 'organisation.refund_approved', 'organisation.refund_declined', 'organisation.refund_withdrawn',
        'organisation.cancellation_recorded', 'organisation.cancellation_message_added', 'organisation.cancellation_purchase_corrected', 'organisation.cancellation_sent_corrected', 'organisation.cancellation_handed_off', 'organisation.cancellation_acknowledged', 'organisation.cancellation_amount_kept', 'organisation.cancellation_proof_recorded', 'organisation.cancellation_refund_matched', 'organisation.cancellation_followed_up', 'organisation.cancellation_closed', 'organisation.cancellation_reopened', 'organisation.cancellation_notice_recorded',
        'guest_data.period_changed',
        'assistant.turned_on', 'assistant.turned_off',
        AuditType::VIEWED, AuditType::EXPORTED,
        'guest.updated',
        'guest.marked_invited',
        'guest.marked_not_invited',
        'guests.marked_invited',
        'guests.moved_to_group',
        'guests.removed_together',
        'guest.answered',
        'guest.reply_recorded',
        'guest.ask_again_chosen',
        'guest.needs_changed',
        'guest.kitchen_updated',
        'guest.link_replaced',
        'guest.link_flagged',
        'guest.replies_reopened',
        'guest_group.renamed',
        'guests.answer_reminders_switched',
        'guests.answer_reminder_texts_switched',
        'guests.answer_reminder_whatsapp_switched',
        'guests.before_you_come_switched',
        'guests.before_you_come_texts_switched',
        'payer.changed',
        'staff_rate.set',
        'service.next_course',
        'service.suggest_at',
        'service.queue_moved',
        'service.queue_built',
        'guests.exported',
        'guest.data_exported',
        'guest.data_downloaded',
        'guest.erased',
        'guests.imported',
        'guests.import_reversed',
        'guests.import_reverse_undone',
        'guest.arrived',
        'guest.arrival_undone',
        'menu.course_changed',
        'menu.course_moved',
        'menu.dish_changed',
        'menu.dish_folded',
        'menu.variant_changed',
        'menu.choice_changed',
        'dish.edited',
        'dish.archived',
        'dish.variant_edited',
        'dish.folded',
        'seating.plan_changed',
        'seating.feature_changed',
        'staff.cant_make_it',
        'staff.can_make_it',
        'seating.section_changed',
        'seating.table_changed',
        'seating.row_changed',
        'seating.seat_changed',
        'seating.arranged',
        'seating.guest_moved',
        'seating.tables_shared',
        'seating.tables_unshared',
        'seating.share_by_changed',
        'run_of_show.item_changed',
        'run_of_show.item_finished',
        'run_of_show.item_skipped',
        'run_of_show.course_notice_dismissed',
        'staff.edited',
        'staff.job_edited',
        'staff.shift_edited',
        'staff.assigned',
        'staff.unassigned',
        'staff.hours_corrected',
        'staff.clocked_in',
        'staff.clocked_out',
        'staff.briefing_marked_sent',
        'staff.rules_changed',
        'staff.link_marked_sent',
        'staff.link_replaced',
        'staff.reminder_switched',
        'staff.account_linked',
        'stations.place_renamed',
        'stations.person_placed',
        'stations.lead_set',
        'stations.floor_lead_set',
        'stations.item_dished_at',
        'stations.walk_ordered',
        'stations.covered',
        'stations.team_moved',
        'budget_line.changed',
        'budget_line.charged',
        'budget_line.payers_chosen',
        'budget_markup.set',
        'budget_markup.cleared',
        'budget_ceiling.set',
        'budget_ceiling.cleared',
        'quote.revised',
        'quote.corrected',
        'scheduled_payment.amended',
        'scheduled_payment.marked_paid',
        'scheduled_payment.unmarked',
        'scheduled_payment.cancelled',
        'organisation.override_added',
        'organisation.override_ended',
        'organisation.override_lapsed',
    ];

    #[Test]
    public function everyRecordedActionIsInExactlyOneTypeOrInAnAreaTheLogLeavesOut(): void
    {
        $recorded = $this->recordedCodes();
        $leftOut = [...self::PERSONAL, ...self::NOT_AN_ORGANISATION];

        self::assertContains('guests.marked_invited', $recorded);
        self::assertContains('run_of_show.item_skipped', $recorded);
        self::assertSame([], Vec\values(Vec\filter($recorded, static fn (string $code): bool => null === AuditType::of($code) && !Iter\contains($leftOut, self::area($code)))), 'an action in no type and in no area the log leaves out');
        self::assertSame([], Vec\values(Vec\filter($recorded, static fn (string $code): bool => null !== AuditType::of($code) && Iter\contains($leftOut, self::area($code)))), 'an action the log leaves out that a type lists');

        foreach (AuditType::actions() as $code) {
            self::assertCount(1, Vec\filter(AuditType::cases(), static fn (AuditType $type): bool => Iter\contains(AuditType::actions($type), $code)), $code);
        }
    }

    #[Test]
    public function everyListedActionIsOneSomethingRecords(): void
    {
        $recorded = $this->recordedCodes();

        self::assertSame([], Vec\values(Vec\filter(AuditType::actions(), static fn (string $code): bool => !Iter\contains($recorded, $code))), 'a type lists an action nothing records');
    }

    #[Test]
    public function everyActionEitherCreatesOrRemovesSomethingOrChangesAValueAndNeverBoth(): void
    {
        $classified = [...AuditType::CREATES_OR_REMOVES, ...self::CHANGES_A_VALUE];

        self::assertSame([], Vec\values(Vec\filter(AuditType::actions(), static fn (string $code): bool => !Iter\contains($classified, $code))), 'an action in neither AuditType::CREATES_OR_REMOVES nor CHANGES_A_VALUE');
        self::assertSame([], Vec\values(Vec\filter($classified, static fn (string $code): bool => !AuditType::isListed($code))), 'a classified action no type lists');
        self::assertCount(Iter\count($classified), Vec\unique($classified), 'an action classified twice');
    }

    #[Test]
    public function everyListedActionReadsInWordsInEveryLocale(): void
    {
        foreach (['en', 'es', 'fr', 'pt'] as $locale) {
            $keys = Vec\keys(Type\dict(Type\string(), Type\mixed())->coerce(Json\decode(File\read(\dirname(__DIR__, 2) . '/translations/messages+intl-icu.' . $locale . '.json'))));

            self::assertSame([], Vec\values(Vec\filter(AuditType::actions(), static fn (string $code): bool => !Iter\contains($keys, 'audit.what.' . $code))), 'an action with no audit.what.* key in ' . $locale . ', which the log shows as its key path');
        }
    }

    #[Test]
    public function messagesAndServiceEachHoldExactlyTheirOwnCodes(): void
    {
        self::assertSame(['guest_message.sent'], AuditType::actions(AuditType::Messages));
        self::assertSame(['service.started', 'service.fired', 'service.next_course', 'service.suggest_at', 'service.not_yet', 'service.not_now', 'service.ended', 'service.queue_moved', 'service.queue_built'], AuditType::actions(AuditType::Service));
        self::assertNotContains('guest_message.sent', AuditType::actions(AuditType::Guests));
        self::assertSame([], Vec\values(Vec\filter(AuditType::actions(AuditType::Schedule), static fn (string $code): bool => 'run_of_show' !== self::area($code))), 'Schedule holds an action outside run_of_show');
        self::assertTrue(AuditType::Messages->isAnEventSection());
        self::assertTrue(AuditType::Service->isAnEventSection());
    }

    #[Test]
    public function onlySignInAndSecuritySaysWhereAnEntryCameFrom(): void
    {
        self::assertSame([AuditType::Security], Vec\filter(AuditType::cases(), static fn (AuditType $type): bool => $type->showsWhereFrom()));
    }

    private static function area(string $code): string
    {
        return Str\before($code, '.') ?? $code;
    }

    /**
     * The codes passed to the Auditor: every quoted code in a file that uses it and every code a class constant names, less the translation keys those files also quote, and each kind of deletion's restored and purged.
     *
     * @return list<string>
     */
    private function recordedCodes(): array
    {
        $root = \dirname(__DIR__, 2);
        $keys = [];

        foreach (['messages.en.json', 'messages+intl-icu.en.json', 'errors.en.json'] as $catalogue) {
            $keys = [...$keys, ...Vec\keys(Type\dict(Type\string(), Type\mixed())->coerce(Json\decode(File\read($root . '/translations/' . $catalogue))))];
        }

        $codes = [AuditType::VIEWED, AuditType::EXPORTED];

        foreach (DeletedKind::cases() as $kind) {
            $codes[] = $kind->restored();
            $codes[] = $kind->purged();
        }

        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root . '/src')) as $file) {
            if (!$file instanceof SplFileInfo || 'php' !== $file->getExtension()) {
                continue;
            }

            $source = File\read(Type\non_empty_string()->coerce($file->getPathname()));

            if (Str\ends_with($file->getPathname(), 'Enum/AuditType.php')) {
                continue;
            }

            foreach (Regex\every_match($source, "/const string [A-Z_]+ = '([a-z_]+\\.[a-z_]+)';/") ?? [] as $match) {
                $codes[] = $match[1];
            }

            if (!Str\contains($source, 'Audit\\Auditor;')) {
                continue;
            }

            foreach (Regex\every_match($source, "/'([a-z_]+\\.[a-z_]+)'/") ?? [] as $match) {
                $codes[] = $match[1];
            }
        }

        return Vec\values(Vec\filter(Dict\diff(Dict\unique($codes), [...Vec\filter($keys, static fn (string $key): bool => !Iter\contains(self::ALSO_KEYS, $key)), ...self::NOT_ACTIONS]), static fn (string $code): bool => !Iter\contains(self::NOT_ACTIONS, self::area($code))));
    }
}
