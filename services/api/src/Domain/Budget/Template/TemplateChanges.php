<?php

declare(strict_types=1);

namespace App\Domain\Budget\Template;

use App\Entity\BudgetTemplate;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\Permission;
use App\Http\Access\Grants;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use App\Repository\BudgetTemplateRepository;
use Closure;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\ORM\EntityManagerInterface;

/** Renaming or deleting a saved template from an event's Budget (sc-2016, Decided 13 Dec): an Owner or Admin any of the organisation's, the event's Lead only one they saved. Deleting is permanent, and a budget started from it keeps its own copy. */
final readonly class TemplateChanges
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private BudgetTemplateRepository $templateRepository,
        private MembershipDirectoryInterface $membershipDirectory,
        private TemplateName $templateName,
    ) {
    }

    /** Whether the caller holds the organisation's role rather than a role on this event: an Owner or Admin. */
    public function administers(Event $event, User $caller): bool
    {
        $grants = $this->managing($event, $caller);

        return null !== $grants && null === $grants->eventRole();
    }

    /**
     * The caller's grants read once, for deciding a whole list of templates.
     *
     * @return Closure(BudgetTemplate): bool
     */
    public function mayChange(Event $event, User $caller): Closure
    {
        $grants = $this->managing($event, $caller);

        return static fn (BudgetTemplate $template): bool => null !== $grants
            && (null === $grants->eventRole() || (EventRole::Lead === $grants->eventRole() && $template->wasSavedBy($caller)));
    }

    /** Renaming to its own name, in any case, is saved; the rule is Save as template's. */
    public function rename(Event $event, User $caller, string $id, ?string $name): BudgetTemplate
    {
        $template = $this->changeable($event, $caller, $id);
        $name = $this->templateName->shaped($name);
        $this->templateName->requireFree($event->getOrganisation(), $name, $template);
        $template->rename($name);

        try {
            $this->entityManager->flush();
        } catch (UniqueConstraintViolationException) {
            throw $this->templateName->taken();
        }

        return $template;
    }

    /** With its costs, rates and markups, by the database's cascade; nothing restores it. */
    public function delete(Event $event, User $caller, string $id): void
    {
        $this->entityManager->remove($this->changeable($event, $caller, $id));
        $this->entityManager->flush();
    }

    /** 404 for another organisation's or one already deleted, as for one that never existed; 403 `permission_required` for one the caller may not change. */
    private function changeable(Event $event, User $caller, string $id): BudgetTemplate
    {
        $template = $this->templateRepository->findOneIn($event->getOrganisation(), $id) ?? throw ApiException::notFound('access.not_found');

        if (!$this->mayChange($event, $caller)($template)) {
            throw ApiException::permissionRequired(Permission::BudgetManage);
        }

        return $template;
    }

    private function managing(Event $event, User $caller): ?Grants
    {
        $grants = $this->membershipDirectory->grantsOnEvent($caller, $event->getOrganisation()->getId(), $event->getId());

        return true === $grants?->holds(Permission::BudgetManage) ? $grants : null;
    }
}
