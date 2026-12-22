import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import {
  SqliteDbAdapter,
  convertPlaceholders,
  setDbForTesting,
} from '../src/db/connection.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedInitialAdmin } from '../src/db/seed.js';
import { createApp, resetDatabaseInitForTesting } from '../src/index.js';
import { releaseExpiredNumbers } from '../src/services/expiration.js';

let server: http.Server;
let baseUrl = '';
const db = new SqliteDbAdapter(':memory:');

async function request(
  path: string,
  options: RequestInit & { cookie?: string } = {}
): Promise<{
  status: number;
  headers: Headers;
  body: string;
  rawBytes: Buffer;
  json: Record<string, any>;
}> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.cookie) {
    headers.set('Cookie', options.cookie);
  }
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });
  const rawBytes = Buffer.from(await res.arrayBuffer());
  const body = rawBytes.toString('utf8');
  let json: Record<string, any> = {};
  try {
    json = body ? JSON.parse(body) : {};
  } catch {
    json = {};
  }
  return { status: res.status, headers: res.headers, body, rawBytes, json };
}

function extractSessionCookie(headers: Headers): string {
  const setCookie = headers.get('set-cookie') ?? '';
  const match = setCookie.match(/rifas_session=[^;]+/);
  return match ? match[0] : '';
}

describe('Flujo completo de Rifas Colombia', () => {
  let adminCookie = '';
  let secondAdminCookie = '';
  let raffleId = 0;
  const raffleSlug = 'rifa-prueba-medellin';

  before(async () => {
    resetDatabaseInitForTesting();
    setDbForTesting(db);
    await runMigrations(db);
    await seedInitialAdmin(db);
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    setDbForTesting(null);
    resetDatabaseInitForTesting();
  });

  it('convierte placeholders SQL correctamente para PostgreSQL (Supabase)', () => {
    const converted = convertPlaceholders(
      "SELECT * FROM raffles WHERE slug = ? AND status != '?' AND id = ?"
    );
    assert.equal(converted, "SELECT * FROM raffles WHERE slug = $1 AND status != '?' AND id = $2");
  });

  it('crea el usuario admin inicial con bcrypt y bloquea tras 5 intentos fallidos', async () => {
    const row = (await db.queryOne<{
      username: string;
      password_hash: string;
      must_change_password: number;
    }>('SELECT username, password_hash, must_change_password FROM admins WHERE username = ?', [
      'admin',
    ]))!;

    assert.equal(row.username, 'admin');
    assert.equal(Number(row.must_change_password), 1);
    assert.ok(bcrypt.compareSync('Rifas2026!', row.password_hash));

    for (let i = 0; i < 4; i++) {
      const fail = await request('/api/admin/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: 'intentos_test', password: 'mal' }),
      });
      assert.equal(fail.status, 401);
    }
    const fifth = await request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'intentos_test', password: 'mal' }),
    });
    assert.equal(fifth.status, 429);

    const ok = await request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'Rifas2026!' }),
    });
    assert.equal(ok.status, 200);
    adminCookie = extractSessionCookie(ok.headers);
    assert.ok(adminCookie.startsWith('rifas_session='));
    assert.ok((ok.headers.get('set-cookie') ?? '').toLowerCase().includes('httponly'));
  });

  it('permite crear una rifa con imagen opcional y aísla los datos entre administradores', async () => {
    const missingOrganizerReject = await request('/api/admin/raffles', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        name: 'Rifa Sin Organizador',
        drawDate: '2026-12-20',
        prizeText: 'Premio',
        lotteryName: 'Lotería de Medellín',
        ticketPriceCop: 20000,
        paymentInstructions: 'Nequi 3001112233 a nombre de Juan',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(missingOrganizerReject.status, 400);

    const svgReject = await request('/api/admin/raffles', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        name: 'Rifa SVG Inválida',
        drawDate: '2026-12-20',
        prizeText: 'Premio',
        prizeImage: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        organizerName: 'Roman Ramirez',
        organizerPhone: '3014445566',
        lotteryName: 'Lotería de Medellín',
        ticketPriceCop: 20000,
        paymentInstructions: 'Nequi 3001112233 a nombre de Juan',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(svgReject.status, 400);

    const samplePng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    const createRes = await request('/api/admin/raffles', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        name: 'Rifa Prueba Medellín',
        slug: raffleSlug,
        description: 'Rifa benéfica transparente',
        drawDate: '2026-12-20',
        prizeText: 'Moto NMAX 2026 o $10.000.000',
        prizeImage: samplePng,
        organizerName: 'Roman Ramirez',
        organizerPhone: '3014445566',
        lotteryName: 'Lotería de Medellín',
        ticketPriceCop: 20000,
        paymentInstructions: 'Nequi 3001112233 a nombre de Juan',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.raffle.prizeImage, samplePng);
    assert.equal(createRes.json.raffle.organizerName, 'Roman Ramirez');
    assert.equal(createRes.json.raffle.organizerPhone, '+573014445566');
    raffleId = createRes.json.raffle.id;

    const reg2 = await request('/api/admin/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'otro_admin',
        displayName: 'Otro Organizador',
        password: 'Password123!',
      }),
    });
    assert.equal(reg2.status, 201);
    secondAdminCookie = extractSessionCookie(reg2.headers);

    const list2 = await request('/api/admin/raffles', { cookie: secondAdminCookie });
    assert.equal(list2.status, 200);
    assert.equal(list2.json.raffles.length, 0);

    const forbiddenDetail = await request(`/api/admin/raffles/${raffleId}`, {
      cookie: secondAdminCookie,
    });
    assert.equal(forbiddenDetail.status, 404);
  });

  it('garantiza reserva atómica anti-duplicados y no expone datos personales en la vista pública', async () => {
    const [res1, res2] = await Promise.all([
      request(`/api/public/raffles/${raffleSlug}/reserve`, {
        method: 'POST',
        body: JSON.stringify({
          numbers: ['27', '28'],
          fullName: 'Laura Martínez',
          phone: '3001234567',
          address: 'Envigado',
        }),
      }),
      request(`/api/public/raffles/${raffleSlug}/reserve`, {
        method: 'POST',
        body: JSON.stringify({
          numbers: ['27', '29'],
          fullName: 'Carlos Gómez',
          phone: '3109876543',
          address: 'Bello',
        }),
      }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    const winnerRes = res1.status === 201 ? res1 : res2;
    const loserRes = res1.status === 409 ? res1 : res2;

    assert.ok(loserRes.json.error.includes('27'));

    const publicBoard = await request(`/api/public/raffles/${raffleSlug}`);
    assert.equal(publicBoard.status, 200);
    assert.equal(publicBoard.json.counts.pending, 2);
    assert.equal(publicBoard.json.raffle.organizerName, 'Roman Ramirez');
    assert.equal(publicBoard.json.raffle.organizerPhone, '+573014445566');

    const expectedUnreserved = winnerRes === res1 ? '29' : '28';
    const numObj = publicBoard.json.numbers.find((n: any) => n.number === expectedUnreserved);
    assert.equal(numObj.status, 'available');

    assert.equal(publicBoard.body.includes('Laura Martínez'), false);
    assert.equal(publicBoard.body.includes('3001234567'), false);
    assert.equal(publicBoard.body.includes('Carlos Gómez'), false);
  });

  it('confirma pago, libera, reasigna, exporta CSV UTF-8 BOM y registra ganador', async () => {
    const detail = await request(`/api/admin/raffles/${raffleId}`, { cookie: adminCookie });
    assert.equal(detail.status, 200);
    const takenNumbers = detail.json.numbers
      .filter((n: any) => n.status === 'pending')
      .map((n: any) => n.number);
    assert.equal(takenNumbers.length, 2);

    const confirmRes = await request(
      `/api/admin/raffles/${raffleId}/numbers/${takenNumbers[0]}/confirm`,
      {
        method: 'POST',
        cookie: adminCookie,
        body: JSON.stringify({ paymentMethod: 'Nequi' }),
      }
    );
    assert.equal(confirmRes.status, 200);

    const releaseRes = await request(
      `/api/admin/raffles/${raffleId}/numbers/${takenNumbers[1]}/release`,
      {
        method: 'POST',
        cookie: adminCookie,
      }
    );
    assert.equal(releaseRes.status, 200);

    const csvRes = await request(`/api/admin/raffles/${raffleId}/export-csv`, {
      cookie: adminCookie,
    });
    assert.equal(csvRes.status, 200);
    assert.deepEqual(Array.from(csvRes.rawBytes.subarray(0, 3)), [0xef, 0xbb, 0xbf]);
    assert.ok(csvRes.body.includes(takenNumbers[0]));

    const winRes = await request(`/api/admin/raffles/${raffleId}/winner`, {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({ winningNumber: takenNumbers[0] }),
    });
    assert.equal(winRes.status, 200);

    const closedPublic = await request(`/api/public/raffles/${raffleSlug}`);
    assert.equal(closedPublic.status, 200);
    assert.equal(closedPublic.json.raffle.status, 'closed');
    assert.equal(closedPublic.json.raffle.winningNumber, takenNumbers[0]);
    assert.ok(closedPublic.json.raffle.winnerName);
    assert.equal(closedPublic.body.includes('3001234567'), false);
    assert.equal(closedPublic.body.includes('3109876543'), false);
  });

  it('libera automáticamente los números amarillos cuyo plazo ya venció', async () => {
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const buyerId = await db.insertReturningId(
      `INSERT INTO buyers (raffle_id, full_name, phone, address, created_at)
       VALUES (?, ?, ?, '', ?)`,
      [raffleId, 'Comprador Vencido', '3205556677', pastIso]
    );
    await db.execute(
      `INSERT INTO raffle_numbers (raffle_id, number, buyer_id, status, payment_method, reserved_at, expires_at, paid_at)
       VALUES (?, '77', ?, 'pending', '', ?, ?, NULL)`,
      [raffleId, buyerId, pastIso, pastIso]
    );

    const released = await releaseExpiredNumbers(db, raffleId);
    assert.equal(released, 1);

    const row = await db.queryOne<{ number: string }>(
      "SELECT number FROM raffle_numbers WHERE raffle_id = ? AND number = '77'",
      [raffleId]
    );
    assert.equal(row, undefined);
  });

  it('permite solicitar recuperación de acceso y al admin principal generar clave temporal', async () => {
    // Otro usuario no puede entrar a /api/admin/users
    const forbidden = await request('/api/admin/users', { cookie: secondAdminCookie });
    assert.equal(forbidden.status, 403);

    // Usuario solicita recuperación de contraseña
    const forgotRes = await request('/api/admin/auth/forgot', {
      method: 'POST',
      body: JSON.stringify({
        contactName: 'Otro Organizador',
        contactPhone: '3157778899',
        username: 'otro_admin',
      }),
    });
    assert.equal(forgotRes.status, 201);

    // El admin principal ve la solicitud y el candidato
    const listUsers = await request('/api/admin/users', { cookie: adminCookie });
    assert.equal(listUsers.status, 200);
    assert.ok(listUsers.json.users.length >= 2);
    assert.equal(listUsers.json.requests.length, 1);
    const reqItem = listUsers.json.requests[0];
    assert.equal(reqItem.candidates[0].username, 'otro_admin');

    // Genera clave temporal y resuelve solicitud
    const targetUserId = reqItem.candidates[0].id;
    const resetRes = await request(`/api/admin/users/${targetUserId}/reset-password`, {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({ requestId: reqItem.id }),
    });
    assert.equal(resetRes.status, 200);
    assert.ok(resetRes.json.tempPassword.length >= 8);

    // La sesión vieja de otro_admin fue revocada
    const oldSessionCheck = await request('/api/admin/auth/me', { cookie: secondAdminCookie });
    assert.equal(oldSessionCheck.status, 401);

    // Inicia sesión con la clave temporal y recibe mustChangePassword = true
    const tempLogin = await request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username: 'otro_admin',
        password: resetRes.json.tempPassword,
      }),
    });
    assert.equal(tempLogin.status, 200);
    assert.equal(tempLogin.json.admin.mustChangePassword, true);
    secondAdminCookie = extractSessionCookie(tempLogin.headers);
  });

  it('soporta tablero de 1000 números, combos, consulta de boletas, imagen OG y límites de plan', async () => {
    // Imagen OG de la rifa existente con prizeImage
    const ogImg = await request(`/api/public/raffles/${raffleSlug}/og-image`);
    assert.equal(ogImg.status, 200);
    assert.equal(ogImg.headers.get('content-type'), 'image/png');

    // otro_admin (plan free) NO puede crear tablero de 1000 números
    const r1Blocked1000 = await request('/api/admin/raffles', {
      method: 'POST',
      cookie: secondAdminCookie,
      body: JSON.stringify({
        name: 'Mega Rifa 1000',
        slug: 'mega-rifa-1000',
        drawDate: '2026-12-28',
        prizeText: 'Carro 0km',
        organizerName: 'Otro Organizador',
        organizerPhone: '3157778899',
        lotteryName: 'Lotería de Bogotá',
        ticketPriceCop: 10000,
        boardSize: 1000,
        comboCount: 3,
        comboPriceCop: 25000,
        paymentInstructions: 'Nequi 3157778899',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(r1Blocked1000.status, 403);

    // otro_admin (plan free, max_raffles = 1) sí puede crear su 1ra rifa de 100 números
    const r1Free = await request('/api/admin/raffles', {
      method: 'POST',
      cookie: secondAdminCookie,
      body: JSON.stringify({
        name: 'Rifa Gratis 100',
        slug: 'rifa-gratis-100',
        drawDate: '2026-12-28',
        prizeText: 'Premio Gratis',
        organizerName: 'Otro Organizador',
        organizerPhone: '3157778899',
        lotteryName: 'Lotería de Bogotá',
        ticketPriceCop: 10000,
        boardSize: 100,
        paymentInstructions: 'Nequi 3157778899',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(r1Free.status, 201);
    assert.equal(r1Free.json.raffle.boardSize, 100);

    // 2da rifa bloqueada por límite de Plan Gratis
    const r2Blocked = await request('/api/admin/raffles', {
      method: 'POST',
      cookie: secondAdminCookie,
      body: JSON.stringify({
        name: 'Segunda Rifa Bloqueada',
        drawDate: '2026-12-29',
        prizeText: 'Premio 2',
        organizerName: 'Otro Organizador',
        organizerPhone: '3157778899',
        lotteryName: 'Lotería de Bogotá',
        ticketPriceCop: 10000,
        paymentInstructions: 'Nequi 3157778899',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(r2Blocked.status, 403);

    // Admin principal mejora a otro_admin a Plan Pro -> ya puede crear mega-rifa-1000 con combo 3x25000
    const listUsers = await request('/api/admin/users', { cookie: adminCookie });
    const otro = listUsers.json.users.find((u: any) => u.username === 'otro_admin');
    const upgradeRes = await request(`/api/admin/users/${otro.id}/plan`, {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({ plan: 'pro', maxRaffles: 999 }),
    });
    assert.equal(upgradeRes.status, 200);

    const r1 = await request('/api/admin/raffles', {
      method: 'POST',
      cookie: secondAdminCookie,
      body: JSON.stringify({
        name: 'Mega Rifa 1000',
        slug: 'mega-rifa-1000',
        drawDate: '2026-12-28',
        prizeText: 'Carro 0km',
        organizerName: 'Otro Organizador',
        organizerPhone: '3157778899',
        lotteryName: 'Lotería de Bogotá',
        ticketPriceCop: 10000,
        boardSize: 1000,
        comboCount: 3,
        comboPriceCop: 25000,
        paymentInstructions: 'Nequi 3157778899',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(r1.status, 201);
    assert.equal(r1.json.raffle.boardSize, 1000);
    assert.equal(r1.json.raffle.comboCount, 3);
    assert.equal(r1.json.raffle.comboPriceCop, 25000);

    // Reserva 4 números de 3 cifras con combo 3x25000 -> total 35000 (1 combo + 1 suelto)
    const reserveRes = await request('/api/public/raffles/mega-rifa-1000/reserve', {
      method: 'POST',
      body: JSON.stringify({
        numbers: ['007', '123', '456', '999'],
        fullName: 'Sofía Vargas',
        phone: '3112223344',
      }),
    });
    assert.equal(reserveRes.status, 201);
    assert.equal(reserveRes.json.reservation.totalCop, 35000);

    // Consulta "mis números" por celular
    const myTickets = await request('/api/public/raffles/mega-rifa-1000/my-tickets', {
      method: 'POST',
      body: JSON.stringify({ phone: '3112223344' }),
    });
    assert.equal(myTickets.status, 200);
    assert.equal(myTickets.json.found, true);
    assert.equal(myTickets.json.totalCop, 35000);
    assert.deepEqual(
      myTickets.json.tickets.map((t: any) => t.number),
      ['007', '123', '456', '999']
    );

    // Comprador internacional (EE.UU. y España) puede apartar y consultar sus números
    const usaReserve = await request('/api/public/raffles/mega-rifa-1000/reserve', {
      method: 'POST',
      body: JSON.stringify({
        numbers: ['500'],
        fullName: 'John Doe',
        phone: '+1 305 555 0199',
      }),
    });
    assert.equal(usaReserve.status, 201);
    assert.equal(usaReserve.json.reservation.buyerPhone, '+13055550199');

    const spainReserve = await request('/api/public/raffles/mega-rifa-1000/reserve', {
      method: 'POST',
      body: JSON.stringify({
        numbers: ['501'],
        fullName: 'Lucía García',
        phone: '+34 612 345 678',
      }),
    });
    assert.equal(spainReserve.status, 201);
    assert.equal(spainReserve.json.reservation.buyerPhone, '+34612345678');

    const usaLookup = await request('/api/public/raffles/mega-rifa-1000/my-tickets', {
      method: 'POST',
      body: JSON.stringify({ phone: '+1 (305) 555-0199' }),
    });
    assert.equal(usaLookup.status, 200);
    assert.equal(usaLookup.json.found, true);
    assert.deepEqual(
      usaLookup.json.tickets.map((t: any) => t.number),
      ['500']
    );
  });

  it('soporta paginación, correo de recuperación, comprobantes, vendedores, premios extra y auditoría', async () => {
    // 1. Correo de recuperación y fallback cuando no hay RESEND_API_KEY
    const saveEmail = await request('/api/admin/auth/email', {
      method: 'PUT',
      cookie: adminCookie,
      body: JSON.stringify({ email: 'admin@rifas.test' }),
    });
    assert.equal(saveEmail.status, 200);
    assert.equal(saveEmail.json.email, 'admin@rifas.test');

    const forgotEmail = await request('/api/admin/auth/forgot-email', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@rifas.test' }),
    });
    assert.equal(forgotEmail.status, 503);

    // 2. Paginación en /api/public/raffles y /api/admin/raffles
    const pubPage = await request('/api/public/raffles?page=1&limit=1');
    assert.equal(pubPage.status, 200);
    assert.equal(pubPage.json.raffles.length, 1);
    assert.ok(pubPage.json.pagination.total >= 2);
    assert.ok(pubPage.json.pagination.totalPages >= 2);

    const adminPage = await request('/api/admin/raffles?page=1&limit=1', { cookie: secondAdminCookie });
    assert.equal(adminPage.status, 200);
    assert.equal(adminPage.json.raffles.length, 1);
    assert.equal(adminPage.json.pagination.total, 2);

    // 3. Crear rifa con premios adicionales, vendedor, comprobante, visitas y auditoría
    const createExtra = await request('/api/admin/raffles', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        name: 'Rifa Completa Pro',
        slug: 'rifa-completa-pro',
        drawDate: '2026-12-30',
        prizeText: 'Moto + Secos',
        organizerName: 'Roman',
        organizerPhone: '3001112233',
        lotteryName: 'Lotería de Bogotá',
        ticketPriceCop: 15000,
        paymentInstructions: 'Nequi 3001112233',
        releaseHours: 24,
        status: 'active',
        extraPrizes: [{ id: 'seco-1', title: 'Bono $200.000', drawDate: '2026-12-24', winningNumber: null }],
      }),
    });
    assert.equal(createExtra.status, 201);
    const proRaffleId = createExtra.json.raffle.id;
    assert.equal(createExtra.json.raffle.extraPrizes.length, 1);

    // Agregar vendedor
    const addSeller = await request(`/api/admin/raffles/${proRaffleId}/sellers`, {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        name: 'Laura Ventas',
        code: 'LAURA10',
        phone: '3009998877',
        commissionPct: 10,
      }),
    });
    assert.equal(addSeller.status, 201);

    // Visita pública con ?v=LAURA10 (incrementa views_count; ?poll=1 no incrementa)
    const view1 = await request('/api/public/raffles/rifa-completa-pro?v=LAURA10');
    assert.equal(view1.status, 200);
    assert.equal(view1.json.seller.code, 'LAURA10');
    const viewPoll = await request('/api/public/raffles/rifa-completa-pro?poll=1');
    assert.equal(viewPoll.status, 200);

    // Reservar con sellerCode y luego subir comprobante
    const resSeller = await request('/api/public/raffles/rifa-completa-pro/reserve', {
      method: 'POST',
      body: JSON.stringify({
        numbers: ['12', '13'],
        fullName: 'Carlos Vendedor',
        phone: '3104445566',
        sellerCode: 'LAURA10',
      }),
    });
    assert.equal(resSeller.status, 201);
    assert.equal(resSeller.json.reservation.sellerName, 'Laura Ventas');

    const samplePng =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const proofRes = await request('/api/public/raffles/rifa-completa-pro/proof', {
      method: 'POST',
      body: JSON.stringify({
        phone: '3104445566',
        paymentProof: samplePng,
      }),
    });
    assert.equal(proofRes.status, 200);
    assert.deepEqual(proofRes.json.updatedNumbers, ['12', '13']);

    // Registrar ganador de premio adicional (no cierra la rifa)
    const extraWin = await request(`/api/admin/raffles/${proRaffleId}/winner`, {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({ winningNumber: '12', prizeId: 'seco-1' }),
    });
    assert.equal(extraWin.status, 200);

    // Verificar detalle admin: viewsCount === 1, comprobante, vendedor, premio extra y auditLogs
    const detail = await request(`/api/admin/raffles/${proRaffleId}`, { cookie: adminCookie });
    assert.equal(detail.status, 200);
    assert.equal(detail.json.raffle.viewsCount, 1);
    assert.equal(detail.json.raffle.status, 'active');
    assert.equal(detail.json.raffle.extraPrizes[0].winningNumber, '12');
    assert.equal(detail.json.sellers[0].pendingCount, 2);
    assert.equal(detail.json.participants[0].proofImages.length, 1);
    assert.ok(detail.json.auditLogs.length >= 4);
  });

  it('blinda borrado y edición con ventas, y permite cancelar con motivo y archivar', async () => {
    // Crear rifa vacía -> se puede borrar mientras tenga 0 números
    const emptyRaffle = await request('/api/admin/raffles', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        name: 'Rifa Vacia Borrable',
        slug: 'rifa-vacia-borrable',
        drawDate: '2026-12-30',
        prizeText: 'Bono',
        organizerName: 'Roman',
        organizerPhone: '3001112233',
        lotteryName: 'Lotería de Bogotá',
        ticketPriceCop: 10000,
        paymentInstructions: 'Nequi 3001112233',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(emptyRaffle.status, 201);
    const delEmpty = await request(`/api/admin/raffles/${emptyRaffle.json.raffle.id}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    assert.equal(delEmpty.status, 200);

    // Crear rifa con venta pagada -> bloquea DELETE y cambios críticos en PUT
    const protRaffle = await request('/api/admin/raffles', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        name: 'Rifa Protegida',
        slug: 'rifa-protegida',
        drawDate: '2026-12-30',
        prizeText: 'Televisor 65',
        organizerName: 'Roman',
        organizerPhone: '3001112233',
        lotteryName: 'Lotería de Bogotá',
        ticketPriceCop: 10000,
        paymentInstructions: 'Nequi 3001112233',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(protRaffle.status, 201);
    const protId = protRaffle.json.raffle.id;

    const assignPaid = await request(`/api/admin/raffles/${protId}/numbers/assign`, {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        numbers: ['05'],
        fullName: 'Comprador Protegido',
        phone: '3005556677',
        markPaid: true,
      }),
    });
    assert.equal(assignPaid.status, 201);

    const delBlocked = await request(`/api/admin/raffles/${protId}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    assert.equal(delBlocked.status, 409);

    const editBlocked = await request(`/api/admin/raffles/${protId}`, {
      method: 'PUT',
      cookie: adminCookie,
      body: JSON.stringify({
        name: 'Rifa Protegida',
        drawDate: '2026-12-30',
        prizeText: 'Otro Premio Distinto',
        organizerName: 'Roman',
        organizerPhone: '3001112233',
        lotteryName: 'Lotería de Bogotá',
        ticketPriceCop: 20000,
        paymentInstructions: 'Nequi 3001112233',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(editBlocked.status, 400);

    // Cancelar rifa con motivo -> pasa a cancelada, conserva datos y bloquea reservas/ganador
    const cancelRes = await request(`/api/admin/raffles/${protId}/cancel`, {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({ reason: 'Fuerza mayor, devolución total por WhatsApp.' }),
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.json.raffle.isCancelled, true);

    const publicCancelled = await request('/api/public/raffles/rifa-protegida');
    assert.equal(publicCancelled.status, 200);
    assert.equal(publicCancelled.json.raffle.isCancelled, true);
    assert.match(publicCancelled.json.raffle.cancelledReason, /Fuerza mayor/);

    const reserveBlocked = await request('/api/public/raffles/rifa-protegida/reserve', {
      method: 'POST',
      body: JSON.stringify({ numbers: ['06'], fullName: 'Tarde', phone: '3008889900' }),
    });
    assert.equal(reserveBlocked.status, 400);

    const winnerBlocked = await request(`/api/admin/raffles/${protId}/winner`, {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({ winningNumber: '05' }),
    });
    assert.equal(winnerBlocked.status, 400);

    // Archivar rifa cancelada -> desaparece de la lista principal y aparece en ?archived=1
    const archRes = await request(`/api/admin/raffles/${protId}/archive`, {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({ archived: true }),
    });
    assert.equal(archRes.status, 200);

    const activeList = await request('/api/admin/raffles', { cookie: adminCookie });
    assert.equal(activeList.json.raffles.some((r: any) => r.id === protId), false);

    const archivedList = await request('/api/admin/raffles?archived=1', { cookie: adminCookie });
    assert.equal(archivedList.json.raffles.some((r: any) => r.id === protId), true);
  });

  it('aplica CSP, tope de pendientes por comprador y revoca otras sesiones al cambiar clave', async () => {
    // 1. Header Content-Security-Policy presente
    const health = await request('/api/health');
    assert.ok(health.headers.get('content-security-policy')?.includes("default-src 'self'"));

    // 2. Tope de 15 números pendientes por comprador en una misma rifa
    const capRaffle = await request('/api/admin/raffles', {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({
        name: 'Rifa Tope Pendientes',
        slug: 'rifa-tope-pendientes',
        drawDate: '2026-12-30',
        prizeText: 'Bicicleta',
        organizerName: 'Roman',
        organizerPhone: '3001112233',
        lotteryName: 'Lotería de Bogotá',
        ticketPriceCop: 5000,
        paymentInstructions: 'Nequi 3001112233',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(capRaffle.status, 201);

    const sixteen = Array.from({ length: 16 }, (_, i) => String(i).padStart(2, '0'));
    const blockedReserve = await request('/api/public/raffles/rifa-tope-pendientes/reserve', {
      method: 'POST',
      body: JSON.stringify({
        numbers: sixteen,
        fullName: 'Acaparador Test',
        phone: '3120001122',
      }),
    });
    assert.equal(blockedReserve.status, 400);
    assert.match(blockedReserve.json.error, /máximo 15/i);

    // 3. Dos sesiones activas: cambiar clave revoca la otra sesión pero mantiene la actual
    const s1 = await request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: process.env.ADMIN_SEED_PASSWORD ?? 'Rifas2026!' }),
    });
    assert.equal(s1.status, 200);
    const cookie1 = extractSessionCookie(s1.headers);

    const s2 = await request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: process.env.ADMIN_SEED_PASSWORD ?? 'Rifas2026!' }),
    });
    assert.equal(s2.status, 200);
    const cookie2 = extractSessionCookie(s2.headers);

    const changePwd = await request('/api/admin/auth/change-password', {
      method: 'POST',
      cookie: cookie1,
      body: JSON.stringify({
        currentPassword: process.env.ADMIN_SEED_PASSWORD ?? 'Rifas2026!',
        newPassword: 'NuevaClaveSegura2026!',
      }),
    });
    assert.equal(changePwd.status, 200);

    // La sesión actual sigue activa
    const stillValid = await request('/api/admin/auth/me', { cookie: cookie1 });
    assert.equal(stillValid.status, 200);

    // La otra sesión fue invalidada
    const revoked = await request('/api/admin/auth/me', { cookie: cookie2 });
    assert.equal(revoked.status, 401);
  });

  it('fija organizador/WhatsApp al perfil y limita Plan Pro a 3 rifas activas por defecto', async () => {
    // Re-inicia sesión como admin con la clave cambiada en la prueba anterior
    const adminRelogin = await request('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'NuevaClaveSegura2026!' }),
    });
    assert.equal(adminRelogin.status, 200);
    adminCookie = extractSessionCookie(adminRelogin.headers);

    const reg = await request('/api/admin/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'pro_test',
        displayName: 'Organizador Real',
        organizerPhone: '3012223344',
        password: 'ClaveSegura2026!',
      }),
    });
    assert.equal(reg.status, 201);
    const proCookie = extractSessionCookie(reg.headers);
    const proUserId = reg.json.admin.id;

    // Admin principal activa Plan Pro sin pasar maxRaffles -> debe quedar en 3
    const activatePro = await request(`/api/admin/users/${proUserId}/plan`, {
      method: 'POST',
      cookie: adminCookie,
      body: JSON.stringify({ plan: 'pro' }),
    });
    assert.equal(activatePro.status, 200);
    assert.equal(activatePro.json.maxRaffles, 3);

    // Crea 3 rifas activas intentando enviar otro nombre/WhatsApp -> servidor fija los de la cuenta
    for (let i = 1; i <= 3; i += 1) {
      const r = await request('/api/admin/raffles', {
        method: 'POST',
        cookie: proCookie,
        body: JSON.stringify({
          name: `Rifa Pro ${i}`,
          drawDate: '2026-12-30',
          prizeText: `Premio ${i}`,
          organizerName: 'Persona Prestada',
          organizerPhone: '3999999999',
          lotteryName: 'Lotería de Bogotá',
          ticketPriceCop: 10000,
          paymentInstructions: 'Nequi 3012223344',
          releaseHours: 24,
          status: 'active',
        }),
      });
      assert.equal(r.status, 201);
      assert.equal(r.json.raffle.organizerName, 'Organizador Real');
      assert.equal(r.json.raffle.organizerPhone, '+573012223344');
    }

    // La 4ta rifa activa debe ser bloqueada con 403 mencionando $7.000
    const r4 = await request('/api/admin/raffles', {
      method: 'POST',
      cookie: proCookie,
      body: JSON.stringify({
        name: 'Rifa Pro 4 Bloqueada',
        drawDate: '2026-12-30',
        prizeText: 'Premio 4',
        organizerName: 'Organizador Real',
        organizerPhone: '3012223344',
        lotteryName: 'Lotería de Bogotá',
        ticketPriceCop: 10000,
        paymentInstructions: 'Nequi 3012223344',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(r4.status, 403);
    assert.match(r4.json.error, /7\.000/);
  });

  it('genera 50 puestos de doble oportunidad al azar cubriendo 00-99 y resuelve ganador por pareja', async () => {
    const reg = await request('/api/admin/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        username: 'doble_op_test',
        password: 'Password2026!',
        displayName: 'Org Doble',
        organizerPhone: '3023334455',
      }),
    });
    assert.equal(reg.status, 201);
    const cookie = extractSessionCookie(reg.headers);

    // En plan Gratis no se permite crear tableros de 1.000 números
    const blocked1000 = await request('/api/admin/raffles', {
      method: 'POST',
      cookie,
      body: JSON.stringify({
        name: 'Rifa 1000 Bloqueada Gratis',
        drawDate: '2026-12-30',
        prizeText: 'Carro',
        organizerName: 'Org Doble',
        organizerPhone: '3023334455',
        lotteryName: 'Lotería de Medellín',
        ticketPriceCop: 10000,
        boardSize: 1000,
        paymentInstructions: 'Nequi 3023334455',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(blocked1000.status, 403);
    assert.match(blocked1000.json.error, /1\.000/);

    const create = await request('/api/admin/raffles', {
      method: 'POST',
      cookie,
      body: JSON.stringify({
        name: 'Rifa Doble Oportunidad',
        drawDate: '2026-12-30',
        prizeText: 'Moto',
        organizerName: 'Org Doble',
        organizerPhone: '3023334455',
        lotteryName: 'Lotería de Medellín',
        ticketPriceCop: 20000,
        boardSize: 50,
        paymentInstructions: 'Nequi 3023334455',
        releaseHours: 24,
        status: 'active',
      }),
    });
    assert.equal(create.status, 201);
    const raffle = create.json.raffle;
    const pairs: Array<[string, string]> = raffle.numberPairs;
    assert.equal(Array.isArray(pairs), true);
    assert.equal(pairs.length, 50);

    const flat = pairs.flat();
    assert.equal(new Set(flat).size, 100);
    for (let i = 0; i < 100; i++) {
      assert.equal(flat.includes(String(i).padStart(2, '0')), true);
    }

    // Elegir un puesto que tenga al menos un número >= 50 para probar el rango completo 00-99
    const spotIdx = pairs.findIndex((p) => Number(p[1]) >= 50);
    assert.ok(spotIdx >= 0);
    const spotNumber = String(spotIdx).padStart(2, '0');
    const winningLotteryNumber = pairs[spotIdx][1];

    const reserve = await request(`/api/public/raffles/${raffle.slug}/reserve`, {
      method: 'POST',
      body: JSON.stringify({
        numbers: [spotNumber],
        fullName: 'Ganador Doble',
        phone: '3101112233',
      }),
    });
    assert.equal(reserve.status, 201);

    const winRes = await request(`/api/admin/raffles/${raffle.id}/winner`, {
      method: 'POST',
      cookie,
      body: JSON.stringify({ winningNumber: winningLotteryNumber }),
    });
    assert.equal(winRes.status, 200);
    assert.equal(winRes.json.winningNumber, winningLotteryNumber);
    assert.equal(winRes.json.winningSpot, spotNumber);
    assert.equal(winRes.json.winner?.fullName, 'Ganador Doble');

    const pub = await request(`/api/public/raffles/${raffle.slug}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.json.raffle.winningNumber, winningLotteryNumber);
    assert.equal(pub.json.raffle.winningSpot, spotNumber);
    assert.equal(pub.json.raffle.winnerName, 'Ganador Doble');
    assert.deepEqual(pub.json.numbers[spotIdx].pair, pairs[spotIdx]);
  });
});
