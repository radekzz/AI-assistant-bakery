/**
 * Admin production plan page at `/admin/vyroba`.
 * generateMetadata() - localized page title.
 * ProductionPlanPage({ searchParams }) - authorizes the admin and shows the plan for `searchParams.date` (default: the current production date, i.e. the pickup day the bakery is baking for now, overnight for the next day): quick date links, date picker, recalculate/print buttons, capacity warnings and per-product reserved / buffer / manual adjustment / total, in the UI language.
 * Notes: defense in depth, every admin page authorizes itself, not only the layout. Only the first quick link pointing to the shown date is highlighted (current may equal today/tomorrow).
 */
import { requireAdminPage } from "@/modules/auth/admin";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import {
  Alert,
  Badge,
  buttonClass,
  Card,
  EmptyState,
  PageHeader,
} from "@/components/ui";
import {
  addDays,
  formatDateTime,
  formatLocalDate,
  isLocalDate,
  localDateOf,
} from "@/lib/time";
import { getMessages } from "@/i18n/server";
import { getPlan } from "@/modules/production/planner";
import { hoursFor, productionDate } from "@/modules/reservations/rules";
import { getBakerySettings } from "@/modules/settings/repository";
import { productNames } from "@/modules/products/repository";
import {
  DatePicker,
  ManualAdjustment,
  PrintButton,
  RecalculateButton,
} from "./plan-controls";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).m.admin.meta.plan };
}

export default async function ProductionPlanPage({
  searchParams,
}: PageProps<"/admin/vyroba">) {
  await requireAdminPage();
  const { locale, m } = await getMessages();
  const t = m.admin.plan;
  const settings = await getBakerySettings();
  const params = await searchParams;
  const now = new Date();
  const today = localDateOf(now, settings.timezone);
  const current = productionDate(settings, now);
  const date =
    typeof params.date === "string" && isLocalDate(params.date)
      ? params.date
      : current;
  const tomorrow = addDays(today, 1);
  const plan = await getPlan(date);
  const names = await productNames(locale);
  const open = Boolean(hoursFor(date, settings));
  const limited = plan.lines.filter(
    (l) => l.capacityLimited || l.finalQuantity > l.capacity,
  );
  const total = plan.lines.reduce((sum, l) => sum + l.finalQuantity, 0);

  return (
    <div>
      <PageHeader
        title={t.title}
        description={t.description(
          formatLocalDate(date, locale),
          date === current,
        )}
        actions={
          <>
            {[
              { label: t.current, target: current },
              { label: t.today, target: today },
              { label: t.tomorrow, target: tomorrow },
            ].map(({ label, target }, index, links) => {
              const selected =
                date === target &&
                links.findIndex((l) => l.target === date) === index;
              return (
                <Link
                  key={label}
                  href={`/admin/vyroba?date=${target}`}
                  aria-current={selected ? "true" : undefined}
                  className={buttonClass(
                    selected ? "secondary" : "ghost",
                    "sm",
                  )}
                >
                  {label}
                </Link>
              );
            })}
            <DatePicker
              date={date}
              min={addDays(today, -30)}
              max={addDays(today, settings.maxDaysAhead)}
            />
            <RecalculateButton
              date={date}
              disabled={Boolean(plan.closedAt) || !open}
            />
            <PrintButton />
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted">
        {plan.closedAt ? (
          <Badge tone="neutral">{t.closed}</Badge>
        ) : (
          <Badge tone="success">{t.open}</Badge>
        )}
        {plan.recalculatedAt && (
          <span>
            {t.lastRecalculated}{" "}
            {formatDateTime(
              plan.recalculatedAt,
              settings.timezone,
              true,
              locale,
            )}
          </span>
        )}
      </div>

      {limited.length > 0 && (
        <div className="mb-4">
          <Alert tone="warning">
            <span className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t.limited(limited.map((l) => names.get(l.productId) ?? l.productName).join(", "))}
            </span>
          </Alert>
        </div>
      )}

      {!open ? (
        <EmptyState>{t.bakeryClosed}</EmptyState>
      ) : plan.lines.length === 0 ? (
        <EmptyState>{t.notCalculated}</EmptyState>
      ) : (
        <Card className="print-plain overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-line text-left text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">{t.product}</th>
                <th className="px-4 py-3 text-right font-medium">
                  {t.reserved}
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  {t.buffer}
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  {t.adjustment}
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  {t.total}
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  {t.capacity}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {plan.lines.map((l) => (
                <tr key={l.productId}>
                  <td className="px-4 py-3 font-medium">{names.get(l.productId) ?? l.productName}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {l.reserved}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {l.appliedBuffer}
                    {l.appliedBuffer < l.calculatedBuffer && (
                      <span className="ml-1 text-xs text-warning">
                        {t.bufferFrom(l.calculatedBuffer)}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <ManualAdjustment
                      date={date}
                      productId={l.productId}
                      value={l.manualAdjustment}
                    />
                  </td>
                  <td className="px-4 py-3 text-right text-base font-semibold tabular-nums">
                    {l.finalQuantity}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {l.capacity}
                    {(l.capacityLimited || l.finalQuantity > l.capacity) && (
                      <span
                        className="ml-1 text-warning"
                        title={t.capacityShort}
                      >
                        <AlertTriangle
                          className="inline size-3.5"
                          aria-label={t.capacityShort}
                        />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-line">
              <tr>
                <td className="px-4 py-3 font-medium" colSpan={4}>
                  {t.totalPieces}
                </td>
                <td className="px-4 py-3 text-right text-base font-semibold tabular-nums">
                  {total}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </Card>
      )}
      <p className="no-print mt-4 text-xs text-muted">
        {t.formula}
      </p>
    </div>
  );
}
