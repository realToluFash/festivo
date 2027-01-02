<?php

declare(strict_types=1);

namespace App\Doctrine;

use Doctrine\DBAL\Types\Type;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\Mapping\ClassMetadata;
use Doctrine\ORM\Mapping\JoinColumnMapping;
use Doctrine\ORM\Mapping\ToOneOwningSideMapping;
use LogicException;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** Many rows to a statement, where one INSERT a row is too many round trips (sc-134129). No Doctrine listener hears of them. */
final readonly class BulkInserter
{
    /** PostgreSQL's limit on a statement's parameters. */
    private const int PARAMETERS_MOST = 65_535;

    public function __construct(
        private EntityManagerInterface $entityManager,
    ) {
    }

    /** @param list<class-string> $classes in the order they are written: a row comes after what it points to */
    public function insertHeld(array $classes): void
    {
        foreach ($classes as $class) {
            $metadata = $this->entityManager->getClassMetadata($class);
            if ($metadata->isVersioned || !$metadata->isInheritanceTypeNone() || [] !== $metadata->embeddedClasses || $metadata->idGenerator->isPostInsertGenerator()) {
                throw new LogicException(Str\format('%s has a version, an inheritance, an embeddable or an id the database makes, which BulkInserter does not write.', $class));
            }
        }

        $unitOfWork = $this->entityManager->getUnitOfWork();
        $held = Vec\values($unitOfWork->getScheduledEntityInsertions());
        $taken = Dict\from_keys($classes, static fn (string $class): array => Vec\filter(
            $held,
            static fn (object $entity): bool => $entity::class === $class,
        ));

        foreach ($taken as $entities) {
            foreach ($entities as $entity) {
                $unitOfWork->detach($entity);
            }
        }

        $this->entityManager->flush();

        foreach ($taken as $class => $entities) {
            if ([] !== $entities) {
                $this->insert($this->entityManager->getClassMetadata($class), $entities);
            }
        }
    }

    /**
     * @param ClassMetadata<object>  $metadata
     * @param non-empty-list<object> $entities
     */
    private function insert(ClassMetadata $metadata, array $entities): void
    {
        $columns = [
            ...Vec\map(
                Vec\filter(Vec\values($metadata->fieldMappings), static fn ($field): bool => true !== $field->notInsertable),
                static fn ($field): array => [
                    'name' => $field->columnName,
                    'type' => Type::getType($field->type),
                    'value' => static fn (object $entity): mixed => $metadata->getFieldValue($entity, $field->fieldName),
                ],
            ),
            ...Vec\flat_map(
                Vec\values($metadata->associationMappings),
                fn ($association): array => $association instanceof ToOneOwningSideMapping
                    ? Vec\map($association->joinColumns, fn (JoinColumnMapping $join): array => $this->joined($association, $join, $metadata))
                    : [],
            ),
        ];
        $platform = $this->entityManager->getConnection()->getDatabasePlatform();
        $row = '(' . Str\join(Vec\fill(Iter\count($columns), '?'), ', ') . ')';
        $into = Str\format(
            'INSERT INTO %s (%s) VALUES ',
            $platform->quoteSingleIdentifier($metadata->getTableName()),
            Str\join(Vec\map($columns, static fn (array $column): string => $platform->quoteSingleIdentifier($column['name'])), ', '),
        );

        foreach (Vec\chunk($entities, Math\maxva(1, Math\div(self::PARAMETERS_MOST, Iter\count($columns)))) as $chunk) {
            $this->entityManager->getConnection()->executeStatement(
                $into . Str\join(Vec\fill(Iter\count($chunk), $row), ', '),
                Vec\flat_map($chunk, static fn (object $entity): array => Vec\map($columns, static fn (array $column): mixed => ($column['value'])($entity))),
                Vec\flat_map($chunk, static fn (object $_): array => Vec\map($columns, static fn (array $column): Type => $column['type'])),
            );
        }
    }

    /**
     * @param ClassMetadata<object> $metadata
     *
     * @return array{name: string, type: Type, value: callable(object): mixed}
     */
    private function joined(ToOneOwningSideMapping $association, JoinColumnMapping $join, ClassMetadata $metadata): array
    {
        $target = $this->entityManager->getClassMetadata($association->targetEntity);
        $field = $target->getFieldForColumn($join->referencedColumnName);

        return [
            'name' => $join->name,
            'type' => Type::getType($target->getTypeOfField($field) ?? 'string'),
            'value' => static function (object $entity) use ($metadata, $association, $target, $field): mixed {
                $pointed = $metadata->getFieldValue($entity, $association->fieldName);

                return null === $pointed ? null : $target->getFieldValue($pointed, $field);
            },
        ];
    }
}
