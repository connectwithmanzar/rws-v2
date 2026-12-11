import type { PayPeriod } from '../../schemas/jobs';

/**
 * Conservative static FX multipliers to approximate USD/hour for local matching only.
 * Public cards always display the exact currency and period stated by the employer.
 */
const FX_TO_USD: Record<string, number> = {
  USD: 1.0,
  EUR: 1.08,
  GBP: 1.27,
  CAD: 0.73,
  AUD: 0.65,
  NZD: 0.6,
  CHF: 1.13,
  SGD: 0.75,
  SEK: 0.095,
  NOK: 0.093,
  DKK: 0.145,
  PLN: 0.25,
  INR: 0.012,
  BRL: 0.18,
  MXN: 0.052,
  PHP: 0.017,
  ZAR: 0.055,
  NGN: 0.00065,
  JPY: 0.0067,
};

export function currencyToUsdRate(currency: string | null | undefined): number {
  if (!currency) return 1.0;
  return FX_TO_USD[currency.toUpperCase()] ?? 1.0;
}

export function periodHoursEquivalent(period: PayPeriod | null | undefined): number | null {
  switch (period) {
    case 'hour':
      return 1;
    case 'day':
      return 8;
    case 'week':
      return 40;
    case 'month':
      return 173.33;
    case 'year':
      return 2080;
    case 'task':
    case 'project':
    case null:
    case undefined:
      return null;
    default: {
      const _exhaustive: never = period;
      return _exhaustive;
    }
  }
}

export function normalizePayToUsdHourly(
  amount: number | null,
  currency: string | null,
  period: PayPeriod | null,
): number | null {
  if (amount === null || !Number.isFinite(amount) || amount <= 0) return null;
  const hours = periodHoursEquivalent(period);
  if (hours === null) return null;
  const rate = currencyToUsdRate(currency);
  const hourly = (amount * rate) / hours;
  return Math.round(hourly * 100) / 100;
}
