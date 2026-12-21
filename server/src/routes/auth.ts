import crypto from 'node:crypto';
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
  hashSessionToken,
  recordFailedLogin,
  requireAdmin,
  setSessionCookie,
} from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { sendPasswordResetEmail } from '../services/email.js';
import { isValidEmail, normalizePhone, normalizeText } from '../utils/validation.js';

export const authRouter = Router();

const registerLimiter = createRateLimiter({
  keyPrefix: 'auth-register',
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Demasiados registros desde esta conexión. Intenta de nuevo más tarde.',
});

const forgotEmailLimiter = createRateLimiter({
  keyPrefix: 'auth-forgot-email',
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Demasiadas solicitudes de correo. Intenta de nuevo en unos minutos.',
});

const resetTokenLimiter = createRateLimiter({
  keyPrefix: 'auth-reset-token',
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Demasiados intentos. Intenta de nuevo en unos minutos.',
});

function resolveAppOrigin(req: Parameters<typeof getClientIp>[0]): string {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, '');
  if (configured) {
    return configured;
  }
  const proto = req.headers['x-forwarded-proto'] === 'http' ? 'http' : req.protocol || 'https';
  const rawHost = String(req.headers.host || '').trim();
  const safeHost = /^[a-zA-Z0-9.-]+(:\d+)?$/.test(rawHost) ? rawHost : 'localhost:5173';
  return `${proto}://${safeHost}`;
}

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
      email: string;
      organizer_phone: string;
      must_change_password: number;
      plan: string;
      max_raffles: number;
    }>(
      'SELECT id, username, password_hash, display_name, email, organizer_phone, must_change_password, plan, max_raffles FROM admins WHERE lower(username) = ?',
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
        email: admin.email ?? '',
        organizerPhone: admin.organizer_phone ?? '',
        mustChangePassword: Number(admin.must_change_password) === 1,
        plan: admin.plan === 'pro' ? 'pro' : 'free',
        maxRaffles: Number(admin.max_raffles ?? 1),
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/register', registerLimiter, async (req, res, next) => {
  try {
    const username = normalizeText(req.body?.username, 32).toLowerCase();
    const displayName = normalizeText(req.body?.displayName, 80);
    const email = normalizeText(req.body?.email, 160).toLowerCase();
    const rawOrganizerPhone = normalizeText(req.body?.organizerPhone, 20);
    const organizerPhone = rawOrganizerPhone ? normalizePhone(rawOrganizerPhone) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (rawOrganizerPhone && !organizerPhone) {
      res.status(400).json({
        error: 'Ingresa un WhatsApp válido (ej: 3001234567 en Colombia o +1 3055550199 con indicativo).',
      });
      return;
    }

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
    if (email && !isValidEmail(email)) {
      res.status(400).json({ error: 'Ingresa un correo electrónico válido o déjalo vacío.' });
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
    if (email) {
      const existingEmail = await db.queryOne<{ id: number }>(
        'SELECT id FROM admins WHERE lower(email) = ?',
        [email]
      );
      if (existingEmail) {
        res.status(409).json({ error: 'Ese correo ya está asociado a otra cuenta.' });
        return;
      }
    }

    const passwordHash = bcrypt.hashSync(password, 12);
    const now = new Date().toISOString();
    const adminId = await db.insertReturningId(
      `INSERT INTO admins (username, password_hash, display_name, email, organizer_phone, must_change_password, plan, max_raffles, created_at)
       VALUES (?, ?, ?, ?, ?, 0, 'free', 1, ?)`,
      [username, passwordHash, displayName, email, organizerPhone ?? '', now]
    );

    const { rawToken, expiresAt } = await createSession(adminId);
    setSessionCookie(res, rawToken, expiresAt, req);

    res.status(201).json({
      admin: {
        id: adminId,
        username,
        displayName,
        email,
        organizerPhone: organizerPhone ?? '',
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
    const currentRawToken = req.cookies?.[SESSION_COOKIE_NAME];
    const currentHash =
      typeof currentRawToken === 'string' && currentRawToken.length >= 20
        ? hashSessionToken(currentRawToken)
        : '';

    await db.withTransaction(async (tx) => {
      await tx.execute(
        'UPDATE admins SET password_hash = ?, must_change_password = 0 WHERE id = ?',
        [newHash, req.admin!.id]
      );
      if (currentHash) {
        await tx.execute('DELETE FROM sessions WHERE admin_id = ? AND id != ?', [
          req.admin!.id,
          currentHash,
        ]);
      } else {
        await tx.execute('DELETE FROM sessions WHERE admin_id = ?', [req.admin!.id]);
      }
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.put('/email', requireAdmin, async (req, res, next) => {
  try {
    const email = normalizeText(req.body?.email, 160).toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
      return;
    }

    const db = getDb();
    const conflict = await db.queryOne<{ id: number }>(
      'SELECT id FROM admins WHERE lower(email) = ? AND id != ?',
      [email, req.admin!.id]
    );
    if (conflict) {
      res.status(409).json({ error: 'Ese correo ya está en uso por otra cuenta.' });
      return;
    }

    await db.execute('UPDATE admins SET email = ? WHERE id = ?', [email, req.admin!.id]);
    res.json({ ok: true, email });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/forgot-email', forgotEmailLimiter, async (req, res, next) => {
  try {
    const email = normalizeText(req.body?.email, 160).toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
      return;
    }

    const db = getDb();
    const admin = await db.queryOne<{ id: number; username: string; display_name: string }>(
      'SELECT id, username, display_name FROM admins WHERE lower(email) = ?',
      [email]
    );

    if (!admin) {
      if (!process.env.RESEND_API_KEY?.trim()) {
        res.status(503).json({
          error:
            'El envío automático por correo aún no está configurado en el servidor. Usa la opción "Por WhatsApp".',
        });
        return;
      }
      res.json({ ok: true });
      return;
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();

    await db.execute(
      `INSERT INTO password_reset_tokens (id, admin_id, expires_at, used_at, created_at)
       VALUES (?, ?, ?, NULL, ?)`,
      [tokenHash, Number(admin.id), expiresAt, now.toISOString()]
    );

    const origin = resolveAppOrigin(req);
    const resetUrl = `${origin}/admin?reset_token=${rawToken}`;

    const sent = await sendPasswordResetEmail({
      to: email,
      displayName: admin.display_name,
      username: admin.username,
      resetUrl,
    });

    if (!sent.sent && sent.reason === 'NO_EMAIL_PROVIDER') {
      res.status(503).json({
        error:
          'El envío automático por correo aún no está configurado en el servidor (falta RESEND_API_KEY). Usa la opción "Por WhatsApp".',
      });
      return;
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reset-with-token', resetTokenLimiter, async (req, res, next) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (token.length < 20) {
      res.status(400).json({ error: 'Enlace de recuperación inválido.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres.' });
      return;
    }

    const db = getDb();
    const tokenHash = hashSessionToken(token);
    const nowIso = new Date().toISOString();

    const row = await db.queryOne<{ admin_id: number; used_at: string | null; expires_at: string }>(
      'SELECT admin_id, used_at, expires_at FROM password_reset_tokens WHERE id = ?',
      [tokenHash]
    );

    if (!row || row.used_at || row.expires_at <= nowIso) {
      res.status(400).json({ error: 'Este enlace ya expiró o fue utilizado. Solicita uno nuevo.' });
      return;
    }

    const newHash = bcrypt.hashSync(newPassword, 12);
    const adminId = Number(row.admin_id);
    await db.withTransaction(async (tx) => {
      await tx.execute('UPDATE admins SET password_hash = ?, must_change_password = 0 WHERE id = ?', [
        newHash,
        adminId,
      ]);
      await tx.execute('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?', [
        nowIso,
        tokenHash,
      ]);
      await tx.execute('DELETE FROM sessions WHERE admin_id = ?', [adminId]);
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
