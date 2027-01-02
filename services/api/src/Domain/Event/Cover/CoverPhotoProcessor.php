<?php

declare(strict_types=1);

namespace App\Domain\Event\Cover;

use App\Domain\Event\Cover\Exception\CoverPhotoRefused;
use App\Storage\JpegStream;
use Imagick;
use ImagickException;
use Psl\Iter;
use Psl\Math;
use Psl\Regex;
use Psl\Str\Byte;

/** Turns an uploaded photo into the sizes a cover is shown at, re-encoded so nothing of the original's metadata survives (sc-3590). */
final readonly class CoverPhotoProcessor
{
    /** Each size's width; a photo narrower than one is kept at its own width. */
    public const array SIZES = ['small' => 640, 'medium' => 1280, 'large' => 1920];

    /** The link card's picture (sc-89272): the 1200-wide frame chat apps expect, at 16:9. */
    public const int CARD_WIDTH = 1200;
    public const int CARD_HEIGHT = 675;

    /** The most a WebP can hold on a side. */
    private const int WEBP_MAXIMUM = 16_383;

    /** So it loads on a slow network; WhatsApp shows no picture for a large one. */
    private const int CARD_MAXIMUM_BYTES = 300_000;

    private const array FORMATS = ['JPEG', 'PNG', 'WEBP', 'HEIC', 'HEIF'];

    /** JPEG, PNG, RIFF WebP, and an ISO box whose brand is HEIC or HEIF. */
    private const string SIGNATURE = '/\A(?:\xFF\xD8\xFF|\x89PNG\r\n\x1A\n|RIFF.{4}WEBP|.{4}ftyp(?:hei[cmsx]|hev[cmsx]|mif1|msf1))/s';

    /** Read from the header before any pixel is decoded: above a phone's 200-megapixel mode, short of a decompression bomb. */
    private const int MAXIMUM_PIXELS = 210_000_000;

    /**
     * @return array<key-of<self::SIZES>, string> WebP bytes by size
     *
     * @throws CoverPhotoRefused
     */
    public function process(string $bytes): array
    {
        $image = $this->read($bytes);
        $sizes = [];
        foreach (self::SIZES as $size => $width) {
            $sizes[$size] = self::webp($image, $width);
        }

        $image->clear();

        return $sizes;
    }

    /**
     * The medium size, for a browser that cannot show the original (a HEIC outside Safari) before it is saved (sc-13861), with the photo's own width and height, which that browser cannot read either.
     *
     * @return array{webp: string, width: int, height: int}
     *
     * @throws CoverPhotoRefused
     */
    public function preview(string $bytes): array
    {
        $image = $this->read($bytes);
        $preview = ['webp' => self::webp($image, self::SIZES['medium']), 'width' => $image->getImageWidth(), 'height' => $image->getImageHeight()];
        $image->clear();

        return $preview;
    }

    /** @return array{int, int} width and height */
    public static function sizeOf(string $webp): array
    {
        $image = new Imagick();
        $image->pingImageBlob($webp);
        $size = [$image->getImageWidth(), $image->getImageHeight()];
        $image->clear();

        return $size;
    }

    /** The frame the host set, cropped as the page's `object-position: 50% <position>%` crops it, as a JPEG because not every chat app shows WebP. */
    public function card(string $photo, int $position): string
    {
        $image = new Imagick();
        $image->readImageBlob($photo);
        $width = $image->getImageWidth();
        $height = $image->getImageHeight();
        // Cropped before it is enlarged: a narrow picture enlarged whole would run to billions of pixels.
        $across = Math\maxva(1, Math\minva($width, (int) Math\round($height * self::CARD_WIDTH / self::CARD_HEIGHT)));
        $down = Math\maxva(1, Math\minva($height, (int) Math\round($width * self::CARD_HEIGHT / self::CARD_WIDTH)));
        $image->cropImage($across, $down, Math\div($width - $across, 2), Math\div(($height - $down) * $position, 100));
        $image->setImagePage(0, 0, 0, 0);
        $image->resizeImage(self::CARD_WIDTH, self::CARD_HEIGHT, Imagick::FILTER_LANCZOS, 1);
        $image->setImageFormat('JPEG');
        $image->stripImage();

        $jpeg = '';
        foreach ([82, 72, 62, 52, 42] as $quality) {
            $image->setImageCompressionQuality($quality);
            $jpeg = $image->getImageBlob();
            if (Byte\length($jpeg) <= self::CARD_MAXIMUM_BYTES) {
                break;
            }
        }

        $image->clear();

        return $jpeg;
    }

    /** @throws CoverPhotoRefused */
    private function read(string $bytes): Imagick
    {
        if (!Regex\matches($bytes, self::SIGNATURE)) {
            throw CoverPhotoRefused::type();
        }

        $image = new Imagick();

        try {
            $image->pingImageBlob($bytes);
            if ($image->getImageWidth() * $image->getImageHeight() > self::MAXIMUM_PIXELS) {
                throw CoverPhotoRefused::type();
            }

            $image->clear();
            $image->readImageBlob($bytes);
        } catch (ImagickException) {
            throw CoverPhotoRefused::type();
        }

        if (!Iter\contains(self::FORMATS, $image->getImageFormat())) {
            throw CoverPhotoRefused::type();
        }

        if ('JPEG' === $image->getImageFormat() && !JpegStream::isWhole($bytes, $image)) {
            throw CoverPhotoRefused::type();
        }

        $image->setIteratorIndex(0);
        $image->autoOrient();

        $image->stripImage();
        $image->setImageColorspace(Imagick::COLORSPACE_SRGB);

        return $image;
    }

    private static function webp(Imagick $image, int $width): string
    {
        $copy = clone $image;
        if ($copy->getImageWidth() > $width) {
            $copy->resizeImage($width, 0, Imagick::FILTER_LANCZOS, 1);
        }
        if ($copy->getImageHeight() > self::WEBP_MAXIMUM) {
            $copy->resizeImage(0, self::WEBP_MAXIMUM, Imagick::FILTER_LANCZOS, 1);
        }
        $copy->setImageFormat('WEBP');
        $copy->setImageCompressionQuality(82);
        $copy->stripImage();
        $webp = $copy->getImageBlob();
        $copy->clear();

        return $webp;
    }
}
