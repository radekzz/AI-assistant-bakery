/**
 * Client form for finding a reservation by code and e-mail/phone.
 * LookupForm() - submits fields `code` and `contact` to lookupReservationAction and shows its error.
 */
'use client';
import { useActionState } from 'react';
import { Alert, Button, Field, Input } from '@/components/ui';
import { lookupReservationAction } from '../actions';

export function LookupForm() {
  const [state, action, pending] = useActionState(lookupReservationAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <Field label="Rezervační kód" htmlFor="code">
        <Input id="code" name="code" defaultValue={state?.code} required maxLength={10} autoCapitalize="characters" className="font-mono uppercase tracking-widest" />
      </Field>
      <Field label="E-mail nebo telefon" htmlFor="contact" hint="Ten, který jste uvedli při rezervaci.">
        <Input id="contact" name="contact" autoComplete="email" defaultValue={state?.contact} required maxLength={254} />
      </Field>
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <Button type="submit" disabled={pending}>
        {pending ? 'Hledám…' : 'Najít rezervaci'}
      </Button>
    </form>
  );
}
