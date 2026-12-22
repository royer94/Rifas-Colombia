import { randomInt } from 'node:crypto';

export type NumberPair = [string, string];

export const COLOMBIAN_LOTTERIES = [
  'Lotería de Bogotá',
  'Lotería de Medellín',
  'Lotería del Valle',
  'Lotería de Cundinamarca',
  'Lotería de Boyacá',
  'Lotería del Tolima',
  'Lotería del Huila',
  'Lotería de Santander',
  'Lotería del Cauca',
  'Lotería de Manizales',
  'Lotería de la Cruz Roja',
  'Lotería del Quindío',
  'Lotería del Meta',
  'Chontico',
  'Dorado',
  'Culona',
  'Paisita',
  'Sinuano',
  'Astro',
  'Super Astro',
] as const;

export function normalizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function isValidTwoDigitNumber(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9]{2}$/.test(value);
}

export function isValidBoardSize(value: unknown): value is 50 | 100 | 1000 {
  return value === 50 || value === 100 || value === 1000;
}

export function isValidTicketNumberForBoard(value: unknown, boardSize: number): value is string {
  if (typeof value !== 'string') return false;
  if (boardSize === 1000) return /^[0-9]{3}$/.test(value);
  if (boardSize === 50) return /^[0-4][0-9]$/.test(value);
  return /^[0-9]{2}$/.test(value);
}

/**
 * Valida un número ganador de lotería para el tablero:
 * en tableros de 50 puestos (doble oportunidad), la lotería igual juega del 00 al 99.
 */
export function isValidWinningNumberForBoard(value: unknown, boardSize: number): value is string {
  if (typeof value !== 'string') return false;
  if (boardSize === 1000) return /^[0-9]{3}$/.test(value);
  return /^[0-9]{2}$/.test(value);
}

export function formatBoardNumber(index: number, boardSize: number): string {
  return String(index).padStart(boardSize === 1000 ? 3 : 2, '0');
}

export function generateRandomDoubleChancePairs(): NumberPair[] {
  const pool = Array.from({ length: 100 }, (_, i) => String(i).padStart(2, '0'));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  const pairs: NumberPair[] = [];
  for (let i = 0; i < 50; i++) {
    const a = pool[i * 2];
    const b = pool[i * 2 + 1];
    pairs.push(a < b ? [a, b] : [b, a]);
  }
  return pairs;
}

export function getDefaultDoubleChancePairs(): NumberPair[] {
  return Array.from({ length: 50 }, (_, i) => [
    String(i).padStart(2, '0'),
    String(i + 50).padStart(2, '0'),
  ]);
}

export function parseDoubleChancePairs(raw: unknown, boardSize: number): NumberPair[] | null {
  if (boardSize !== 50) return null;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length === 50) {
        const seen = new Set<string>();
        const out: NumberPair[] = [];
        for (const entry of parsed) {
          if (
            !Array.isArray(entry) ||
            entry.length !== 2 ||
            !isValidTwoDigitNumber(entry[0]) ||
            !isValidTwoDigitNumber(entry[1]) ||
            seen.has(entry[0]) ||
            seen.has(entry[1])
          ) {
            return getDefaultDoubleChancePairs();
          }
          seen.add(entry[0]);
          seen.add(entry[1]);
          out.push([entry[0], entry[1]]);
        }
        return out;
      }
    } catch {
      return getDefaultDoubleChancePairs();
    }
  }
  return getDefaultDoubleChancePairs();
}

export function getPairForSpot(
  pairs: NumberPair[] | null,
  spotNumber: string
): NumberPair | null {
  if (!pairs || !/^[0-4][0-9]$/.test(spotNumber)) return null;
  return pairs[Number(spotNumber)] ?? null;
}

export function findSpotForLotteryNumber(
  pairs: NumberPair[] | null,
  lotteryNumber: string | null | undefined
): string | null {
  if (!pairs || !lotteryNumber) return null;
  const idx = pairs.findIndex((p) => p[0] === lotteryNumber || p[1] === lotteryNumber);
  if (idx === -1) return null;
  return String(idx).padStart(2, '0');
}

export function calculateTotalCop(
  count: number,
  ticketPriceCop: number,
  comboCount?: number | null,
  comboPriceCop?: number | null
): number {
  if (count <= 0) return 0;
  if (comboCount && comboCount >= 2 && comboPriceCop && comboPriceCop > 0) {
    const combos = Math.floor(count / comboCount);
    const remainder = count % comboCount;
    return combos * comboPriceCop + remainder * ticketPriceCop;
  }
  return count * ticketPriceCop;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const hadPlus = trimmed.startsWith('+');
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  if (!hadPlus && digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  // Celular colombiano local de 10 dígitos sin indicativo (3XXXXXXXXX)
  if (!hadPlus && digits.length === 10 && digits.startsWith('3')) {
    return `+57${digits}`;
  }
  // Estándar internacional E.164: entre 8 y 15 dígitos iniciando entre 1 y 9
  if (!/^[1-9]\d{7,14}$/.test(digits)) {
    return null;
  }
  return `+${digits}`;
}

export function getPhoneLookupVariants(normalizedE164: string): string[] {
  const variants = [normalizedE164];
  if (normalizedE164.startsWith('+57') && normalizedE164.length === 13) {
    variants.push(normalizedE164.slice(3));
  } else if (normalizedE164.startsWith('+')) {
    variants.push(normalizedE164.slice(1));
  }
  return variants;
}

export function isValidEmail(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function isValidDateYmd(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

export function formatCop(amount: number): string {
  return '$' + Math.round(amount).toLocaleString('es-CO');
}

export function csvEscape(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  // Prevenir CSV formula injection en Excel (=, +, -, @, tab, cr)
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

const MAX_PRIZE_IMAGE_CHARS = 750_000;
const DATA_URL_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

export function validatePrizeImage(value: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: '' };
  }
  if (typeof value !== 'string') {
    return { ok: false, error: 'Formato de imagen inválido.' };
  }
  const trimmed = value.trim();
  if (trimmed === '') {
    return { ok: true, value: '' };
  }
  if (!DATA_URL_IMAGE_RE.test(trimmed)) {
    return { ok: false, error: 'La imagen debe ser PNG, JPG, WebP o GIF válido.' };
  }
  if (trimmed.length > MAX_PRIZE_IMAGE_CHARS) {
    return { ok: false, error: 'La imagen es demasiado pesada. Intenta con una imagen más liviana (máx. ~500 KB).' };
  }
  return { ok: true, value: trimmed };
}
