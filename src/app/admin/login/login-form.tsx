/**
 * Client admin login form.
 * LoginForm() - submits `email` and `password` to loginAction and shows its error; labels in the UI language.
 */
'use client';
import { useActionState } from 'react';
import { Alert, Button, Field, Input } from '@/components/ui';
import { useI18n } from '@/i18n/client';
import { loginAction } from '../actions';

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, undefined);
  const { m } = useI18n();
  return (
    <form action={action} className="space-y-4">
      <Field label={m.admin.login.email} htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="username" required />
      </Field>
      <Field label={m.admin.login.password} htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? m.admin.login.submitting : m.admin.login.submit}
      </Button>
    </form>
  );
}
