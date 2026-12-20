import crypto from 'node:crypto';
import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { getDb } from '../db/connection.js';
import { requireAdmin } from '../middleware/auth.js';

export const adminUsersRouter = Router();

function requireSuperAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.admin?.username !== 'admin') {
    res.status(403).json({ error: 'Solo el administrador principal puede gestionar usuarios.' });
    return;
  }
  next();
}

adminUsersRouter.use(requireAdmin, requireSuperAdmin);

const TEMP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

function generateTempPassword(length = 10): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += TEMP_ALPHABET[crypto.randomInt(0, TEMP_ALPHABET.length)];
  }
  return out;
}

adminUsersRouter.get('/', async (_req, res, next) => {
  try {
    const db = getDb();
    const users = await db.query<{
      id: number;
      username: string;
      display_name: string;
      plan: string;
      max_raffles: number;
      created_at: string;
      raffle_count: number | string;
      contact_phone: string | null;
    }>(
      `SELECT a.id, a.username, a.display_name, a.plan, a.max_raffles, a.created_at,
              (SELECT COUNT(*) FROM raffles r WHERE r.admin_id = a.id) AS raffle_count,
              (SELECT MAX(r.organizer_phone) FROM raffles r WHERE r.admin_id = a.id) AS contact_phone
       FROM admins a
       ORDER BY a.created_at ASC, a.id ASC`
    );

    const totalSoldRow = await db.queryOne<{ total: number | string }>(
      "SELECT COUNT(*) AS total FROM raffle_numbers WHERE status = 'paid'"
    );

    const requests = await db.query<{
      id: number;
      contact_name: string;
      contact_phone: string;
      username_hint: string;
      created_at: string;
    }>(
      `SELECT id, contact_name, contact_phone, username_hint, created_at
       FROM password_reset_requests
       WHERE status = 'pending'
       ORDER BY created_at DESC, id DESC`
    );

    const requestsWithCandidates = [];
    for (const r of requests) {
      const candidates = await db.query<{
        id: number;
        username: string;
        display_name: string;
        raffle_count: number | string;
      }>(
        `SELECT a.id, a.username, a.display_name,
                (SELECT COUNT(*) FROM raffles x WHERE x.admin_id = a.id) AS raffle_count
         FROM admins a
         WHERE lower(a.username) = ?
            OR a.id IN (SELECT admin_id FROM raffles WHERE organizer_phone = ?)`,
        [(r.username_hint || '').toLowerCase(), r.contact_phone]
      );
      requestsWithCandidates.push({
        id: Number(r.id),
        contactName: r.contact_name,
        contactPhone: r.contact_phone,
        usernameHint: r.username_hint,
        createdAt: r.created_at,
        candidates: candidates.map((c) => ({
          id: Number(c.id),
          username: c.username,
          displayName: c.display_name,
          raffleCount: Number(c.raffle_count),
        })),
      });
    }

    res.json({
      stats: {
        totalUsers: users.length,
        totalRaffles: users.reduce((acc, u) => acc + Number(u.raffle_count), 0),
        totalSoldNumbers: Number(totalSoldRow?.total ?? 0),
      },
      users: users.map((u) => ({
        id: Number(u.id),
        username: u.username,
        displayName: u.display_name,
        plan: u.plan === 'pro' ? 'pro' : 'free',
        maxRaffles: Number(u.max_raffles ?? 1),
        createdAt: u.created_at,
        raffleCount: Number(u.raffle_count),
        contactPhone: u.contact_phone ?? '',
      })),
      requests: requestsWithCandidates,
    });
  } catch (err) {
    next(err);
  }
});

adminUsersRouter.post('/:id/reset-password', async (req, res, next) => {
  try {
    const userId = Number(req.params.id);
    const requestId = Number(req.body?.requestId);
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(400).json({ error: 'Usuario inválido.' });
      return;
    }

    const db = getDb();
    const user = await db.queryOne<{ id: number; username: string; display_name: string }>(
      'SELECT id, username, display_name FROM admins WHERE id = ?',
      [userId]
    );
    if (!user) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    const tempPassword = generateTempPassword();
    const hash = bcrypt.hashSync(tempPassword, 12);

    await db.withTransaction(async (tx) => {
      await tx.execute(
        'UPDATE admins SET password_hash = ?, must_change_password = 1 WHERE id = ?',
        [hash, userId]
      );
      await tx.execute('DELETE FROM sessions WHERE admin_id = ?', [userId]);
      await tx.execute('DELETE FROM login_attempts WHERE attempt_key LIKE ?', [
        `%:${user.username.toLowerCase()}`,
      ]);
      if (Number.isInteger(requestId) && requestId > 0) {
        await tx.execute(
          `UPDATE password_reset_requests SET status = 'resolved', resolved_at = ? WHERE id = ?`,
          [new Date().toISOString(), requestId]
        );
      }
    });

    res.json({
      ok: true,
      username: user.username,
      displayName: user.display_name,
      tempPassword,
    });
  } catch (err) {
    next(err);
  }
});

adminUsersRouter.post('/requests/:id/dismiss', async (req, res, next) => {
  try {
    const requestId = Number(req.params.id);
    const db = getDb();
    await db.execute(
      `UPDATE password_reset_requests SET status = 'dismissed', resolved_at = ? WHERE id = ?`,
      [new Date().toISOString(), requestId]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

adminUsersRouter.post('/:id/plan', async (req, res, next) => {
  try {
    const userId = Number(req.params.id);
    const plan = req.body?.plan === 'pro' ? 'pro' : 'free';
    const maxRaffles = Number(req.body?.maxRaffles ?? (plan === 'pro' ? 999 : 1));

    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(400).json({ error: 'Usuario inválido.' });
      return;
    }
    if (!Number.isInteger(maxRaffles) || maxRaffles < 1 || maxRaffles > 999) {
      res.status(400).json({ error: 'El cupo máximo debe estar entre 1 y 999.' });
      return;
    }

    const db = getDb();
    await db.execute('UPDATE admins SET plan = ?, max_raffles = ? WHERE id = ?', [
      plan,
      maxRaffles,
      userId,
    ]);

    res.json({ ok: true, plan, maxRaffles });
  } catch (err) {
    next(err);
  }
});
