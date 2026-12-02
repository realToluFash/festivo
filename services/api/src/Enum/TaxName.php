<?php

declare(strict_types=1);

namespace App\Enum;

/** What a country calls the tax on Soirely's prices; each client words it in the reader's language (sc-3940). */
enum TaxName: string
{
    case Vat = 'vat';
    case Gst = 'gst';
    case Iva = 'iva';
    case SalesTax = 'sales_tax';
}
