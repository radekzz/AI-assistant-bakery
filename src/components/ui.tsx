/**
 * Small set of UI primitives (only what the app actually uses).
 * cx(...classes) - joins truthy class names.
 * buttonClass(variant, size), Button({ variant, size, ...button props }) - button styles and button.
 * inputClass, Input, Select, Textarea (native element props) - form controls; full width and standard height unless the caller passes its own w-* / h-* class.
 * Field({ label, htmlFor, hint, error, children }) - labelled form field with hint or error.
 * Card({ children, className }), Badge({ tone, children }), Alert({ tone, children }), PageHeader({ title, description, actions }), EmptyState({ children }) - layout and status components.
 * Notes: width/height are not part of inputClass because `cx` only joins classes, so a caller's `w-32` could not override a built-in `w-full`. Select uses its own chevron (globals.css .select-chevron) because the native arrow sits flush against the border in Chrome.
 */
import type { ComponentProps, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

const buttonVariants = {
  primary: 'bg-accent text-white hover:bg-accent-strong disabled:bg-accent/50',
  secondary: 'border border-line bg-surface text-ink hover:bg-accent-soft disabled:text-muted',
  danger: 'border border-danger/30 bg-surface text-danger hover:bg-danger-soft',
  ghost: 'text-muted hover:text-ink hover:bg-accent-soft',
};

export function buttonClass(variant: keyof typeof buttonVariants = 'primary', size: 'md' | 'sm' = 'md'): string {
  return cx(
    'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed',
    size === 'md' ? 'h-10 px-4 text-sm' : 'h-8 px-3 text-sm',
    buttonVariants[variant],
  );
}

export function Button({ variant = 'primary', size = 'md', className, ...props }: ComponentProps<'button'> & { variant?: keyof typeof buttonVariants; size?: 'md' | 'sm' }) {
  return <button {...props} className={cx(buttonClass(variant, size), className)} />;
}

export const inputClass =
  'rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70 focus:border-accent disabled:bg-canvas';

const hasUtility = (className: string | undefined, prefix: string) =>
  Boolean(className && new RegExp(`(^|\\s)([^\\s:]+:)*!?${prefix}-`).test(className));
const defaultWidth = (className?: string) => (hasUtility(className, 'w') ? null : 'w-full');
const defaultHeight = (className?: string) => (hasUtility(className, 'h') ? null : 'h-10');

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputClass, defaultHeight(props.className), defaultWidth(props.className), props.className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(inputClass, 'select-chevron', defaultHeight(props.className), defaultWidth(props.className), props.className)} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx(inputClass, 'min-h-20 py-2', defaultWidth(props.className), props.className)} />;
}

export function Field({ label, htmlFor, hint, error, children }: { label: string; htmlFor?: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted">{hint}</p>}
      {error && (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-xl border border-line bg-surface p-5', className)}>{children}</div>;
}

const badgeTones = {
  neutral: 'bg-canvas text-muted border-line',
  accent: 'bg-accent-soft text-accent-strong border-accent/20',
  success: 'bg-success-soft text-success border-success/20',
  warning: 'bg-warning-soft text-warning border-warning/20',
  danger: 'bg-danger-soft text-danger border-danger/20',
};

export function Badge({ tone = 'neutral', children }: { tone?: keyof typeof badgeTones; children: ReactNode }) {
  return <span className={cx('inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium', badgeTones[tone])}>{children}</span>;
}

export function Alert({ tone = 'neutral', children }: { tone?: 'neutral' | 'success' | 'warning' | 'danger'; children: ReactNode }) {
  const tones = {
    neutral: 'border-line bg-surface text-ink',
    success: 'border-success/25 bg-success-soft text-success',
    warning: 'border-warning/25 bg-warning-soft text-warning',
    danger: 'border-danger/25 bg-danger-soft text-danger',
  };
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('rounded-lg border px-4 py-3 text-sm', tones[tone])}>
      {children}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-line px-6 py-10 text-center text-sm text-muted">{children}</div>;
}
