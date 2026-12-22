import { Router } from 'express';
import { getDb } from '../db/connection.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { parseExtraPrizes, recordAuditLog } from '../services/audit.js';
import { releaseExpiredNumbers, releaseExpiredNumbersWithinTx } from '../services/expiration.js';
import {
  calculateTotalCop,
  findSpotForLotteryNumber,
  formatBoardNumber,
  getPairForSpot,
  getPhoneLookupVariants,
  isValidTicketNumberForBoard,
  normalizePhone,
  normalizeText,
  parseDoubleChancePairs,
  validatePrizeImage,
} from '../utils/validation.js';

export const publicRouter = Router();

const MAX_PENDING_PER_BUYER = Math.max(
  1,
  Number.parseInt(process.env.MAX_PENDING_PER_BUYER ?? '15', 10) || 15
);

const myTicketsLimiter = createRateLimiter({
  keyPrefix: 'pub-my-tickets',
  windowMs: 5 * 60 * 1000,
  max: 25,
  message: 'Demasiadas consultas seguidas. Espera un momento e intenta de nuevo.',
});

const proofLimiter = createRateLimiter({
  keyPrefix: 'pub-proof',
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: 'Has enviado varios comprobantes seguidos. Espera unos minutos e intenta de nuevo.',
});

const reserveLimiter = createRateLimiter({
  keyPrefix: 'pub-reserve',
  windowMs: 5 * 60 * 1000,
  max: 20,
  message: 'Demasiados intentos de apartado seguidos. Espera un momento e intenta de nuevo.',
});

interface PublicRaffleRow {
  id: number;
  admin_id: number;
  slug: string;
  name: string;
  description: string;
  draw_date: string;
  prize_text: string;
  prize_image: string;
  organizer_name: string;
  organizer_phone: string;
  admin_display_name: string;
  lottery_name: string;
  ticket_price_cop: number;
  board_size: number;
  number_pairs_json?: string | null;
  combo_count: number | null;
  combo_price_cop: number | null;
  payment_instructions: string;
  release_hours: number;
  status: 'draft' | 'active' | 'closed';
  winning_number: string | null;
  extra_prizes?: string | null;
  cancelled_reason?: string;
  cancelled_at?: string | null;
}

class ConflictError extends Error {
  takenNumbers: string[];
  constructor(message: string, takenNumbers: string[]) {
    super(message);
    this.takenNumbers = takenNumbers;
  }
}

class BadRequestError extends Error {}
class NotFoundError extends Error {}

function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const pgCode = (err as { code?: string }).code;
  if (pgCode === '23505') return true;
  if (err instanceof Error && err.message.includes('UNIQUE constraint failed')) return true;
  return false;
}

publicRouter.get('/raffles', async (req, res, next) => {
  try {
    const db = getDb();
    await releaseExpiredNumbers(db);

    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(48, Math.max(1, Number.parseInt(String(req.query.limit ?? '12'), 10) || 12));

    const totalRow = await db.queryOne<{ total: number | string }>(
      "SELECT COUNT(*) AS total FROM raffles WHERE status IN ('active', 'closed') AND cancelled_at IS NULL"
    );
    const total = Number(totalRow?.total ?? 0);

    const limitSql = hasPagination ? ' LIMIT ? OFFSET ?' : '';
    const queryParams = hasPagination ? [limit, (page - 1) * limit] : [];

    const rows = await db.query<{
      id: number;
      slug: string;
      name: string;
      description: string;
      draw_date: string;
      prize_text: string;
      prize_image: string;
      organizer_name: string;
      organizer_phone: string;
      admin_display_name: string;
      lottery_name: string;
      ticket_price_cop: number;
      board_size: number;
      combo_count: number | null;
      combo_price_cop: number | null;
      status: 'active' | 'closed';
      winning_number: string | null;
      extra_prizes: string | null;
      pending_count: number | string;
      paid_count: number | string;
    }>(
      `SELECT r.id, r.slug, r.name, r.description, r.draw_date, r.prize_text, r.prize_image,
              r.organizer_name, r.organizer_phone, MAX(a.display_name) AS admin_display_name,
              r.lottery_name, r.ticket_price_cop, r.board_size, r.combo_count, r.combo_price_cop,
              r.status, r.winning_number, r.extra_prizes,
              SUM(CASE WHEN rn.status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
              SUM(CASE WHEN rn.status = 'paid' THEN 1 ELSE 0 END) AS paid_count
       FROM raffles r
       JOIN admins a ON a.id = r.admin_id
       LEFT JOIN raffle_numbers rn ON rn.raffle_id = r.id
       WHERE r.status IN ('active', 'closed') AND r.cancelled_at IS NULL
       GROUP BY r.id
       ORDER BY CASE WHEN r.status = 'active' THEN 0 ELSE 1 END, r.draw_date ASC, r.id DESC${limitSql}`,
      queryParams
    );

    const totalPages = hasPagination ? Math.max(1, Math.ceil(total / limit)) : 1;

    res.json({
      raffles: rows.map((r) => {
        const pending = Number(r.pending_count ?? 0);
        const paid = Number(r.paid_count ?? 0);
        const boardSize = Number(r.board_size ?? 100);
        return {
          id: Number(r.id),
          slug: r.slug,
          name: r.name,
          description: r.description,
          drawDate: r.draw_date,
          prizeText: r.prize_text,
          prizeImage: r.prize_image ?? '',
          organizerName: (r.organizer_name || r.admin_display_name || '').trim(),
          organizerPhone: r.organizer_phone ?? '',
          lotteryName: r.lottery_name,
          ticketPriceCop: Number(r.ticket_price_cop),
          boardSize,
          comboCount: r.combo_count !== null ? Number(r.combo_count) : null,
          comboPriceCop: r.combo_price_cop !== null ? Number(r.combo_price_cop) : null,
          status: r.status,
          winningNumber: r.winning_number,
          extraPrizes: parseExtraPrizes(r.extra_prizes),
          counts: {
            available: Math.max(0, boardSize - pending - paid),
            pending,
            paid,
          },
        };
      }),
      pagination: {
        page: hasPagination ? page : 1,
        limit: hasPagination ? limit : total || 12,
        total,
        totalPages,
      },
    });
  } catch (err) {
    next(err);
  }
});

publicRouter.get('/raffles/:slug/og-image', async (req, res, next) => {
  try {
    const slug = normalizeText(req.params.slug, 80).toLowerCase();
    if (!slug) {
      res.status(404).end();
      return;
    }

    const db = getDb();
    const row = await db.queryOne<{ prize_image: string }>(
      "SELECT prize_image FROM raffles WHERE slug = ? AND status != 'draft'",
      [slug]
    );
    const dataUrl = row?.prize_image ?? '';
    const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(404).end();
      return;
    }

    const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    const buf = Buffer.from(match[2], 'base64');
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

publicRouter.get('/raffles/:slug', async (req, res, next) => {
  try {
    const slug = normalizeText(req.params.slug, 80).toLowerCase();
    if (!slug) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }

    const db = getDb();
    const raffle = await db.queryOne<PublicRaffleRow>(
      `SELECT r.id, r.admin_id, r.slug, r.name, r.description, r.draw_date, r.prize_text, r.prize_image,
              r.organizer_name, r.organizer_phone, a.display_name AS admin_display_name,
              r.lottery_name, r.ticket_price_cop, r.board_size, r.number_pairs_json,
              r.combo_count, r.combo_price_cop,
              r.payment_instructions, r.release_hours, r.status, r.winning_number, r.extra_prizes,
              r.cancelled_reason, r.cancelled_at
       FROM raffles r
       JOIN admins a ON a.id = r.admin_id
       WHERE r.slug = ? AND r.status != 'draft'`,
      [slug]
    );

    if (!raffle) {
      res.status(404).json({ error: 'No encontramos esta rifa o aún no está publicada.' });
      return;
    }

    const raffleId = Number(raffle.id);
    const boardSize = Number(raffle.board_size ?? 100);
    const numberPairs = parseDoubleChancePairs(raffle.number_pairs_json, boardSize);
    await releaseExpiredNumbers(db, raffleId);

    if (req.query.poll !== '1') {
      await db.execute('UPDATE raffles SET views_count = views_count + 1 WHERE id = ?', [raffleId]);
    }

    const sellerCodeParam = normalizeText(req.query.v, 30).toUpperCase();
    let activeSeller: { code: string; name: string } | null = null;
    if (sellerCodeParam) {
      const sellerRow = await db.queryOne<{ code: string; name: string }>(
        'SELECT code, name FROM raffle_sellers WHERE raffle_id = ? AND upper(code) = ?',
        [raffleId, sellerCodeParam]
      );
      if (sellerRow) {
        activeSeller = { code: sellerRow.code, name: sellerRow.name };
      }
    }

    const takenRows = await db.query<{ number: string; status: 'pending' | 'paid' }>(
      'SELECT number, status FROM raffle_numbers WHERE raffle_id = ?',
      [raffleId]
    );

    const statusByNumber = new Map<string, 'pending' | 'paid'>();
    let pendingCount = 0;
    let paidCount = 0;

    for (const row of takenRows) {
      statusByNumber.set(row.number, row.status);
      if (row.status === 'pending') pendingCount += 1;
      else paidCount += 1;
    }

    const numbers = Array.from({ length: boardSize }, (_, i) => {
      const num = formatBoardNumber(i, boardSize);
      return {
        number: num,
        pair: getPairForSpot(numberPairs, num),
        status: statusByNumber.get(num) ?? 'available',
      };
    });

    const winningSpot =
      raffle.winning_number && boardSize === 50
        ? findSpotForLotteryNumber(numberPairs, raffle.winning_number)
        : raffle.winning_number;

    let winnerName: string | null = null;
    let winnerStatus: 'paid' | 'pending' | 'unclaimed' | null = null;

    if (raffle.status === 'closed' && winningSpot) {
      const winnerRow = await db.queryOne<{ status: 'pending' | 'paid'; full_name: string }>(
        `SELECT rn.status, b.full_name
         FROM raffle_numbers rn
         JOIN buyers b ON b.id = rn.buyer_id
         WHERE rn.raffle_id = ? AND rn.number = ?`,
        [raffleId, winningSpot]
      );

      if (!winnerRow) {
        winnerStatus = 'unclaimed';
      } else if (winnerRow.status === 'paid') {
        winnerStatus = 'paid';
        winnerName = winnerRow.full_name;
      } else {
        winnerStatus = 'pending';
        winnerName = winnerRow.full_name;
      }
    }

    res.json({
      raffle: {
        id: raffleId,
        slug: raffle.slug,
        name: raffle.name,
        description: raffle.description,
        drawDate: raffle.draw_date,
        prizeText: raffle.prize_text,
        prizeImage: raffle.prize_image ?? '',
        organizerName: (raffle.organizer_name || raffle.admin_display_name || '').trim(),
        organizerPhone: raffle.organizer_phone ?? '',
        lotteryName: raffle.lottery_name,
        ticketPriceCop: Number(raffle.ticket_price_cop),
        boardSize,
        numberPairs,
        comboCount: raffle.combo_count !== null ? Number(raffle.combo_count) : null,
        comboPriceCop: raffle.combo_price_cop !== null ? Number(raffle.combo_price_cop) : null,
        paymentInstructions: raffle.payment_instructions,
        releaseHours: Number(raffle.release_hours),
        status: raffle.status,
        winningNumber: raffle.winning_number,
        winningSpot,
        extraPrizes: parseExtraPrizes(raffle.extra_prizes),
        isCancelled: Boolean(raffle.cancelled_at),
        cancelledReason: raffle.cancelled_reason ?? '',
        cancelledAt: raffle.cancelled_at ?? null,
        winnerName,
        winnerStatus,
      },
      seller: activeSeller,
      numbers,
      counts: {
        available: Math.max(0, boardSize - pendingCount - paidCount),
        pending: pendingCount,
        paid: paidCount,
      },
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

publicRouter.post('/raffles/:slug/my-tickets', myTicketsLimiter, async (req, res, next) => {
  try {
    const slug = normalizeText(req.params.slug, 80).toLowerCase();
    const phone = normalizePhone(req.body?.phone);

    if (!slug) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (!phone) {
      res.status(400).json({
        error:
          'Ingresa un celular o WhatsApp válido (ej: 3001234567 en Colombia o +1 3055550199 con indicativo de tu país).',
      });
      return;
    }

    const db = getDb();
    const raffle = await db.queryOne<{
      id: number;
      ticket_price_cop: number;
      combo_count: number | null;
      combo_price_cop: number | null;
      status: string;
    }>(
      `SELECT id, ticket_price_cop, combo_count, combo_price_cop, status
       FROM raffles
       WHERE slug = ? AND status != 'draft'`,
      [slug]
    );

    if (!raffle) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }

    const raffleId = Number(raffle.id);
    await releaseExpiredNumbers(db, raffleId);

    const phoneVariants = getPhoneLookupVariants(phone);
    const phonePlaceholders = phoneVariants.map(() => '?').join(',');
    const rows = await db.query<{
      number: string;
      status: 'pending' | 'paid';
      reserved_at: string;
      expires_at: string | null;
      paid_at: string | null;
      payment_proof: string | null;
      full_name: string;
    }>(
      `SELECT rn.number, rn.status, rn.reserved_at, rn.expires_at, rn.paid_at, rn.payment_proof, b.full_name
       FROM raffle_numbers rn
       JOIN buyers b ON b.id = rn.buyer_id
       WHERE rn.raffle_id = ? AND b.phone IN (${phonePlaceholders})
       ORDER BY rn.number ASC`,
      [raffleId, ...phoneVariants]
    );

    if (rows.length === 0) {
      res.json({ found: false, tickets: [], buyerName: '', totalCop: 0 });
      return;
    }

    const ticketPriceCop = Number(raffle.ticket_price_cop);
    const comboCount = raffle.combo_count !== null ? Number(raffle.combo_count) : null;
    const comboPriceCop = raffle.combo_price_cop !== null ? Number(raffle.combo_price_cop) : null;

    res.json({
      found: true,
      buyerName: rows[0].full_name,
      tickets: rows.map((r) => ({
        number: r.number,
        status: r.status,
        reservedAt: r.reserved_at,
        expiresAt: r.expires_at,
        paidAt: r.paid_at,
        hasProof: Boolean(r.payment_proof),
      })),
      totalCop: calculateTotalCop(rows.length, ticketPriceCop, comboCount, comboPriceCop),
    });
  } catch (err) {
    next(err);
  }
});

publicRouter.post('/raffles/:slug/proof', proofLimiter, async (req, res, next) => {
  try {
    const slug = normalizeText(req.params.slug, 80).toLowerCase();
    const phone = normalizePhone(req.body?.phone);
    const requestedNumbers: string[] = Array.isArray(req.body?.numbers)
      ? req.body.numbers.filter((n: unknown): n is string => typeof n === 'string')
      : [];

    if (!slug) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (!phone) {
      res.status(400).json({ error: 'Ingresa el celular o WhatsApp con el que apartaste.' });
      return;
    }

    const proofCheck = validatePrizeImage(req.body?.paymentProof);
    if (!proofCheck.ok) {
      res.status(400).json({ error: proofCheck.error });
      return;
    }
    if (!proofCheck.value) {
      res.status(400).json({ error: 'Adjunta una imagen del comprobante de pago.' });
      return;
    }

    const db = getDb();
    const raffle = await db.queryOne<{ id: number; status: string }>(
      "SELECT id, status FROM raffles WHERE slug = ? AND status != 'draft'",
      [slug]
    );
    if (!raffle) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }

    const raffleId = Number(raffle.id);
    await releaseExpiredNumbers(db, raffleId);

    const phoneVariants = getPhoneLookupVariants(phone);
    const phonePlaceholders = phoneVariants.map(() => '?').join(',');
    const rows = await db.query<{ id: number; number: string; full_name: string }>(
      `SELECT rn.id, rn.number, b.full_name
       FROM raffle_numbers rn
       JOIN buyers b ON b.id = rn.buyer_id
       WHERE rn.raffle_id = ? AND rn.status = 'pending' AND b.phone IN (${phonePlaceholders})
       ORDER BY rn.number ASC`,
      [raffleId, ...phoneVariants]
    );

    const targetRows =
      requestedNumbers.length > 0
        ? rows.filter((r) => requestedNumbers.includes(r.number))
        : rows;

    if (targetRows.length === 0) {
      res.status(404).json({
        error: 'No encontramos números pendientes de pago asociados a ese celular.',
      });
      return;
    }

    const ids = targetRows.map((r) => Number(r.id));
    const idPlaceholders = ids.map(() => '?').join(',');
    await db.execute(
      `UPDATE raffle_numbers SET payment_proof = ? WHERE id IN (${idPlaceholders})`,
      [proofCheck.value, ...ids]
    );

    const updatedNumbers = targetRows.map((r) => r.number);
    await recordAuditLog(db, {
      raffleId,
      actorName: targetRows[0].full_name,
      action: 'proof',
      details: `Adjuntó comprobante de pago para ${updatedNumbers.join(', ')}.`,
    });

    res.json({ ok: true, updatedNumbers });
  } catch (err) {
    next(err);
  }
});

publicRouter.post('/raffles/:slug/reserve', reserveLimiter, async (req, res) => {
  const slug = normalizeText(req.params.slug, 80).toLowerCase();
  const rawNumbers: unknown[] = Array.isArray(req.body?.numbers) ? req.body.numbers : [];
  const fullName = normalizeText(req.body?.fullName, 100);
  const phone = normalizePhone(req.body?.phone);
  const address = normalizeText(req.body?.address, 200);
  const sellerCode = normalizeText(req.body?.sellerCode, 30).toUpperCase();
  const proofCheck = validatePrizeImage(req.body?.paymentProof);

  if (!slug) {
    res.status(404).json({ error: 'Rifa no encontrada.' });
    return;
  }

  if (!proofCheck.ok) {
    res.status(400).json({ error: proofCheck.error });
    return;
  }

  if (fullName.length < 3) {
    res.status(400).json({ error: 'Ingresa tu nombre completo (mínimo 3 caracteres).' });
    return;
  }

  if (!phone) {
    res.status(400).json({
      error:
        'Ingresa un celular o WhatsApp válido (ej: 3001234567 en Colombia o +1 3055550199 con indicativo de tu país).',
    });
    return;
  }

  const db = getDb();

  try {
    const result = await db.withTransaction(async (tx) => {
      const lockSuffix = tx.dialect === 'postgres' ? ' FOR UPDATE' : '';
      const raffle = await tx.queryOne<{
        id: number;
        admin_id: number;
        slug: string;
        name: string;
        draw_date: string;
        prize_text: string;
        organizer_name: string;
        organizer_phone: string;
        lottery_name: string;
        ticket_price_cop: number;
        board_size: number;
        combo_count: number | null;
        combo_price_cop: number | null;
        payment_instructions: string;
        release_hours: number;
        status: 'draft' | 'active' | 'closed';
        cancelled_at: string | null;
      }>(
        `SELECT id, admin_id, slug, name, draw_date, prize_text, organizer_name, organizer_phone,
                lottery_name, ticket_price_cop, board_size, combo_count, combo_price_cop,
                payment_instructions, release_hours, status, cancelled_at
         FROM raffles
         WHERE slug = ?${lockSuffix}`,
        [slug]
      );

      if (!raffle || raffle.status === 'draft') {
        throw new NotFoundError('No encontramos esta rifa o aún no está publicada.');
      }

      if (raffle.cancelled_at) {
        throw new BadRequestError('Esta rifa fue cancelada por el organizador y no acepta más apartados.');
      }

      if (raffle.status !== 'active') {
        throw new BadRequestError('Esta rifa ya está cerrada y no acepta más apartados.');
      }

      const boardSize = Number(raffle.board_size ?? 100);
      const uniqueNumbers: string[] = Array.from(
        new Set(
          rawNumbers.filter((n): n is string => isValidTicketNumberForBoard(n, boardSize))
        )
      ).sort();

      if (uniqueNumbers.length === 0 || uniqueNumbers.length !== rawNumbers.length) {
        throw new BadRequestError('Selecciona al menos un número válido para este tablero.');
      }

      const raffleId = Number(raffle.id);
      const releaseHours = Number(raffle.release_hours);
      const ticketPriceCop = Number(raffle.ticket_price_cop);
      const comboCount = raffle.combo_count !== null ? Number(raffle.combo_count) : null;
      const comboPriceCop = raffle.combo_price_cop !== null ? Number(raffle.combo_price_cop) : null;
      const now = new Date();
      const nowIso = now.toISOString();

      await releaseExpiredNumbersWithinTx(tx, raffleId);

      // Evita acaparamiento: máximo de números pendientes simultáneos por comprador
      const phoneVariants = getPhoneLookupVariants(phone);
      const phonePlaceholders = phoneVariants.map(() => '?').join(',');
      const pendingByPhoneRow = await tx.queryOne<{ total: number | string }>(
        `SELECT COUNT(*) AS total
         FROM raffle_numbers rn
         JOIN buyers b ON b.id = rn.buyer_id
         WHERE rn.raffle_id = ? AND rn.status = 'pending' AND b.phone IN (${phonePlaceholders})`,
        [raffleId, ...phoneVariants]
      );
      const currentPending = Number(pendingByPhoneRow?.total ?? 0);
      if (currentPending + uniqueNumbers.length > MAX_PENDING_PER_BUYER) {
        throw new BadRequestError(
          `Puedes tener máximo ${MAX_PENDING_PER_BUYER} números pendientes de pago al mismo tiempo en esta rifa.`
        );
      }

      const placeholders = uniqueNumbers.map(() => '?').join(',');
      const alreadyTaken = await tx.query<{ number: string }>(
        `SELECT number FROM raffle_numbers
         WHERE raffle_id = ? AND number IN (${placeholders})
         ORDER BY number ASC`,
        [raffleId, ...uniqueNumbers]
      );

      if (alreadyTaken.length > 0) {
        const takenList = alreadyTaken.map((r) => r.number);
        const msg =
          takenList.length === 1
            ? `El número ${takenList[0]} ya fue tomado, elige otro.`
            : `Los números ${takenList.join(', ')} ya fueron tomados, elige otros.`;
        throw new ConflictError(msg, takenList);
      }

      let sellerId: number | null = null;
      let sellerName: string | null = null;
      if (sellerCode) {
        const sellerRow = await tx.queryOne<{ id: number; name: string }>(
          'SELECT id, name FROM raffle_sellers WHERE raffle_id = ? AND upper(code) = ?',
          [raffleId, sellerCode]
        );
        if (sellerRow) {
          sellerId = Number(sellerRow.id);
          sellerName = sellerRow.name;
        }
      }

      const buyerId = await tx.insertReturningId(
        `INSERT INTO buyers (raffle_id, full_name, phone, address, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [raffleId, fullName, phone, address, nowIso]
      );

      const expiresAtIso = new Date(now.getTime() + releaseHours * 60 * 60 * 1000).toISOString();
      for (const num of uniqueNumbers) {
        await tx.execute(
          `INSERT INTO raffle_numbers (raffle_id, number, buyer_id, status, payment_method, payment_proof, seller_id, reserved_at, expires_at, paid_at)
           VALUES (?, ?, ?, 'pending', '', ?, ?, ?, ?, NULL)`,
          [raffleId, num, buyerId, proofCheck.value, sellerId, nowIso, expiresAtIso]
        );
      }

      const sellerSuffix = sellerName ? ` (vendedor: ${sellerName})` : '';
      const proofSuffix = proofCheck.value ? ' con comprobante adjunto' : '';
      await recordAuditLog(tx, {
        raffleId,
        actorName: fullName,
        action: 'reserve',
        details: `Apartó ${uniqueNumbers.join(', ')}${proofSuffix}${sellerSuffix}.`,
      });

      let resolvedOrganizerName = (raffle.organizer_name || '').trim();
      if (!resolvedOrganizerName) {
        const adminRow = await tx.queryOne<{ display_name: string }>(
          'SELECT display_name FROM admins WHERE id = ?',
          [raffle.admin_id]
        );
        resolvedOrganizerName = adminRow?.display_name?.trim() || '';
      }

      const totalCop = calculateTotalCop(
        uniqueNumbers.length,
        ticketPriceCop,
        comboCount,
        comboPriceCop
      );

      return {
        reservation: {
          raffleName: raffle.name,
          raffleSlug: raffle.slug,
          drawDate: raffle.draw_date,
          prizeText: raffle.prize_text,
          organizerName: resolvedOrganizerName,
          organizerPhone: raffle.organizer_phone ?? '',
          lotteryName: raffle.lottery_name,
          numbers: uniqueNumbers,
          ticketPriceCop,
          totalCop,
          releaseHours,
          expiresAt: expiresAtIso,
          paymentInstructions: raffle.payment_instructions,
          buyerName: fullName,
          buyerPhone: phone,
          hasProof: Boolean(proofCheck.value),
          sellerName,
        },
      };
    });

    res.status(201).json(result);
  } catch (err) {
    if (err instanceof NotFoundError) {
      res.status(404).json({ error: err.message });
      return;
    }
    if (err instanceof BadRequestError) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof ConflictError) {
      res.status(409).json({ error: err.message, takenNumbers: err.takenNumbers });
      return;
    }
    if (isUniqueConstraintError(err)) {
      res.status(409).json({
        error: 'Uno de los números que elegiste acaba de ser tomado por otra persona. Elige otro.',
        takenNumbers: [],
      });
      return;
    }
    console.error('Error al reservar números:', err);
    res.status(500).json({ error: 'Ocurrió un error al apartar tus números. Intenta de nuevo.' });
  }
});
