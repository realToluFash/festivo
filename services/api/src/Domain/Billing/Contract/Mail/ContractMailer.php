<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Mail;

use App\Domain\Billing\Contract\ContractCalendar;
use App\Domain\Billing\Contract\ContractPrice;
use App\Domain\Messaging\Model\MailAttachment;
use App\Domain\User\Mail\UserMailer;
use App\Entity\Contract;
use App\Entity\ContractCardCancel;
use App\Entity\ContractInvoice;
use App\Entity\PaymentRefund;
use App\Enum\AccountMail;
use App\Locale\Money;
use App\Locale\SupportedLocales;
use DateTimeImmutable;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use Psl\Str;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** The emails to a contract's billing contacts, in the organisation's language (sc-613): its invoice due today, overdue every 7 days, read-only from day 31 unless a plan bought since has taken over, each with the provider's PDF attached, and the renewal 30 days before the term ends, which Soirely's staff also get. Each is sent once. */
final readonly class ContractMailer
{
    public function __construct(
        private UserMailer $userMailer,
        #[Autowire(env: 'SUPPORT_EMAIL')]
        private string $staffAddress,
    ) {
    }

    public function dueToday(ContractInvoice $invoice, string $pdf): void
    {
        $this->aboutInvoice($invoice, $pdf, 'due_today', 0, [
            $this->line('contract.dueToday.line', $invoice),
        ]);
    }

    /** @param bool $restricts whether the invoice makes the organisation read-only from day 31; the words claim it only then, or warn of it while the invoice's own term is still to start */
    public function overdue(ContractInvoice $invoice, string $pdf, int $days, bool $restricts): void
    {
        $contract = $invoice->getContract();
        $locale = self::localeOf($contract);
        $readOnly = $restricts && $days > ContractCalendar::READ_ONLY_AFTER_DAYS;
        $lastDay = self::lastDayBeforeReadOnly($invoice, $restricts);

        $this->aboutInvoice($invoice, $pdf, $readOnly ? 'read_only' : 'overdue', $days, $readOnly ? [
            $this->line('contract.readOnly.line', $invoice, ['count' => $days]),
            $this->userMailer->line('contract.readOnly.live', $locale),
        ] : Vec\filter_nulls([
            $this->line('contract.overdue.line', $invoice, ['count' => $days]),
            null === $lastDay ? null : $this->line('contract.overdue.readOnly', $invoice, ['readOnlyDate' => self::longDay($lastDay, $locale)]),
        ]));
    }

    public function renewal(Contract $contract): void
    {
        $locale = self::localeOf($contract);
        $organisation = $contract->getOrganisation()->getName();
        $paragraphs = [
            $this->userMailer->line('contract.renewal.line', $locale, ['organisation' => $organisation, 'endDate' => self::shortDate($contract->getEndsOn(), $locale)]),
            $this->userMailer->line('contract.renewal.notRenewed', $locale, ['organisation' => $organisation, 'date' => self::shortDate($contract->getEndsOn()->modify('+1 day'), $locale)]),
            Str\join(Vec\filter_nulls([
                $this->userMailer->line('contract.fact.term', $locale, ['start' => self::shortDate($contract->getStartsOn(), $locale), 'end' => self::shortDate($contract->getEndsOn(), $locale)]),
                $this->purchaseOrder($contract, $locale),
                $this->userMailer->line('contract.fact.price', $locale, ['price' => Money::inLocale(ContractPrice::charged($contract->getPrice(), $contract->getDiscountBasisPoints()), $contract->getCurrency(), $locale)]),
            ]), "\n"),
        ];

        foreach ([...$contract->getBillingContacts(), $this->staffAddress] as $address) {
            $this->userMailer->send(
                AccountMail::ContractRenewal,
                $address,
                $locale,
                'contract.renewal.subject',
                $paragraphs,
                ['organisation' => $organisation],
                source: Str\format('contract-renewal:%s:%s', $contract->getId()->toRfc4122(), Str\lowercase($address)),
            );
        }
    }

    /** To staff alone, in English, so they cancel by hand what Paddle has not cancelled in 24 hours (sc-170199). */
    public function cardUncancelled(ContractCardCancel $cancel): void
    {
        $contract = $cancel->getContract();
        $named = ['organisation' => $contract->getOrganisation()->getName()];

        $this->userMailer->send(AccountMail::ContractCard, $this->staffAddress, SupportedLocales::DEFAULT, 'contractCard.uncancelled.subject', [
            $this->userMailer->line('contractCard.uncancelled.body', SupportedLocales::DEFAULT, [
                ...$named,
                'date' => $contract->getStartsOn()->format('Y-m-d'),
                'subscription' => $cancel->getSubscriptionRef(),
                'reason' => $cancel->getRefusal() ?? 'none given',
            ]),
        ], $named, source: Str\format('contract-card-uncancelled:%s', $cancel->getId()->toRfc4122()));
    }

    /** To staff alone, in English, once per refund Paddle refused, so they refund it by hand (sc-147456, sc-170199). */
    public function cardRefundRefused(ContractCardCancel $cancel, PaymentRefund $refund, string $reason): void
    {
        $contract = $cancel->getContract();
        $named = ['organisation' => $contract->getOrganisation()->getName()];

        $this->userMailer->send(AccountMail::ContractCard, $this->staffAddress, SupportedLocales::DEFAULT, 'contractCard.refundRefused.subject', [
            $this->userMailer->line('contractCard.refundRefused.body', SupportedLocales::DEFAULT, [
                ...$named,
                'date' => $contract->getStartsOn()->format('Y-m-d'),
                'subscription' => $cancel->getSubscriptionRef(),
                'amount' => Money::written($refund->getAmount(), $refund->getCurrency()),
                'currency' => $refund->getCurrency(),
                'invoice' => $refund->getInvoice()->getNumber(),
                'reason' => $reason,
            ]),
        ], $named, source: Str\format('contract-card-refund-refused:%s', $refund->getId()->toRfc4122()));
    }

    /**
     * @param 'due_today'|'overdue'|'read_only' $kind
     * @param list<string>                      $lines
     */
    private function aboutInvoice(ContractInvoice $invoice, string $pdf, string $kind, int $days, array $lines): void
    {
        $attachment = new MailAttachment(Str\format('%s.pdf', $invoice->getProviderRef()), 'application/pdf', $pdf);
        $contract = $invoice->getContract();
        $locale = self::localeOf($contract);
        $subjectParameters = ['amount' => Money::inLocale($invoice->getOwed(), $invoice->getCurrency(), $locale), 'organisation' => $contract->getOrganisation()->getName(), 'count' => (string) $days];
        $paragraphs = [
            ...$lines,
            $this->userMailer->line('contract.howToPay', $locale),
            Str\join(Vec\filter_nulls([
                $this->userMailer->line('contract.fact.amount', $locale, ['amount' => $subjectParameters['amount']]),
                $this->purchaseOrder($contract, $locale),
                $this->userMailer->line('contract.fact.due', $locale, ['date' => self::shortDate($invoice->getDueOn(), $locale)]),
            ]), "\n"),
        ];
        $subject = match ($kind) {
            'due_today' => 'contract.dueToday.subject',
            'overdue' => 'contract.overdue.subject',
            'read_only' => 'contract.readOnly.subject',
        };

        foreach ($contract->getBillingContacts() as $address) {
            $this->userMailer->send(
                AccountMail::ContractInvoice,
                $address,
                $locale,
                $subject,
                $paragraphs,
                $subjectParameters,
                source: Str\format('contract-invoice:%s:%s:%d:%s', $invoice->getId()->toRfc4122(), $kind, $days, Str\lowercase($address)),
                attachment: $attachment,
            );
        }
    }

    /** @param array<string, int|string> $more */
    private function line(string $key, ContractInvoice $invoice, array $more = []): string
    {
        return $this->userMailer->line($key, self::localeOf($invoice->getContract()), ['organisation' => $invoice->getContract()->getOrganisation()->getName(), ...$more]);
    }

    private function purchaseOrder(Contract $contract, string $locale): ?string
    {
        $purchaseOrder = $contract->getPurchaseOrder();

        return null === $purchaseOrder ? null : $this->userMailer->line('contract.fact.purchaseOrder', $locale, ['purchaseOrder' => $purchaseOrder]);
    }

    /** Null once a paid plan has taken over from the invoice's term. A card plan runs until the first day of a term still to start, so the invoice restricts from that day at the earliest. */
    private static function lastDayBeforeReadOnly(ContractInvoice $invoice, bool $restricts): ?DateTimeImmutable
    {
        $contract = $invoice->getContract();
        $lastDay = ContractCalendar::lastDayBeforeReadOnly($invoice->getDueOn());

        if ($restricts) {
            return $lastDay;
        }

        if (null !== $contract->getStartedAt() || null !== $contract->getEndedAt()) {
            return null;
        }

        $eve = $contract->getStartsOn()->modify('-1 day');

        return $eve > $lastDay ? $eve : $lastDay;
    }

    private static function localeOf(Contract $contract): string
    {
        return SupportedLocales::narrow($contract->getOrganisation()->getLocale());
    }

    private static function shortDate(DateTimeImmutable $day, string $locale): string
    {
        return self::formatted($day, $locale, 'dMMMy', 'd MMM y');
    }

    private static function longDay(DateTimeImmutable $day, string $locale): string
    {
        return self::formatted($day, $locale, 'EEEEMMMMd', 'EEEE d MMMM');
    }

    private static function formatted(DateTimeImmutable $day, string $locale, string $skeleton, string $fallback): string
    {
        $dates = SupportedLocales::dates($locale);
        $pattern = new IntlDatePatternGenerator($dates)->getBestPattern($skeleton);
        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, 'UTC', null, false === $pattern ? $fallback : $pattern);

        return $formatter?->format($day) ?: $day->format('Y-m-d');
    }
}
