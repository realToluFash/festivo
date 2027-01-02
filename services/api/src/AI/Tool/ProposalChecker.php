<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Enum\ErrorCode;
use App\Enum\ProposalField;
use App\Http\Exception\ApiException;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Takes out of a proposal each part that is not the shape its tool declares or names an id the person cannot reach, and words why in their language; the rest still goes back (sc-3985). */
final readonly class ProposalChecker
{
    public const string INCOMPLETE = 'assistant.left_out.incomplete';

    public const string OUT_OF_REACH = 'assistant.left_out.out_of_reach';

    public function __construct(
        private ToolReach $toolReach,
        private TranslatorInterface $translator,
    ) {
    }

    /**
     * @param ToolScope $scope running the tool's permission
     *
     * @return array{parts: list<array<string, mixed>>, leftOut: list<array{part: mixed, reason: string}>, about?: array<string, mixed>}
     */
    public function check(ToolScope $scope, AssistantTool $declaration, Proposal $proposal, string $locale): array
    {
        $kept = [];
        $leftOut = [];

        foreach ($proposal->parts as $part) {
            $refusal = $this->refusalOf($scope, $declaration->proposes, $part);

            if (null === $refusal) {
                $kept[] = Dict\from_keys(Vec\keys($declaration->proposes), static fn (string $field): mixed => \is_array($part) ? $part[$field] : null);
            } else {
                $leftOut[] = ['part' => $part, 'reason' => $this->translator->trans($refusal, [], null, $locale)];
            }
        }

        foreach ($proposal->leftOut as $out) {
            $leftOut[] = ['part' => $out['part'], 'reason' => $this->translator->trans($out['reason'], $out['parameters'] ?? [], null, $locale)];
        }

        return [] === $proposal->about ? ['parts' => $kept, 'leftOut' => $leftOut] : ['parts' => $kept, 'leftOut' => $leftOut, 'about' => $proposal->about];
    }

    /** @param array<string, ProposalField> $shape */
    private function refusalOf(ToolScope $scope, array $shape, mixed $part): ?string
    {
        if (!\is_array($part) || [] === $shape || !Iter\all(Vec\keys($part), static fn (int|string $field): bool => Iter\contains_key($shape, $field))) {
            return self::INCOMPLETE;
        }

        foreach ($shape as $field => $holds) {
            if (!Iter\contains_key($part, $field) || !self::fits($holds, $part[$field])) {
                return self::INCOMPLETE;
            }
        }

        foreach ($shape as $field => $holds) {
            if (ProposalField::EventId === $holds && !$this->reaches($scope, Uuid::fromString((string) $part[$field]))) {
                return self::OUT_OF_REACH;
            }
        }

        return null;
    }

    private static function fits(ProposalField $holds, mixed $value): bool
    {
        return match ($holds) {
            ProposalField::EventId => \is_string($value) && Uuid::isValid($value),
            ProposalField::Text => \is_string($value),
            ProposalField::Number => \is_int($value),
            ProposalField::Flag => \is_bool($value),
            ProposalField::Conditions => \is_array($value) && \array_is_list($value) && Iter\all($value, static fn (mixed $condition): bool => \is_array($condition) && \is_string($condition['type'] ?? null)),
        };
    }

    private function reaches(ToolScope $scope, Uuid $eventId): bool
    {
        try {
            $this->toolReach->event($scope, $eventId);

            return true;
        } catch (ApiException $e) {
            if (ErrorCode::NotFound !== $e->errorCode) {
                throw $e;
            }

            return false;
        }
    }
}
