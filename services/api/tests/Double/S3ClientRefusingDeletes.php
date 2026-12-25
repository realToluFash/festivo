<?php

declare(strict_types=1);

namespace App\Tests\Double;

use AsyncAws\S3\Result\DeleteObjectOutput;
use AsyncAws\S3\S3Client;
use RuntimeException;

/** A store that refuses every deletion until told otherwise, and is itself for the rest. */
final class S3ClientRefusingDeletes extends S3Client
{
    public bool $refusing = false;

    public function deleteObject($input): DeleteObjectOutput
    {
        if ($this->refusing) {
            throw new RuntimeException('The store refused the deletion.');
        }

        return parent::deleteObject($input);
    }
}
