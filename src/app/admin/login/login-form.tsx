/**
 * Client admin login form.
 * LoginForm() - submits `email` and `password` to loginAction and shows its error.
 */
'use client';
import { useActionState } from 'react';
import { Alert, Button, Field, Input } from '@/components/ui';
import { loginAction } from '../actions';

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <Field label="E-mail" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="username" required />
      </Field>
      <Field label="Heslo" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? 'Přihlašuji…' : 'Přihlásit'}
      </Button>
    </form>
  );
}
