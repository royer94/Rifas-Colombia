import type { DbExecutor } from '../db/connection.js';
import { isValidDateYmd, isValidWinningNumberForBoard, normalizeText } from '../utils/validation.js';

export interface ExtraPrize {
  id: string;
  title: string;
  drawDate: string;
  winningNumber: string | null;
}

export function parseExtraPrizes(raw: unknown): ExtraPrize[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => ({
        id: typeof item.id === 'string' && item.id ? item.id : `sec-${idx + 1}`,
        title: typeof item.title === 'string' ? item.title : '',
        drawDate: typeof item.drawDate === 'string' ? item.drawDate : '',
        winningNumber: typeof item.winningNumber === 'string' ? item.winningNumber : null,
      }))
      .filter((p) => p.title.trim().length > 0);
  } catch {
    return [];
  }
}

export function validateExtraPrizes(
  input: unknown,
  boardSize: number
): { ok: true; value: ExtraPrize[] } | { ok: false; error: string } {
  if (input === undefined || input === null) {
    return { ok: true, value: [] };
  }
  if (!Array.isArray(input)) {
    return { ok: false, error: 'Formato inválido de premios adicionales.' };
  }
  if (input.length > 10) {
    return { ok: false, error: 'Puedes agregar máximo 10 premios adicionales.' };
  }

  const out: ExtraPrize[] = [];
  for (let i = 0; i < input.length; i++) {
    const item = input[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const title = normalizeText(item.title, 150);
    if (!title) continue;
    const drawDate = normalizeText(item.drawDate, 10);
    if (drawDate && !isValidDateYmd(drawDate)) {
      return { ok: false, error: `Fecha inválida en el premio adicional "${title}".` };
    }
    const rawWin = item.winningNumber;
    let winningNumber: string | null = null;
    if (typeof rawWin === 'string' && rawWin.trim()) {
      if (!isValidWinningNumberForBoard(rawWin.trim(), boardSize)) {
        return { ok: false, error: `Número ganador inválido en el premio "${title}".` };
      }
      winningNumber = rawWin.trim();
    }
    const id =
      typeof item.id === 'string' && /^[a-zA-Z0-9_-]{2,32}$/.test(item.id)
        ? item.id
        : `sec-${i + 1}`;
    out.push({ id, title, drawDate, winningNumber });
  }

  return { ok: true, value: out };
}

export async function recordAuditLog(
  db: DbExecutor,
  params: {
    raffleId: number;
    actorName: string;
    action: string;
    details: string;
  }
): Promise<void> {
  await db.execute(
    `INSERT INTO raffle_audit_logs (raffle_id, actor_name, action, details, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [
      params.raffleId,
      params.actorName.slice(0, 100),
      params.action.slice(0, 40),
      params.details.slice(0, 500),
      new Date().toISOString(),
    ]
  );
}
