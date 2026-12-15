import { requireOptionalNativeModule } from 'expo';

export interface ChosenPrinter {
  url: string;
  name: string;
}

interface TicketPrint {
  /** The system's print dialogue, one document per ticket, a long one running onto a second page: true once it reports the job sent, false on Cancel. */
  print(pages: string[], widthMm: number, jobName: string): Promise<boolean>;
  /** iOS only: the AirPrint printer picker; null when it closes with none chosen. */
  pickPrinter(): Promise<ChosenPrinter | null>;
  /** iOS only: asks iOS for local network access by reaching the printer, and says how iOS answered. */
  askNetwork(url: string): Promise<'allowed' | 'refused' | 'unknown'>;
  /** iOS only: straight to a printer chosen before, with no dialogue; false when it cannot be reached. */
  printTo(url: string, html: string, widthMm: number, jobName: string): Promise<boolean>;
}

/** Absent from a build made before it was added. */
export const ticketPrint = requireOptionalNativeModule<TicketPrint>('TicketPrint');
