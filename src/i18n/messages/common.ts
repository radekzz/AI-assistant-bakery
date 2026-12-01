/**
 * UI texts shared by every area (language switcher, generic actions and states), in Czech (cs) and English (en).
 * en must have the same shape (Shape<typeof cs>).
 */
import type { Shape } from '.';

export const cs = {
  language: { label: 'Jazyk' },
  actions: { save: 'Uložit', saving: 'Ukládám…', cancel: 'Zrušit', back: 'Zpět', continue: 'Pokračovat', close: 'Zavřít', edit: 'Upravit' },
  states: { saved: 'Uloženo.', loading: 'Načítám…' },
  units: { pieces: (n: number) => `${n} ks` },
};

export const en: Shape<typeof cs> = {
  language: { label: 'Language' },
  actions: { save: 'Save', saving: 'Saving…', cancel: 'Cancel', back: 'Back', continue: 'Continue', close: 'Close', edit: 'Edit' },
  states: { saved: 'Saved.', loading: 'Loading…' },
  units: { pieces: (n: number) => `${n} pcs` },
};
