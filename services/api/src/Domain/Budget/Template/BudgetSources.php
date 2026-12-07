<?php

declare(strict_types=1);

namespace App\Domain\Budget\Template;

use App\Domain\Budget\Model\BudgetSource;
use App\Domain\Budget\Model\LineActual;
use App\Domain\Budget\Model\SourceLine;
use App\Entity\BudgetLine;
use App\Entity\BudgetMarkup;
use App\Entity\BudgetTemplate;
use App\Entity\BudgetTemplateLine;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\CostBasis;
use App\Enum\Permission;
use App\Enum\PlanFeature;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Access\Interfaces\PlanFeaturesInterface;
use App\Http\Exception\ApiException;
use App\Repository\BudgetLineRepository;
use App\Repository\BudgetMarkupRepository;
use App\Repository\BudgetTemplateLineRepository;
use App\Repository\BudgetTemplateRepository;
use App\Repository\EventRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** What a new budget may start from (sc-96): the organisation's other events with a cost whose budget the reader can read, and its templates. Never another organisation's, even for an owner of both. */
final readonly class BudgetSources
{
    public function __construct(
        private BudgetLineRepository $budgetLineRepository,
        private BudgetTemplateRepository $templateRepository,
        private BudgetTemplateLineRepository $templateLineRepository,
        private BudgetMarkupRepository $markupRepository,
        private EventRepository $eventRepository,
        private ActualRates $actualRates,
        private MembershipDirectoryInterface $membershipDirectory,
        private PlanFeaturesInterface $planFeatures,
    ) {
    }

    /** @return list<Uuid>|null the events in the organisation whose budget the reader can read, null for every one */
    public function readable(Event $event, User $reader): ?array
    {
        $scope = $this->membershipDirectory->eventScopeIn($reader, $event->getOrganisation()->getId());

        return null === $scope ? [] : $scope->eventsHolding(Permission::BudgetRead);
    }

    /** Client prices and markups only for an organisation with `margin` and a reader holding budget.margin on the event (sc-92). */
    public function seesMargin(Event $event, User $reader): bool
    {
        $organisation = $event->getOrganisation()->getId();

        return $this->planFeatures->unlocks($organisation, PlanFeature::Margin)
            && true === $this->membershipDirectory->grantsOnEvent($reader, $organisation, $event->getId())?->holds(Permission::BudgetMargin);
    }

    /** The rate that actually applied is the tracking tier's: an organisation without `vendors` sees planned rates only. */
    public function withActuals(Event $event): bool
    {
        return $this->planFeatures->unlocks($event->getOrganisation()->getId(), PlanFeature::Vendors);
    }

    /** @return list<BudgetSource> the events most recent first, then the templates most recent first */
    public function of(Event $event, User $reader): array
    {
        $events = Vec\map(
            $this->budgetLineRepository->eventsWithCostsIn($event->getOrganisation(), $this->readable($event, $reader), $event),
            static fn (array $row): BudgetSource => BudgetSource::ofEvent($row['event'], $row['costs']),
        );
        $templates = $this->templateRepository->findIn($event->getOrganisation());
        $counts = $this->templateLineRepository->countsOf($templates);

        return [
            ...$events,
            ...Vec\filter(
                Vec\map($templates, static fn (BudgetTemplate $template): BudgetSource => BudgetSource::ofTemplate($template, $counts[$template->getId()->toRfc4122()] ?? 0)),
                static fn (BudgetSource $source): bool => $source->costs > 0,
            ),
        ];
    }

    /** One the reader may start from, or 404 as for one that does not exist. */
    public function find(Event $event, User $reader, string $kind, string $id): BudgetSource
    {
        if (BudgetSource::TEMPLATE === $kind) {
            $template = $this->templateRepository->findOneIn($event->getOrganisation(), $id) ?? throw ApiException::notFound('access.not_found');

            return BudgetSource::ofTemplate($template, Iter\count($this->templateLineRepository->findOf($template)));
        }

        $found = BudgetSource::EVENT === $kind && Uuid::isValid($id) ? $this->eventRepository->find(Uuid::fromString($id)) : null;

        if (null === $found || !$this->startsFrom($event, $found, $this->readable($event, $reader))) {
            throw ApiException::notFound('access.not_found');
        }

        return BudgetSource::ofEvent($found, Iter\count($this->budgetLineRepository->findOnEvent($found)));
    }

    /** @return list<SourceLine> the costs as they would come across, never their quantities; without `vendors` every cost at its planned rate */
    public function lines(BudgetSource $source, Event $into, bool $margin): array
    {
        $same = $source->currency === $into->getCurrency();
        $margin = $margin && $same;

        if (null !== $source->template) {
            return Vec\map($this->templateLineRepository->findOf($source->template), static fn (BudgetTemplateLine $line): SourceLine => self::line(
                $line,
                $line->getPriceMinor(),
                null,
                null,
                $same,
                $margin ? [$line->getMarkupTenths(), $line->getClientPriceMinor()] : [null, null],
            ));
        }

        $event = $source->event ?? throw ApiException::notFound('access.not_found');
        $charges = $margin ? $this->charges($event) : null;

        $actuals = $this->withActuals($event)
            ? $this->actualRates->of($event)
            : Vec\map($this->budgetLineRepository->findOnEvent($event), static fn (BudgetLine $line): LineActual => new LineActual($line, 0, null, null));

        return Vec\map($actuals, static fn (LineActual $actual): SourceLine => self::line(
            $actual->line,
            $actual->line->getPriceMinor(),
            $actual->actualRateMinor(),
            $actual->fallback,
            $same,
            null === $charges ? [null, null] : $charges($actual->line),
        ));
    }

    /** @return callable(BudgetLine): array{0: ?int, 1: ?int} each line's charge: a client price of its own, or its markup, its category's or the event's */
    public function charges(Event $event): callable
    {
        $markups = Dict\from_entries(Vec\map(
            $this->markupRepository->findOnEvent($event),
            static fn (BudgetMarkup $markup): array => [$markup->getCategory()?->value ?? '', $markup->getMarkupTenths()],
        ));

        return static fn (BudgetLine $line): array => null !== $line->getClientPriceMinor()
            ? [null, $line->getClientPriceMinor()]
            : [$line->getMarkupTenths() ?? $markups[$line->getCategory()->value] ?? $markups[''] ?? null, null];
    }

    /** @param list<Uuid>|null $readable */
    private function startsFrom(Event $event, Event $found, ?array $readable): bool
    {
        return !$found->getId()->equals($event->getId())
            && $found->getOrganisation()->getId()->equals($event->getOrganisation()->getId())
            && !$found->isDeleted()
            && (null === $readable || Iter\any($readable, static fn (Uuid $one): bool => $one->equals($found->getId())))
            && $this->budgetLineRepository->anyOnEvent($found);
    }

    /** @param array{0: ?int, 1: ?int} $charge the markup, or the client price */
    private static function line(BudgetLine|BudgetTemplateLine $line, ?int $planned, ?int $actual, ?string $fallback, bool $same, array $charge): SourceLine
    {
        if (CostBasis::PerStaffHour === $line->getBasis()) {
            return new SourceLine($line->getLabel(), $line->getCategory(), $line->getBasis(), null, null, false, $same ? $fallback : null, $charge[0], $charge[1]);
        }

        if (!$same) {
            return new SourceLine($line->getLabel(), $line->getCategory(), $line->getBasis(), 0, null, false, SourceLine::OTHER_CURRENCY);
        }

        return new SourceLine($line->getLabel(), $line->getCategory(), $line->getBasis(), $actual ?? $planned, $planned, null !== $actual, $fallback, $charge[0], $charge[1]);
    }
}
