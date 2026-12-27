import { type Mesh, meshFor } from '../mesh.ts';
import type { Visit } from './guest.ts';
import type { DemoLink } from './settings.ts';

export type CoverPhoto = 'light' | 'dark' | 'card' | 'cardMoved' | 'failed';

export interface GuestCover {
  photo: CoverPhoto | null;
  mesh: Mesh;
}

const PHOTOS: readonly CoverPhoto[] = ['light', 'dark', 'card', 'cardMoved', 'failed'];
const MESHES: readonly Mesh[] = ['wed', 'ireti', 'party', 'draft'];

const LONG_NAMES = {
  guestName: 'Chief Mrs Oluwafunmilayo Adaeze Okonkwo-Williams of Umuahia',
  eventName: 'Oluwadamilola & Maximiliano’s traditional engagement and wedding weekend',
} as const;

/** `?cover=` and `?names=long` go over any `?state=`, so every phase shows the same covers. */
export function coverStarts(
  cover: string | null,
  names: string | null,
  eventId: string,
): Partial<Visit> {
  const photo = PHOTOS.find((one) => one === cover) ?? null;
  const mesh = MESHES.find((one) => one === cover) ?? null;

  return {
    ...(photo == null && mesh == null
      ? {}
      : { photo: photo != null, cover: { photo, mesh: mesh ?? meshFor(eventId) } }),
    ...(names === 'long' ? LONG_NAMES : {}),
  };
}

const PHOTO_NAMES: Record<CoverPhoto, string> = {
  light: 'a light photo',
  dark: 'a dark photo',
  card: 'a busy cream card, its printed words behind the text',
  cardMoved: 'the same card, repositioned to its top',
  failed: 'a saved photo that does not load: the default cover',
};

const MESH_NAMES: Record<Mesh, string> = {
  wed: 'the default cover, rose',
  ireti: 'the default cover, teal',
  party: 'the default cover, violet',
  draft: 'the default cover, amber',
};

const COVERS: Record<string, string> = { ...PHOTO_NAMES, ...MESH_NAMES };

function links(name: string, state: string, covers: readonly string[], rest = ''): DemoLink[] {
  return covers.map((cover) => ({
    to: `/demo/guest?state=${state}&cover=${cover}${rest}`,
    name: `${name}: ${COVERS[cover]}`,
  }));
}

const KINDS = [...PHOTOS, 'wed'];

export const GUEST_COVER_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The invitation, over each cover (sc-203779)',
    states: links('Not answered', 'open', [...PHOTOS, ...MESHES]),
  },
  {
    name: 'Happening now, over each cover (sc-203779)',
    states: [
      ...links('Coming', 'onTheDayStarted', KINDS),
      ...links('No answer', 'onTheDayNoAnswerStarted', KINDS),
    ],
  },
  {
    name: 'Long names, and another language (sc-203779)',
    states: [
      ...links('Long names', 'open', KINDS, '&names=long'),
      ...links('Long names, answered', 'coming', ['light', 'card'], '&names=long'),
      ...links('Happening now, long names', 'onTheDayNoAnswerStarted', ['card'], '&names=long'),
      ...links('In French, long names', 'fr', ['light', 'card', 'wed'], '&names=long'),
      ...links('Happening now, in French', 'onTheDayFrench', ['light', 'card', 'wed']),
    ],
  },
  {
    name: 'The other phases with the same header (sc-203779)',
    states: [
      ...links('Answered Coming', 'coming', ['light', 'card']),
      ...links('Paused', 'paused', ['light', 'card']),
      ...links('Called off', 'calledOff', ['light', 'card', 'wed']),
      ...links('Finished', 'finished', ['light', 'card']),
      ...links('Over', 'over', ['light', 'card']),
    ],
  },
];
