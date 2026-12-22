import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Gift,
  ImagePlus,
  MessageCircle,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Ticket,
  Trash2,
  Trophy,
  UserCheck,
  X,
} from 'lucide-react';
import { GridNumberItem, NumberGrid, NumberLegend } from '../components/NumberGrid';
import { ExtraPrizeItem } from '../components/RaffleFormModal';
import { SiteFooter } from '../components/SiteFooter';
import { ApiError, apiFetch } from '../utils/api';
import {
  buildPaymentProofWhatsAppMessage,
  buildWhatsAppDirectUrl,
  buildWhatsAppShareUrl,
  calculateTotalCop,
  compressPrizeImageFile,
  formatCop,
  formatDateCo,
  formatDateTimeCo,
  getDrawCountdown,
  normalizeColombianPhone,
} from '../utils/format';
import { downloadDigitalTicketPng } from '../utils/ticketImage';

interface PublicRaffleResponse {
  raffle: {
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
    boardSize?: number;
    comboCount?: number | null;
    comboPriceCop?: number | null;
    paymentInstructions: string;
    releaseHours: number;
    status: 'active' | 'closed';
    winningNumber: string | null;
    extraPrizes?: ExtraPrizeItem[];
    isCancelled?: boolean;
    cancelledReason?: string;
    cancelledAt?: string | null;
    winnerName: string | null;
    winnerStatus: 'paid' | 'pending' | 'unclaimed' | null;
  };
  seller?: { code: string; name: string } | null;
  numbers: GridNumberItem[];
  counts: {
    available: number;
    pending: number;
    paid: number;
  };
  serverTime: string;
}

interface ReservationConfirmation {
  raffleName: string;
  raffleSlug: string;
  drawDate: string;
  prizeText: string;
  organizerName?: string;
  organizerPhone?: string;
  lotteryName: string;
  numbers: string[];
  ticketPriceCop: number;
  totalCop: number;
  releaseHours: number;
  expiresAt: string;
  paymentInstructions: string;
  buyerName: string;
  buyerPhone: string;
}

export function PublicRafflePage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const sellerCode = (searchParams.get('v') ?? '').trim().toUpperCase();
  const [data, setData] = useState<PublicRaffleResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [showModal, setShowModal] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [paymentProof, setPaymentProof] = useState('');
  const [proofBusy, setProofBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [confirmation, setConfirmation] = useState<ReservationConfirmation | null>(null);
  const [copiedInstructions, setCopiedInstructions] = useState(false);
  const [boardNotice, setBoardNotice] = useState('');

  const [showLookupModal, setShowLookupModal] = useState(false);
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [lookupProofMsg, setLookupProofMsg] = useState('');
  const [lookupProofBusy, setLookupProofBusy] = useState(false);
  const [lookupResult, setLookupResult] = useState<{
    found: boolean;
    buyerName: string;
    totalCop: number;
    tickets: Array<{ number: string; status: 'pending' | 'paid'; hasProof?: boolean }>;
  } | null>(null);

  const selectedRef = useRef<string[]>([]);
  selectedRef.current = selected;
  const showModalRef = useRef(false);
  showModalRef.current = showModal;

  const fetchBoard = useCallback(
    async (silent = false) => {
      if (!slug) return;
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams();
        if (silent) params.set('poll', '1');
        if (sellerCode) params.set('v', sellerCode);
        const qs = params.toString();
        const res = await apiFetch<PublicRaffleResponse>(
          `/api/public/raffles/${slug}${qs ? `?${qs}` : ''}`
        );
        setData(res);
        setError('');

        // Si algún número que el visitante estaba eligiendo fue tomado por otro usuario, deseleccionarlo y avisar
        const availableSet = new Set(
          res.numbers.filter((n) => n.status === 'available').map((n) => n.number)
        );
        const removed = selectedRef.current.filter((n) => !availableSet.has(n));
        if (removed.length > 0) {
          setSelected((prev) => prev.filter((n) => availableSet.has(n)));
          setBoardNotice(
            removed.length === 1
              ? `El número ${removed[0]} acaba de ser tomado por otra persona.`
              : `Los números ${removed.join(', ')} acaban de ser tomados por otras personas.`
          );
        }
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'No pudimos cargar esta rifa.');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [slug, sellerCode]
  );

  useEffect(() => {
    fetchBoard(false);
    const interval = window.setInterval(() => {
      if (!showModalRef.current) {
        fetchBoard(true);
      }
    }, 4000);

    const onFocus = () => {
      if (!showModalRef.current) {
        fetchBoard(true);
      }
    };
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [fetchBoard]);

  const handleToggleNumber = (item: GridNumberItem) => {
    if (!data || data.raffle.status !== 'active' || item.status !== 'available') return;
    setBoardNotice('');
    setSelected((prev) =>
      prev.includes(item.number)
        ? prev.filter((n) => n !== item.number)
        : [...prev, item.number].sort()
    );
  };

  const totalCop = useMemo(() => {
    if (!data) return 0;
    return calculateTotalCop(
      selected.length,
      data.raffle.ticketPriceCop,
      data.raffle.comboCount,
      data.raffle.comboPriceCop
    );
  }, [data, selected.length]);

  const handleLookupTickets = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug) return;
    const cleanPhone = normalizeColombianPhone(lookupPhone);
    if (!cleanPhone) {
      setLookupError(
        'Ingresa un celular o WhatsApp válido (ej: 3001234567 en Colombia o +1 3055550199 con indicativo).'
      );
      return;
    }
    setLookupError('');
    setLookupBusy(true);
    try {
      const res = await apiFetch<{
        found: boolean;
        buyerName: string;
        totalCop: number;
        tickets: Array<{ number: string; status: 'pending' | 'paid' }>;
      }>(`/api/public/raffles/${slug}/my-tickets`, {
        method: 'POST',
        body: JSON.stringify({ phone: cleanPhone }),
      });
      setLookupResult(res);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'No pudimos consultar tus números.');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleSubmitReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug || !data) return;

    const cleanName = fullName.trim();
    const cleanPhone = normalizeColombianPhone(phone);

    if (cleanName.length < 3) {
      setFormError('Escribe tu nombre completo (mínimo 3 caracteres).');
      return;
    }
    if (!cleanPhone) {
      setFormError(
        'Ingresa un celular o WhatsApp válido (ej: 3001234567 en Colombia o +1 3055550199 con indicativo de tu país).'
      );
      return;
    }
    if (selected.length === 0) {
      setFormError('Selecciona al menos un número disponible.');
      return;
    }

    setFormError('');
    setSubmitting(true);

    try {
      const res = await apiFetch<{ reservation: ReservationConfirmation }>(
        `/api/public/raffles/${slug}/reserve`,
        {
          method: 'POST',
          body: JSON.stringify({
            numbers: selected,
            fullName: cleanName,
            phone: cleanPhone,
            address: address.trim(),
            paymentProof: paymentProof || undefined,
            sellerCode: sellerCode || undefined,
          }),
        }
      );

      setConfirmation(res.reservation);
      setShowModal(false);
      setSelected([]);
      setFullName('');
      setPhone('');
      setAddress('');
      setPaymentProof('');
      await fetchBoard(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const taken = Array.isArray(err.data.takenNumbers)
          ? (err.data.takenNumbers as string[])
          : [];
        setFormError(err.message);
        setBoardNotice(err.message);
        if (taken.length > 0) {
          setSelected((prev) => prev.filter((n) => !taken.includes(n)));
        }
        await fetchBoard(true);
      } else {
        setFormError(err instanceof Error ? err.message : 'Error al apartar los números.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyInstructions = async () => {
    if (!confirmation) return;
    try {
      await navigator.clipboard.writeText(confirmation.paymentInstructions);
      setCopiedInstructions(true);
      setTimeout(() => setCopiedInstructions(false), 2500);
    } catch {
      // Fallback silencioso
    }
  };

  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
  const whatsappShareUrl = data
    ? buildWhatsAppShareUrl(
        `¡Participa en la rifa "${data.raffle.name}"! 🏆 Premio: ${data.raffle.prizeText}. Valor del número: ${formatCop(data.raffle.ticketPriceCop)}. Elige tus números aquí: ${shareUrl}`
      )
    : '#';

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <RefreshCw className="w-8 h-8 animate-spin text-indigo-600" />
          <p className="font-semibold">Cargando tablero de la rifa...</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl bg-white border border-slate-200 p-6 text-center shadow-sm">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h1 className="mt-3 text-xl font-bold text-slate-900">Rifa no disponible</h1>
          <p className="mt-2 text-sm text-slate-600">{error || 'No pudimos encontrar esta rifa.'}</p>
          <Link
            to="/"
            className="mt-5 inline-flex items-center justify-center rounded-xl bg-indigo-600 text-white px-4 py-2.5 text-sm font-bold hover:bg-indigo-700"
          >
            Ver otras rifas
          </Link>
        </div>
      </div>
    );
  }

  const { raffle, numbers, counts } = data;
  const isClosed = raffle.status === 'closed';
  const boardSize = raffle.boardSize ?? 100;
  const boardRangeLabel =
    boardSize === 1000
      ? '000 al 999'
      : boardSize === 50
      ? '50 puestos de doble oportunidad (00 al 99)'
      : '00 al 99';
  const countdown = getDrawCountdown(raffle.drawDate, raffle.status);

  const proofWhatsAppMessage = confirmation
    ? buildPaymentProofWhatsAppMessage({
        buyerName: confirmation.buyerName,
        raffleName: confirmation.raffleName,
        numbers: confirmation.numbers,
        totalCop: confirmation.totalCop,
      })
    : '';
  const proofOrganizerPhone = confirmation?.organizerPhone || raffle.organizerPhone || '';
  const proofWhatsAppUrl = confirmation
    ? proofOrganizerPhone
      ? buildWhatsAppDirectUrl(proofOrganizerPhone, proofWhatsAppMessage)
      : buildWhatsAppShareUrl(proofWhatsAppMessage)
    : '#';

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      {/* Barra superior compacta */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 py-2.5 flex items-center justify-between gap-2">
          <Link to="/" className="inline-flex items-center gap-2 text-slate-800 font-bold text-sm">
            <Ticket className="w-5 h-5 text-indigo-600" />
            <span>Rifas Colombia</span>
          </Link>

          <a
            href={whatsappShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs sm:text-sm font-bold shadow-xs transition"
          >
            <Share2 className="w-4 h-4" />
            <span>Compartir por WhatsApp</span>
          </a>
        </div>
      </div>

      <main className="max-w-4xl mx-auto px-3 sm:px-4 pt-5 space-y-5">
        {/* Encabezado de la rifa */}
        <section className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full ${
                  isClosed ? 'bg-slate-200 text-slate-800' : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {isClosed ? 'Rifa cerrada' : 'Rifa abierta · En vivo'}
              </span>
              {countdown && !isClosed && (
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full border ${
                    countdown.tone === 'today'
                      ? 'bg-rose-100 text-rose-900 border-rose-300'
                      : countdown.tone === 'soon'
                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                      : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{countdown.label}</span>
                </span>
              )}
            </div>
            <span className="text-sm font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-full">
              {formatCop(raffle.ticketPriceCop)} por número
            </span>
          </div>

          <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            {raffle.name}
          </h1>

          {raffle.description && (
            <p className="mt-2 text-slate-600 text-sm sm:text-base whitespace-pre-line">
              {raffle.description}
            </p>
          )}

          {raffle.prizeImage && (
            <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
              <img
                src={raffle.prizeImage}
                alt={`Imagen del premio: ${raffle.prizeText}`}
                className="w-full max-h-72 sm:max-h-80 object-contain mx-auto"
              />
            </div>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-indigo-50/70 border border-indigo-100 p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-indigo-700">
                <Gift className="w-4 h-4" />
                <span>Premio</span>
              </div>
              <p className="mt-1 font-extrabold text-slate-900 text-sm sm:text-base">
                {raffle.prizeText}
              </p>
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                <Calendar className="w-4 h-4" />
                <span>Fecha del sorteo</span>
              </div>
              <p className="mt-1 font-bold text-slate-900 text-sm sm:text-base">
                {formatDateCo(raffle.drawDate)}
              </p>
              {countdown && !isClosed && (
                <p className="mt-0.5 text-xs font-semibold text-indigo-700">
                  {countdown.label}
                </p>
              )}
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                <Ticket className="w-4 h-4" />
                <span>Lotería</span>
              </div>
              <p className="mt-1 font-bold text-slate-900 text-sm sm:text-base">
                {raffle.lotteryName}
              </p>
            </div>
          </div>

          <p className="mt-4 text-xs sm:text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
            Gana quien tenga el número igual a las{' '}
            <strong>{boardSize === 1000 ? 'tres últimas cifras' : 'dos últimas cifras'}</strong>{' '}
            del premio mayor de <strong>{raffle.lotteryName}</strong> en la fecha del sorteo.
            {boardSize === 50 && (
              <>
                {' '}
                Cada puesto incluye <strong>2 números únicos al azar del 00 al 99</strong> (doble
                oportunidad), así siempre hay ganador.
              </>
            )}
          </p>

          {raffle.comboCount && raffle.comboPriceCop && (
            <div className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm font-bold text-amber-950">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Promoción activa: lleva <strong>{raffle.comboCount} números</strong> por{' '}
                  <strong>{formatCop(raffle.comboPriceCop)}</strong> (se aplica automático al elegir)
                </span>
              </span>
            </div>
          )}

          {(raffle.organizerName || raffle.organizerPhone) && (
            <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-800">
                <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Organiza:{' '}
                  <strong className="text-slate-950">
                    {raffle.organizerName || 'Organizador verificado'}
                  </strong>
                  {raffle.organizerPhone ? ` · Cel: ${raffle.organizerPhone}` : ''}
                </span>
              </div>
              {raffle.organizerPhone && (
                <a
                  href={buildWhatsAppDirectUrl(
                    raffle.organizerPhone,
                    `¡Hola${raffle.organizerName ? ` ${raffle.organizerName}` : ''}! Tengo una consulta sobre la rifa "${raffle.name}".`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 text-xs shadow-xs transition"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Contactar por WhatsApp</span>
                </a>
              )}
            </div>
          )}

          {data.seller && (
            <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs font-semibold text-indigo-900">
              Vendedor asignado: <strong>{data.seller.name}</strong> ({data.seller.code})
            </div>
          )}

          {raffle.extraPrizes && raffle.extraPrizes.length > 0 && (
            <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-wide text-amber-900 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-amber-600" />
                <span>Premios adicionales / secos</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {raffle.extraPrizes.map((ep) => (
                  <div
                    key={ep.id}
                    className="rounded-xl bg-white border border-amber-200/80 px-3 py-2 text-xs flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-bold text-slate-900">{ep.title}</p>
                      <p className="text-slate-500">Sorteo: {formatDateCo(ep.drawDate)}</p>
                    </div>
                    {ep.winningNumber && (
                      <span className="rounded-lg bg-amber-400 text-amber-950 font-extrabold px-2 py-1">
                        #{ep.winningNumber}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Ganador o cancelación si la rifa está cerrada */}
        {isClosed && (
          <section
            className={`rounded-3xl border-2 p-5 shadow-xs ${
              raffle.isCancelled
                ? 'bg-rose-50 border-rose-300'
                : 'bg-gradient-to-r from-amber-50 to-yellow-50 border-amber-300'
            }`}
          >
            {raffle.isCancelled ? (
              <div className="space-y-2">
                <p className="font-extrabold text-rose-900 text-base sm:text-lg flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
                  <span>Rifa cancelada por el organizador</span>
                </p>
                {raffle.cancelledReason && (
                  <p className="text-sm text-rose-950 font-semibold">
                    Motivo: {raffle.cancelledReason}
                  </p>
                )}
                <p className="text-xs text-rose-800">
                  Los registros de apartados y pagos se mantienen visibles en "Consultar mis números"
                  para transparencia y devoluciones.
                </p>
              </div>
            ) : raffle.winningNumber ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-amber-400 text-amber-950 flex items-center justify-center font-extrabold text-2xl shadow-sm shrink-0">
                    {raffle.winningNumber}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-amber-900 font-bold text-sm">
                      <Trophy className="w-4 h-4" />
                      <span>Resultado oficial del sorteo</span>
                    </div>
                    {raffle.winnerStatus === 'paid' && raffle.winnerName ? (
                      <p className="text-lg font-extrabold text-slate-900 mt-0.5">
                        ¡Ganador(a): {raffle.winnerName}! 🎉
                      </p>
                    ) : raffle.winnerStatus === 'pending' && raffle.winnerName ? (
                      <p className="text-base font-bold text-amber-900 mt-0.5">
                        Número {raffle.winningNumber} apartado por {raffle.winnerName} (pago pendiente)
                      </p>
                    ) : (
                      <p className="text-base font-bold text-slate-700 mt-0.5">
                        Número ganador {raffle.winningNumber} (quedó disponible)
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <p className="font-bold text-amber-950 text-sm sm:text-base">
                Esta rifa ya cerró. El organizador publicará pronto el número ganador.
              </p>
            )}
          </section>
        )}

        {/* Confirmación después de apartar números */}
        {confirmation && (
          <section
            id="confirmacion-apartado"
            className="rounded-3xl bg-white border-2 border-emerald-500 p-5 sm:p-6 shadow-md space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-emerald-700">
                <CheckCircle2 className="w-7 h-7 shrink-0" />
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                    ¡Números apartados con éxito!
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600">
                    Tus números quedaron en amarillo (pendientes de pago) a nombre de{' '}
                    <strong>{confirmation.buyerName}</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmation(null)}
                aria-label="Cerrar confirmación"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5">
                <p className="text-xs font-bold text-amber-900 uppercase">Números apartados</p>
                <p className="mt-1 text-lg font-extrabold text-slate-900 tracking-wide">
                  {confirmation.numbers.join(', ')}
                </p>
              </div>
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5">
                <p className="text-xs font-bold text-emerald-900 uppercase">Total a pagar</p>
                <p className="mt-1 text-lg font-extrabold text-emerald-800">
                  {formatCop(confirmation.totalCop)}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="text-xs font-bold text-slate-700 uppercase flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Tiempo límite</span>
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {formatDateTimeCo(confirmation.expiresAt)}
                </p>
                <p className="text-xs text-slate-500">
                  {confirmation.releaseHours % 24 === 0
                    ? `(${confirmation.releaseHours / 24} ${
                        confirmation.releaseHours / 24 === 1 ? 'día' : 'días'
                      } para pagar)`
                    : `(${confirmation.releaseHours}h para pagar)`}
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                  Instrucciones de pago
                </p>
                <button
                  type="button"
                  onClick={handleCopyInstructions}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-bold transition"
                >
                  {copiedInstructions ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      <span>¡Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar datos</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-sm sm:text-base whitespace-pre-line font-medium leading-relaxed">
                {confirmation.paymentInstructions}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <a
                href={proofWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold px-5 py-3.5 text-sm sm:text-base shadow-md transition"
              >
                <MessageCircle className="w-5 h-5" />
                <span>Enviar comprobante de pago por WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={() =>
                  downloadDigitalTicketPng({
                    raffleName: confirmation.raffleName,
                    raffleSlug: confirmation.raffleSlug,
                    buyerName: confirmation.buyerName,
                    numbers: confirmation.numbers,
                    totalCop: confirmation.totalCop,
                    status: 'pending',
                    prizeText: confirmation.prizeText,
                    lotteryName: confirmation.lotteryName,
                    drawDate: confirmation.drawDate,
                    organizerName: confirmation.organizerName || raffle.organizerName,
                  })
                }
                className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-indigo-600 bg-white hover:bg-indigo-50 text-indigo-700 font-extrabold px-4 py-3.5 text-sm transition"
              >
                <Download className="w-4 h-4" />
                <span>Descargar boleta (PNG)</span>
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-700 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
              <strong>Importante:</strong> El pago se realiza manualmente con los datos anteriores. El
              administrador confirmará tus números (pasarán a verde) apenas reciba tu transferencia o
              comprobante.
            </p>
          </section>
        )}

        {boardNotice && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-900 flex items-center justify-between gap-3"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
              {boardNotice}
            </span>
            <button
              type="button"
              onClick={() => setBoardNotice('')}
              className="text-rose-700 hover:text-rose-950 font-bold text-xs"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* Leyenda y contador */}
        <NumberLegend
          available={counts.available}
          pending={counts.pending}
          paid={counts.paid}
        />

        {/* Tablero */}
        <section className="rounded-3xl bg-white border border-slate-200 p-3.5 sm:p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              {isClosed
                ? `Tablero final (${boardRangeLabel})`
                : `Elige tus números (${boardRangeLabel})`}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setLookupError('');
                  setLookupResult(null);
                  setShowLookupModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold px-3 py-1.5 text-xs transition"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Consultar mis números</span>
              </button>
            </div>
          </div>

          <NumberGrid
            numbers={numbers}
            selectedNumbers={selected}
            winningNumber={raffle.winningNumber}
            disabled={isClosed}
            onNumberClick={handleToggleNumber}
          />
        </section>

        <SiteFooter className="pt-2 pb-4 px-2" />
      </main>

      {/* Barra inferior fija cuando el visitante tiene números seleccionados */}
      {!isClosed && selected.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 shadow-2xl">
          <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500 truncate">
                {selected.length} {selected.length === 1 ? 'número elegido' : 'números elegidos'}:{' '}
                <span className="text-slate-900 font-bold">{selected.join(', ')}</span>
              </p>
              <p className="text-base sm:text-lg font-extrabold text-indigo-700">
                Total: {formatCop(totalCop)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setFormError('');
                setShowModal(true);
              }}
              className="shrink-0 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white font-extrabold px-5 py-3 text-sm sm:text-base shadow-md transition"
            >
              Apartar números
            </button>
          </div>
        </div>
      )}

      {/* Modal formulario de compra */}
      {showModal && (
        <div className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">Apartar tus números</h2>
                <p className="text-xs text-slate-500">Sin cuenta ni contraseña · Confirmación inmediata</p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Cerrar formulario"
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 rounded-2xl bg-indigo-50 border border-indigo-100 p-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-indigo-800 uppercase">Números seleccionados</p>
                <p className="font-extrabold text-slate-900 mt-0.5">{selected.join(', ')}</p>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold text-indigo-800 uppercase">Total</p>
                <p className="text-lg font-extrabold text-indigo-700">{formatCop(totalCop)}</p>
              </div>
            </div>

            <form onSubmit={handleSubmitReservation} className="mt-4 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm font-semibold text-rose-800"
                >
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1">
                  Nombre completo <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ej: Camila Rodríguez"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1">
                  Celular o WhatsApp <span className="text-rose-600">*</span>
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ej: 3001234567 o +1 3055550199"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <p className="mt-1 text-xs text-slate-500">
                  En Colombia escribe tus 10 dígitos; desde otro país incluye el indicativo (ej: +1, +34, +52).
                </p>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1">
                  Dirección o ciudad <span className="text-slate-400 font-normal">(opcional)</span>
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Ej: Barrio El Poblado, Medellín"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1">
                  Comprobante de pago <span className="text-slate-400 font-normal">(opcional, si ya pagaste)</span>
                </label>
                {paymentProof ? (
                  <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
                    <img
                      src={paymentProof}
                      alt="Comprobante adjunto"
                      className="w-14 h-14 rounded-lg object-cover border border-emerald-300"
                    />
                    <div className="flex-1 text-xs text-emerald-950 font-semibold">
                      Comprobante listo para enviar con tu apartado.
                    </div>
                    <button
                      type="button"
                      onClick={() => setPaymentProof('')}
                      className="p-2 rounded-lg text-rose-700 hover:bg-rose-100"
                      title="Quitar comprobante"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="cursor-pointer flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/40 px-3 py-2.5 text-xs font-semibold text-slate-600">
                    <ImagePlus className="w-4 h-4 text-indigo-600" />
                    <span>{proofBusy ? 'Optimizando...' : 'Adjuntar captura de transferencia'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      disabled={proofBusy}
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setProofBusy(true);
                        setFormError('');
                        try {
                          setPaymentProof(await compressPrizeImageFile(file));
                        } catch (err) {
                          setFormError(err instanceof Error ? err.message : 'Error con la imagen.');
                        } finally {
                          setProofBusy(false);
                        }
                      }}
                    />
                  </label>
                )}
              </div>

              <p className="text-[11px] sm:text-xs text-slate-500 leading-relaxed">
                Al confirmar aceptas nuestras{' '}
                <Link
                  to="/politicas"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-indigo-600 underline"
                >
                  Políticas de uso
                </Link>
                : somos solo intermediarios tecnológicos; el pago y la entrega del premio dependen exclusivamente del organizador.
              </p>

              <div className="pt-1 flex flex-col sm:flex-row gap-2.5">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-extrabold py-3.5 px-5 text-base shadow-md transition"
                >
                  {submitting ? 'Apartando...' : `Confirmar apartado (${formatCop(totalCop)})`}
                </button>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="w-full sm:w-auto rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold py-3.5 px-5 text-sm"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal consultar mis números + boleta digital */}
      {showLookupModal && (
        <div className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Consultar mis números</h2>
                <p className="text-xs text-slate-500">
                  Ingresa tu celular para ver tus números y descargar tu boleta.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLookupModal(false)}
                aria-label="Cerrar consulta"
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleLookupTickets} className="space-y-3">
              {lookupError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-800">
                  {lookupError}
                </div>
              )}
              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1">
                  Celular o WhatsApp
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  value={lookupPhone}
                  onChange={(e) => setLookupPhone(e.target.value)}
                  placeholder="Ej: 3001234567 o +1 3055550199"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <button
                type="submit"
                disabled={lookupBusy}
                className="w-full rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-extrabold py-3 text-sm shadow"
              >
                {lookupBusy ? 'Buscando...' : 'Buscar mis números'}
              </button>
            </form>

            {lookupResult && !lookupResult.found && (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-center text-sm text-slate-600">
                No encontramos números apartados o pagados con ese celular en esta rifa.
              </div>
            )}

            {lookupResult && lookupResult.found && (
              <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200 p-4 space-y-3">
                <div>
                  <p className="text-xs font-bold text-indigo-800 uppercase">Titular</p>
                  <p className="font-extrabold text-slate-900">{lookupResult.buyerName}</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {lookupResult.tickets.map((t) => (
                    <span
                      key={t.number}
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-sm font-extrabold border ${
                        t.status === 'paid'
                          ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                          : 'bg-amber-100 border-amber-400 text-amber-950'
                      }`}
                    >
                      <span>{t.number}</span>
                      <span className="text-[10px] font-bold uppercase">
                        ({t.status === 'paid' ? 'Pagado' : 'Pend.'})
                      </span>
                    </span>
                  ))}
                </div>

                <p className="text-sm font-bold text-slate-800">
                  Total: <span className="text-indigo-700">{formatCop(lookupResult.totalCop)}</span>
                </p>

                <button
                  type="button"
                  onClick={() => {
                    const hasPaid = lookupResult.tickets.some((t) => t.status === 'paid');
                    const hasPending = lookupResult.tickets.some((t) => t.status === 'pending');
                    const ticketStatus =
                      hasPaid && hasPending ? 'mixed' : hasPaid ? 'paid' : 'pending';
                    downloadDigitalTicketPng({
                      raffleName: raffle.name,
                      raffleSlug: raffle.slug,
                      buyerName: lookupResult.buyerName,
                      numbers: lookupResult.tickets.map((t) => t.number),
                      totalCop: lookupResult.totalCop,
                      status: ticketStatus,
                      prizeText: raffle.prizeText,
                      lotteryName: raffle.lotteryName,
                      drawDate: raffle.drawDate,
                      organizerName: raffle.organizerName,
                    });
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold py-3 text-sm shadow"
                >
                  <Download className="w-4 h-4" />
                  <span>Descargar boleta (PNG)</span>
                </button>

                {lookupResult.tickets.some((t) => t.status === 'pending') && (
                  <div className="pt-2 border-t border-indigo-200/80 space-y-2">
                    <label className="cursor-pointer w-full inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 font-bold py-2.5 px-3 text-xs">
                      <ImagePlus className="w-4 h-4" />
                      <span>
                        {lookupProofBusy
                          ? 'Subiendo comprobante...'
                          : 'Subir comprobante de pago en la app'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        disabled={lookupProofBusy}
                        className="sr-only"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file || !slug) return;
                          const cleanPhone = normalizeColombianPhone(lookupPhone);
                          if (!cleanPhone) return;
                          setLookupProofBusy(true);
                          setLookupProofMsg('');
                          try {
                            const compressed = await compressPrizeImageFile(file);
                            await apiFetch(`/api/public/raffles/${slug}/proof`, {
                              method: 'POST',
                              body: JSON.stringify({
                                phone: cleanPhone,
                                paymentProof: compressed,
                              }),
                            });
                            setLookupProofMsg('¡Comprobante guardado! El organizador ya puede verlo.');
                          } catch (err) {
                            setLookupProofMsg(
                              err instanceof Error ? err.message : 'No se pudo subir el comprobante.'
                            );
                          } finally {
                            setLookupProofBusy(false);
                          }
                        }}
                      />
                    </label>
                    {lookupProofMsg && (
                      <p className="text-xs font-semibold text-emerald-800 text-center">
                        {lookupProofMsg}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
