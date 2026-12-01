/**
 * Customer home page at `/`.
 * HomePage() - shows the intro with links to online reservation and the AI receptionist, the reservation cutoff rule, opening hours and the catalog of available products.
 */
import Link from 'next/link';
import Image from 'next/image';
import { CalendarCheck, Phone } from 'lucide-react';
import { buttonClass, Card } from '@/components/ui';
import { formatCzk } from '@/lib/money';
import { listAvailableProducts } from '@/modules/products/repository';
import { allergenLabels } from '@/modules/products/types';
import { getBakerySettings } from '@/modules/settings/repository';
import { weekdayLabels, type OpeningHours } from '@/modules/settings/types';

export default async function HomePage() {
  const [settings, products] = await Promise.all([
    getBakerySettings(),
    listAvailableProducts(),
  ]);
  const cutoffText =
    settings.cutoffMode === 'previous_closing'
      ? 'nejpozději do zavírací doby v předchozí otevřený den'
      : settings.cutoffDaysBefore === 0 && settings.cutoffTime === '00:00'
        ? 'nejpozději do půlnoci před dnem vyzvednutí'
        : `nejpozději ${settings.cutoffDaysBefore === 0 ? 'v den vyzvednutí' : `${settings.cutoffDaysBefore} ${settings.cutoffDaysBefore === 1 ? 'den' : 'dny'} předem`} do ${settings.cutoffTime}`;

  return (
    <div className="space-y-12">
      <section className="grid gap-8 md:grid-cols-[1.4fr_1fr] md:items-start">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Čerstvé pečivo, připravené pro vás
          </h1>
          <p className="mt-3 max-w-xl text-muted">
            Objednete si pečivo předem a vyzvedněte si ho na prodejně. Platí se
            při vyzvednutí.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/rezervace" className={buttonClass('primary')}>
              <CalendarCheck className="size-4" aria-hidden /> Rezervovat online
            </Link>
            <Link href="/zavolat" className={buttonClass('secondary')}>
              <Phone className="size-4" aria-hidden /> Zavolat AI recepční
            </Link>
          </div>
          <p className="mt-4 text-sm text-muted">
            Rezervace přijímáme {cutoffText}, až {settings.maxDaysAhead} dní
            dopředu.
          </p>
        </div>
        <Card>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">
            Otevírací doba
          </h2>
          <dl className="space-y-1.5 text-sm">
            {(Object.keys(weekdayLabels) as (keyof OpeningHours)[]).map(
              (day) => {
                const hours = settings.openingHours[day];
                return (
                  <div key={day} className="flex justify-between gap-4">
                    <dt className="text-muted">{weekdayLabels[day]}</dt>
                    <dd>
                      {hours ? `${hours.open}–${hours.close}` : 'Zavřeno'}
                    </dd>
                  </div>
                );
              },
            )}
          </dl>
        </Card>
      </section>

      <section aria-labelledby="catalog">
        <h2 id="catalog" className="mb-4 text-xl font-semibold">
          Naše pečivo
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {products.map((product) => (
            <li key={product.id}>
              <Card className="flex h-full flex-col p-0">
                {product.imageUrl && (
                  <Image
                    src={product.imageUrl}
                    alt=""
                    width={400}
                    height={260}
                    className="h-36 w-full rounded-t-xl bg-accent-soft object-cover"
                    unoptimized
                  />
                )}
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-medium">{product.name}</h3>
                    <span className="shrink-0 text-sm font-semibold">
                      {formatCzk(product.priceMinor)}
                    </span>
                  </div>
                  <p className="mt-1 flex-1 text-sm text-muted">
                    {product.description}
                  </p>
                  {product.allergens.length > 0 && (
                    <p className="mt-3 text-xs text-muted">
                      Alergeny:{' '}
                      {product.allergens
                        .map((a) => allergenLabels[a])
                        .join(', ')}
                    </p>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
