<?php

declare(strict_types=1);

namespace App\Enum;

/** How a room feature is drawn (sc-4010): a rectangle, or an oval within its width and length. */
enum FeatureShape: string
{
    case Rectangle = 'rectangle';
    case Oval = 'oval';
}
