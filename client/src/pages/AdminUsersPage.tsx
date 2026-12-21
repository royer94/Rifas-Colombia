import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Copy, KeyRound, MessageCircle, RefreshCw, Users, X } from 'lucide-react';
import { ApiError, apiFetch } from '../utils/api';
import { buildWhatsAppDirectUrl, formatDateTimeCo } from '../utils/format';

interface UserRow {
  id: number;
  username: string;
  displayName: string;
  plan: 'free' | 'pro';
  maxRaffles: number;
  createdAt: string;
  raffleCount: number;
  contactPhone: string;
}

interface GlobalStats {
  totalUsers: number;
  totalRaffles: number;
  totalSoldNumbers: number;
}

interface RequestRow {
  id: number;
  contactName: string;
  contactPhone: string;
  usernameHint: string;
  createdAt: string;
  candidates: Array<{ id: number; username: string; displayName: string; raffleCount: number }>;
}

interface ResetResult {
  username: string;
  displayName: string;
  tempPassword: string;
  phone: string;
}

export function AdminUsersPage() {
  const [stats, setStats] = useState<GlobalStats | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ResetResult | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{
        stats?: GlobalStats;
        users: UserRow[];
        requests: RequestRow[];
      }>('/api/admin/users');
      setStats(res.stats ?? null);
      setUsers(res.users);
      setRequests(res.requests);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudieron cargar los usuarios.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleReset = async (userId: number, phone: string, requestId?: number) => {
    if (
      !window.confirm(
        'Se generará una clave temporal y se cerrarán las sesiones de este usuario. ¿Continuar?'
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ username: string; displayName: string; tempPassword: string }>(
        `/api/admin/users/${userId}/reset-password`,
        { method: 'POST', body: JSON.stringify({ requestId }) }
      );
      setResult({
        username: res.username,
        displayName: res.displayName,
        tempPassword: res.tempPassword,
        phone,
      });
      setCopied(false);
      await load();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'No se pudo restablecer la contraseña.');
    } finally {
      setBusy(false);
    }
  };

  const handleDismiss = async (requestId: number) => {
    await apiFetch(`/api/admin/users/requests/${requestId}/dismiss`, { method: 'POST' }).catch(
      () => {}
    );
    await load();
  };

  const handlePlanChange = async (userId: number, plan: 'free' | 'pro', maxRaffles: number) => {
    setBusy(true);
    try {
      await apiFetch(`/api/admin/users/${userId}/plan`, {
        method: 'POST',
        body: JSON.stringify({ plan, maxRaffles }),
      });
      await load();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'No se pudo actualizar el plan.');
    } finally {
      setBusy(false);
    }
  };

  const whatsappUrl = result
    ? buildWhatsAppDirectUrl(
        result.phone,
        `¡Hola ${result.displayName}! Te ayudamos a recuperar tu acceso a Rifas Colombia.\n\n` +
          `👤 Usuario: ${result.username}\n🔑 Clave temporal: ${result.tempPassword}\n\n` +
          `Entra a ${window.location.origin}/admin y cámbiala por una nueva en "Cambiar clave".`
      )
    : '#';

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-3">
          <Link
            to="/admin"
            aria-label="Volver a Mis Rifas"
            className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600" />
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900">
              Usuarios y recuperación de acceso
            </h1>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-6 space-y-6">
        {error && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm font-semibold text-rose-800">
            {error}
          </div>
        )}

        {loading && (
          <div className="flex items-center gap-2 text-slate-600 font-semibold">
            <RefreshCw className="w-5 h-5 animate-spin text-indigo-600" />
            <span>Cargando...</span>
          </div>
        )}

        {!loading && (
          <>
            {stats && (
              <section className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl bg-white border border-slate-200 p-4">
                  <p className="text-xs font-bold text-slate-500 uppercase">Organizadores</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900">{stats.totalUsers}</p>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200 p-4">
                  <p className="text-xs font-bold text-slate-500 uppercase">Rifas creadas</p>
                  <p className="mt-1 text-2xl font-extrabold text-indigo-700">
                    {stats.totalRaffles}
                  </p>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200 p-4">
                  <p className="text-xs font-bold text-slate-500 uppercase">Boletas pagadas</p>
                  <p className="mt-1 text-2xl font-extrabold text-emerald-700">
                    {stats.totalSoldNumbers}
                  </p>
                </div>
              </section>
            )}

            <section className="space-y-3">
              <h2 className="text-lg font-extrabold text-slate-900">
                Solicitudes pendientes ({requests.length})
              </h2>

              {requests.length === 0 ? (
                <div className="rounded-2xl bg-white border border-slate-200 p-5 text-sm text-slate-500">
                  No hay solicitudes de recuperación pendientes.
                </div>
              ) : (
                requests.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl bg-white border border-amber-300 p-4 shadow-xs space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="text-sm text-slate-700 space-y-0.5">
                        <p>
                          <strong className="text-slate-900">{r.contactName}</strong> · WhatsApp{' '}
                          <strong>{r.contactPhone}</strong>
                        </p>
                        <p className="text-xs text-slate-500">
                          Usuario indicado: {r.usernameHint || '(no lo recuerda)'} ·{' '}
                          {formatDateTimeCo(r.createdAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDismiss(r.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Descartar</span>
                      </button>
                    </div>

                    {r.candidates.length === 0 ? (
                      <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                        No encontramos un usuario que coincida automáticamente. Búscalo en la lista de
                        abajo.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-xs font-bold text-slate-600 uppercase">Posibles usuarios</p>
                        {r.candidates.map((c) => (
                          <div
                            key={c.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2"
                          >
                            <p className="text-sm text-slate-800">
                              <strong>@{c.username}</strong> · {c.displayName} · {c.raffleCount} rifa(s)
                            </p>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleReset(c.id, r.contactPhone, r.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold px-3 py-1.5 text-xs"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>Generar clave temporal</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-extrabold text-slate-900">
                Todos los usuarios ({users.length})
              </h2>
              <div className="space-y-2">
                {users.map((u) => (
                  <div
                    key={u.id}
                    className="rounded-2xl bg-white border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="text-sm text-slate-700">
                      <p className="flex flex-wrap items-center gap-2">
                        <strong className="text-slate-900">@{u.username}</strong> · {u.displayName}
                        {u.username !== 'admin' && (
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                              u.plan === 'pro'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {u.plan === 'pro'
                              ? `Pro (máx. ${u.maxRaffles} activas)`
                              : `Gratis (máx. ${u.maxRaffles})`}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        {u.raffleCount} rifa(s)
                        {u.contactPhone ? ` · WhatsApp ${u.contactPhone}` : ''} · Registrado{' '}
                        {formatDateTimeCo(u.createdAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {u.username !== 'admin' && (
                        <>
                          {u.plan === 'pro' ? (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handlePlanChange(u.id, 'pro', (u.maxRaffles ?? 3) + 1)
                                }
                                className="rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1.5 text-xs font-bold text-indigo-800"
                              >
                                +1 cupo ($7.000)
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handlePlanChange(u.id, 'free', 1)}
                                className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700"
                              >
                                Pasar a Gratis
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handlePlanChange(u.id, 'pro', 3)}
                                className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1.5 text-xs font-bold text-white"
                              >
                                Activar Pro (3 activas)
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handlePlanChange(u.id, 'free', (u.maxRaffles ?? 1) + 1)
                                }
                                className="rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1.5 text-xs font-bold text-indigo-800"
                              >
                                +1 cupo
                              </button>
                            </>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReset(u.id, u.contactPhone)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 px-3 py-1.5 text-xs font-bold text-slate-700"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Restablecer contraseña</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                Las contraseñas se guardan cifradas y no se pueden ver; solo se puede generar una clave temporal nueva.
              </p>
            </section>
          </>
        )}
      </main>

      {result && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">Clave temporal generada</h2>
            <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-1.5 text-sm">
              <p>
                Usuario: <strong>{result.username}</strong>
              </p>
              <p>
                Clave temporal: <strong className="text-lg tracking-wider">{result.tempPassword}</strong>
              </p>
            </div>
            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              Cópiala o envíala ahora: <strong>no se volverá a mostrar</strong>. El usuario deberá cambiarla al entrar.
            </p>
            <div className="flex flex-col gap-2">
              {result.phone && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-3 text-sm"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Enviar por WhatsApp</span>
                </a>
              )}
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard
                    .writeText(`Usuario: ${result.username}\nClave temporal: ${result.tempPassword}`)
                    .catch(() => {});
                  setCopied(true);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 font-bold py-2.5 text-sm text-slate-800"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? '¡Copiado!' : 'Copiar usuario y clave'}</span>
              </button>
              <button
                type="button"
                onClick={() => setResult(null)}
                className="rounded-2xl py-2 text-sm font-bold text-slate-600 hover:text-slate-900"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
