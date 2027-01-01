<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\AI\Model\Attachment;
use App\Http\Exception\ApiException;
use App\Storage\JpegStream;
use Imagick;
use ImagickException;
use Psl\Iter;
use Psl\Math;
use Psl\Regex;

/** An uploaded floor plan as it goes to the model: held again to what the panel held it to, a photo turned upright and re-encoded so none of its metadata, where it was taken included, leaves with it. */
final class FloorPlanFile
{
    public const string TYPE = 'validation.floor_plan_type';
    public const string SMALL = 'validation.floor_plan_small';
    public const string HEAVY = 'validation.floor_plan_heavy';
    public const string PAGES = 'validation.floor_plan_pages';
    public const string UNREADABLE = 'validation.floor_plan_unreadable';
    public const string MISSING = 'validation.floor_plan_missing';

    public const int LONG_EDGE_MINIMUM_PX = 1000;

    /** The longest edge the model reads without shrinking the picture itself. */
    private const int LONG_EDGE_MAXIMUM_PX = 2576;

    /** Above a phone's 200-megapixel mode, short of a decompression bomb; read from the header before any pixel is decoded. */
    private const int MAXIMUM_PIXELS = 210_000_000;

    private const int JPEG_QUALITY = 88;

    private const array FORMATS = ['JPEG', 'PNG', 'HEIC', 'HEIF'];

    private const string SIGNATURE = '/\A(?:\xFF\xD8\xFF|\x89PNG\r\n\x1A\n|.{4}ftyp(?:hei[cmsx]|hev[cmsx]|mif1|msf1))/s';

    public static function attachment(string $bytes): Attachment
    {
        if (PdfPages::isPdf($bytes)) {
            return match (PdfPages::count($bytes)) {
                0 => throw self::refusedAs(self::TYPE),
                1 => new Attachment(Attachment::PDF, $bytes),
                default => throw self::refusedAs(self::PAGES),
            };
        }

        return new Attachment(Attachment::JPEG, self::picture($bytes));
    }

    public static function refusedAs(string $why): ApiException
    {
        return ApiException::validation([['propertyPath' => 'floorPlan', 'message' => $why, 'code' => 'invalid']]);
    }

    private static function picture(string $bytes): string
    {
        if (!Regex\matches($bytes, self::SIGNATURE)) {
            throw self::refusedAs(self::TYPE);
        }

        $image = new Imagick();

        try {
            $image->pingImageBlob($bytes);
            $longEdge = Math\maxva($image->getImageWidth(), $image->getImageHeight());

            if (!Iter\contains(self::FORMATS, $image->getImageFormat()) || $image->getImageWidth() * $image->getImageHeight() > self::MAXIMUM_PIXELS) {
                throw self::refusedAs(self::TYPE);
            }

            if ($longEdge < self::LONG_EDGE_MINIMUM_PX) {
                throw self::refusedAs(self::SMALL);
            }

            $image->clear();
            $image->readImageBlob($bytes);

            if ('JPEG' === $image->getImageFormat() && !JpegStream::isWhole($bytes, $image)) {
                throw self::refusedAs(self::UNREADABLE);
            }

            $image->setIteratorIndex(0);
            $image->autoOrient();

            if ($longEdge > self::LONG_EDGE_MAXIMUM_PX) {
                $image->resizeImage(self::LONG_EDGE_MAXIMUM_PX, self::LONG_EDGE_MAXIMUM_PX, Imagick::FILTER_LANCZOS, 1, true);
            }

            $image->setImageBackgroundColor('white');
            $image->setImageAlphaChannel(Imagick::ALPHACHANNEL_REMOVE);
            $image->setImageColorspace(Imagick::COLORSPACE_SRGB);
            $image->stripImage();
            $image->setImageFormat('JPEG');
            $image->setImageCompressionQuality(self::JPEG_QUALITY);
            $jpeg = $image->getImageBlob();
            $image->clear();
        } catch (ImagickException) {
            throw self::refusedAs(self::UNREADABLE);
        }

        return $jpeg;
    }
}
