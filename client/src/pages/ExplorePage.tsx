import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Gift,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trophy,
  UserCheck,
} from 'lucide-react';
import { SiteFooter } from '../components/SiteFooter';
import { apiFetch } from '../utils/api';
import { formatCop, formatDateCo, getDrawCountdown } from '../utils/format';

interface PublicRaffleSummary {
  id: number;
  slug: string;
  name: string;
  description: string;
  drawDate: string;
  prizeText: string;
  prizeImage?: string;
  organizerName?: string;
  organizerPhone?: string;
  lotteryName: string;
  ticketPriceCop: number;
  boardSize: number;
  comboCount?: number | null;
  comboPriceCop?: number | null;
  status: 'active' | 'closed';
  winningNumber: string | null;
  counts: {
    available: number;
    pending: number;
    paid: number;
  };
}

export function ExplorePage() {
  const [raffles, setRaffles] = useState<PublicRaffleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<{
      raffles: PublicRaffleSummary[];
      pagination?: { page: number; totalPages: number };
    }>(`/api/public/raffles?page=${page}&limit=9`)
      .then((res) => {
        if (active) {
          setRaffles(res.raffles);
          setTotalPages(res.pagination?.totalPages ?? 1);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'No se pudieron cargar las rifas.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white/95 backdrop-blur sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <Ticket className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
                Rifas Colombia
              </h1>
              <p className="text-xs text-slate-500">Explorar rifas activas</p>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Inicio</span>
            </Link>
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs sm:text-sm font-bold shadow-xs"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Panel Admin</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h2 className="text-2xl font-extrabold text-slate-900">Rifas públicas disponibles</h2>
            <p className="text-sm text-slate-500">
              Elige una rifa para ver los números disponibles y apartar en línea.
            </p>
          </div>
        </div>

        {loading && (
          <div className="grid gap-4 sm:grid-cols-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-44 rounded-2xl bg-white border border-slate-200 animate-pulse" />
            ))}
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800 text-sm">
            {error}
          </div>
        )}

        {!loading && !error && raffles.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-slate-700 font-semibold">Todavía no hay rifas activas publicadas.</p>
            <p className="text-slate-500 text-sm mt-1">
              Si eres organizador, entra al{' '}
              <Link to="/admin" className="text-indigo-600 font-semibold underline">
                Panel de Administración
              </Link>{' '}
              para crear la primera rifa.
            </p>
          </div>
        )}

        {!loading && !error && raffles.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {raffles.map((raffle) => {
              const countdown = getDrawCountdown(raffle.drawDate, raffle.status);
              return (
                <Link
                  key={raffle.id}
                  to={`/r/${raffle.slug}`}
                  className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-indigo-400 hover:shadow-md transition flex flex-col justify-between"
                >
                  <div>
                    {raffle.prizeImage && (
                      <div className="mb-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                        <img
                          src={raffle.prizeImage}
                          alt={`Premio: ${raffle.prizeText}`}
                          className="w-full h-40 object-contain mx-auto"
                        />
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-lg font-extrabold text-slate-900 group-hover:text-indigo-700 transition">
                        {raffle.name}
                      </h3>
                      <span
                        className={`shrink-0 text-xs font-bold px-2.5 py-1 rounded-full ${
                          raffle.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {raffle.status === 'active' ? 'Activa' : 'Cerrada'}
                      </span>
                    </div>

                    <div className="mt-3 space-y-1.5 text-sm text-slate-600">
                      <p className="flex items-center gap-2 font-semibold text-slate-800">
                        <Gift className="w-4 h-4 text-indigo-600 shrink-0" />
                        <span>{raffle.prizeText}</span>
                      </p>
                      <p className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>
                          {formatDateCo(raffle.drawDate)} · {raffle.lotteryName}
                        </span>
                      </p>
                      {countdown && raffle.status !== 'closed' && (
                        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-full">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>{countdown.label}</span>
                        </p>
                      )}
                      {raffle.comboCount && raffle.comboPriceCop && (
                        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full ml-1">
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Combo: {raffle.comboCount} por {formatCop(raffle.comboPriceCop)}
                          </span>
                        </p>
                      )}
                      {raffle.organizerName && (
                        <p className="flex items-center gap-2 text-xs text-slate-500">
                          <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>
                            Organiza: <strong className="text-slate-700">{raffle.organizerName}</strong>
                          </span>
                        </p>
                      )}
                      {raffle.status === 'closed' && raffle.winningNumber && (
                        <p className="flex items-center gap-2 text-amber-800 font-bold">
                          <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Número ganador: {raffle.winningNumber}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-sm font-bold text-indigo-700">
                      {formatCop(raffle.ticketPriceCop)} / número
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      {raffle.counts.available} de {raffle.boardSize} libres
                    </span>
                  </div>
                </Link>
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

      <SiteFooter className="max-w-5xl mx-auto px-4 py-8 mt-6 border-t border-slate-200" />
    </div>
  );
}
