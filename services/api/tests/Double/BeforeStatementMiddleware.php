<?php

declare(strict_types=1);

namespace App\Tests\Double;

use Doctrine\DBAL\Driver;
use Doctrine\DBAL\Driver\Connection;
use Doctrine\DBAL\Driver\Middleware;
use Doctrine\DBAL\Driver\Middleware\AbstractConnectionMiddleware;
use Doctrine\DBAL\Driver\Middleware\AbstractDriverMiddleware;
use Doctrine\DBAL\Driver\Statement;
use Override;
use SensitiveParameter;

/** Doctrine makes one of these for each connection, so what it tells is shared: {@see BeforeStatement}. */
final readonly class BeforeStatementMiddleware implements Middleware
{
    public function __construct(
        private BeforeStatement $before,
    ) {
    }

    public function wrap(Driver $driver): Driver
    {
        return new class($driver, $this->before) extends AbstractDriverMiddleware {
            public function __construct(
                Driver $driver,
                private readonly BeforeStatement $before,
            ) {
                parent::__construct($driver);
            }

            #[Override]
            public function connect(#[SensitiveParameter] array $params): Connection
            {
                return new class(parent::connect($params), $this->before) extends AbstractConnectionMiddleware {
                    public function __construct(
                        Connection $connection,
                        private readonly BeforeStatement $before,
                    ) {
                        parent::__construct($connection);
                    }

                    #[Override]
                    public function prepare(string $sql): Statement
                    {
                        $this->before->reached($sql);

                        return parent::prepare($sql);
                    }
                };
            }
        };
    }
}
