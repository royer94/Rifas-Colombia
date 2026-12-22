import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Download,
  FileSpreadsheet,
  Lock,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trophy,
  Zap,
} from 'lucide-react';
import { SiteFooter } from '../components/SiteFooter';

const PREVIEW_CELLS: Array<{
  num: string;
  state: 'free' | 'pending' | 'paid' | 'selected' | 'winner';
}> = [
  { num: '00', state: 'free' },
  { num: '04', state: 'pending' },
  { num: '07', state: 'paid' },
  { num: '12', state: 'selected' },
  { num: '15', state: 'free' },
  { num: '19', state: 'paid' },
  { num: '23', state: 'free' },
  { num: '27', state: 'winner' },
  { num: '31', state: 'pending' },
  { num: '38', state: 'free' },
];

const FAQS = [
  {
    q: '¿Cómo se evita que dos personas escojan el mismo número?',
    a: 'Al confirmar el apartado, el sistema bloquea los números en una sola transacción en la base de datos. Si alguien más tomó ese número segundos antes, se rechaza al instante y el tablero se actualiza en vivo.',
  },
  {
    q: '¿Cómo recibo el dinero de las boletas vendidas?',
    a: 'Directamente en tu Nequi, Daviplata, llave o cuenta bancaria. Tú escribes tus instrucciones de pago al crear la rifa, los compradores te envían el comprobante por WhatsApp y tú pasas sus números de amarillo a verde.',
  },
  {
    q: '¿Qué pasa si alguien aparta un número y nunca paga?',
    a: 'Puedes configurar entre 1 y 15 días de plazo. Si no confirmas el pago dentro de ese tiempo, el número se libera automáticamente y vuelve a quedar disponible.',
  },
  {
    q: '¿Cómo funciona el sorteo y la boleta digital?',
    a: 'Cada rifa juega con las 2 últimas cifras (o 3 últimas en tableros de 1.000) del premio mayor de la lotería colombiana que elijas. Tus compradores pueden consultar sus números con su celular y descargar su boleta en imagen PNG.',
  },
  {
    q: '¿Puedo empezar gratis?',
    a: 'Sí. Al crear tu cuenta recibes el Plan Inicial Gratis con 1 rifa de 50 o 100 números (doble oportunidad en 50), combos, WhatsApp y exportación a Excel. Los tableros de 1.000 números están incluidos en el Plan Pro.',
  },
];

export function HomePage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white/95 backdrop-blur sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <Ticket className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900 leading-tight">Rifas Colombia</h1>
              <p className="text-xs text-slate-500">Tu tablero de rifas en línea</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/explorar"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <Compass className="w-4 h-4 text-indigo-600" />
              <span className="hidden sm:inline">Explorar rifas</span>
              <span className="sm:hidden">Rifas</span>
            </Link>

            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs sm:text-sm font-bold shadow-xs transition"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Crear / Entrar</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8 sm:py-12 space-y-14">
        {/* Hero asimétrico alineado con el estilo de los talonarios */}
        <section className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200 px-3.5 py-1.5 text-xs font-bold text-indigo-800">
              <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>Pesos COP · Loterías oficiales de Colombia · Sin apps</span>
            </span>

            <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-950 leading-[1.1]">
              Tu talonario en línea,{' '}
              <span className="text-indigo-600">sin números repetidos.</span>
            </h2>

            <p className="text-slate-600 text-base sm:text-lg leading-relaxed max-w-2xl">
              Deja atrás los cuadernos y las capturas rayadas. Publica tu rifa de{' '}
              <strong className="text-slate-900">50 o 100 números gratis</strong> (y hasta{' '}
              <strong className="text-slate-900">1.000 en Plan Pro</strong>), comparte el
              enlace por WhatsApp y controla apartados, pagos y ganadores en tiempo real.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <Link
                to="/admin"
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-6 py-3.5 text-sm sm:text-base shadow-md transition"
              >
                <Zap className="w-5 h-5" />
                <span>Crear mi primera rifa gratis</span>
              </Link>
              <Link
                to="/explorar"
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold px-6 py-3.5 text-sm sm:text-base transition"
              >
                <Compass className="w-5 h-5 text-indigo-600" />
                <span>Ver rifas activas</span>
              </Link>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded bg-white border-2 border-slate-300 inline-block" />
                Disponible
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded bg-amber-100 border-2 border-amber-400 inline-block" />
                Apartado (amarillo)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded bg-emerald-100 border-2 border-emerald-500 inline-block" />
                Pagado (verde)
              </span>
            </div>
          </div>

          {/* Tarjeta visual estilo talonario */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl bg-white border-2 border-slate-200 p-5 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3.5">
                <div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                    Rifa abierta · En vivo
                  </span>
                  <h3 className="mt-1.5 text-lg font-extrabold text-slate-900">
                    Gran Rifa Fin de Año
                  </h3>
                  <p className="text-xs text-slate-500">
                    Lotería de Medellín · Premio: $2.000.000 COP
                  </p>
                </div>
                <span className="shrink-0 text-xs font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-full">
                  $20.000 / núm
                </span>
              </div>

              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-bold text-amber-950 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Combo activo: 3 números por $50.000</span>
              </div>

              <div className="grid grid-cols-5 gap-2" aria-hidden="true">
                {PREVIEW_CELLS.map((cell) => {
                  const styleMap = {
                    free: 'bg-white border-slate-300 text-slate-900',
                    pending: 'bg-amber-100 border-amber-400 text-amber-950',
                    paid: 'bg-emerald-100 border-emerald-500 text-emerald-950',
                    selected: 'bg-indigo-600 border-indigo-700 text-white ring-2 ring-indigo-200',
                    winner: 'bg-emerald-100 border-yellow-500 text-emerald-950 ring-2 ring-yellow-300',
                  };

                  return (
                    <div
                      key={cell.num}
                      className={`relative flex flex-col items-center justify-center rounded-xl border-2 py-2 px-1 ${styleMap[cell.state]}`}
                    >
                      <span className="text-sm font-extrabold tabular-nums leading-none">
                        {cell.num}
                      </span>
                      <span className="mt-1 flex items-center gap-0.5 text-[9px] font-semibold leading-none">
                        {cell.state === 'pending' && (
                          <>
                            <Clock className="w-2.5 h-2.5" />
                            <span>Pend.</span>
                          </>
                        )}
                        {(cell.state === 'paid' || cell.state === 'winner') && (
                          <>
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            <span>Pago</span>
                          </>
                        )}
                        {cell.state === 'selected' && (
                          <>
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>Elegido</span>
                          </>
                        )}
                        {cell.state === 'free' && (
                          <span className="text-slate-400">Libre</span>
                        )}
                      </span>
                      {cell.state === 'winner' && (
                        <span className="absolute -top-1.5 -right-1.5 bg-yellow-400 text-yellow-950 rounded-full p-0.5 border border-yellow-600">
                          <Trophy className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">1 número elegido: 12</p>
                  <p className="text-sm font-extrabold text-indigo-700">Total: $20.000</p>
                </div>
                <span className="rounded-xl bg-indigo-600 text-white font-extrabold px-3.5 py-2 text-xs shadow-xs">
                  Apartar números
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Cómo funciona */}
        <section className="space-y-5">
          <div className="max-w-2xl">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Así de fácil funciona
            </h3>
            <p className="mt-1 text-sm sm:text-base text-slate-600">
              Tus compradores entran desde el enlace de WhatsApp y apartan sin descargar nada.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {[
              {
                step: '01',
                title: 'Configura tu talonario',
                desc: 'Elige el premio (con foto opcional), tamaño del tablero, combos, lotería colombiana y tus datos de Nequi o Daviplata.',
              },
              {
                step: '02',
                title: 'Comparte por WhatsApp',
                desc: 'Envía el enlace propio de tu rifa con vista previa automática. Quien compra elige sus números en vivo y descarga su boleta.',
              },
              {
                step: '03',
                title: 'Confirma pagos y cierra',
                desc: 'Pasa los apartados de amarillo a verde con un toque, envía confirmación automática por WhatsApp y publica el ganador.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-3xl bg-white border border-slate-200 p-6 shadow-xs space-y-2.5"
              >
                <span className="inline-flex items-center justify-center rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 font-extrabold text-sm px-2.5 py-1 tabular-nums">
                  {item.step}
                </span>
                <h4 className="text-lg font-extrabold text-slate-900">{item.title}</h4>
                <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Ventajas */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: Lock,
              title: 'Cero números duplicados',
              desc: 'Bloqueo atómico en base de datos: dos personas nunca pueden quedarse con el mismo número al mismo tiempo.',
            },
            {
              icon: Download,
              title: 'Boleta digital descargable',
              desc: 'Tus compradores consultan sus números con su celular y descargan su comprobante en imagen PNG.',
            },
            {
              icon: MessageCircle,
              title: 'Integrado con WhatsApp',
              desc: 'Mensajes prellenados para enviar comprobantes, confirmar pagos recibidos con buena suerte o recordar pendientes.',
            },
            {
              icon: Sparkles,
              title: 'Tableros de 50, 100 o 1.000',
              desc: 'Elige entre 50 puestos (doble oportunidad 00–99), 100 números (2 cifras) o 1.000 números (3 cifras, Plan Pro), con combos promocionales.',
            },
            {
              icon: Zap,
              title: 'Liberación automática',
              desc: 'Si alguien aparta y no paga en el plazo de días que configuraste, el número vuelve a quedar libre solo.',
            },
            {
              icon: FileSpreadsheet,
              title: 'Exportación a Excel',
              desc: 'Descarga en un clic la lista completa de participantes, pagos y recaudo en CSV compatible con Excel.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs flex items-start gap-3.5"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-900 text-base">{feat.title}</h4>
                  <p className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {feat.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </section>

        {/* Planes */}
        <section className="space-y-5">
          <div className="text-center max-w-2xl mx-auto">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Empieza gratis y escala cuando quieras
            </h3>
            <p className="mt-1 text-sm sm:text-base text-slate-600">
              Prueba la plataforma sin costo con tu primera rifa.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 max-w-3xl mx-auto">
            <div className="rounded-3xl bg-white border border-slate-200 p-6 shadow-xs flex flex-col justify-between space-y-5">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Plan Inicial
                </span>
                <h4 className="mt-1 text-2xl font-extrabold text-slate-900">Gratis</h4>
                <p className="mt-2 text-xl font-extrabold text-slate-900">
                  $0 COP
                  <span className="text-sm font-medium text-slate-500"> / siempre</span>
                </p>
                <p className="mt-1 text-sm text-slate-600">Ideal para probar o hacer tu primera rifa.</p>
                <ul className="mt-4 space-y-2 text-sm text-slate-700">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>1 rifa incluida</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Tablero en vivo de 50 o 100 números</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Boleta digital, WhatsApp y Excel</span>
                  </li>
                </ul>
              </div>
              <Link
                to="/admin"
                className="w-full text-center rounded-2xl border-2 border-indigo-600 text-indigo-700 hover:bg-indigo-50 font-extrabold py-3 text-sm transition"
              >
                Crear cuenta gratis
              </Link>
            </div>

            <div className="rounded-3xl bg-slate-900 text-white border-2 border-indigo-500 p-6 shadow-lg flex flex-col justify-between space-y-5">
              <div>
                <span className="inline-block text-xs font-bold uppercase tracking-wider text-indigo-300">
                  Organizadores frecuentes
                </span>
                <h4 className="mt-1 text-2xl font-extrabold">Plan Pro</h4>
                <p className="mt-2 text-xl font-extrabold text-white">
                  $19.900 COP
                  <span className="text-sm font-medium text-slate-300"> / mes · $199.000/año</span>
                </p>
                <p className="mt-1 text-sm text-slate-300">
                  Para quienes administran múltiples rifas o sorteos seguidos.
                </p>
                <ul className="mt-4 space-y-2 text-sm text-slate-200">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Hasta 3 rifas activas simultáneas (cupo extra $7.000 COP)</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Tableros de hasta 1.000 números y combos</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Soporte prioritario del administrador</span>
                  </li>
                </ul>
              </div>
              <Link
                to="/admin"
                className="w-full text-center rounded-2xl bg-indigo-500 hover:bg-indigo-400 text-white font-extrabold py-3 text-sm transition"
              >
                Comenzar ahora
              </Link>
            </div>
          </div>
        </section>

        {/* FAQ breve */}
        <section className="max-w-3xl mx-auto space-y-4">
          <div className="text-center">
            <h3 className="text-2xl font-extrabold text-slate-900">Preguntas frecuentes</h3>
            <p className="mt-1 text-sm text-slate-600">
              Dudas comunes antes de publicar tu primera rifa.
            </p>
          </div>

          <div className="space-y-2.5">
            {FAQS.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl bg-white border border-slate-200 p-4 shadow-xs"
              >
                <summary className="flex items-center justify-between gap-3 cursor-pointer list-none font-bold text-slate-900 text-sm sm:text-base">
                  <span>{item.q}</span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-2.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter className="max-w-6xl mx-auto px-4 py-8 mt-6 border-t border-slate-200" />
    </div>
  );
}
