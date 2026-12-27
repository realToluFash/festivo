<?php

declare(strict_types=1);

namespace App\Tests\Double;

use AsyncAws\Core\Exception\Http\NetworkException;
use AsyncAws\S3\Result\DeleteObjectOutput;
use AsyncAws\S3\Result\GetObjectOutput;
use AsyncAws\S3\S3Client;
use RuntimeException;

/** A store that refuses every deletion, or answers no read, while told to, and is itself for the rest. */
final class S3ClientFailingOnCue extends S3Client
{
    public bool $refusing = false;

    public bool $unreachable = false;

    public function deleteObject($input): DeleteObjectOutput
    {
        if ($this->refusing) {
            throw new RuntimeException('The store refused the deletion.');
        }

        return parent::deleteObject($input);
    }

    public function getObject($input): GetObjectOutput
    {
        if ($this->unreachable) {
            throw new NetworkException('The store did not answer.');
        }

        return parent::getObject($input);
    }
}
