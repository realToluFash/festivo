<?php

declare(strict_types=1);

namespace App\AI\Model;

/** A file a turn sends the model beside its words: a JPEG or a one-page PDF. It is never kept on the turn's row. */
final readonly class Attachment
{
    public const string PDF = 'application/pdf';

    public const string JPEG = 'image/jpeg';

    /** @param self::PDF|self::JPEG $mediaType */
    public function __construct(
        public string $mediaType,
        public string $bytes,
    ) {
    }
}
