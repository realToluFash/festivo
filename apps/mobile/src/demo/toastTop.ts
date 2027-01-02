import { createContext } from 'react';

/** The top of the shell's toast in the window, null with none up, so the page under it can keep its rows clear. */
export const ToastTop = createContext<number | null>(null);
