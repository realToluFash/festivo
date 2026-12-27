import { ApiError } from '@soirely/api-client';
import {
  type CoverRefusal,
  type CoverSize,
  coverDimensionsRefusal,
  coverFileRefusal,
  coverRefusalWords,
  eventSaveStoppedWords,
} from '@soirely/domain';

/** What the photo library hands back, as much of it as the cover's rules read. */
export interface PickedPhoto {
  uri: string;
  width: number;
  height: number;
  mimeType?: string | undefined;
  fileName?: string | null | undefined;
  fileSize?: number | undefined;
}

/** The file the rules check: a picker that gives no type or name leaves the extension of its path to say. */
export function pickedFile(photo: PickedPhoto): { type: string; name: string; size: number } {
  return {
    type: photo.mimeType ?? '',
    name: photo.fileName ?? photo.uri.split('/').at(-1) ?? '',
    size: photo.fileSize ?? 0,
  };
}

/** The web's refusals before anything uploads (sc-3590); a size the picker did not say is left to the API. */
export function pickedRefusal(photo: PickedPhoto): CoverRefusal | null {
  return (
    coverFileRefusal(pickedFile(photo)) ??
    coverDimensionsRefusal(photo.width > 0 && photo.height > 0 ? photo : null)
  );
}

/** Null when its size is not known: a cover saved before the server measured it, or a picker that gave none. */
export function coverSizeOf(cover: {
  width?: number | null;
  height?: number | null;
}): CoverSize | null {
  const { width, height } = cover;

  return width == null || height == null || width <= 0 || height <= 0 ? null : { width, height };
}

/** How far the photo, scaled to the frame's width, runs past the frame's height. */
export function photoOverflow(
  frame: { width: number; height: number },
  photo: { width: number; height: number },
): number {
  return photo.width === 0 ? 0 : (frame.width * photo.height) / photo.width - frame.height;
}

export function coverRefusalOf(error: unknown, t: (key: string) => string): string {
  return coverRefusalWords(
    error instanceof ApiError && error.status === 422 ? error.fieldErrors() : null,
    t,
  );
}

/** A cover's save, refused for the role (sc-49861) or for an event no longer there (sc-75689), says so rather than that the photo did not upload. */
export function coverSaveRefusalOf(
  error: unknown,
  t: (key: string) => string,
  hadCover: boolean,
): string {
  const stopped = eventSaveStoppedWords(error, t);
  if (stopped != null) return stopped;

  return hadCover && !(error instanceof ApiError && error.status === 422)
    ? t('eventCover.notSaved')
    : coverRefusalOf(error, t);
}
