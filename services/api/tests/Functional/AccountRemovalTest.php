<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\DeletionReplay;
use App\Domain\Billing\Account\ContactHandover;
use App\Domain\Enquiry\Consultation\ConsultationNotice;
use App\Domain\Messaging\EmailAddressHash;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Organisation\Members\OwnershipTransferMailer;
use App\Domain\Organisation\SignInRules\SignInRulesNotice;
use App\Domain\Staff\Absence\ShiftAbsenceNotice;
use App\Domain\User\AccountDeletion\AccountRemover;
use App\Domain\User\AccountDeletion\AppleRevoker;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Entity\BillingAccount;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\AccountMail;
use App\Enum\InvitationStatus;
use App\Enum\SeededRole;
use App\Http\AfterResponse;
use App\Locale\FormerMember;
use App\Storage\ObjectStore;
use App\Tests\ApiTestCase;
use App\Tests\Double\ScriptedPaymentProvider;
use App\Tests\Fixtures\OpenIdConnect\TestAppleGrants;
use App\Tests\Traits\DeletesAccounts;
use App\Tests\Traits\ReadsSentPhoneCodes;
use App\Tests\Traits\SeedsRows;
use Doctrine\Persistence\ManagerRegistry;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Log\NullLogger;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\NilUuid;
use Symfony\Component\Uid\Uuid;

final class AccountRemovalTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use DeletesAccounts;
    use ReadsSentPhoneCodes;
    use SeedsRows;

    private const string NAME = 'Folake Adeyemi';

    private const string SECOND = 'folake@home.example';

    /** Typed into the account and never proved: somebody else's. */
    private const string UNPROVED = 'accounts@other.example';

    private const string ME = '{me}';

    /** Work an organisation keeps, by what names the account: its link, and the name copied beside it. */
    private const array NAMED = [
        'budget_share_links' => ['created_by_id' => 'created_by_name'],
        'conversation_dones' => ['done_by_id' => 'done_by_name'],
        'conversation_senders' => ['matched_by_id' => 'matched_by_name'],
        'event_changes' => ['actor_id' => 'actor_name'],
        'guest_message_tolds' => ['marked_by_id' => 'marked_by_name'],
        'guest_messages' => ['created_by_id' => 'created_by_name', 'changed_by_id' => 'changed_by_name', 'cancelled_by_id' => 'cancelled_by_name'],
        'guests' => ['replies_reopened_by_id' => 'replies_reopened_by', 'reply_recorded_by_id' => 'reply_recorded_by', 'page_writing_stopped_by_id' => 'page_writing_stopped_by'],
        'kitchen_copies' => ['recorded_by_id' => 'recorded_by_name'],
        'meal_answers' => ['chosen_by_id' => 'chosen_by_name'],
        'seat_proposals' => ['proposed_by_id' => 'proposed_by_name'],
    ];

    /** Every JSON column that can hold an account's id, as it holds it. */
    private const array HOLDING = [
        'audit_exports' => ['filters' => '{"person":"{me}"}'],
        'credits_warnings' => ['sends' => '[{"user":"{me}"}]'],
        'owner_claims' => ['told' => '[{"id":"{me}","as":"owner"}]'],
        'scheduled_notifications' => ['audience' => '{"kind":"member","only":["{me}","00000000-0000-4000-8000-000000000001"]}', 'payload' => '{"by":{"id":"{me}"}}'],
        'service_items' => ['run_outs' => '[{"by":"{me}","availableBy":"{me}"}]', 'standing' => '{"with":null,"by":"{me}"}'],
        'service_plates' => ['steps' => '[{"by":"{me}"}]', 'marks' => '{"soup":"{me}"}', 'sent_back' => '[{"by":"{me}","steps":[{"by":"{me}"}]}]', 'changes' => '[{"by":"{me}"}]'],
        'service_queues' => ['places' => '[{"user":"{me}"}]'],
        'service_steps' => ['before' => '{"plates":{"p":{"steps":[{"by":"{me}"}]}}}', 'made' => '{"items":["{me}"]}'],
        'service_taps' => ['answer' => '{"by":{"id":"{me}"}}', 'refused' => '{"message":"service.changed","members":{"by":"{me}"},"parameters":[]}'],
        'service_trays' => ['steps' => '[{"by":"{me}","from":"{me}","to":"{me}"}]'],
    ];

    /** Every other JSON column, and why no account's id is left in it. */
    private const array NOT_HOLDING = [
        'erased or handed over by its own class' => ['account_deletions.roster', 'assistant_interactions.resources', 'assistant_interactions.tools_offered', 'assistant_tool_calls.arguments', 'contracts.billing_contacts'],
        'kept on its own clock' => ['audit_entries.changes', 'unsent_deletions.subject_ids', 'notification_items.lines'],
        'ids of audit log entries' => ['audit_export_pages.entry_ids'],
        'ids of guests, events or messages' => [
            'guest_data_exports.record_ids', 'guest_data_retentions.run_door_event_ids', 'guest_data_retentions.run_event_ids', 'guest_data_retentions.run_service_event_ids', 'guest_data_retentions.run_staffing_event_ids', 'guest_erasures.event_ids', 'guest_erasures.guest_ids',
            'guest_imports.created', 'guest_messages.chosen_guest_ids', 'seat_proposals.left_over', 'seat_proposals.stamps', 'seating_arrangement_saves.versions', 'seating_list_saves.moves', 'service_items.waiting_guests',
            'service_replacements.plates', 'service_steps.subjects', 'support_cancellations.record',
        ],
        'what an event, a shift or a message says' => [
            'event_changes.fields', 'event_untold_dismissals.details', 'events.hosts', 'guest_messages.change_audience_counts', 'guest_messages.change_details', 'guest_messages.channels',
            'guest_messages.checked_rates', 'guest_messages.conditions', 'guest_messages.dropped_channels', 'guest_messages.event_days', 'guest_messages.went_check', 'guest_messages.went_to', 'guest_told.details',
            'saved_audiences.conditions', 'scheduled_notifications.trigger', 'shift_texts.told_after', 'shift_texts.told_before', 'staff_members.told',
        ],
        'food and rooms' => [
            'dish_variants.allergens', 'dish_variants.diets', 'dishes.allergens', 'dishes.diets', 'kitchen_copies.sheet', 'meal_answers.allergens_at_pick', 'meal_answers.changed_allergens',
            'meal_answers.options', 'meal_answers.overridden', 'menu_choice_options.allergens', 'menu_courses.default_options', 'menu_courses.own_items', 'menu_dish_variants.allergens',
            'menu_dish_variants.diets', 'menu_dishes.allergens', 'menu_dishes.diets', 'menu_dishes.items', 'seating_layouts.room', 'seating_rows.unusable_seats', 'seating_tables.unusable_seats',
            'seating_tables.wheelchair_spaces', 'service_plates.items', 'service_plates.marked_at', 'service_plates.to_follow',
        ],
        'prices and set-up' => ['catalogue_versions.terms', 'credit_pack_adjustments.line_refs', 'invoices.cancellation_window', 'organisation_sso_providers.saml_certificates', 'subscriptions.purchased_price', 'subscriptions.unconfirmed_purchase', 'whatsapp_rate_cards.markets'],
    ];

    private const array NEEDS = [
        'events' => ['type' => 'wedding', 'status' => 'draft', 'time_zone' => 'Europe/London'],
        'credits_warnings' => ['message' => 'reminders'],
        'door_codes' => ['role' => 'can_view'],
        'guest_messages' => ['audience' => 'all'],
        'guests' => ['walk_in' => 'true'],
    ];

    private Organisation $organisation;

    private string $me;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime('2027-01-17 12:00:00');
        $this->user = $this->account(self::ADDRESS, self::NAME);
        $this->me = $this->user->getId()->toRfc4122();
        $this->organisation = $this->organisation();
        $colleague = $this->account('bisi@ire.events', 'Bisi Adeyemi');
        $this->join($this->organisation, $colleague, SeededRole::Owner);
        $this->parents = ['users' => $colleague->getId()->toRfc4122(), 'organisations' => $this->organisation->getId()->toRfc4122()];
        $this->parents['subscriptions'] = Type\string()->coerce($this->db()->fetchOne('SELECT id FROM subscriptions WHERE organisation_id = :id', ['id' => $this->parents['organisations']]));
        $this->row('email_addresses', ['user_id' => $this->me, 'address' => self::SECOND, 'is_primary' => 'false', 'verified_at' => '2027-01-01 12:00:00']);
        $this->row('email_addresses', ['user_id' => $this->me, 'address' => self::UNPROVED, 'is_primary' => 'false']);
        $this->row('phone_numbers', ['user_id' => $this->me, 'number' => self::NUMBER, 'is_primary' => 'true', 'verified_at' => '2027-01-01 12:00:00']);
        self::em()->clear();
    }

    #[Test]
    public function everyKindOfSharedWorkStaysWithoutThem(): void
    {
        $kept = $this->sharedWork();

        $this->remove();

        foreach ($kept as $table => $id) {
            self::assertSame(1, $this->numberOf(Str\format('SELECT COUNT(*) FROM %s WHERE id = :id', $table), ['id' => $id]), $table . ' stays');
        }

        self::assertSame(['audit_entries', 'terms_acceptances', 'unsent_deletions'], $this->tablesHolding($this->me));
        self::assertSame(['audit_entries', 'door_code_redemptions', 'staff_members', 'terms_acceptances'], $this->tablesHolding(self::NAME));
        self::assertSame(['terms_acceptances'], $this->tablesHolding(self::ADDRESS));
        self::assertSame([], $this->tablesHolding(self::SECOND));
        self::assertSame([], $this->tablesHolding(self::NUMBER));
        self::assertSame(new NilUuid()->toRfc4122(), $this->db()->fetchOne("SELECT sent_back->0->'steps'->0->>'by' FROM service_plates WHERE id = :id", ['id' => $kept['service_plates']]));
    }

    #[Test]
    public function whatWasSentToAColleagueKeepsItsOutcomeAndItsClockAndNamesThemNoMore(): void
    {
        $colleague = $this->parents['users'];
        $namesake = Uuid::v7()->toRfc4122();
        $sent = function (string $id): string {
            $this->db()->executeStatement("UPDATE scheduled_notifications SET status = 'fanned_out', outcome = 'sent', finished_at = '2027-01-16 09:00:00' WHERE id = :id", ['id' => $id]);

            return $id;
        };
        $notice = fn (string $type, array $payload): string => $sent($this->row('scheduled_notifications', ['type' => $type, 'audience' => Json\encode(['kind' => 'member', 'only' => [$this->parents['users']]]), 'payload' => Json\encode($payload)]));
        $delivered = fn (string $id, string $channel): string => $this->row('notification_deliveries', ['scheduled_notification_id' => $id, 'recipient_kind' => 'member', 'recipient_id' => $colleague, 'channel' => $channel, 'status' => 'sent', 'finished_at' => '2027-01-16 09:00:00', 'provider_message_id' => 'pm-' . $channel . $id]);
        $consultation = $notice(ConsultationNotice::NAME, ['kind' => 'moved', 'by' => self::NAME, 'byId' => $this->me]);
        $absence = $notice(ShiftAbsenceNotice::NAME, ['name' => 'Folake on the roster', 'accountId' => $this->me]);
        $rules = $notice(SignInRulesNotice::NAME, ['by' => ['id' => $this->me, 'name' => self::NAME]]);
        $theirs = $notice(ConsultationNotice::NAME, ['kind' => 'moved', 'by' => self::NAME, 'byId' => $namesake]);
        self::em()->wrapInTransaction(fn () => self::service(UserMailer::class)->send(AccountMail::JoinRequest, 'bisi@ire.events', 'fr', 'joinRequest.waiting.subject', [self::NAME . ' (' . self::ADDRESS . ')', self::NAME . 'n Hall'], ['{organisation}' => self::NAME], naming: [self::em()->find(User::class, $this->me)]));
        $mail = $sent(Type\string()->coerce($this->db()->fetchOne('SELECT id FROM scheduled_notifications WHERE type = :type', ['type' => AccountMail::JoinRequest->typeName()])));
        $bisi = self::em()->find(User::class, $colleague) ?? self::fail('no colleague');
        $me = self::em()->find(User::class, $this->me) ?? self::fail('no account');
        self::em()->wrapInTransaction(fn () => self::service(OwnershipTransferMailer::class)->sendTransferred($this->organisation, $me, $bisi));
        $deliveries = [$delivered($consultation, 'email'), $delivered($absence, 'push'), $delivered($rules, 'email'), $delivered($mail, 'email')];
        $outcomes = fn (): array => [
            $this->db()->fetchAllAssociative("SELECT to_jsonb(s) - 'payload' AS row FROM scheduled_notifications s WHERE outcome = 'sent' ORDER BY id"),
            $this->db()->fetchAllAssociative("SELECT to_jsonb(d) AS row FROM notification_deliveries d WHERE status = 'sent' AND provider_message_id LIKE 'pm-%' ORDER BY id"),
        ];
        $payload = fn (string $id): array => Json\typed(Type\string()->coerce($this->db()->fetchOne('SELECT payload FROM scheduled_notifications WHERE id = :id', ['id' => $id])), Type\dict(Type\string(), Type\mixed()));
        $before = $outcomes();
        self::assertCount(4, $before[1]);

        $this->remove();

        self::assertSame($before, $outcomes(), 'the outcome and what the 28 days are counted from');
        self::assertTrue($this->isThere('notification_deliveries', $deliveries[0]));
        self::assertSame('', $payload($consultation)['by']);
        self::assertSame(['id' => new NilUuid()->toRfc4122(), 'name' => ''], $payload($rules)['by']);
        self::assertSame('', $payload($absence)['name']);
        self::assertSame([self::NAME, $namesake], [$payload($theirs)['by'], $payload($theirs)['byId']], 'a namesake is somebody else');
        $former = self::service(FormerMember::class)->name('fr');
        self::assertSame($former . ' (' . $former . ")\n\n" . self::NAME . 'n Hall', $payload($mail)['body'], 'whole words only');
        self::assertStringContainsString($former, Type\string()->coerce($payload($mail)['subject']));
        self::assertSame(1, $this->numberOf('SELECT COUNT(*) FROM scheduled_notifications WHERE type = :type AND payload::text LIKE :former', ['type' => AccountMail::Ownership->typeName(), 'former' => '%Former member%Bisi Adeyemi%']));
        self::assertSame(1, $this->numberOf('SELECT COUNT(*) FROM scheduled_notifications WHERE payload::text LIKE :name', ['name' => '%"' . self::NAME . '"%']), 'the namesake');
        self::assertNotContains('scheduled_notifications', $this->tablesHolding($this->me));
        self::assertNotContains('scheduled_notifications', $this->tablesHolding(self::ADDRESS));
    }

    #[Test]
    public function everyJsonColumnIsDecidedAbout(): void
    {
        $columns = Type\vec(Type\string())->coerce($this->db()->fetchFirstColumn("SELECT table_name || '.' || column_name FROM information_schema.columns WHERE table_schema = current_schema() AND data_type IN ('json', 'jsonb')"));
        $decided = Vec\flat_map(self::NOT_HOLDING, static fn (array $columns): array => $columns);

        foreach (self::HOLDING as $table => $held) {
            $decided = [...$decided, ...Vec\map(Vec\keys($held), static fn (string $column): string => $table . '.' . $column)];
        }

        self::assertSame(Vec\sort($columns), Vec\sort($decided), 'an id in a JSON column outlives its account unless AccountRemover::INSIDE has the column');
    }

    #[Test]
    public function invitationsThatCameToNothingGoAndAnOpenOneStays(): void
    {
        $other = $this->row('organisations');
        $invitation = fn (string $email, InvitationStatus $status, string $expires): string => $this->row('invitations', ['organisation_id' => $other, 'email' => $email, 'status' => $status->value, 'expires_at' => $expires]);
        $gone = [
            'just expired' => $invitation(self::SECOND, InvitationStatus::Pending, '2027-01-17 11:00:00'),
            'declined' => $invitation(self::SECOND, InvitationStatus::Declined, '2027-01-20 12:00:00'),
            'withdrawn' => $invitation(self::ADDRESS, InvitationStatus::Revoked, '2027-01-20 12:00:00'),
        ];
        $stays = [
            'open' => $invitation(self::ADDRESS, InvitationStatus::Pending, '2027-01-20 12:00:00'),
            'to an address never proved' => $invitation(self::UNPROVED, InvitationStatus::Declined, '2027-01-20 12:00:00'),
        ];
        $mail = fn (string $invitation): string => $this->row('scheduled_notifications', ['type' => AccountMail::Invitation->typeName(), 'source_id' => $invitation . ':1', 'audience' => '{"kind":"guest"}']);
        $goneMail = Vec\map($gone, $mail);
        $staysMail = Vec\map($stays, $mail);

        $this->remove();

        foreach ($gone as $case => $id) {
            self::assertFalse($this->isThere('invitations', $id), $case);
        }

        foreach ($stays as $case => $id) {
            self::assertTrue($this->isThere('invitations', $id), $case);
        }

        self::assertSame([], Vec\filter($goneMail, fn (string $id): bool => $this->isThere('scheduled_notifications', $id)));
        self::assertSame($staysMail, Vec\filter($staysMail, fn (string $id): bool => $this->isThere('scheduled_notifications', $id)));
    }

    #[Test]
    public function whatWaitsToBeSentToThemIsCancelledAtOnceAndAStrangersIsNot(): void
    {
        $waiting = fn (string $kind, string $recipient, string $address): string => $this->row('notification_deliveries', [
            'scheduled_notification_id' => $this->row('scheduled_notifications', ['status' => 'fanned_out', 'audience' => '{"kind":"member"}']),
            'recipient_kind' => $kind, 'recipient_id' => $recipient, 'address' => $address, 'status' => 'pending',
        ]);
        $mine = [$waiting('member', $this->me, 'folake@ire.events'), $waiting('person', UserMailer::person(self::SECOND)->toRfc4122(), self::SECOND)];
        $strangers = $waiting('person', UserMailer::person(self::UNPROVED)->toRfc4122(), self::UNPROVED);

        $this->accept();

        self::assertSame(202, $this->statusCode());
        self::assertSame(['cancelled', 'cancelled'], Vec\map($mine, $this->statusOf(...)));
        self::assertSame('pending', $this->statusOf($strangers));
        self::assertSame(1, self::service(AccountRemover::class)->removeDue());
        self::assertTrue($this->isThere('notification_deliveries', $strangers));
        self::assertFalse($this->isThere('notification_deliveries', $mine[0]));
    }

    #[Test]
    public function theFilesTheyAskedForGoAndTheRecordOfAGuestExportStays(): void
    {
        $store = self::service(ObjectStore::class);
        $exports = [];

        foreach (['organisation_exports' => 'archive_key', 'audit_exports' => 'file_key', 'guest_data_exports' => 'archive_key'] as $table => $column) {
            $key = 'tests/account-removal/' . $table . '-' . $this->me;
            $store->keep($key, 'their file', 'text/plain');
            $exports[$table] = ['id' => $this->row($table, ['asked_by_id' => $this->me, $column => $key]), 'key' => $key];
        }

        $this->remove();

        foreach ($exports as $table => ['key' => $key]) {
            self::assertSame([], $store->keptUnder($key), $table);
        }

        self::assertFalse($this->isThere('organisation_exports', $exports['organisation_exports']['id']));
        self::assertFalse($this->isThere('audit_exports', $exports['audit_exports']['id']));
        self::assertSame(
            ['asked_by_id' => null, 'archive_key' => null],
            $this->db()->fetchAssociative('SELECT asked_by_id, archive_key FROM guest_data_exports WHERE id = :id', ['id' => $exports['guest_data_exports']['id']]),
        );
    }

    #[Test]
    public function aBlockedAddressIsToldNothingAndTheAccountStillGoes(): void
    {
        $this->row('email_suppressions', ['address_hash' => self::service(EmailAddressHash::class)->of(self::ADDRESS), 'reason' => 'hard_bounce']);

        $receipt = $this->accept();

        self::assertFalse($receipt['canTell'] ?? null);
        self::assertSame(1, self::service(AccountRemover::class)->removeDue());
        self::assertSame([], $this->told());
        self::assertFalse($this->isThere('users', $this->me));
    }

    /** @return iterable<string, array{bool, int}> */
    public static function numbers(): iterable
    {
        yield 'told by text' => [false, 1];
        yield 'nothing after STOP' => [true, 0];
    }

    #[Test]
    #[DataProvider('numbers')]
    public function aPhoneOnlyAccountIsToldByTextUnlessItsNumberStoppedThem(bool $stopped, int $texts): void
    {
        $this->db()->executeStatement('DELETE FROM phone_numbers');
        $this->user = $this->phoneOnly();
        $id = $this->user->getId()->toRfc4122();
        $sent = $this->as('POST', '/api/account/deletion/phone-code');
        $proof = $this->as('POST', '/api/account/deletion/proof', ['phone' => ['handle' => $sent['handle'], 'code' => $this->codeTo(self::NUMBER)]]);

        if ($stopped) {
            self::service(GuestSuppressions::class)->stopTextsEverywhere(self::NUMBER);
        }

        $receipt = $this->as('POST', '/api/account/deletion', ['proof' => $proof['proof']]);
        self::assertSame([202, !$stopped], [$this->statusCode(), $receipt['canTell'] ?? null]);
        self::assertSame(1, self::service(AccountRemover::class)->removeDue());

        $told = Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $text): bool => self::NUMBER === $text['to'] && Str\contains($text['body'], 'permanently deleted'));
        self::assertCount($texts, $told);
        self::assertFalse($this->isThere('users', $id));
    }

    #[Test]
    public function theProviderIsGivenTheOwnerWhoStaysAsTheBillingContact(): void
    {
        $account = $this->billing(self::SECOND, $this->organisation->getId()->toRfc4122());

        $this->accept();
        $provider = new ScriptedPaymentProvider();

        self::assertSame(1, $this->handover($provider)->send());
        self::assertSame(['updateContact bisi@ire.events'], $provider->asked);
        self::assertSame(['contact_email' => 'bisi@ire.events', 'contact_owed' => false], $this->contactOf($account));
    }

    #[Test]
    public function aContactChangedBehindAnAccountAlreadyLoadedIsTheOneSent(): void
    {
        $account = $this->billing(self::ADDRESS, $this->organisation->getId()->toRfc4122());
        self::em()->find(BillingAccount::class, $account);
        $this->db()->executeStatement("UPDATE billing_accounts SET contact_email = 'bisi@ire.events', contact_owed = true WHERE id = :id", ['id' => $account]);
        $provider = new ScriptedPaymentProvider();

        self::assertSame(1, $this->handover($provider)->send());
        self::assertSame(['updateContact bisi@ire.events'], $provider->asked);
    }

    #[Test]
    public function withNoOwnerLeftTheBillingContactIsCleared(): void
    {
        $deleted = $this->row('organisations', ['deleted_at' => '2027-01-16 12:00:00', 'contact_address' => self::ADDRESS]);
        $account = $this->billing(self::ADDRESS, $deleted);

        $this->accept();

        self::assertSame(['contact_email' => '', 'contact_owed' => true], $this->contactOf($account));
        self::assertSame('', $this->db()->fetchOne('SELECT contact_address FROM organisations WHERE id = :id', ['id' => $deleted]));
    }

    #[Test]
    public function anAddressNeverProvedChangesNobodysContact(): void
    {
        $other = $this->row('organisations', ['contact_address' => self::UNPROVED]);
        $account = $this->billing(self::UNPROVED, $other);

        $this->accept();

        self::assertSame(202, $this->statusCode());
        self::assertSame(['contact_email' => self::UNPROVED, 'contact_owed' => false], $this->contactOf($account));
        self::assertSame(self::UNPROVED, $this->db()->fetchOne('SELECT contact_address FROM organisations WHERE id = :id', ['id' => $other]));
    }

    #[Test]
    public function aContactTheDatabaseRefusesHoldsUpNoOther(): void
    {
        $accounts = Vec\sort([$this->billing('a@one.example', $this->row('organisations')), $this->billing('b@two.example', $this->row('organisations'))]);
        $this->db()->executeStatement('UPDATE billing_accounts SET contact_owed = true WHERE id IN (:first, :second)', ['first' => $accounts[0], 'second' => $accounts[1]]);
        $this->db()->executeStatement(Str\format("ALTER TABLE billing_accounts ADD CONSTRAINT stuck CHECK (contact_owed OR id <> '%s')", $accounts[0]));

        self::assertSame(1, $this->handover(new ScriptedPaymentProvider())->send());
        self::assertSame([true, false], Vec\map($accounts, fn (string $id): mixed => $this->contactOf($id)['contact_owed']));
    }

    #[Test]
    public function anAccountThatCannotBeRemovedHoldsUpNobodyBehindIt(): void
    {
        $this->accept();
        self::mockTime('+1 hour');
        $this->user = $this->account('tobi@ire.events', 'Tobi Ade');
        $second = $this->user->getId()->toRfc4122();
        $this->accept();
        self::assertSame(202, $this->statusCode());
        $this->db()->executeStatement('CREATE TABLE holds_on (user_id UUID NOT NULL REFERENCES users (id))');
        $this->db()->executeStatement('INSERT INTO holds_on VALUES (:id)', ['id' => $this->me]);

        self::assertSame(1, self::service(AccountRemover::class)->removeDue());

        self::assertTrue($this->isThere('users', $this->me));
        self::assertFalse($this->isThere('users', $second));
        $this->db()->executeStatement('DROP TABLE holds_on');
        self::assertSame(1, self::service(AccountRemover::class)->removeDue(), 'the next run tries it again');
        self::assertFalse($this->isThere('users', $this->me));
    }

    #[Test]
    public function anAuthorisationThatCannotBeReadHoldsUpNoOther(): void
    {
        self::service(TestAppleGrants::class)->answers = false;
        $this->acceptWithApple('a-folake');
        self::mockTime('+1 hour');
        $this->user = $this->account('tobi@ire.events', 'Tobi Ade');
        $this->acceptWithApple('a-tobi');
        self::service(TestAppleGrants::class)->answers = true;
        $this->db()->executeStatement("UPDATE account_deletions SET apple_token = 'not sealed' WHERE user_id = :first", ['first' => $this->me]);
        self::em()->clear();
        self::mockTime('+2 hours');

        self::assertSame(1, self::service(AppleRevoker::class)->retry());
        self::assertSame([['refresh-a-tobi', 'soirely-web.test']], self::service(TestAppleGrants::class)->revoked);
    }

    /** @return iterable<string, array{bool}> */
    public static function backups(): iterable
    {
        yield 'taken before they asked' => [false];
        yield 'taken between asking and removal' => [true];
    }

    #[Test]
    #[DataProvider('backups')]
    public function aBackupRestoredAfterRemovalLosesThemAgainAndTellsNobody(bool $asked): void
    {
        $kept = $this->sharedWork();
        $before = $this->backUp(['users', 'email_addresses', 'phone_numbers']);
        $this->accept();
        self::mockTime('+1 day');
        $after = $this->backUp(['users', 'email_addresses', 'phone_numbers', 'account_deletions']);
        self::assertSame(1, self::service(AccountRemover::class)->removeDue());
        self::service(AfterResponse::class)->run();
        $told = $this->told();

        $this->restore($asked ? $after : $before);
        $this->db()->executeStatement('UPDATE event_changes SET actor_id = :me, actor_name = :name WHERE id = :id', ['me' => $this->me, 'name' => self::NAME, 'id' => $kept['event_changes']]);
        self::em()->clear();
        self::service(DeletionReplay::class)->run();

        self::assertFalse($this->isThere('users', $this->me));
        self::assertSame(['actor_id' => null, 'actor_name' => ''], $this->db()->fetchAssociative('SELECT actor_id, actor_name FROM event_changes WHERE id = :id', ['id' => $kept['event_changes']]));
        self::assertSame([], $this->tablesHolding(self::SECOND));
        self::assertSame($told, $this->told());
    }

    /** @return iterable<string, array{bool}> */
    public static function organisations(): iterable
    {
        yield 'still live' => [false];
        yield 'deleted before the backup' => [true];
    }

    #[Test]
    #[DataProvider('organisations')]
    public function aBackupHoldingTheirMembershipIsReplayedToTheEnd(bool $deleted): void
    {
        if ($deleted) {
            $this->db()->executeStatement('UPDATE organisations SET deleted_at = :at WHERE id = :id', ['at' => '2027-01-16 12:00:00', 'id' => $this->organisation->getId()->toRfc4122()]);
        }

        $backup = $this->backUp(['users', 'email_addresses', 'phone_numbers', 'memberships']);
        self::assertContains('memberships', Vec\map($backup, static fn (array $row): string => $row[0]));
        $this->remove();
        self::service(AfterResponse::class)->run();
        $this->orderForeignKeysAsARestoreDoes();
        $this->restore($backup);

        self::service(DeletionReplay::class)->run();

        self::assertFalse($this->isThere('users', $this->me));
        self::assertSame(0, $this->numberOf('SELECT COUNT(*) FROM memberships WHERE user_id = :me', ['me' => $this->me]));
        self::assertSame([], $this->tablesHolding(self::SECOND));
    }

    private function remove(): void
    {
        $receipt = $this->accept();
        self::assertSame(202, $this->statusCode(), Json\encode($receipt));
        self::assertSame(1, self::service(AccountRemover::class)->removeDue());
    }

    /** @return array<string, string> a row of each kind that stays, by table */
    private function sharedWork(): array
    {
        $rows = [];

        foreach (self::NAMED as $table => $names) {
            $rows[$table] = [];

            foreach ($names as $by => $name) {
                $rows[$table] += [$by => $this->me, $name => self::NAME];
            }
        }

        foreach (self::HOLDING as $table => $held) {
            $rows[$table] = Dict\map($held, fn (string $json): string => Str\replace($json, self::ME, $this->me));
        }

        $rows += [
            'billing_account_moves' => ['kind' => 'join', 'chosen_by' => $this->me],
            'door_code_redemptions' => ['user_id' => $this->me, 'name' => self::NAME],
            'guest_requests' => ['raised_by_id' => $this->me, 'closed_by_id' => $this->me],
            'organisation_sso_providers' => ['tested_by_id' => $this->me, 'tested_email' => 'f.adeyemi@ire.events', 'tested_name' => self::NAME],
            'staff_members' => ['account_id' => $this->me, 'full_name' => self::NAME],
            'terms_acceptances' => ['account_id' => $this->me, 'name' => self::NAME, 'email_address' => self::ADDRESS],
        ];
        $rows['owner_claims'] += ['claimant_id' => $this->me, 'stopped_by_id' => $this->me];

        foreach (self::NEEDS as $table => $values) {
            $this->parents[$table] ??= $this->row($table, [...$rows[$table] ?? [], ...$values]);
        }

        $rows['guest_message_tolds']['message_id'] = $this->parents['guest_messages'];

        return Dict\map_with_key($rows, fn (string $table, array $values): string => $this->parents[$table] ??= $this->row($table, $values));
    }

    private function billing(string $contact, string $organisation): string
    {
        $account = $this->row('billing_accounts', ['contact_email' => $contact, 'provider_customer_ref' => 'ctm_' . Str\slice($organisation, 24)]);
        $this->db()->executeStatement('UPDATE subscriptions SET billing_account_id = :account WHERE organisation_id = :organisation', ['account' => $account, 'organisation' => $organisation]);

        if (0 === $this->numberOf('SELECT COUNT(*) FROM subscriptions WHERE organisation_id = :organisation', ['organisation' => $organisation])) {
            $this->row('subscriptions', ['organisation_id' => $organisation, 'billing_account_id' => $account, 'plan' => 'free', 'status' => 'active', 'source' => 'self_serve']);
        }

        return $account;
    }

    /** @return array<string, mixed> */
    private function contactOf(string $account): array
    {
        return $this->db()->fetchAssociative('SELECT contact_email, contact_owed FROM billing_accounts WHERE id = :id', ['id' => $account]) ?: [];
    }

    private function handover(ScriptedPaymentProvider $provider): ContactHandover
    {
        return new ContactHandover($this->db(), self::em(), self::serviceById('doctrine', ManagerRegistry::class), $provider, self::service(AfterResponse::class), new NullLogger());
    }

    private function acceptWithApple(string $subject): void
    {
        $this->row('provider_identities', ['user_id' => $this->user->getId()->toRfc4122(), 'provider' => 'apple', 'subject' => $subject]);
        self::service(TestAppleGrants::class)->issue($subject, $this->signed('APPLE', $subject, $subject . '@icloud.com'));
        $this->as('POST', '/api/account/deletion/apple', ['code' => $subject, 'codeVerifier' => 'verifier', 'redirectUri' => 'https://soirely.test/oauth/apple']);
        self::assertSame(204, $this->statusCode());
        $this->accept();
        self::assertSame(202, $this->statusCode());
    }

    /**
     * @param list<string> $tables
     *
     * @return list<array{string, string}> each of their rows, by table, as JSON
     */
    private function backUp(array $tables): array
    {
        $rows = [];

        foreach ($tables as $table) {
            $held = $this->db()->fetchFirstColumn(Str\format('SELECT to_jsonb(t) FROM %s t WHERE %s = :me', $table, 'users' === $table ? 'id' : 'user_id'), ['me' => $this->me]);
            $rows = [...$rows, ...Vec\map(Type\vec(Type\string())->coerce($held), static fn (string $row): array => [$table, $row])];
        }

        return $rows;
    }

    /** pg_restore adds foreign keys by name, and Postgres acts on a deleted row's in the order they were added (sc-206806 #214804). */
    private function orderForeignKeysAsARestoreDoes(): void
    {
        $keys = Type\vec(Type\shape(['holder' => Type\string(), 'name' => Type\string(), 'definition' => Type\string()]))->coerce($this->db()->fetchAllAssociative(
            <<<'SQL'
                SELECT conrelid::regclass::text AS holder, quote_ident(conname) AS name, pg_get_constraintdef(oid) AS definition
                FROM   pg_constraint
                WHERE  contype = 'f' AND connamespace = current_schema()::regnamespace
                ORDER  BY conname COLLATE "C", 1
                SQL,
        ));

        foreach ($keys as $key) {
            $this->db()->executeStatement(Str\format('ALTER TABLE %1$s DROP CONSTRAINT %2$s, ADD CONSTRAINT %2$s %3$s', $key['holder'], $key['name'], $key['definition']));
        }
    }

    /** @param list<array{string, string}> $backup */
    private function restore(array $backup): void
    {
        foreach ($backup as [$table, $row]) {
            $this->db()->executeStatement(Str\format('INSERT INTO %1$s SELECT * FROM jsonb_populate_record(NULL::%1$s, :row)', $table), ['row' => $row]);
        }

        self::em()->clear();
    }

    private function statusOf(string $delivery): string
    {
        return Type\string()->coerce($this->db()->fetchOne('SELECT status FROM notification_deliveries WHERE id = :id', ['id' => $delivery]));
    }

    private function isThere(string $table, string $id): bool
    {
        return 1 === $this->numberOf(Str\format('SELECT COUNT(*) FROM %s WHERE id = :id', $table), ['id' => $id]);
    }
}
