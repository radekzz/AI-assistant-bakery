/**
 * Client component for uploading a product photo with preview.
 * ImageUpload({ initialUrl }) - uploads a JPEG/PNG/WebP (max 2 MB) via uploadProductImageAction; the resulting URL is submitted as hidden field `imageUrl` with the product form.
 * Texts follow the UI language (useI18n).
 * Notes: a thrown upload means a network error or a request rejected before the action ran (e.g. body size limit). The hidden file input is operated through the visible button, so it is not a separate tab stop.
 */
'use client';
import { useRef, useState, useTransition } from 'react';
import { ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui';
import { useI18n } from '@/i18n/client';
import { uploadProductImageAction } from '../../actions';

const MAX_BYTES = 2 * 1024 * 1024;

export function ImageUpload({ initialUrl }: { initialUrl: string | null }) {
  const { m } = useI18n();
  const t = m.admin.image;
  const [url, setUrl] = useState(initialUrl ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  function upload(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > MAX_BYTES) return setError(t.tooLarge);
    const form = new FormData();
    form.set('file', file);
    start(async () => {
      try {
        const result = await uploadProductImageAction(form);
        if (result.ok) setUrl(result.data.url);
        else setError(result.error.message);
      } catch {
        setError(t.failed);
      } finally {
        if (input.current) input.current.value = '';
      }
    });
  }

  return (
    <div className="space-y-1.5">
      <span className="block text-sm font-medium text-ink" id="image-label">
        {t.label}
      </span>
      <input type="hidden" name="imageUrl" value={url} />
      <div className="flex items-center gap-3">
        <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-accent-soft">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element -- admin preview of a just-uploaded file
            <img src={url} alt={t.previewAlt} className="size-full object-cover" />
          ) : (
            <ImageIcon className="size-6 text-muted" aria-hidden />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            tabIndex={-1}
            id="image-file"
            aria-labelledby="image-label"
            onChange={(e) => upload(e.target.files?.[0])}
          />
          <Button ref={button} type="button" variant="secondary" size="sm" disabled={pending} onClick={() => input.current?.click()}>
            {pending ? t.uploading : url ? t.change : t.upload}
          </Button>
          {url && !pending && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setUrl('');
                button.current?.focus();
              }}
            >
              {t.remove}
            </Button>
          )}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {pending ? t.uploadingStatus : url ? t.uploadedStatus : ''}
      </p>
      {error ? (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      ) : (
        <p className="text-xs text-muted">{t.hint}</p>
      )}
    </div>
  );
}
