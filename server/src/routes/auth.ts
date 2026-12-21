import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { getDb } from '../db/connection.js';
import {
  SESSION_COOKIE_NAME,
  checkLoginRateLimit,
  clearFailedLogins,
  clearSessionCookie,
  createSession,
  deleteSession,
  getClientIp,
  recordFailedLogin,
  requireAdmin,
  setSessionCookie,
} from '../middleware/auth.js';
import { normalizePhone, normalizeText } from '../utils/validation.js';

export const authRouter = Router();

authRouter.post('/forgot', async (req, res, next) => {
  try {
    const contactName = normalizeText(req.body?.contactName, 100);
    const phone = normalizePhone(req.body?.contactPhone);
    const usernameHint = normalizeText(req.body?.username, 32);

    if (contactName.length < 2) {
      res.status(400).json({ error: 'Escribe tu nombre.' });
      return;
    }
    if (!phone) {
      res.status(400).json({
        error:
          'Ingresa tu WhatsApp válido (ej: 3001234567 en Colombia o +1 3055550199 con indicativo de tu país).',
      });
      return;
    }

    const db = getDb();
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const recent = await db.queryOne<{ total: number | string }>(
      'SELECT COUNT(*) AS total FROM password_reset_requests WHERE contact_phone = ? AND created_at > ?',
      [phone, since]
    );
    if (Number(recent?.total ?? 0) >= 3) {
      res.status(429).json({
        error: 'Ya enviaste varias solicitudes. Espera un rato; el administrador te contactará por WhatsApp.',
      });
      return;
    }

    await db.execute(
      `INSERT INTO password_reset_requests (contact_name, contact_phone, username_hint, status, created_at)
       VALUES (?, ?, ?, 'pending', ?)`,
      [contactName, phone, usernameHint, new Date().toISOString()]
    );

    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const username = normalizeText(req.body?.username, 50).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Ingresa tu usuario y contraseña.' });
      return;
    }

    const ip = getClientIp(req);
    const key = `${ip}:${username}`;
    const rate = await checkLoginRateLimit(key);
    if (rate.blocked) {
      res.status(429).json({
        error: `Demasiados intentos fallidos. Intenta de nuevo en ${rate.retryMinutes} minuto(s).`,
      });
      return;
    }

    const db = getDb();
    const admin = await db.queryOne<{
      id: number;
      username: string;
      password_hash: string;
      display_name: string;
      must_change_password: number;
      plan: string;
      max_raffles: number;
    }>(
      'SELECT id, username, password_hash, display_name, must_change_password, plan, max_raffles FROM admins WHERE lower(username) = ?',
      [username]
    );

    const valid = admin ? bcrypt.compareSync(password, admin.password_hash) : false;
    if (!admin || !valid) {
      const result = await recordFailedLogin(key);
      if (result.blocked) {
        res.status(429).json({
          error:
            'Demasiados intentos fallidos. Tu acceso quedó bloqueado temporalmente por 15 minutos.',
        });
        return;
      }
      res.status(401).json({
        error: `Usuario o contraseña incorrectos. Te quedan ${result.remainingAttempts} intento(s).`,
      });
      return;
    }

    await clearFailedLogins(key);
    const adminId = Number(admin.id);
    const { rawToken, expiresAt } = await createSession(adminId);
    setSessionCookie(res, rawToken, expiresAt, req);

    res.json({
      admin: {
        id: adminId,
        username: admin.username,
        displayName: admin.display_name,
        mustChangePassword: Number(admin.must_change_password) === 1,
        plan: admin.plan === 'pro' ? 'pro' : 'free',
        maxRaffles: Number(admin.max_raffles ?? 1),
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/register', async (req, res, next) => {
  try {
    const username = normalizeText(req.body?.username, 32).toLowerCase();
    const displayName = normalizeText(req.body?.displayName, 80);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      res.status(400).json({
        error:
          'El usuario debe tener entre 3 y 32 caracteres (solo letras minúsculas, números, ., _ o -).',
      });
      return;
    }
    if (displayName.length < 2) {
      res.status(400).json({ error: 'Ingresa tu nombre para mostrar (mínimo 2 caracteres).' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
      return;
    }

    const db = getDb();
    const existing = await db.queryOne<{ id: number }>(
      'SELECT id FROM admins WHERE lower(username) = ?',
      [username]
    );
    if (existing) {
      res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
      return;
    }

    const passwordHash = bcrypt.hashSync(password, 12);
    const now = new Date().toISOString();
    const adminId = await db.insertReturningId(
      `INSERT INTO admins (username, password_hash, display_name, must_change_password, plan, max_raffles, created_at)
       VALUES (?, ?, ?, 0, 'free', 1, ?)`,
      [username, passwordHash, displayName, now]
    );

    const { rawToken, expiresAt } = await createSession(adminId);
    setSessionCookie(res, rawToken, expiresAt, req);

    res.status(201).json({
      admin: {
        id: adminId,
        username,
        displayName,
        mustChangePassword: false,
        plan: 'free',
        maxRaffles: 1,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken === 'string') {
      await deleteSession(rawToken);
    }
    clearSessionCookie(res, req);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAdmin, (req, res) => {
  res.json({ admin: req.admin });
});

authRouter.post('/change-password', requireAdmin, async (req, res, next) => {
  try {
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!currentPassword || newPassword.length < 8) {
      res.status(400).json({
        error:
          'Debes ingresar tu contraseña actual y una nueva contraseña de al menos 8 caracteres.',
      });
      return;
    }

    const db = getDb();
    const row = await db.queryOne<{ password_hash: string }>(
      'SELECT password_hash FROM admins WHERE id = ?',
      [req.admin!.id]
    );

    if (!row || !bcrypt.compareSync(currentPassword, row.password_hash)) {
      res.status(401).json({ error: 'La contraseña actual no es correcta.' });
      return;
    }

    const newHash = bcrypt.hashSync(newPassword, 12);
    await db.execute('UPDATE admins SET password_hash = ?, must_change_password = 0 WHERE id = ?', [
      newHash,
      req.admin!.id,
    ]);

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
