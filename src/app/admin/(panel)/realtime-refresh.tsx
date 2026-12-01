/**
 * Client component showing the live-update status in the admin header.
 * RealtimeRefresh({ url, anonKey }) - subscribes to Supabase Realtime changes of `reservations` and `production_plans` and refreshes the page (debounced) on any change; the status text follows the UI language.
 * Notes: Realtime is only a "something changed" signal; the page is re-rendered from the server (the source of truth). While the channel is down the admin keeps working and refreshes every minute; after reconnect it reloads immediately.
 */
'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/browser';
import { cx } from '@/components/ui';
import { useI18n } from '@/i18n/client';

const FALLBACK_POLL_MS = 60_000;

export function RealtimeRefresh({ url, anonKey }: { url: string; anonKey: string }) {
  const router = useRouter();
  const { m } = useI18n();
  const [connected, setConnected] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = supabaseBrowser(url, anonKey);
    let live = false;
    let wasDown = false;
    const refresh = () => {
      if (debounce.current) clearTimeout(debounce.current);
      debounce.current = setTimeout(() => router.refresh(), 400);
    };
    const channel = supabase
      .channel('admin-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reservations' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'production_plans' }, refresh);

    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          live = true;
          setConnected(true);
          if (wasDown) refresh();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          live = false;
          setConnected(false);
          wasDown = true;
        }
      });
    });

    const poll = setInterval(() => {
      if (!document.hidden && !live) router.refresh();
    }, FALLBACK_POLL_MS);

    return () => {
      clearInterval(poll);
      if (debounce.current) clearTimeout(debounce.current);
      void supabase.removeChannel(channel);
    };
  }, [url, anonKey, router]);

  return (
    <span className="flex items-center gap-1.5 text-xs" title={connected ? m.admin.layout.liveTitle : m.admin.layout.offlineTitle}>
      <span className={cx('size-2 rounded-full', connected ? 'bg-success' : 'bg-warning')} aria-hidden />
      {connected ? m.admin.layout.live : m.admin.layout.offline}
    </span>
  );
}
