import { CurrencyCode } from '../types';

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  NGN: '₦',
  USD: '$',
  GBP: '£',
  GHS: '₵',
};

export function getCurrencySymbol(currency: CurrencyCode = 'NGN'): string {
  return CURRENCY_SYMBOLS[currency] || '₦';
}

/**
 * Convert a decimal monetary value (e.g. 1250.75) to integer minor units (125075).
 * Avoids IEEE-754 floating-point drift during totals, discounts, and adjustments.
 */
export function toMinorUnits(amount: number | string | null | undefined): number {
  if (amount === null || amount === undefined || amount === '') return 0;
  const cleaned = typeof amount === 'string' ? amount.replace(/,/g, '').trim() : String(amount);
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

/**
 * Convert integer minor units (125075) back to a normalized decimal number (1250.75).
 */
export function fromMinorUnits(minor: number): number {
  if (!Number.isFinite(minor)) return 0;
  return Math.round(minor) / 100;
}

/**
 * Sum multiple monetary amounts using integer minor-unit arithmetic.
 */
export function sumMoney(amounts: Array<number | string | null | undefined>): number {
  const totalMinor = amounts.reduce<number>((acc, val) => acc + toMinorUnits(val), 0);
  return fromMinorUnits(totalMinor);
}

/**
 * Subtract monetary amounts (base - deductions...) safely in minor units.
 */
export function subtractMoney(base: number, ...deductions: number[]): number {
  const baseMinor = toMinorUnits(base);
  const deductedMinor = deductions.reduce((acc, d) => acc + toMinorUnits(d), 0);
  return fromMinorUnits(baseMinor - deductedMinor);
}

/**
 * Parse a user-entered monetary string into a clean number rounded to 2 decimals, or null if invalid.
 */
export function parseMoneyInput(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const minor = toMinorUnits(cleaned);
  if (!Number.isFinite(minor)) return null;
  return fromMinorUnits(minor);
}

export function formatCurrency(amount: number, currency: CurrencyCode = 'NGN'): string {
  const symbol = getCurrencySymbol(currency);
  const minor = toMinorUnits(amount);
  const hasDecimals = minor % 100 !== 0;
  const normalized = fromMinorUnits(minor);
  const formatted = normalized.toLocaleString('en-NG', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
  return minor < 0 ? `-${symbol}${formatted.replace(/^-/, '')}` : `${symbol}${formatted}`;
}

export function formatExactCurrency(amount: number, currency: CurrencyCode = 'NGN'): string {
  const symbol = getCurrencySymbol(currency);
  const minor = toMinorUnits(amount);
  const normalized = fromMinorUnits(minor);
  const formatted = Math.abs(normalized).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return minor < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function formatCompactCurrency(amount: number, currency: CurrencyCode = 'NGN'): string {
  const symbol = getCurrencySymbol(currency);
  if (Math.abs(amount) >= 1_000_000) {
    return `${symbol}${(amount / 1_000_000).toFixed(2)}M`;
  }
  if (Math.abs(amount) >= 1_000) {
    return `${symbol}${(amount / 1_000).toFixed(0)}K`;
  }
  return `${symbol}${Math.round(amount).toLocaleString('en-NG')}`;
}

export function formatDate(dateString: string): string {
  if (!dateString) return '—';
  const parsed = new Date(dateString + (dateString.length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(parsed.getTime())) return dateString;
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatLongDate(dateString: string): string {
  if (!dateString) return '—';
  const parsed = new Date(dateString + (dateString.length === 10 ? 'T00:00:00' : ''));
  if (Number.isNaN(parsed.getTime())) return dateString;
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidEmail(email: string): boolean {
  if (!email.trim()) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isValidPhone(phone: string): boolean {
  if (!phone.trim()) return true;
  return /^[+\d][\d\s\-()]{6,20}$/.test(phone.trim());
}

export function isValidWebsiteUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (value: string | number) => {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? String(value) : '0';
    }
    let str = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
