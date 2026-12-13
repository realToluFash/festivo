<?php

declare(strict_types=1);

namespace App\Domain\Budget\Controller;

use App\Domain\Budget\Http\BudgetSerialiser;
use App\Domain\Budget\Http\BudgetSourcesSerialiser;
use App\Domain\Budget\Http\MarginSerialiser;
use App\Domain\Budget\Template\ActualRates;
use App\Domain\Budget\Template\BudgetSources;
use App\Domain\Budget\Template\Calibration;
use App\Domain\Budget\Template\StartFrom;
use App\Domain\Budget\Template\TemplateChanges;
use App\Domain\Budget\Template\TemplateSaver;
use App\Entity\BudgetTemplate;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\PlanFeature;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\BudgetTemplateLineRepository;
use App\Repository\BudgetTemplateRepository;
use App\Repository\EventRepository;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** Start from an earlier budget, Save as template, and Calibration (sc-96); renaming and deleting a template (sc-2016). Reading across events stays inside the event's organisation, and only over events whose budget the caller can read. */
final readonly class BudgetTemplatesController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private BudgetSources $budgetSources,
        private ActualRates $actualRates,
        private StartFrom $startFrom,
        private TemplateSaver $templateSaver,
        private TemplateChanges $templateChanges,
        private BudgetTemplateRepository $templateRepository,
        private BudgetTemplateLineRepository $templateLineRepository,
        private Calibration $calibration,
        private BudgetSourcesSerialiser $serialiser,
        private BudgetSerialiser $budgetSerialiser,
    ) {
    }

    /** The events and templates this budget may start from, grouped by the event's type. */
    #[Route('/api/events/{eventId}/budget/sources', name: 'budget_sources_list', methods: ['GET'])]
    #[InEvent(Permission::BudgetManage, feature: PlanFeature::Budget)]
    public function sources(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);

        return new JsonResponse($this->serialiser->list($event, ...$this->budgetSources->of($event, $this->user())));
    }

    /** One source's costs as they would come across, each with where its rate comes from; `concluded` is null for a template, and without `vendors`, where every cost comes at its planned rate. 404 for one the caller cannot read. */
    #[Route('/api/events/{eventId}/budget/sources/{kind}/{sourceId}', name: 'budget_sources_show', methods: ['GET'])]
    #[InEvent(Permission::BudgetManage, feature: PlanFeature::Budget)]
    public function source(string $eventId, string $kind, string $sourceId): JsonResponse
    {
        $event = $this->event($eventId);
        $user = $this->user();
        $source = $this->budgetSources->find($event, $user, $kind, $sourceId);
        $margin = $this->budgetSources->seesMargin($event, $user);
        $lines = $this->budgetSources->lines($source, $event, $margin);

        $concluded = null === $source->event || !$this->budgetSources->withActuals($event) ? null : $this->actualRates->concluded($source->event);

        return new JsonResponse($this->serialiser->preview($source, $concluded, $event, $margin ? MarginSerialiser::sourceCharge(...) : null, ...$lines));
    }

    /** Refused 409 `budget_has_costs` once the budget has a cost: a source never adds to lines already there. Answers the budget as it now stands. */
    #[Route('/api/events/{eventId}/budget/sources/{kind}/{sourceId}/start', name: 'budget_sources_start', methods: ['POST'])]
    #[InEvent(Permission::BudgetManage, feature: PlanFeature::Budget)]
    public function start(string $eventId, string $kind, string $sourceId): JsonResponse
    {
        $event = $this->event($eventId);
        $user = $this->user();
        $this->startFrom->start($event, $this->budgetSources->find($event, $user, $kind, $sourceId), $user);

        return new JsonResponse($this->budgetSerialiser->list($event));
    }

    /** `name` refused `validation_failed` when blank, over 80 characters or taken in the organisation ignoring case; 409 `budget_has_no_costs` with nothing to save. */
    #[Route('/api/events/{eventId}/budget/templates', name: 'budget_templates_save', methods: ['POST'])]
    #[InEvent(Permission::BudgetManage, feature: PlanFeature::Budget)]
    public function save(Request $request, string $eventId): JsonResponse
    {
        $sent = Input::body($request, Type\shape(['name' => Type\optional(Type\nullable(Type\string()))]));
        $template = $this->templateSaver->save($this->event($eventId), $sent['name'] ?? null, $this->user());

        return new JsonResponse(['template' => ['id' => $template->getId()->toRfc4122(), 'name' => $template->getName()]], Response::HTTP_CREATED);
    }

    /** The organisation's templates most recent first, each saying whether the caller may rename or delete it (sc-2016); `administers` for an Owner or Admin, who may change every one. */
    #[Route('/api/events/{eventId}/budget/templates', name: 'budget_templates_list', methods: ['GET'])]
    #[InEvent(Permission::BudgetManage, feature: PlanFeature::Budget)]
    public function templates(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $user = $this->user();
        $templates = $this->templateRepository->findIn($event->getOrganisation());

        return new JsonResponse($this->serialiser->templates(
            $this->templateChanges->administers($event, $user),
            $this->templateLineRepository->countsOf($templates),
            fn (BudgetTemplate $template): bool => $this->templateChanges->mayChange($event, $user, $template),
            ...$templates,
        ));
    }

    /** `name` refused as Save as template's; 403 `permission_required` for a template the caller may not change; 404 for one already deleted or of another organisation. */
    #[Route('/api/events/{eventId}/budget/templates/{templateId}', name: 'budget_templates_rename', methods: ['PATCH'])]
    #[InEvent(Permission::BudgetManage, feature: PlanFeature::Budget)]
    public function rename(Request $request, string $eventId, string $templateId): JsonResponse
    {
        $sent = Input::body($request, Type\shape(['name' => Type\optional(Type\nullable(Type\string()))]));
        $template = $this->templateChanges->rename($this->event($eventId), $this->user(), $templateId, $sent['name'] ?? null);

        return new JsonResponse(['template' => ['id' => $template->getId()->toRfc4122(), 'name' => $template->getName()]]);
    }

    /** Permanent; refused as a rename is. */
    #[Route('/api/events/{eventId}/budget/templates/{templateId}', name: 'budget_templates_delete', methods: ['DELETE'])]
    #[InEvent(Permission::BudgetManage, feature: PlanFeature::Budget)]
    public function delete(string $eventId, string $templateId): Response
    {
        $this->templateChanges->delete($this->event($eventId), $this->user(), $templateId);

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    /** Per category and per vendor across concluded events, one set per currency; empty with nothing to learn from yet. 403 `plan_required` without `vendors`. */
    #[Route('/api/events/{eventId}/budget/calibration', name: 'budget_calibration', methods: ['GET'])]
    #[InEvent(Permission::BudgetRead, feature: PlanFeature::Vendors, featureLocksReading: true)]
    public function calibration(string $eventId): JsonResponse
    {
        return new JsonResponse($this->serialiser->calibration(...$this->calibration->of($this->event($eventId), $this->user())));
    }

    private function event(string $id): Event
    {
        return $this->eventRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
