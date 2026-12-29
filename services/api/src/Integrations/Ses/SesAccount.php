<?php

declare(strict_types=1);

namespace App\Integrations\Ses;

use AsyncAws\Core\Configuration;
use Psl\Str;
use SensitiveParameter;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Mailer\Exception\InvalidArgumentException;
use Symfony\Component\Mailer\Transport\Dsn;

/** The AWS credentials in MAILER_DSN, which send mail, make tenants and read the mail received. Any other DSN is no SES account. */
final readonly class SesAccount
{
    /** Ireland: the owner's decision on sc-557, so guests' addresses stay in the EU. */
    public const string REGION = 'eu-west-1';

    public const array SCHEMES = ['ses+api', 'ses+https', 'ses'];

    public function __construct(
        #[SensitiveParameter]
        #[Autowire(env: 'MAILER_DSN')]
        private string $dsn,
    ) {
    }

    public function isConfigured(): bool
    {
        return Str\starts_with($this->dsn, 'ses+api://') || Str\starts_with($this->dsn, 'ses+https://') || Str\starts_with($this->dsn, 'ses://');
    }

    public function configuration(): Configuration
    {
        return self::configurationOf(Dsn::fromString($this->dsn));
    }

    /** A host other than `default` is a stand-in for SES, reached over plain HTTP with `?plain=1`. */
    public static function configurationOf(#[SensitiveParameter] Dsn $dsn): Configuration
    {
        $region = $dsn->getOption('region', self::REGION);

        if (self::REGION !== $region) {
            throw new InvalidArgumentException(Str\format('Mail goes through SES in %s only, not %s.', self::REGION, (string) $region));
        }

        $options = ['region' => self::REGION, 'accessKeyId' => $dsn->getUser() ?? '', 'accessKeySecret' => $dsn->getPassword() ?? ''];

        if ('' === $options['accessKeyId'] || '' === $options['accessKeySecret']) {
            throw new InvalidArgumentException('MAILER_DSN names SES without an access key and its secret.');
        }

        if ('default' !== $dsn->getHost()) {
            $port = $dsn->getPort();
            $options['endpoint'] = ('1' === $dsn->getOption('plain') ? 'http://' : 'https://') . $dsn->getHost() . (null === $port ? '' : ':' . $port);
        }

        return Configuration::create($options);
    }
}
