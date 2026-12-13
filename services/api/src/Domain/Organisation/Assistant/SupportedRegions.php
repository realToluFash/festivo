<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Assistant;

use App\Domain\Organisation\Regions;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Type;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Yaml\Yaml;
use UnexpectedValueException;

/** The countries Anthropic serves, as `config/ai/supported-regions.yaml` lists them (sc-159250): an allow-list, so a code it has never seen is not served. */
final readonly class SupportedRegions
{
    /** @var array<string, true> */
    private array $countries;

    public function __construct(
        #[Autowire('%kernel.project_dir%/config/ai/supported-regions.yaml')]
        string $path,
    ) {
        $list = Type\shape([
            'source' => Type\non_empty_string(),
            'read_on' => Type\non_empty_string(),
            'countries' => Type\vec(Type\non_empty_string()),
        ])->coerce(Yaml::parseFile($path));

        foreach ($list['countries'] as $code) {
            if (!Regions::isCountry($code)) {
                throw new UnexpectedValueException('The supported regions list ' . $code . ', which is not a country.');
            }
        }

        $readOn = DateTimeImmutable::createFromFormat('!Y-m-d', $list['read_on']);

        if (false === $readOn || $readOn->format('Y-m-d') !== $list['read_on']) {
            throw new UnexpectedValueException('The supported regions were read on ' . $list['read_on'] . ', which is not a YYYY-MM-DD date.');
        }

        $this->countries = Dict\from_keys($list['countries'], static fn (): bool => true);
    }

    public function serves(string $countryCode): bool
    {
        return isset($this->countries[$countryCode]);
    }
}
