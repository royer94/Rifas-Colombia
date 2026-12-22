import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Search, Sparkles, Trophy } from 'lucide-react';

export type NumberStatus = 'available' | 'pending' | 'paid';

export interface GridNumberItem {
  number: string;
  pair?: [string, string] | null;
  status: NumberStatus;
}

interface NumberGridProps {
  numbers: GridNumberItem[];
  selectedNumbers?: string[];
  winningNumber?: string | null;
  disabled?: boolean;
  allowClickTaken?: boolean;
  activeInspectNumber?: string | null;
  onNumberClick: (item: GridNumberItem) => void;
}

export function NumberGrid({
  numbers,
  selectedNumbers = [],
  winningNumber = null,
  disabled = false,
  allowClickTaken = false,
  activeInspectNumber = null,
  onNumberClick,
}: NumberGridProps) {
  const selectedSet = useMemo(() => new Set(selectedNumbers), [selectedNumbers]);
  const isLargeBoard = numbers.length > 100;
  const hasPairs = useMemo(() => numbers.some((n) => Array.isArray(n.pair) && n.pair.length === 2), [numbers]);

  const [activeBlock, setActiveBlock] = useState(0);
  const [searchNum, setSearchNum] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const blocks = useMemo(() => {
    if (!isLargeBoard) return [];
    const out: Array<{ index: number; label: string; availableCount: number }> = [];
    for (let i = 0; i < numbers.length; i += 100) {
      const slice = numbers.slice(i, i + 100);
      const start = slice[0]?.number ?? '';
      const end = slice[slice.length - 1]?.number ?? '';
      out.push({
        index: i / 100,
        label: `${start}–${end}`,
        availableCount: slice.filter((n) => n.status === 'available').length,
      });
    }
    return out;
  }, [isLargeBoard, numbers]);

  const visibleNumbers = useMemo(() => {
    const q = searchNum.trim();
    if (q) {
      return numbers.filter((n) => {
        const matchesPair = n.pair ? n.pair[0].includes(q) || n.pair[1].includes(q) : false;
        const matches = n.number.includes(q) || matchesPair;
        return matches && (!onlyAvailable || n.status === 'available');
      });
    }
    if (!isLargeBoard) {
      return onlyAvailable ? numbers.filter((n) => n.status === 'available') : numbers;
    }
    const slice = numbers.slice(activeBlock * 100, activeBlock * 100 + 100);
    return onlyAvailable ? slice.filter((n) => n.status === 'available') : slice;
  }, [activeBlock, isLargeBoard, numbers, onlyAvailable, searchNum]);

  return (
    <div className="space-y-3">
      {(isLargeBoard || hasPairs) && (
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                inputMode="numeric"
                value={searchNum}
                onChange={(e) =>
                  setSearchNum(e.target.value.replace(/\D/g, '').slice(0, isLargeBoard ? 3 : 2))
                }
                placeholder={
                  hasPairs
                    ? 'Buscar tu número de la suerte (ej: 87)...'
                    : 'Buscar número exacto (ej: 347)...'
                }
                className="w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <label className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyAvailable}
                onChange={(e) => setOnlyAvailable(e.target.checked)}
                className="w-4 h-4 rounded"
              />
              <span>Solo disponibles</span>
            </label>
          </div>

          {isLargeBoard && !searchNum.trim() && (
            <div className="flex flex-wrap gap-1.5">
              {blocks.map((b) => (
                <button
                  key={b.index}
                  type="button"
                  onClick={() => setActiveBlock(b.index)}
                  className={`rounded-xl px-2.5 py-1.5 text-xs font-bold border transition ${
                    activeBlock === b.index
                      ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {b.label}{' '}
                  <span className="opacity-75 font-semibold">({b.availableCount})</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {visibleNumbers.length === 0 ? (
        <p className="text-center text-sm text-slate-500 py-6">
          No hay números que coincidan con tu búsqueda.
        </p>
      ) : (
        <div
          className={
            hasPairs
              ? 'grid grid-cols-4 sm:grid-cols-5 md:grid-cols-10 gap-2 sm:gap-2.5'
              : 'grid grid-cols-5 sm:grid-cols-10 gap-2 sm:gap-2.5'
          }
        >
          {visibleNumbers.map((item) => {
            const isSelected = selectedSet.has(item.number);
            const isWinner = winningNumber
              ? item.pair
                ? item.pair[0] === winningNumber || item.pair[1] === winningNumber
                : winningNumber === item.number
              : false;
            const isInspected = activeInspectNumber === item.number;
            const isTaken = item.status !== 'available';
            const isClickable = !disabled && (allowClickTaken || !isTaken);

            let containerClasses =
              'bg-white border-slate-300 text-slate-900 hover:border-indigo-500 hover:bg-indigo-50/40 active:scale-[0.97]';
            let statusLabel = 'Disponible';

            if (item.status === 'pending') {
              containerClasses =
                'bg-amber-100 border-amber-400 text-amber-950 ' +
                (allowClickTaken
                  ? 'hover:bg-amber-200 active:scale-[0.97]'
                  : 'cursor-not-allowed opacity-95');
              statusLabel = 'Pendiente de pago';
            } else if (item.status === 'paid') {
              containerClasses =
                'bg-emerald-100 border-emerald-500 text-emerald-950 ' +
                (allowClickTaken
                  ? 'hover:bg-emerald-200 active:scale-[0.97]'
                  : 'cursor-not-allowed opacity-95');
              statusLabel = 'Pagado';
            } else if (isSelected) {
              containerClasses =
                'bg-indigo-600 border-indigo-700 text-white shadow-md ring-2 ring-indigo-300 active:scale-[0.97]';
              statusLabel = 'Seleccionado';
            }

            if (isWinner) {
              containerClasses += ' ring-4 ring-yellow-400 border-yellow-600';
            } else if (isInspected) {
              containerClasses += ' ring-2 ring-slate-900';
            }

            const ariaLabel = item.pair
              ? `Puesto ${item.number} (${item.pair[0]} y ${item.pair[1]}): ${statusLabel}`
              : `Número ${item.number}: ${statusLabel}`;

            return (
              <button
                key={item.number}
                type="button"
                disabled={!isClickable}
                onClick={() => isClickable && onNumberClick(item)}
                aria-label={ariaLabel}
                aria-pressed={isSelected}
                className={`relative flex flex-col items-center justify-center rounded-xl border-2 min-h-[54px] sm:min-h-[58px] px-1 py-1.5 transition select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${containerClasses}`}
              >
                {item.pair ? (
                  <span className="text-sm sm:text-[15px] font-extrabold tracking-tight tabular-nums leading-none">
                    {item.pair[0]}·{item.pair[1]}
                  </span>
                ) : (
                  <span className="text-base sm:text-lg font-extrabold tracking-tight tabular-nums leading-none">
                    {item.number}
                  </span>
                )}

                <span className="mt-1 flex items-center gap-0.5 text-[10px] font-semibold leading-none">
                  {item.status === 'pending' && (
                    <>
                      <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>Pend.</span>
                    </>
                  )}
                  {item.status === 'paid' && (
                    <>
                      <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>Pago</span>
                    </>
                  )}
                  {item.status === 'available' && isSelected && (
                    <>
                      <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>Elegido</span>
                    </>
                  )}
                  {item.status === 'available' && !isSelected && (
                    <span className="text-slate-400 font-medium">Libre</span>
                  )}
                </span>

                {isWinner && (
                  <span
                    title="Número ganador"
                    className="absolute -top-2 -right-2 bg-yellow-400 text-yellow-950 rounded-full p-1 shadow border border-yellow-600"
                  >
                    <Trophy className="w-3 h-3" aria-hidden="true" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function NumberLegend({
  available,
  pending,
  paid,
}: {
  available: number;
  pending: number;
  paid: number;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs">
      <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-medium text-slate-700">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-4 rounded-md bg-white border-2 border-slate-300 inline-block" />
          Disponible
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-4 rounded-md bg-amber-100 border-2 border-amber-400 inline-flex items-center justify-center text-amber-900">
            <Clock className="w-2.5 h-2.5" />
          </span>
          Apartado (pendiente)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-4 rounded-md bg-emerald-100 border-2 border-emerald-500 inline-flex items-center justify-center text-emerald-900">
            <CheckCircle2 className="w-2.5 h-2.5" />
          </span>
          Pagado
        </span>
      </div>

      <div className="text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 rounded-xl px-3 py-1.5 self-start sm:self-auto">
        <span className="text-slate-900">{available}</span> disponibles /{' '}
        <span className="text-amber-800">{pending}</span> apartados /{' '}
        <span className="text-emerald-800">{paid}</span> pagados
      </div>
    </div>
  );
}
