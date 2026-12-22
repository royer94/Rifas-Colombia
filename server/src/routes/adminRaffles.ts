import { Router } from 'express';
import { getDb } from '../db/connection.js';
import { requireAdmin } from '../middleware/auth.js';
import {
  parseExtraPrizes,
  recordAuditLog,
  validateExtraPrizes,
} from '../services/audit.js';
import { releaseExpiredNumbers, releaseExpiredNumbersWithinTx } from '../services/expiration.js';
import {
  calculateTotalCop,
  csvEscape,
  findSpotForLotteryNumber,
  formatBoardNumber,
  generateRandomDoubleChancePairs,
  getPairForSpot,
  isValidBoardSize,
  isValidDateYmd,
  isValidTicketNumberForBoard,
  isValidWinningNumberForBoard,
  normalizePhone,
  normalizeText,
  parseDoubleChancePairs,
  slugify,
  validatePrizeImage,
} from '../utils/validation.js';

export const adminRafflesRouter = Router();

adminRafflesRouter.use(requireAdmin);

interface RaffleDbRow {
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
  views_count?: number;
  extra_prizes?: string | null;
  cancelled_reason?: string;
  cancelled_at?: string | null;
  is_archived?: number;
  created_at: string;
  updated_at: string;
}

function toAdminRaffleDto(r: RaffleDbRow) {
  const boardSize = Number(r.board_size ?? 100);
  return {
    id: Number(r.id),
    slug: r.slug,
    name: r.name,
    description: r.description,
    drawDate: r.draw_date,
    prizeText: r.prize_text,
    prizeImage: r.prize_image ?? '',
    organizerName: r.organizer_name ?? '',
    organizerPhone: r.organizer_phone ?? '',
    lotteryName: r.lottery_name,
    ticketPriceCop: Number(r.ticket_price_cop),
    boardSize,
    numberPairs: parseDoubleChancePairs(r.number_pairs_json, boardSize),
    comboCount: r.combo_count !== null && r.combo_count !== undefined ? Number(r.combo_count) : null,
    comboPriceCop:
      r.combo_price_cop !== null && r.combo_price_cop !== undefined
        ? Number(r.combo_price_cop)
        : null,
    paymentInstructions: r.payment_instructions,
    releaseHours: Number(r.release_hours),
    status: r.status,
    winningNumber: r.winning_number,
    viewsCount: Number(r.views_count ?? 0),
    extraPrizes: parseExtraPrizes(r.extra_prizes),
    isCancelled: Boolean(r.cancelled_at),
    cancelledReason: r.cancelled_reason ?? '',
    cancelledAt: r.cancelled_at ?? null,
    isArchived: Boolean(r.is_archived),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

async function getOwnedRaffle(raffleId: number, adminId: number): Promise<RaffleDbRow | null> {
  if (!Number.isInteger(raffleId) || raffleId <= 0) return null;
  const db = getDb();
  const row = await db.queryOne<RaffleDbRow>(
    'SELECT * FROM raffles WHERE id = ? AND admin_id = ?',
    [raffleId, adminId]
  );
  return row ?? null;
}

function parseRafflePayload(body: Record<string, unknown>) {
  const name = normalizeText(body?.name, 120);
  const description = normalizeText(body?.description, 2000);
  const drawDate = normalizeText(body?.drawDate, 10);
  const prizeText = normalizeText(body?.prizeText, 300);
  const lotteryName = normalizeText(body?.lotteryName, 100);
  const ticketPriceCop = Number(body?.ticketPriceCop);
  const boardSize = body?.boardSize === undefined ? 100 : Number(body.boardSize);
  const rawComboCount =
    body?.comboCount === undefined || body?.comboCount === null || body?.comboCount === ''
      ? null
      : Number(body.comboCount);
  const rawComboPrice =
    body?.comboPriceCop === undefined || body?.comboPriceCop === null || body?.comboPriceCop === ''
      ? null
      : Number(body.comboPriceCop);
  const paymentInstructions = normalizeText(body?.paymentInstructions, 2000);
  const releaseHours = body?.releaseHours === undefined ? 24 : Number(body.releaseHours);
  const status = typeof body?.status === 'string' ? body.status : 'active';
  const rawSlug = typeof body?.slug === 'string' ? slugify(body.slug) : '';
  const imageCheck = validatePrizeImage(body?.prizeImage);
  const organizerName = normalizeText(body?.organizerName, 100);
  const rawOrganizerPhone = normalizeText(body?.organizerPhone, 20);
  const organizerPhone = normalizePhone(rawOrganizerPhone);

  if (organizerName.length < 3) {
    return {
      error: 'Ingresa el nombre del organizador visible (mínimo 3 caracteres).',
    };
  }
  if (!organizerPhone) {
    return {
      error:
        'Ingresa el WhatsApp del organizador (ej: 3001234567 en Colombia o +1 3055550199 con indicativo).',
    };
  }

  if (name.length < 3) {
    return { error: 'El nombre de la rifa debe tener al menos 3 caracteres.' };
  }
  if (!isValidDateYmd(drawDate)) {
    return { error: 'Selecciona una fecha de sorteo válida.' };
  }
  if (prizeText.length < 2) {
    return { error: 'Escribe el premio de la rifa.' };
  }
  if (!imageCheck.ok) {
    return { error: imageCheck.error };
  }
  if (lotteryName.length < 2) {
    return { error: 'Selecciona o escribe el nombre de la lotería.' };
  }
  if (!Number.isInteger(ticketPriceCop) || ticketPriceCop < 1000 || ticketPriceCop > 50_000_000) {
    return { error: 'El valor por número debe ser un número entero desde $1.000 COP.' };
  }
  if (!isValidBoardSize(boardSize)) {
    return { error: 'El tamaño del tablero debe ser 50, 100 o 1000 números.' };
  }
  if ((rawComboCount !== null && rawComboPrice === null) || (rawComboCount === null && rawComboPrice !== null)) {
    return { error: 'Para activar una promoción en combo, indica tanto la cantidad como el precio del combo.' };
  }
  if (rawComboCount !== null && rawComboPrice !== null) {
    if (!Number.isInteger(rawComboCount) || rawComboCount < 2 || rawComboCount > 50) {
      return { error: 'La cantidad del combo debe estar entre 2 y 50 números.' };
    }
    if (
      !Number.isInteger(rawComboPrice) ||
      rawComboPrice < 1000 ||
      rawComboPrice >= rawComboCount * ticketPriceCop
    ) {
      return {
        error: 'El precio del combo debe ser al menos $1.000 COP y menor al precio normal sumado.',
      };
    }
  }
  if (paymentInstructions.length < 5) {
    return { error: 'Escribe las instrucciones de pago (Nequi, Daviplata, cuenta, llave, etc.).' };
  }
  if (!Number.isInteger(releaseHours) || releaseHours < 1 || releaseHours > 720) {
    return { error: 'Las horas para liberar números deben estar entre 1 y 720.' };
  }
  if (!['draft', 'active', 'closed'].includes(status)) {
    return { error: 'Estado de rifa inválido.' };
  }

  const extraCheck = validateExtraPrizes(body?.extraPrizes, boardSize);
  if (!extraCheck.ok) {
    return { error: extraCheck.error };
  }

  return {
    data: {
      name,
      description,
      drawDate,
      prizeText,
      prizeImage: imageCheck.value,
      organizerName,
      organizerPhone: organizerPhone || '',
      lotteryName,
      ticketPriceCop,
      boardSize,
      comboCount: rawComboCount,
      comboPriceCop: rawComboPrice,
      paymentInstructions,
      releaseHours,
      status: status as 'draft' | 'active' | 'closed',
      customSlug: rawSlug,
      extraPrizesJson: JSON.stringify(extraCheck.value),
    },
  };
}

async function generateUniqueSlug(baseName: string, excludeRaffleId?: number): Promise<string> {
  const db = getDb();
  const base = slugify(baseName) || 'rifa';
  let candidate = base;
  let counter = 2;

  while (true) {
    const existing = excludeRaffleId
      ? await db.queryOne<{ id: number }>('SELECT id FROM raffles WHERE slug = ? AND id != ?', [
          candidate,
          excludeRaffleId,
        ])
      : await db.queryOne<{ id: number }>('SELECT id FROM raffles WHERE slug = ?', [candidate]);
    if (!existing) return candidate;
    candidate = `${base}-${counter}`;
    counter += 1;
  }
}

adminRafflesRouter.get('/', async (req, res, next) => {
  try {
    const db = getDb();
    await releaseExpiredNumbers(db);

    const hasPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const showArchived = req.query.archived === '1' ? 1 : 0;
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(48, Math.max(1, Number.parseInt(String(req.query.limit ?? '10'), 10) || 10));

    const totalRow = await db.queryOne<{ total: number | string }>(
      'SELECT COUNT(*) AS total FROM raffles WHERE admin_id = ? AND is_archived = ?',
      [req.admin!.id, showArchived]
    );
    const total = Number(totalRow?.total ?? 0);

    const limitSql = hasPagination ? ' LIMIT ? OFFSET ?' : '';
    const queryParams = hasPagination
      ? [req.admin!.id, showArchived, limit, (page - 1) * limit]
      : [req.admin!.id, showArchived];

    const rows = await db.query<
      RaffleDbRow & { pending_count: number | string; paid_count: number | string }
    >(
      `SELECT r.*,
              SUM(CASE WHEN rn.status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
              SUM(CASE WHEN rn.status = 'paid' THEN 1 ELSE 0 END) AS paid_count
       FROM raffles r
       LEFT JOIN raffle_numbers rn ON rn.raffle_id = r.id
       WHERE r.admin_id = ? AND r.is_archived = ?
       GROUP BY r.id
       ORDER BY r.created_at DESC, r.id DESC${limitSql}`,
      queryParams
    );

    const totalPages = hasPagination ? Math.max(1, Math.ceil(total / limit)) : 1;

    res.json({
      raffles: rows.map((r) => {
        const pending = Number(r.pending_count ?? 0);
        const paid = Number(r.paid_count ?? 0);
        const ticketPriceCop = Number(r.ticket_price_cop);
        const boardSize = Number(r.board_size ?? 100);
        return {
          ...toAdminRaffleDto(r),
          counts: {
            available: Math.max(0, boardSize - pending - paid),
            pending,
            paid,
          },
          totalCollectedCop: paid * ticketPriceCop,
          pendingAmountCop: pending * ticketPriceCop,
        };
      }),
      pagination: {
        page: hasPagination ? page : 1,
        limit: hasPagination ? limit : total || 10,
        total,
        totalPages,
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.post('/', async (req, res, next) => {
  try {
    const db = getDb();
    const isSuperAdmin = req.admin!.username === 'admin';
    const parsed = parseRafflePayload(req.body ?? {});
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const data = parsed.data;

    if (!isSuperAdmin) {
      if (req.admin!.plan !== 'pro') {
        if (data.boardSize === 1000) {
          res.status(403).json({
            error:
              'Los tableros de 1.000 números están disponibles únicamente en el Plan Pro ($19.900 COP/mes · $199.000/año). En tu plan Gratuito puedes crear rifas de 50 o 100 números.',
          });
          return;
        }
        const countRow = await db.queryOne<{ total: number | string }>(
          'SELECT COUNT(*) AS total FROM raffles WHERE admin_id = ?',
          [req.admin!.id]
        );
        const currentCount = Number(countRow?.total ?? 0);
        if (currentCount >= req.admin!.maxRaffles) {
          res.status(403).json({
            error: [
              `Tu plan Gratuito permite hasta ${req.admin!.maxRaffles} rifa(s) de 50 o 100 números. Mejora a Plan Pro ($19.900 COP/mes · $199.000/año) y obtén:`,
              '• Hasta 3 rifas activas simultáneas (cupo extra por $7.000 COP)',
              '• Tableros de 50, 100 y 1.000 números',
              '• Promociones en combo (ej: 3 números por $25.000)',
              '• Premios adicionales / sorteos anticipados (secos)',
              '• Vendedores y aliados con enlaces propios y cálculo automático de comisiones',
              '• Comprobantes de pago dentro de la app',
              '• Métricas de visitas, historial de actividad (auditoría) y exportación a CSV',
            ].join('\n'),
          });
          return;
        }
      } else if (data.status === 'active') {
        const activeRow = await db.queryOne<{ total: number | string }>(
          "SELECT COUNT(*) AS total FROM raffles WHERE admin_id = ? AND status = 'active' AND cancelled_at IS NULL",
          [req.admin!.id]
        );
        const activeCount = Number(activeRow?.total ?? 0);
        if (activeCount >= req.admin!.maxRaffles) {
          res.status(403).json({
            error: `Ya tienes ${activeCount} de ${req.admin!.maxRaffles} rifa(s) activa(s) en tu Plan Pro. Cierra una rifa o adquiere un cupo adicional ($7.000 COP) para activar otra.`,
          });
          return;
        }
      }

      // Fija nombre y WhatsApp del organizador al perfil de la cuenta
      data.organizerName = req.admin!.displayName;
      if (req.admin!.organizerPhone) {
        data.organizerPhone = req.admin!.organizerPhone;
      } else {
        await db.execute('UPDATE admins SET organizer_phone = ? WHERE id = ?', [
          data.organizerPhone,
          req.admin!.id,
        ]);
      }
    }
    let slug = data.customSlug;

    if (slug) {
      const exists = await db.queryOne<{ id: number }>('SELECT id FROM raffles WHERE slug = ?', [
        slug,
      ]);
      if (exists) {
        res.status(409).json({ error: `El enlace "/r/${slug}" ya está ocupado por otra rifa.` });
        return;
      }
    } else {
      slug = await generateUniqueSlug(data.name);
    }

    const now = new Date().toISOString();
    const numberPairsJson =
      data.boardSize === 50 ? JSON.stringify(generateRandomDoubleChancePairs()) : null;
    const insertedId = await db.insertReturningId(
      `INSERT INTO raffles (
         admin_id, slug, name, description, draw_date, prize_text, prize_image,
         organizer_name, organizer_phone, lottery_name,
         ticket_price_cop, board_size, number_pairs_json, combo_count, combo_price_cop,
         payment_instructions, release_hours, status, extra_prizes, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.admin!.id,
        slug,
        data.name,
        data.description,
        data.drawDate,
        data.prizeText,
        data.prizeImage,
        data.organizerName,
        data.organizerPhone,
        data.lotteryName,
        data.ticketPriceCop,
        data.boardSize,
        numberPairsJson,
        data.comboCount,
        data.comboPriceCop,
        data.paymentInstructions,
        data.releaseHours,
        data.status,
        data.extraPrizesJson,
        now,
        now,
      ]
    );

    const created = (await getOwnedRaffle(insertedId, req.admin!.id))!;
    res.status(201).json({
      raffle: toAdminRaffleDto(created),
    });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.put('/:id', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const existing = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!existing) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }

    const parsed = parseRafflePayload(req.body ?? {});
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const db = getDb();
    if (existing.cancelled_at) {
      res.status(400).json({ error: 'Una rifa cancelada no se puede editar.' });
      return;
    }

    const data = parsed.data;
    const isSuperAdmin = req.admin!.username === 'admin';
    if (!isSuperAdmin) {
      // Mantiene fijo el organizador y WhatsApp vinculados a la cuenta
      data.organizerName = req.admin!.displayName;
      if (req.admin!.organizerPhone) {
        data.organizerPhone = req.admin!.organizerPhone;
      }
      if (req.admin!.plan !== 'pro' && data.boardSize === 1000 && Number(existing.board_size ?? 100) !== 1000) {
        res.status(403).json({
          error:
            'Los tableros de 1.000 números están disponibles únicamente en el Plan Pro ($19.900 COP/mes · $199.000/año). En tu plan Gratuito puedes usar tableros de 50 o 100 números.',
        });
        return;
      }
      // Si un usuario Pro reactiva una rifa (borrador/cerrada -> activa), validar tope de activas
      if (req.admin!.plan === 'pro' && data.status === 'active' && existing.status !== 'active') {
        const activeRow = await db.queryOne<{ total: number | string }>(
          "SELECT COUNT(*) AS total FROM raffles WHERE admin_id = ? AND status = 'active' AND cancelled_at IS NULL AND id != ?",
          [req.admin!.id, raffleId]
        );
        const activeCount = Number(activeRow?.total ?? 0);
        if (activeCount >= req.admin!.maxRaffles) {
          res.status(403).json({
            error: `Ya tienes ${activeCount} de ${req.admin!.maxRaffles} rifa(s) activa(s) en tu Plan Pro. Cierra una rifa o adquiere un cupo adicional ($7.000 COP) para activar otra.`,
          });
          return;
        }
      }
    }
    const existingBoardSize = Number(existing.board_size ?? 100);
    const countsRow = await db.queryOne<{ total: number | string; paid_total: number | string }>(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid_total
       FROM raffle_numbers WHERE raffle_id = ?`,
      [raffleId]
    );
    const takenTotal = Number(countsRow?.total ?? 0);
    const paidTotal = Number(countsRow?.paid_total ?? 0);

    if (data.boardSize !== existingBoardSize && takenTotal > 0) {
      res.status(400).json({
        error:
          'No puedes cambiar el tamaño del tablero porque esta rifa ya tiene números apartados o pagados.',
      });
      return;
    }

    if (takenTotal > 0 && data.status === 'draft') {
      res.status(400).json({
        error: 'No puedes pasar a borrador una rifa que ya tiene números apartados o pagados.',
      });
      return;
    }

    if (
      paidTotal > 0 &&
      (data.ticketPriceCop !== Number(existing.ticket_price_cop) ||
        data.lotteryName !== existing.lottery_name ||
        data.drawDate !== existing.draw_date ||
        data.prizeText !== existing.prize_text)
    ) {
      res.status(400).json({
        error:
          'No puedes cambiar el premio, lotería, fecha ni valor del puesto porque esta rifa ya tiene pagos confirmados.',
      });
      return;
    }
    const nextSlug = data.customSlug || existing.slug;

    if (nextSlug !== existing.slug) {
      const slugConflict = await db.queryOne<{ id: number }>(
        'SELECT id FROM raffles WHERE slug = ? AND id != ?',
        [nextSlug, raffleId]
      );
      if (slugConflict) {
        res
          .status(409)
          .json({ error: `El enlace "/r/${nextSlug}" ya está ocupado por otra rifa.` });
        return;
      }
    }

    const now = new Date().toISOString();
    const nextNumberPairsJson =
      data.boardSize === 50
        ? existingBoardSize === 50 && existing.number_pairs_json
          ? existing.number_pairs_json
          : JSON.stringify(generateRandomDoubleChancePairs())
        : null;
    await db.execute(
      `UPDATE raffles
       SET slug = ?, name = ?, description = ?, draw_date = ?, prize_text = ?,
           prize_image = ?, organizer_name = ?, organizer_phone = ?, lottery_name = ?,
           ticket_price_cop = ?, board_size = ?, number_pairs_json = ?, combo_count = ?, combo_price_cop = ?,
           payment_instructions = ?, release_hours = ?, status = ?, extra_prizes = ?, updated_at = ?
       WHERE id = ? AND admin_id = ?`,
      [
        nextSlug,
        data.name,
        data.description,
        data.drawDate,
        data.prizeText,
        data.prizeImage,
        data.organizerName,
        data.organizerPhone,
        data.lotteryName,
        data.ticketPriceCop,
        data.boardSize,
        nextNumberPairsJson,
        data.comboCount,
        data.comboPriceCop,
        data.paymentInstructions,
        data.releaseHours,
        data.status,
        data.extraPrizesJson,
        now,
        raffleId,
        req.admin!.id,
      ]
    );

    await recordAuditLog(db, {
      raffleId,
      actorName: req.admin!.displayName,
      action: 'edit',
      details: 'Actualizó la configuración de la rifa.',
    });

    const updated = (await getOwnedRaffle(raffleId, req.admin!.id))!;
    res.json({
      raffle: toAdminRaffleDto(updated),
    });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.delete('/:id', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const existing = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!existing) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }

    const db = getDb();
    const takenCountRow = await db.queryOne<{ total: number | string }>(
      'SELECT COUNT(*) AS total FROM raffle_numbers WHERE raffle_id = ?',
      [raffleId]
    );
    if (Number(takenCountRow?.total ?? 0) > 0) {
      res.status(409).json({
        error:
          'No puedes eliminar una rifa que ya tiene números apartados o pagados. Si necesitas suspenderla, usa "Cancelar rifa" o archívala cuando termine.',
      });
      return;
    }

    await db.execute('DELETE FROM raffles WHERE id = ? AND admin_id = ?', [
      raffleId,
      req.admin!.id,
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.post('/:id/cancel', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const existing = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!existing) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (existing.cancelled_at) {
      res.status(400).json({ error: 'Esta rifa ya fue cancelada.' });
      return;
    }
    if (existing.winning_number) {
      res.status(400).json({ error: 'No puedes cancelar una rifa que ya tiene número ganador.' });
      return;
    }

    const reason = normalizeText(req.body?.reason, 300);
    if (reason.length < 5) {
      res.status(400).json({
        error: 'Escribe el motivo de la cancelación (mínimo 5 caracteres) para informar a los participantes.',
      });
      return;
    }

    const db = getDb();
    const now = new Date().toISOString();
    await db.execute(
      `UPDATE raffles
       SET status = 'closed', cancelled_reason = ?, cancelled_at = ?, updated_at = ?
       WHERE id = ? AND admin_id = ?`,
      [reason, now, now, raffleId, req.admin!.id]
    );

    await recordAuditLog(db, {
      raffleId,
      actorName: req.admin!.displayName,
      action: 'cancel',
      details: `Canceló la rifa. Motivo: ${reason}`,
    });

    const updated = (await getOwnedRaffle(raffleId, req.admin!.id))!;
    res.json({ ok: true, raffle: toAdminRaffleDto(updated) });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.post('/:id/archive', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const existing = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!existing) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    const archived = req.body?.archived !== false;
    if (archived && existing.status !== 'closed' && !existing.cancelled_at) {
      res.status(400).json({ error: 'Solo puedes archivar rifas cerradas o canceladas.' });
      return;
    }

    const db = getDb();
    await db.execute('UPDATE raffles SET is_archived = ?, updated_at = ? WHERE id = ? AND admin_id = ?', [
      archived ? 1 : 0,
      new Date().toISOString(),
      raffleId,
      req.admin!.id,
    ]);

    res.json({ ok: true, isArchived: archived });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.get('/:id', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const raffle = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!raffle) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (raffle.cancelled_at) {
      res.status(400).json({ error: 'No puedes registrar ganador en una rifa cancelada.' });
      return;
    }

    const db = getDb();
    await releaseExpiredNumbers(db, raffleId);

    const rows = await db.query<{
      number: string;
      status: 'pending' | 'paid';
      payment_method: string;
      payment_proof: string;
      seller_id: number | null;
      seller_name: string | null;
      reserved_at: string;
      expires_at: string | null;
      paid_at: string | null;
      buyer_id: number;
      full_name: string;
      phone: string;
      address: string;
      buyer_created_at: string;
    }>(
      `SELECT rn.number, rn.status, rn.payment_method, rn.payment_proof, rn.seller_id,
              rs.name AS seller_name, rn.reserved_at, rn.expires_at, rn.paid_at,
              b.id AS buyer_id, b.full_name, b.phone, b.address, b.created_at AS buyer_created_at
       FROM raffle_numbers rn
       JOIN buyers b ON b.id = rn.buyer_id
       LEFT JOIN raffle_sellers rs ON rs.id = rn.seller_id
       WHERE rn.raffle_id = ?
       ORDER BY rn.number ASC`,
      [raffleId]
    );

    const ticketPriceCop = Number(raffle.ticket_price_cop);
    const byNumber = new Map<string, (typeof rows)[number]>();
    const buyersMap = new Map<
      number,
      {
        buyerId: number;
        fullName: string;
        phone: string;
        address: string;
        numbers: string[];
        pendingNumbers: string[];
        paidNumbers: string[];
        totalCop: number;
        status: 'pending' | 'paid' | 'mixed';
        paymentMethods: string[];
        proofImages: string[];
        sellerName: string | null;
        createdAt: string;
        earliestExpiresAt: string | null;
      }
    >();

    let pendingCount = 0;
    let paidCount = 0;

    for (const row of rows) {
      const buyerId = Number(row.buyer_id);
      byNumber.set(row.number, row);
      if (row.status === 'pending') pendingCount += 1;
      else paidCount += 1;

      let entry = buyersMap.get(buyerId);
      if (!entry) {
        entry = {
          buyerId,
          fullName: row.full_name,
          phone: row.phone,
          address: row.address,
          numbers: [],
          pendingNumbers: [],
          paidNumbers: [],
          totalCop: 0,
          status: 'pending',
          paymentMethods: [],
          proofImages: [],
          sellerName: row.seller_name ?? null,
          createdAt: row.buyer_created_at,
          earliestExpiresAt: null,
        };
        buyersMap.set(buyerId, entry);
      }

      entry.numbers.push(row.number);
      entry.totalCop += ticketPriceCop;
      if (row.status === 'pending') {
        entry.pendingNumbers.push(row.number);
        if (
          row.expires_at &&
          (!entry.earliestExpiresAt || row.expires_at < entry.earliestExpiresAt)
        ) {
          entry.earliestExpiresAt = row.expires_at;
        }
      } else {
        entry.paidNumbers.push(row.number);
      }
      if (row.payment_method && !entry.paymentMethods.includes(row.payment_method)) {
        entry.paymentMethods.push(row.payment_method);
      }
      if (row.payment_proof && !entry.proofImages.includes(row.payment_proof)) {
        entry.proofImages.push(row.payment_proof);
      }
    }

    const comboCount =
      raffle.combo_count !== null && raffle.combo_count !== undefined
        ? Number(raffle.combo_count)
        : null;
    const comboPriceCop =
      raffle.combo_price_cop !== null && raffle.combo_price_cop !== undefined
        ? Number(raffle.combo_price_cop)
        : null;
    const boardSize = Number(raffle.board_size ?? 100);
    const numberPairs = parseDoubleChancePairs(raffle.number_pairs_json, boardSize);

    for (const entry of buyersMap.values()) {
      if (entry.pendingNumbers.length === 0) entry.status = 'paid';
      else if (entry.paidNumbers.length === 0) entry.status = 'pending';
      else entry.status = 'mixed';
      entry.totalCop = calculateTotalCop(
        entry.numbers.length,
        ticketPriceCop,
        comboCount,
        comboPriceCop
      );
    }

    const numbers = Array.from({ length: boardSize }, (_, i) => {
      const num = formatBoardNumber(i, boardSize);
      const hit = byNumber.get(num);
      const pair = getPairForSpot(numberPairs, num);
      if (!hit) {
        return {
          number: num,
          pair,
          status: 'available' as const,
          buyer: null,
        };
      }
      return {
        number: num,
        pair,
        status: hit.status,
        paymentMethod: hit.payment_method,
        paymentProof: hit.payment_proof ?? '',
        sellerName: hit.seller_name ?? null,
        reservedAt: hit.reserved_at,
        expiresAt: hit.expires_at,
        paidAt: hit.paid_at,
        buyer: {
          buyerId: Number(hit.buyer_id),
          fullName: hit.full_name,
          phone: hit.phone,
          address: hit.address,
        },
      };
    });

    const participants = Array.from(buyersMap.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );

    const sellerRows = await db.query<{
      id: number;
      name: string;
      code: string;
      phone: string;
      commission_pct: number;
      created_at: string;
      pending_count: number | string;
      paid_count: number | string;
    }>(
      `SELECT rs.id, rs.name, rs.code, rs.phone, rs.commission_pct, rs.created_at,
              SUM(CASE WHEN rn.status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
              SUM(CASE WHEN rn.status = 'paid' THEN 1 ELSE 0 END) AS paid_count
       FROM raffle_sellers rs
       LEFT JOIN raffle_numbers rn ON rn.seller_id = rs.id
       WHERE rs.raffle_id = ?
       GROUP BY rs.id
       ORDER BY rs.created_at DESC, rs.id DESC`,
      [raffleId]
    );

    const auditRows = await db.query<{
      id: number;
      actor_name: string;
      action: string;
      details: string;
      created_at: string;
    }>(
      `SELECT id, actor_name, action, details, created_at
       FROM raffle_audit_logs
       WHERE raffle_id = ?
       ORDER BY id DESC
       LIMIT 50`,
      [raffleId]
    );

    res.json({
      raffle: toAdminRaffleDto(raffle),
      counts: {
        available: Math.max(0, boardSize - pendingCount - paidCount),
        pending: pendingCount,
        paid: paidCount,
        totalCollectedCop: paidCount * ticketPriceCop,
        pendingAmountCop: pendingCount * ticketPriceCop,
      },
      numbers,
      participants,
      sellers: sellerRows.map((s) => {
        const sPaid = Number(s.paid_count ?? 0);
        const sPending = Number(s.pending_count ?? 0);
        const collectedCop = sPaid * ticketPriceCop;
        const pct = Number(s.commission_pct ?? 0);
        return {
          id: Number(s.id),
          name: s.name,
          code: s.code,
          phone: s.phone,
          commissionPct: pct,
          pendingCount: sPending,
          paidCount: sPaid,
          totalCollectedCop: collectedCop,
          commissionCop: Math.round((collectedCop * pct) / 100),
          createdAt: s.created_at,
        };
      }),
      auditLogs: auditRows.map((a) => ({
        id: Number(a.id),
        actorName: a.actor_name,
        action: a.action,
        details: a.details,
        createdAt: a.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.post('/:id/numbers/:number/confirm', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const number = req.params.number;
    const raffle = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!raffle) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (raffle.cancelled_at) {
      res.status(400).json({ error: 'No puedes registrar ganador en una rifa cancelada.' });
      return;
    }
    if (!isValidTicketNumberForBoard(number, Number(raffle.board_size ?? 100))) {
      res.status(400).json({ error: 'Número inválido.' });
      return;
    }

    const paymentMethod = normalizeText(req.body?.paymentMethod, 50);
    const db = getDb();
    await releaseExpiredNumbers(db, raffleId);

    const row = await db.queryOne<{
      status: 'pending' | 'paid';
      buyer_id: number;
      full_name: string;
      phone: string;
    }>(
      `SELECT rn.status, b.id AS buyer_id, b.full_name, b.phone
       FROM raffle_numbers rn
       JOIN buyers b ON b.id = rn.buyer_id
       WHERE rn.raffle_id = ? AND rn.number = ?`,
      [raffleId, number]
    );

    if (!row) {
      res
        .status(404)
        .json({ error: `El número ${number} está disponible (no tiene comprador apartado).` });
      return;
    }

    const paidAt = new Date().toISOString();
    await db.execute(
      `UPDATE raffle_numbers
       SET status = 'paid',
           expires_at = NULL,
           paid_at = ?,
           payment_method = COALESCE(NULLIF(?, ''), payment_method)
       WHERE raffle_id = ? AND number = ?`,
      [paidAt, paymentMethod, raffleId, number]
    );

    await recordAuditLog(db, {
      raffleId,
      actorName: req.admin!.displayName,
      action: 'confirm',
      details: `Confirmó pago del número ${number} (${row.full_name}).`,
    });

    res.json({
      ok: true,
      confirmed: {
        number,
        buyerName: row.full_name,
        buyerPhone: row.phone,
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.post('/:id/numbers/:number/release', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const number = req.params.number;
    const raffle = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!raffle) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (raffle.cancelled_at) {
      res.status(400).json({ error: 'No puedes registrar ganador en una rifa cancelada.' });
      return;
    }
    if (!isValidTicketNumberForBoard(number, Number(raffle.board_size ?? 100))) {
      res.status(400).json({ error: 'Número inválido.' });
      return;
    }

    const db = getDb();
    await db.withTransaction(async (tx) => {
      await tx.execute('DELETE FROM raffle_numbers WHERE raffle_id = ? AND number = ?', [
        raffleId,
        number,
      ]);
      await tx.execute(
        `DELETE FROM buyers
         WHERE raffle_id = ?
           AND NOT EXISTS (SELECT 1 FROM raffle_numbers rn WHERE rn.buyer_id = buyers.id)`,
        [raffleId]
      );
      await recordAuditLog(tx, {
        raffleId,
        actorName: req.admin!.displayName,
        action: 'release',
        details: `Liberó manualmente el número ${number}.`,
      });
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.post('/:id/numbers/:number/reassign', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const number = req.params.number;
    const raffle = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!raffle) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (raffle.cancelled_at) {
      res.status(400).json({ error: 'No puedes registrar ganador en una rifa cancelada.' });
      return;
    }
    if (!isValidTicketNumberForBoard(number, Number(raffle.board_size ?? 100))) {
      res.status(400).json({ error: 'Número inválido.' });
      return;
    }

    const fullName = normalizeText(req.body?.fullName, 100);
    const phone = normalizePhone(req.body?.phone);
    const address = normalizeText(req.body?.address, 200);
    const markPaid = Boolean(req.body?.markPaid);
    const paymentMethod = normalizeText(req.body?.paymentMethod, 50);

    if (fullName.length < 3) {
      res.status(400).json({ error: 'Ingresa el nombre completo del nuevo comprador.' });
      return;
    }
    if (!phone) {
      res.status(400).json({
        error:
          'Ingresa un celular o WhatsApp válido (ej: 3001234567 en Colombia o +1 3055550199 con indicativo).',
      });
      return;
    }

    const db = getDb();
    const releaseHours = Number(raffle.release_hours);
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAtIso = markPaid
      ? null
      : new Date(now.getTime() + releaseHours * 60 * 60 * 1000).toISOString();

    await db.withTransaction(async (tx) => {
      if (tx.dialect === 'postgres') {
        await tx.queryOne('SELECT id FROM raffles WHERE id = ? FOR UPDATE', [raffleId]);
      }
      const existingNum = await tx.queryOne<{ id: number }>(
        'SELECT id FROM raffle_numbers WHERE raffle_id = ? AND number = ?',
        [raffleId, number]
      );

      const buyerId = await tx.insertReturningId(
        `INSERT INTO buyers (raffle_id, full_name, phone, address, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [raffleId, fullName, phone, address, nowIso]
      );

      if (existingNum) {
        await tx.execute(
          `UPDATE raffle_numbers
           SET buyer_id = ?, status = ?, payment_method = ?, reserved_at = ?, expires_at = ?, paid_at = ?
           WHERE raffle_id = ? AND number = ?`,
          [
            buyerId,
            markPaid ? 'paid' : 'pending',
            paymentMethod,
            nowIso,
            expiresAtIso,
            markPaid ? nowIso : null,
            raffleId,
            number,
          ]
        );

        await tx.execute(
          `DELETE FROM buyers
           WHERE raffle_id = ?
             AND NOT EXISTS (SELECT 1 FROM raffle_numbers rn WHERE rn.buyer_id = buyers.id)`,
          [raffleId]
        );
      } else {
        await tx.execute(
          `INSERT INTO raffle_numbers (raffle_id, number, buyer_id, status, payment_method, reserved_at, expires_at, paid_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            raffleId,
            number,
            buyerId,
            markPaid ? 'paid' : 'pending',
            paymentMethod,
            nowIso,
            expiresAtIso,
            markPaid ? nowIso : null,
          ]
        );
      }

      await recordAuditLog(tx, {
        raffleId,
        actorName: req.admin!.displayName,
        action: 'reassign',
        details: `Reasignó el número ${number} a ${fullName} (${markPaid ? 'pagado' : 'pendiente'}).`,
      });
    });

    res.json({
      ok: true,
      assigned: {
        number,
        fullName,
        phone,
        status: markPaid ? 'paid' : 'pending',
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.post('/:id/numbers/assign', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const raffle = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!raffle) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (raffle.cancelled_at) {
      res.status(400).json({ error: 'No puedes registrar ganador en una rifa cancelada.' });
      return;
    }

    const boardSize = Number(raffle.board_size ?? 100);
    const rawNumbers: unknown[] = Array.isArray(req.body?.numbers) ? req.body.numbers : [];
    const numbers: string[] = Array.from(
      new Set(
        rawNumbers.filter((n): n is string => isValidTicketNumberForBoard(n, boardSize))
      )
    ).sort();
    const fullName = normalizeText(req.body?.fullName, 100);
    const phone = normalizePhone(req.body?.phone);
    const address = normalizeText(req.body?.address, 200);
    const markPaid = req.body?.markPaid !== false;
    const paymentMethod =
      normalizeText(req.body?.paymentMethod, 50) || (markPaid ? 'Efectivo' : '');

    if (numbers.length === 0) {
      res.status(400).json({ error: 'Selecciona al menos un número válido entre 00 y 99.' });
      return;
    }
    if (fullName.length < 3) {
      res.status(400).json({ error: 'Ingresa el nombre completo del comprador.' });
      return;
    }
    if (!phone) {
      res.status(400).json({
        error:
          'Ingresa un celular o WhatsApp válido (ej: 3001234567 en Colombia o +1 3055550199 con indicativo).',
      });
      return;
    }

    const db = getDb();
    const releaseHours = Number(raffle.release_hours);
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAtIso = markPaid
      ? null
      : new Date(now.getTime() + releaseHours * 60 * 60 * 1000).toISOString();

    await db.withTransaction(async (tx) => {
      if (tx.dialect === 'postgres') {
        await tx.queryOne('SELECT id FROM raffles WHERE id = ? FOR UPDATE', [raffleId]);
      }

      await releaseExpiredNumbersWithinTx(tx, raffleId);

      const placeholders = numbers.map(() => '?').join(',');
      const taken = await tx.query<{ number: string }>(
        `SELECT number FROM raffle_numbers WHERE raffle_id = ? AND number IN (${placeholders}) ORDER BY number`,
        [raffleId, ...numbers]
      );

      if (taken.length > 0) {
        throw new Error(`TAKEN:${taken.map((t) => t.number).join(', ')}`);
      }

      const buyerId = await tx.insertReturningId(
        `INSERT INTO buyers (raffle_id, full_name, phone, address, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [raffleId, fullName, phone, address, nowIso]
      );

      for (const num of numbers) {
        await tx.execute(
          `INSERT INTO raffle_numbers (raffle_id, number, buyer_id, status, payment_method, reserved_at, expires_at, paid_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            raffleId,
            num,
            buyerId,
            markPaid ? 'paid' : 'pending',
            paymentMethod,
            nowIso,
            expiresAtIso,
            markPaid ? nowIso : null,
          ]
        );
      }

      await recordAuditLog(tx, {
        raffleId,
        actorName: req.admin!.displayName,
        action: 'assign',
        details: `Asignó ${numbers.join(', ')} a ${fullName} (${markPaid ? 'pagado' : 'pendiente'}).`,
      });
    });

    res.status(201).json({
      ok: true,
      assigned: {
        numbers,
        fullName,
        phone,
        status: markPaid ? 'paid' : 'pending',
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('TAKEN:')) {
      const takenList = err.message.slice(6);
      res.status(409).json({
        error: `Los siguientes números ya no están disponibles: ${takenList}.`,
      });
      return;
    }
    next(err);
  }
});

adminRafflesRouter.post('/:id/buyers/:buyerId/confirm-all', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const buyerId = Number(req.params.buyerId);
    const raffle = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!raffle) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (raffle.cancelled_at) {
      res.status(400).json({ error: 'No puedes registrar ganador en una rifa cancelada.' });
      return;
    }

    const paymentMethod = normalizeText(req.body?.paymentMethod, 50);
    const db = getDb();
    await releaseExpiredNumbers(db, raffleId);

    const buyer = await db.queryOne<{ id: number; full_name: string; phone: string }>(
      'SELECT id, full_name, phone FROM buyers WHERE id = ? AND raffle_id = ?',
      [buyerId, raffleId]
    );

    if (!buyer) {
      res.status(404).json({ error: 'Comprador no encontrado en esta rifa.' });
      return;
    }

    const paidAt = new Date().toISOString();
    await db.execute(
      `UPDATE raffle_numbers
       SET status = 'paid',
           expires_at = NULL,
           paid_at = ?,
           payment_method = COALESCE(NULLIF(?, ''), payment_method)
       WHERE raffle_id = ? AND buyer_id = ? AND status = 'pending'`,
      [paidAt, paymentMethod, raffleId, buyerId]
    );

    const allBuyerNumbers = await db.query<{ number: string }>(
      'SELECT number FROM raffle_numbers WHERE raffle_id = ? AND buyer_id = ? ORDER BY number ASC',
      [raffleId, buyerId]
    );

    await recordAuditLog(db, {
      raffleId,
      actorName: req.admin!.displayName,
      action: 'confirm',
      details: `Confirmó todos los números de ${buyer.full_name} (${allBuyerNumbers.map((r) => r.number).join(', ')}).`,
    });

    res.json({
      ok: true,
      confirmedBuyer: {
        buyerId: Number(buyer.id),
        fullName: buyer.full_name,
        phone: buyer.phone,
        numbers: allBuyerNumbers.map((r) => r.number),
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.post('/:id/sellers', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const raffle = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!raffle) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (raffle.cancelled_at) {
      res.status(400).json({ error: 'No puedes registrar ganador en una rifa cancelada.' });
      return;
    }

    const name = normalizeText(req.body?.name, 80);
    const rawCode = normalizeText(req.body?.code, 30)
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    const phone = normalizeText(req.body?.phone, 20);
    const commissionPct = Math.min(50, Math.max(0, Number(req.body?.commissionPct ?? 0)));

    if (name.length < 2) {
      res.status(400).json({ error: 'Ingresa el nombre del vendedor o aliado.' });
      return;
    }
    const code = rawCode || name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'ALIADO';
    if (code.length < 2) {
      res.status(400).json({ error: 'El código del vendedor debe tener al menos 2 caracteres.' });
      return;
    }

    const db = getDb();
    const conflict = await db.queryOne<{ id: number }>(
      'SELECT id FROM raffle_sellers WHERE raffle_id = ? AND upper(code) = ?',
      [raffleId, code]
    );
    if (conflict) {
      res.status(409).json({ error: `Ya existe un vendedor con el código "${code}" en esta rifa.` });
      return;
    }

    const now = new Date().toISOString();
    const sellerId = await db.insertReturningId(
      `INSERT INTO raffle_sellers (raffle_id, name, code, phone, commission_pct, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [raffleId, name, code, phone, Number.isFinite(commissionPct) ? Math.round(commissionPct) : 0, now]
    );

    await recordAuditLog(db, {
      raffleId,
      actorName: req.admin!.displayName,
      action: 'seller',
      details: `Agregó al vendedor ${name} (código ${code}).`,
    });

    res.status(201).json({
      seller: {
        id: sellerId,
        name,
        code,
        phone,
        commissionPct: Number.isFinite(commissionPct) ? Math.round(commissionPct) : 0,
        pendingCount: 0,
        paidCount: 0,
        totalCollectedCop: 0,
        commissionCop: 0,
        createdAt: now,
      },
    });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.delete('/:id/sellers/:sellerId', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const sellerId = Number(req.params.sellerId);
    const raffle = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!raffle) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (raffle.cancelled_at) {
      res.status(400).json({ error: 'No puedes registrar ganador en una rifa cancelada.' });
      return;
    }

    const db = getDb();
    await db.execute('UPDATE raffle_numbers SET seller_id = NULL WHERE raffle_id = ? AND seller_id = ?', [
      raffleId,
      sellerId,
    ]);
    await db.execute('DELETE FROM raffle_sellers WHERE id = ? AND raffle_id = ?', [
      sellerId,
      raffleId,
    ]);

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.post('/:id/winner', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const raffle = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!raffle) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (raffle.cancelled_at) {
      res.status(400).json({ error: 'No puedes registrar ganador en una rifa cancelada.' });
      return;
    }

    const winningNumber = req.body?.winningNumber;
    const prizeId = typeof req.body?.prizeId === 'string' ? req.body.prizeId.trim() : '';
    const boardSize = Number(raffle.board_size ?? 100);
    const numberPairs = parseDoubleChancePairs(raffle.number_pairs_json, boardSize);
    if (!isValidWinningNumberForBoard(winningNumber, boardSize)) {
      res
        .status(400)
        .json({
          error:
            boardSize === 1000
              ? 'Ingresa un número ganador válido de tres cifras (000 a 999).'
              : 'Ingresa un número ganador válido de dos cifras (00 a 99).',
        });
      return;
    }

    const db = getDb();
    await releaseExpiredNumbers(db, raffleId);

    const now = new Date().toISOString();
    if (prizeId) {
      const extraPrizes = parseExtraPrizes(raffle.extra_prizes);
      const targetIndex = extraPrizes.findIndex((p) => p.id === prizeId);
      if (targetIndex === -1) {
        res.status(404).json({ error: 'Premio adicional no encontrado.' });
        return;
      }
      extraPrizes[targetIndex] = { ...extraPrizes[targetIndex], winningNumber };
      await db.execute(
        'UPDATE raffles SET extra_prizes = ?, updated_at = ? WHERE id = ? AND admin_id = ?',
        [JSON.stringify(extraPrizes), now, raffleId, req.admin!.id]
      );
      await recordAuditLog(db, {
        raffleId,
        actorName: req.admin!.displayName,
        action: 'winner',
        details: `Registró ganador ${winningNumber} para premio "${extraPrizes[targetIndex].title}".`,
      });
    } else {
      await db.execute(
        `UPDATE raffles
         SET winning_number = ?, status = 'closed', updated_at = ?
         WHERE id = ? AND admin_id = ?`,
        [winningNumber, now, raffleId, req.admin!.id]
      );
      await recordAuditLog(db, {
        raffleId,
        actorName: req.admin!.displayName,
        action: 'winner',
        details: `Cerró la rifa con número ganador ${winningNumber}.`,
      });
    }

    const winningSpot =
      boardSize === 50 ? findSpotForLotteryNumber(numberPairs, winningNumber) : winningNumber;

    const winner = winningSpot
      ? await db.queryOne<{
          status: 'pending' | 'paid';
          full_name: string;
          phone: string;
        }>(
          `SELECT rn.status, b.full_name, b.phone
           FROM raffle_numbers rn
           JOIN buyers b ON b.id = rn.buyer_id
           WHERE rn.raffle_id = ? AND rn.number = ?`,
          [raffleId, winningSpot]
        )
      : null;

    res.json({
      ok: true,
      winningNumber,
      winningSpot,
      winner: winner
        ? {
            status: winner.status,
            fullName: winner.full_name,
            phone: winner.phone,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

adminRafflesRouter.get('/:id/export-csv', async (req, res, next) => {
  try {
    const raffleId = Number(req.params.id);
    const raffle = await getOwnedRaffle(raffleId, req.admin!.id);
    if (!raffle) {
      res.status(404).json({ error: 'Rifa no encontrada.' });
      return;
    }
    if (raffle.cancelled_at) {
      res.status(400).json({ error: 'No puedes registrar ganador en una rifa cancelada.' });
      return;
    }

    const db = getDb();
    await releaseExpiredNumbers(db, raffleId);

    const rows = await db.query<{
      number: string;
      status: 'pending' | 'paid';
      payment_method: string;
      reserved_at: string;
      paid_at: string | null;
      buyer_id: number;
      full_name: string;
      phone: string;
      address: string;
      created_at: string;
    }>(
      `SELECT rn.number, rn.status, rn.payment_method, rn.reserved_at, rn.paid_at,
              b.id AS buyer_id, b.full_name, b.phone, b.address, b.created_at
       FROM raffle_numbers rn
       JOIN buyers b ON b.id = rn.buyer_id
       WHERE rn.raffle_id = ?
       ORDER BY b.created_at DESC, rn.number ASC`,
      [raffleId]
    );

    const grouped = new Map<
      number,
      {
        fullName: string;
        phone: string;
        address: string;
        numbers: string[];
        pendingCount: number;
        paidCount: number;
        methods: Set<string>;
        reservedAt: string;
        paidAt: string;
      }
    >();

    for (const row of rows) {
      const buyerId = Number(row.buyer_id);
      let item = grouped.get(buyerId);
      if (!item) {
        item = {
          fullName: row.full_name,
          phone: row.phone,
          address: row.address,
          numbers: [],
          pendingCount: 0,
          paidCount: 0,
          methods: new Set<string>(),
          reservedAt: row.reserved_at,
          paidAt: row.paid_at ?? '',
        };
        grouped.set(buyerId, item);
      }
      item.numbers.push(row.number);
      if (row.status === 'paid') item.paidCount += 1;
      else item.pendingCount += 1;
      if (row.payment_method) item.methods.add(row.payment_method);
      if (row.paid_at && (!item.paidAt || row.paid_at > item.paidAt)) {
        item.paidAt = row.paid_at;
      }
    }

    const header = [
      'Nombre completo',
      'Celular / WhatsApp',
      'Dirección',
      'Números',
      'Cantidad',
      'Total COP',
      'Estado',
      'Método de pago',
      'Fecha de apartado',
      'Fecha de pago',
    ]
      .map(csvEscape)
      .join(',');

    const ticketPriceCop = Number(raffle.ticket_price_cop);
    const comboCount =
      raffle.combo_count !== null && raffle.combo_count !== undefined
        ? Number(raffle.combo_count)
        : null;
    const comboPriceCop =
      raffle.combo_price_cop !== null && raffle.combo_price_cop !== undefined
        ? Number(raffle.combo_price_cop)
        : null;
    const lines = [header];
    for (const entry of grouped.values()) {
      const statusLabel =
        entry.pendingCount === 0 ? 'Pagado' : entry.paidCount === 0 ? 'Pendiente' : 'Parcial';
      const totalCop = calculateTotalCop(
        entry.numbers.length,
        ticketPriceCop,
        comboCount,
        comboPriceCop
      );
      lines.push(
        [
          entry.fullName,
          entry.phone,
          entry.address,
          entry.numbers.join(' '),
          entry.numbers.length,
          totalCop,
          statusLabel,
          Array.from(entry.methods).join(' / '),
          entry.reservedAt,
          entry.paidAt,
        ]
          .map(csvEscape)
          .join(',')
      );
    }

    const bom = '\uFEFF';
    const csvContent = bom + lines.join('\r\n');
    const safeFilename = `${raffle.slug}-participantes.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.send(csvContent);
  } catch (err) {
    next(err);
  }
});
