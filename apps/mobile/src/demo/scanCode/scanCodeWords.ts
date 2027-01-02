import type { Language, Speech } from '../writeToGuests/writeWords.ts';

const STORY = {
  en: {
    checkIn: 'Check in',
    checkInFor: (name: string) => `Check in, ${name}`,
    opening: 'Starting camera…',
    waits: 'Waiting to sync',
    nothingNew: 'Nothing new was recorded.',
    refused: 'Arrival not recorded',
    closedThen:
      'Check-in was closed when you marked this arrival. Ask the organiser to check the check-in hours.',
  },
  es: {
    checkIn: 'Registrar llegada',
    checkInFor: (name: string) => `Registrar llegada, ${name}`,
    opening: 'Abriendo la cámara…',
    waits: 'Pendiente de sincronizar',
    nothingNew: 'No se ha registrado nada nuevo.',
    refused: 'Llegada no registrada',
    closedThen:
      'El registro de llegada estaba cerrado cuando marcó esta llegada. Pida al organizador que compruebe el horario del registro.',
  },
  fr: {
    checkIn: 'Noter l’arrivée',
    checkInFor: (name: string) => `Noter l’arrivée, ${name}`,
    opening: 'Ouverture de l’appareil photo…',
    waits: 'En attente de synchronisation',
    nothingNew: 'Rien de nouveau n’a été enregistré.',
    refused: 'Arrivée non enregistrée',
    closedThen:
      'L’accueil était fermé quand vous avez noté cette arrivée. Demandez à l’organisateur de vérifier les horaires d’accueil.',
  },
  pt: {
    checkIn: 'Registar entrada',
    checkInFor: (name: string) => `Registar entrada, ${name}`,
    opening: 'A abrir a câmara…',
    waits: 'Por sincronizar',
    nothingNew: 'Não foi registado nada de novo.',
    refused: 'Chegada não registada',
    closedThen:
      'O registo de entradas estava fechado quando assinalou esta chegada. Peça ao organizador que confirme o horário do registo.',
  },
} as const satisfies Record<
  Language,
  Readonly<Record<string, string | ((name: string) => string)>>
>;

export const scanWords = ({ language }: Pick<Speech, 'language'>) => STORY[language];
export type ScanWords = ReturnType<typeof scanWords>;
