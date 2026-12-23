<?php

declare(strict_types=1);

namespace App\Enum;

enum Effort: string
{
    case Low = 'low';
    case Medium = 'medium';
    case High = 'high';
    case Xhigh = 'xhigh';
    case Max = 'max';
}
