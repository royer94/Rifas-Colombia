import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  Ban,
  Calendar,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  KeyRound,
  LogOut,
  Plus,
  ShieldCheck,
  Ticket,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { AdminRaffleFormInitial, RaffleFormModal } from '../components/RaffleFormModal';
import { SiteFooter } from '../components/SiteFooter';
import { AdminProfile } from './AdminLoginPage';
import { ApiError, apiFetch } from '../utils/api';
import { formatCop, formatDateCo } from '../utils/format';

interface AdminRaffleItem extends AdminRaffleFormInitial {
  id: number;
  winningNumber: string | null;
  isCancelled?: boolean;
  cancelledReason?: string;
  cancelledAt?: string | null;
  isArchived?: boolean;
  counts: {
    available: number;
    pending: number;
    paid: number;
  };
  totalCollectedCop: number;
  pendingAmountCop: number;
}

interface AdminDashboardPageProps {
  admin: AdminProfile;
  onAdminUpdated: (admin: AdminProfile) => void;
  onLogout: () => void;
}

export function AdminDashboardPage({
  admin,
  onAdminUpdated,
  onLogout,
}: AdminDashboardPageProps) {
  const [raffles, setRaffles] = useState<AdminRaffleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [showArchived, setShowArchived] = useState(false);

  const [cancellingRaffle, setCancellingRaffle] = useState<AdminRaffleItem | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);

  const [showRaffleModal, setShowRaffleModal] = useState(false);
  const [editingRaffle, setEditingRaffle] = useState<AdminRaffleItem | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState(admin.email ?? '');
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailMsg, setEmailMsg] = useState('');

  const fetchRaffles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        raffles: AdminRaffleItem[];
        pagination?: { page: number; totalPages: number };
      }>(`/api/admin/raffles?page=${page}&limit=9&archived=${showArchived ? '1' : '0'}`);
      setRaffles(res.raffles);
      setTotalPages(res.pagination?.totalPages ?? 1);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar tus rifas.');
    } finally {
      setLoading(false);
    }
  }, [page, showArchived]);

  useEffect(() => {
    fetchRaffles();
  }, [fetchRaffles]);

  const handleCopyPublicLink = async (slug: string) => {
    const url = `${window.location.origin}/r/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug(null), 2000);
    } catch {
      window.prompt('Copia este enlace de tu rifa:', url);
    }
  };

  const handleArchiveRaffle = async (raffle: AdminRaffleItem, archived: boolean) => {
    try {
      await apiFetch(`/api/admin/raffles/${raffle.id}/archive`, {
        method: 'POST',
        body: JSON.stringify({ archived }),
      });
      await fetchRaffles();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'No se pudo actualizar el archivo.');
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancellingRaffle) return;
    if (cancelReason.trim().length < 5) {
      setCancelError('Escribe el motivo de la cancelación (mínimo 5 caracteres).');
      return;
    }
    setCancelBusy(true);
    setCancelError('');
    try {
      await apiFetch(`/api/admin/raffles/${cancellingRaffle.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      setCancellingRaffle(null);
      setCancelReason('');
      await fetchRaffles();
    } catch (err) {
      setCancelError(err instanceof ApiError ? err.message : 'No se pudo cancelar la rifa.');
    } finally {
      setCancelBusy(false);
    }
  };

  const handleDeleteRaffle = async (raffle: AdminRaffleItem) => {
    if (
      !window.confirm(
        `¿Seguro que quieres eliminar la rifa "${raffle.name}"? Se borrarán todos sus números y compradores.`
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/api/admin/raffles/${raffle.id}`, { method: 'DELETE' });
      await fetchRaffles();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'No se pudo eliminar la rifa.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    if (newPassword.length < 8) {
      setPasswordError('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }
    setPasswordSaving(true);
    try {
      await apiFetch('/api/admin/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      onAdminUpdated({ ...admin, mustChangePassword: false });
      setShowPasswordModal(false);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setPasswordError(
        err instanceof ApiError ? err.message : 'No se pudo cambiar la contraseña.'
      );
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleLogoutClick = async () => {
    await apiFetch('/api/admin/auth/logout', { method: 'POST' }).catch(() => {});
    onLogout();
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
                Mis Rifas
              </h1>
              <p className="text-xs text-slate-500">
                Sesión: <strong>{admin.displayName}</strong> (@{admin.username})
                {admin.username !== 'admin' && (
                  <span
                    className={`ml-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      admin.plan === 'pro'
                        ? 'bg-indigo-100 text-indigo-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {admin.plan === 'pro'
                      ? `Plan Pro · máx. ${admin.maxRaffles ?? 3} activas`
                      : `Plan Gratis · ${raffles.length}/${admin.maxRaffles ?? 1} rifa(s)`}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {admin.username === 'admin' && (
              <Link
                to="/admin/usuarios"
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-3 py-2 text-xs sm:text-sm font-semibold text-indigo-800"
              >
                <Users className="w-4 h-4" />
                <span>Usuarios</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setPasswordError('');
                setShowPasswordModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700"
            >
              <KeyRound className="w-4 h-4 text-slate-500" />
              <span className="hidden sm:inline">Cambiar clave</span>
            </button>
            <button
              type="button"
              onClick={handleLogoutClick}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 transition"
            >
              <LogOut className="w-4 h-4" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pt-6 space-y-6">
        {admin.mustChangePassword && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-sm text-amber-950">
                <p className="font-bold">Estás usando la contraseña inicial por defecto</p>
                <p className="text-xs text-amber-800 mt-0.5">
                  Por seguridad, cambia la contraseña de <strong>admin</strong> apenas puedas.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswordModal(true)}
              className="shrink-0 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold px-4 py-2 text-xs sm:text-sm"
            >
              Cambiar contraseña ahora
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              Panel de rifas organizadas
            </h2>
            <p className="text-sm text-slate-500">
              Solo tú ves y administras las rifas creadas desde tu cuenta.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex bg-slate-200/80 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  setShowArchived(false);
                }}
                className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                  !showArchived ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Activas y recientes
              </button>
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  setShowArchived(true);
                }}
                className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                  showArchived ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Archivadas
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingRaffle(null);
                setShowRaffleModal(true);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-5 py-3 text-sm sm:text-base shadow-md transition"
            >
              <Plus className="w-5 h-5" />
              <span>Nueva rifa</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800 font-semibold">
            {error}
          </div>
        )}

        {loading && (
          <div className="grid gap-4 sm:grid-cols-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse" />
            ))}
          </div>
        )}

        {!loading && raffles.length === 0 && (
          <div className="rounded-3xl bg-white border border-slate-200 p-8 text-center shadow-xs">
            <Ticket className="w-10 h-10 text-indigo-600 mx-auto" />
            <h3 className="mt-3 text-lg font-extrabold text-slate-900">
              Aún no tienes rifas creadas
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Crea tu primera rifa para generar su enlace público y empezar a recibir apartados.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingRaffle(null);
                setShowRaffleModal(true);
              }}
              className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-5 py-2.5 text-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Crear primera rifa</span>
            </button>
          </div>
        )}

        {!loading && raffles.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2">
            {raffles.map((raffle) => {
              const canDelete = raffle.counts.paid === 0 && raffle.counts.pending === 0;
              const statusBadge = raffle.isCancelled
                ? 'bg-rose-100 text-rose-800'
                : raffle.status === 'active'
                ? 'bg-emerald-100 text-emerald-800'
                : raffle.status === 'draft'
                ? 'bg-slate-200 text-slate-700'
                : 'bg-amber-100 text-amber-900';
              const statusLabel = raffle.isCancelled
                ? 'Cancelada'
                : raffle.status === 'active'
                ? 'Activa'
                : raffle.status === 'draft'
                ? 'Borrador'
                : 'Cerrada';

              return (
                <article
                  key={raffle.id}
                  className="rounded-3xl bg-white border border-slate-200 p-5 shadow-xs flex flex-col justify-between gap-4"
                >
                  <div>
                    {raffle.prizeImage && (
                      <div className="mb-3 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                        <img
                          src={raffle.prizeImage}
                          alt={`Premio: ${raffle.prizeText}`}
                          className="w-full h-36 object-contain mx-auto"
                        />
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className={`inline-block text-xs font-bold px-2.5 py-0.5 rounded-full ${statusBadge}`}>
                          {statusLabel}
                        </span>
                        <h3 className="mt-2 text-lg font-extrabold text-slate-900">
                          {raffle.name}
                        </h3>
                      </div>
                      <span className="text-sm font-extrabold text-indigo-700 bg-indigo-50 px-3 py-1 rounded-xl shrink-0">
                        {formatCop(raffle.ticketPriceCop)}
                      </span>
                    </div>

                    <p className="mt-1.5 text-sm font-semibold text-slate-700">
                      Premio: {raffle.prizeText}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>
                        {formatDateCo(raffle.drawDate)} · {raffle.lotteryName}
                      </span>
                    </p>
                    {raffle.winningNumber && (
                      <p className="mt-1.5 text-xs font-bold text-amber-800 flex items-center gap-1">
                        <Trophy className="w-3.5 h-3.5" />
                        <span>Número ganador registrado: {raffle.winningNumber}</span>
                      </p>
                    )}

                    <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-2.5">
                        <p className="text-[11px] font-bold text-emerald-800 uppercase">Pagados</p>
                        <p className="text-lg font-extrabold text-emerald-900">
                          {raffle.counts.paid}
                        </p>
                      </div>
                      <div className="rounded-xl bg-amber-50 border border-amber-100 p-2.5">
                        <p className="text-[11px] font-bold text-amber-800 uppercase">Pendientes</p>
                        <p className="text-lg font-extrabold text-amber-900">
                          {raffle.counts.pending}
                        </p>
                      </div>
                      <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-2.5">
                        <p className="text-[11px] font-bold text-indigo-800 uppercase">Recaudo</p>
                        <p className="text-sm sm:text-base font-extrabold text-indigo-900 truncate">
                          {formatCop(raffle.totalCollectedCop)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    <Link
                      to={`/admin/rifas/${raffle.id}`}
                      className="flex-1 min-w-[150px] text-center rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3.5 py-2.5 text-sm transition"
                    >
                      Administrar tablero
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleCopyPublicLink(raffle.slug)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700"
                    >
                      {copiedSlug === raffle.slug ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-600" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Copiar enlace</span>
                        </>
                      )}
                    </button>

                    {raffle.status !== 'draft' && (
                      <Link
                        to={`/r/${raffle.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Abrir página pública"
                        className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white hover:bg-slate-50 p-2.5 text-slate-700"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </Link>
                    )}

                    {!raffle.isCancelled && (
                      <button
                        type="button"
                        title="Editar rifa"
                        onClick={() => {
                          setEditingRaffle(raffle);
                          setShowRaffleModal(true);
                        }}
                        className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white hover:bg-slate-50 p-2.5 text-slate-700"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    )}

                    {!raffle.isCancelled && !raffle.winningNumber && !canDelete && (
                      <button
                        type="button"
                        title="Cancelar rifa con aviso público"
                        onClick={() => {
                          setCancellingRaffle(raffle);
                          setCancelReason('');
                          setCancelError('');
                        }}
                        className="inline-flex items-center justify-center rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 p-2.5 text-amber-900"
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                    )}

                    {(raffle.status === 'closed' || raffle.isCancelled) && (
                      <button
                        type="button"
                        title={showArchived ? 'Restaurar a activas' : 'Archivar rifa'}
                        onClick={() => handleArchiveRaffle(raffle, !showArchived)}
                        className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white hover:bg-slate-100 p-2.5 text-slate-700"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        title="Eliminar rifa (solo sin ventas)"
                        onClick={() => handleDeleteRaffle(raffle)}
                        className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 p-2.5 text-slate-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-8 flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 px-4 py-2 text-sm font-bold text-slate-700"
            >
              Anterior
            </button>
            <span className="text-sm font-semibold text-slate-600">
              Página {page} de {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 px-4 py-2 text-sm font-bold text-slate-700"
            >
              Siguiente
            </button>
          </div>
        )}
      </main>

      <SiteFooter className="max-w-6xl mx-auto px-4 pt-8" />

      {showRaffleModal && (
        <RaffleFormModal
          initial={editingRaffle}
          defaultOrganizerName={admin.displayName}
          defaultOrganizerPhone={admin.organizerPhone}
          lockOrganizer={admin.username !== 'admin'}
          allowThousandBoard={admin.username === 'admin' || admin.plan === 'pro'}
          onClose={() => setShowRaffleModal(false)}
          onSaved={async () => {
            setShowRaffleModal(false);
            if (admin.username !== 'admin' && !admin.organizerPhone) {
              try {
                const me = await apiFetch<{ admin: AdminProfile }>('/api/admin/auth/me');
                onAdminUpdated(me.admin);
              } catch {
                // Silencioso
              }
            }
            fetchRaffles();
          }}
        />
      )}

      {cancellingRaffle && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 text-rose-700">
                <Ban className="w-5 h-5" />
                <h2 className="text-lg font-extrabold text-slate-900">Cancelar rifa</h2>
              </div>
              <button
                type="button"
                onClick={() => setCancellingRaffle(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Esta rifa ya tiene participantes, por seguridad no se puede borrar. Al cancelarla, el
              enlace público mostrará un aviso oficial con tu motivo y conservará el historial para
              devoluciones.
            </p>
            {cancelError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-800">
                {cancelError}
              </div>
            )}
            <form onSubmit={handleConfirmCancel} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1">
                  Motivo de la cancelación <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Ej: No se alcanzó el mínimo de boletas; contacta por WhatsApp para el reembolso."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={cancelBusy}
                  className="flex-1 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold py-3 text-sm"
                >
                  {cancelBusy ? 'Cancelando...' : 'Confirmar cancelación'}
                </button>
                <button
                  type="button"
                  onClick={() => setCancellingRaffle(null)}
                  className="rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-700"
                >
                  Volver
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPasswordModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-lg font-extrabold text-slate-900">Cambiar contraseña</h2>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
              {passwordError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-800">
                  {passwordError}
                </div>
              )}
              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1">
                  Contraseña actual
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1">
                  Nueva contraseña (mínimo 8 caracteres)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base"
                />
              </div>
              <button
                type="submit"
                disabled={passwordSaving}
                className="w-full rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold py-3 text-sm shadow"
              >
                {passwordSaving ? 'Actualizando...' : 'Guardar nueva contraseña'}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-slate-100 space-y-2">
              <label className="block text-sm font-bold text-slate-800">
                Correo de recuperación
              </label>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={recoveryEmail}
                  onChange={(e) => setRecoveryEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={emailSaving}
                  onClick={async () => {
                    setEmailMsg('');
                    setEmailSaving(true);
                    try {
                      const res = await apiFetch<{ email: string }>('/api/admin/auth/email', {
                        method: 'PUT',
                        body: JSON.stringify({ email: recoveryEmail.trim() }),
                      });
                      onAdminUpdated({ ...admin, email: res.email });
                      setEmailMsg('Correo guardado.');
                    } catch (err) {
                      setEmailMsg(
                        err instanceof ApiError ? err.message : 'No se pudo guardar el correo.'
                      );
                    } finally {
                      setEmailSaving(false);
                    }
                  }}
                  className="rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800"
                >
                  {emailSaving ? '...' : 'Guardar'}
                </button>
              </div>
              {emailMsg && <p className="text-xs font-semibold text-indigo-700">{emailMsg}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
