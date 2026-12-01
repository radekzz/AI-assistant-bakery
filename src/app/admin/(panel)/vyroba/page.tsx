/**
 * Admin production plan page at `/admin/vyroba`.
 * ProductionPlanPage({ searchParams }) - authorizes the admin and shows the plan for `searchParams.date` (default: the current production date, i.e. the pickup day the bakery is baking for now, overnight for the next day): quick date links, date picker, recalculate/print buttons, capacity warnings and per-product reserved / buffer / manual adjustment / total.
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
import { getPlan } from "@/modules/production/planner";
import { hoursFor, productionDate } from "@/modules/reservations/rules";
import { getBakerySettings } from "@/modules/settings/repository";
import {
  DatePicker,
  ManualAdjustment,
  PrintButton,
  RecalculateButton,
} from "./plan-controls";

export const metadata: Metadata = { title: "Výrobní plán" };

export default async function ProductionPlanPage({
  searchParams,
}: PageProps<"/admin/vyroba">) {
  await requireAdminPage();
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
  const open = Boolean(hoursFor(date, settings));
  const limited = plan.lines.filter(
    (l) => l.capacityLimited || l.finalQuantity > l.capacity,
  );
  const total = plan.lines.reduce((sum, l) => sum + l.finalQuantity, 0);

  return (
    <div>
      <PageHeader
        title="Výrobní plán"
        description={`Pečení pro vyzvednutí: ${formatLocalDate(date)}${date === current ? " (aktuální výroba)" : ""}`}
        actions={
          <>
            {[
              { label: "Aktuální výroba", target: current },
              { label: "Dnes", target: today },
              { label: "Zítra", target: tomorrow },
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
          <Badge tone="neutral">Uzavřeno po uzávěrce rezervací</Badge>
        ) : (
          <Badge tone="success">Otevřeno – přepočítává se automaticky</Badge>
        )}
        {plan.recalculatedAt && (
          <span>
            Poslední přepočet:{" "}
            {formatDateTime(plan.recalculatedAt, settings.timezone, true)}
          </span>
        )}
      </div>

      {limited.length > 0 && (
        <div className="mb-4">
          <Alert tone="warning">
            <span className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              Omezená kapacita: {limited.map((l) => l.productName).join(", ")}.
              Rezervace jsou zachovány, rezerva pro volný prodej je snížena.
            </span>
          </Alert>
        </div>
      )}

      {!open ? (
        <EmptyState>V tento den má pekárna zavřeno.</EmptyState>
      ) : plan.lines.length === 0 ? (
        <EmptyState>
          Plán pro tento den zatím nebyl spočítán. Spustí se automaticky s první
          rezervací, nebo použijte „Přepočítat“.
        </EmptyState>
      ) : (
        <Card className="print-plain overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-line text-left text-muted">
              <tr>
                <th className="px-4 py-3 font-medium">Produkt</th>
                <th className="px-4 py-3 text-right font-medium">
                  Rezervováno
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  Vypočtená rezerva
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  Ruční korekce
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  Upéct celkem
                </th>
                <th className="px-4 py-3 text-right font-medium">Kapacita</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {plan.lines.map((l) => (
                <tr key={l.productId}>
                  <td className="px-4 py-3 font-medium">{l.productName}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {l.reserved}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {l.appliedBuffer}
                    {l.appliedBuffer < l.calculatedBuffer && (
                      <span className="ml-1 text-xs text-warning">
                        (z {l.calculatedBuffer})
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
                        title="Kapacita nestačí"
                      >
                        <AlertTriangle
                          className="inline size-3.5"
                          aria-label="Kapacita nestačí"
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
                  Celkem kusů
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
        Upéct celkem = rezervováno + rezerva pro volný prodej (omezená
        kapacitou) + ruční korekce. Nikdy méně, než je rezervováno.
      </p>
    </div>
  );
}
