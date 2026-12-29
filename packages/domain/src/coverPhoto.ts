/** What a cover photo must be (sc-3590); the API refuses its type and size with a 422 on `file`. */
export const COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
export const COVER_MAX_BYTES = 15 * 1024 * 1024;
export const COVER_MIN_WIDTH = 1200;
export const COVER_MIN_HEIGHT = 675;
export const COVER_DESCRIPTION_MAXIMUM = 250;
export const COVER_MIDDLE = 50;

/** The API's largest copy of a cover is at most this wide (CoverPhotoProcessor::SIZES). */
const COVER_COPY_WIDTH = 1920;

export interface CoverSize {
  width: number;
  height: number;
}

export type CoverRefusal = 'type' | 'size' | 'dimensions';

/** A HEIC carries no type in some browsers and pickers, so its extension stands in for one. */
export function coverTypeOf(file: { type: string; name: string }): string | null {
  if (COVER_TYPES.includes(file.type)) return file.type;
  if (file.type !== '') return null;

  return /\.hei[cf]$/i.test(file.name) ? 'image/heic' : null;
}

export function coverFileRefusal(file: {
  type: string;
  name: string;
  size: number;
}): CoverRefusal | null {
  if (coverTypeOf(file) == null) return 'type';
  if (file.size > COVER_MAX_BYTES) return 'size';

  return null;
}

/** The app's alone until sc-190510; the web takes a small photo and says it may look blurry (coverMayBlur). */
export function coverDimensionsRefusal(size: CoverSize | null): CoverRefusal | null {
  if (size == null) return null;

  return size.width < COVER_MIN_WIDTH || size.height < COVER_MIN_HEIGHT ? 'dimensions' : null;
}

/** The largest copy the API keeps of a photo, which is what a guest opens and what the frame crops. */
function coverCopy({ width, height }: CoverSize): CoverSize {
  return width <= COVER_COPY_WIDTH
    ? { width, height }
    : { width: COVER_COPY_WIDTH, height: Math.round((height * COVER_COPY_WIDTH) / width) };
}

/** Whether there is more of a photo than its 16:9 frame shows (sc-203585), as the API's WholePicture::opens has it: up to and including 1% off counts as 16:9, in whole numbers, since dividing puts 1616 × 900 past its exact 1%. */
export function coverOpensWhole(size: CoverSize): boolean {
  const { width, height } = coverCopy(size);
  const frame = 16 * height;

  return Math.abs(9 * width - frame) * 100 > frame;
}

export function coverMayBlur(size: CoverSize): boolean {
  const { width, height } = coverCopy(size);

  return width < COVER_MIN_WIDTH || height < COVER_MIN_HEIGHT;
}

/** The words the slider is announced with: which part of the photo shows in the frame. */
export function positionPart(position: number): 'top' | 'middle' | 'bottom' {
  if (position < 34) return 'top';
  if (position > 66) return 'bottom';

  return 'middle';
}

/** How far a drag of `dy` pixels moves the frame, when the photo overflows it by `overflow` pixels. */
export function draggedPosition(start: number, dy: number, overflow: number): number {
  if (overflow <= 0) return start;

  return Math.round(Math.min(100, Math.max(0, start - (dy / overflow) * 100)));
}

/** What a refused cover says: the API's reason for the photo or the description, otherwise that it did not upload. */
export function coverRefusalWords(
  fields: Partial<Record<string, string>> | null,
  t: (key: string) => string,
): string {
  return fields?.file ?? fields?.description ?? fields?.uploadKey ?? t('eventCover.uploadFailed');
}
