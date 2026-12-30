<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Command;

use App\Domain\Billing\Contract\CardCancels;
use App\Domain\Billing\Contract\ContractCalendar;
use App\Domain\Billing\Contract\ContractStanding;
use App\Domain\Billing\Contract\ContractTerms;
use App\Domain\Billing\Contract\Interfaces\InvoiceProviderInterface;
use App\Domain\Billing\Contract\Mail\ContractMailer;
use App\Domain\Billing\Contract\UnkeptSaves;
use App\Domain\Billing\Model\ChangedBy;
use App\Entity\ContractInvoice;
use App\Entity\Organisation;
use App\Enum\SubscriptionStatus;
use App\Repository\ContractInvoiceRepository;
use App\Repository\ContractRepository;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Dict;
use Psl\Math;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** Hourly, so each organisation's day begins on time in its own zone (sc-613): the invoice of a contract save Soirely did not keep is cancelled (sc-121152), terms start and end, the card subscription a term took over from is cancelled until Paddle confirms it and its unused days refunded (sc-170199), the renewal and invoice emails go once each, an invoice's only while it is listed Due and only with the provider's PDF attached, tried again each hour until it gives one and sent late rather than skipped, and an invoice 30 days overdue makes the organisation read-only from the next day. */
#[AsCommand(name: 'app:billing:contracts', description: 'Cancel the invoices of contract saves that did not finish, start and end contract terms, email renewals and overdue invoices, and make read-only what is 30 days overdue')]
final readonly class RunContractsCommand
{
    public function __construct(
        private ContractRepository $contractRepository,
        private ContractInvoiceRepository $contractInvoiceRepository,
        private ContractTerms $contractTerms,
        private CardCancels $cardCancels,
        private ContractStanding $contractStanding,
        private ContractMailer $contractMailer,
        private UnkeptSaves $unkeptSaves,
        private InvoiceProviderInterface $invoiceProvider,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $now = $this->clock->now();
        $this->safely('unfinished contract saves', function () use ($now): void {
            $this->unkeptSaves->settle($now);
        });

        foreach ($this->contractRepository->findOpen() as $contract) {
            $this->safely(Str\format('contract %s', $contract->getId()->toRfc4122()), function () use ($contract, $now): void {
                $today = ContractCalendar::today($now, $contract->getOrganisation()->getTimezone());

                if (null === $contract->getStartedAt() && $contract->getStartsOn() <= $today && $contract->getEndsOn() >= $today) {
                    $this->contractTerms->start($contract);
                }

                if (null !== $contract->getStartedAt() && $contract->getEndsOn() < $today) {
                    $this->contractTerms->end($contract);

                    return;
                }

                $noticeFrom = $contract->getEndsOn()->modify(Str\format('-%d days', ContractCalendar::RENEWAL_NOTICE_DAYS));

                if (null === $contract->getRenewalRemindedAt() && null !== $contract->getStartedAt() && $noticeFrom <= $today && null === $this->contractRepository->findFollowing($contract)) {
                    $this->entityManager->wrapInTransaction(function () use ($contract, $now): void {
                        $this->contractMailer->renewal($contract);
                        $contract->setRenewalRemindedAt($now);
                    });
                }
            });
        }

        foreach ($this->cardCancels->open() as $cancel) {
            $this->safely(Str\format('card subscription %s', $cancel->getSubscriptionRef()), function () use ($cancel): void {
                $this->cardCancels->settle($cancel);
            });
        }

        /** @var array<string, Organisation> $owing */
        $owing = [];

        foreach ($this->contractInvoiceRepository->findDue() as $invoice) {
            $organisation = $invoice->getContract()->getOrganisation();
            $owing[$organisation->getId()->toRfc4122()] = $organisation;

            $this->safely(Str\format('invoice %s', $invoice->getId()->toRfc4122()), function () use ($invoice, $organisation, $now): void {
                $days = ContractCalendar::daysBetween($invoice->getDueOn(), ContractCalendar::today($now, $organisation->getTimezone()));

                if (!self::isEmailDue($invoice, $days, $this->contractStanding->isSetByInvoices($organisation))) {
                    return;
                }

                $pdf = $this->invoiceProvider->pdf($invoice->getProviderRef());

                if (null === $pdf) {
                    $this->logger->warning(Str\format('Billing: the provider gave no PDF of invoice %s, so its email waits for the next run.', $invoice->getId()->toRfc4122()));

                    return;
                }

                $this->entityManager->wrapInTransaction(function () use ($invoice, $organisation, $pdf, $days): void {
                    $restricts = $this->contractStanding->isSetByInvoices($organisation);

                    // A webhook may have paid or cancelled it, or started a paid plan, while the PDF was fetched.
                    if (!$this->contractInvoiceRepository->isDue($invoice) || !self::isEmailDue($invoice, $days, $restricts)) {
                        return;
                    }

                    if (0 === $days) {
                        $this->contractMailer->dueToday($invoice, $pdf);
                    } else {
                        $this->contractMailer->overdue($invoice, $pdf, $days, $restricts);
                    }

                    $invoice->setEmailedOnDay($days);
                });
            });
        }

        $run = Uuid::v7()->toRfc4122();

        foreach (Dict\sort_by_key($owing) as $organisation) {
            $this->safely(Str\format('organisation %s', $organisation->getId()->toRfc4122()), function () use ($organisation, $now, $run): void {
                $this->contractStanding->settle($organisation, static fn (SubscriptionStatus $to): ChangedBy => ChangedBy::system(
                    Str\format('app:billing:contracts:%s:%s:%s', $organisation->getId()->toRfc4122(), ContractCalendar::today($now, $organisation->getTimezone())->format('Y-m-d'), $run),
                    self::reason($to),
                ));
            });
        }

        $io->writeln('Contracts run.');

        return Command::SUCCESS;
    }

    private static function reason(SubscriptionStatus $to): string
    {
        return match ($to) {
            SubscriptionStatus::PastDue => 'An invoice on the contract is past its due date.',
            SubscriptionStatus::ReadOnly => 'An invoice on the contract is more than 30 days overdue.',
            SubscriptionStatus::Active => 'No invoice on the contract is overdue.',
            default => throw new LogicException(Str\format('The contracts run has no reason for moving to %s.', $to->value)),
        };
    }

    private static function isEmailDue(ContractInvoice $invoice, int $days, bool $restricts): bool
    {
        $scheduled = self::scheduledDay($days, $restricts);
        $emailed = $invoice->getEmailedOnDay();

        return null !== $scheduled && (null === $emailed || $scheduled > $emailed);
    }

    /** The latest day of the schedule (due today, every 7 days after, and the first read-only day where the invoice restricts) on or before this one: an email held past its day goes late, worded for the day it goes, until the next one is due. */
    private static function scheduledDay(int $days, bool $restricts): ?int
    {
        if ($days < 0) {
            return null;
        }

        $weekly = $days - ($days % ContractCalendar::REMINDER_EVERY_DAYS);

        return $restricts && $days > ContractCalendar::READ_ONLY_AFTER_DAYS ? Math\maxva($weekly, ContractCalendar::READ_ONLY_AFTER_DAYS + 1) : $weekly;
    }

    /** One contract failing leaves the others to run, and the next hour tries it again. */
    private function safely(string $what, callable $work): void
    {
        try {
            $work();
        } catch (Throwable $exception) {
            $this->logger->error(Str\format('Billing: the contracts run failed on %s; the next run tries again.', $what), ['exception' => $exception]);
        }
    }
}
