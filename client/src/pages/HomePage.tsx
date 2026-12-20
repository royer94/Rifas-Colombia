import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Compass,
  Download,
  FileSpreadsheet,
  Lock,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Ticket,
  Zap,
} from 'lucide-react';
import { SiteFooter } from '../components/SiteFooter';

export function HomePage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50 via-white to-slate-50">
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

      <main className="max-w-6xl mx-auto px-4 py-8 sm:py-12 space-y-12">
        {/* Hero comercial */}
        <section className="rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-700 text-white p-6 sm:p-10 shadow-xl">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-indigo-100">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Diseñado para rifas en Colombia · Pesos COP y Loterías oficiales</span>
            </span>

            <h2 className="mt-4 text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
              Organiza y vende tu rifa por WhatsApp en 2 minutos
            </h2>

            <p className="mt-4 text-indigo-100 text-sm sm:text-lg leading-relaxed">
              Olvídate de tachar cuadernos o repetir números por chat. Crea tu tablero en vivo de{' '}
              <strong>50, 100 o 1.000 números</strong>, comparte el enlace por WhatsApp y controla
              apartados, pagos y ganadores desde tu celular.
            </p>

            <div className="mt-6 flex flex-col sm:flex-row gap-3">
              <Link
                to="/admin"
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white text-indigo-700 font-extrabold px-6 py-3.5 text-sm sm:text-base shadow-lg hover:bg-indigo-50 transition"
              >
                <Zap className="w-5 h-5" />
                <span>Crear mi primera rifa gratis</span>
              </Link>
              <Link
                to="/explorar"
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/30 bg-white/10 hover:bg-white/20 text-white font-bold px-6 py-3.5 text-sm sm:text-base transition"
              >
                <Compass className="w-5 h-5" />
                <span>Ver rifas activas</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Cómo funciona */}
        <section className="space-y-5">
          <div className="text-center max-w-2xl mx-auto">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              Así de fácil funciona
            </h3>
            <p className="mt-1 text-sm sm:text-base text-slate-600">
              Pensado para que tus compradores participen desde el celular sin descargar apps ni crear cuentas.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {[
              {
                step: '1',
                title: 'Configura tu rifa',
                desc: 'Define el premio (con foto opcional), valor del puesto, combos promocionales, lotería colombiana y tus datos de Nequi/Daviplata.',
              },
              {
                step: '2',
                title: 'Comparte por WhatsApp',
                desc: 'Envía el enlace propio de tu rifa con vista previa automática. Tus compradores eligen números en vivo y reciben su boleta digital.',
              },
              {
                step: '3',
                title: 'Confirma pagos y cierra',
                desc: 'Pasa los apartados de amarillo a verde con un toque, envía confirmación automática por WhatsApp y publica el ganador.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-3xl bg-white border border-slate-200 p-6 shadow-xs space-y-2.5"
              >
                <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 font-extrabold text-base">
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
              desc: 'Elige entre 50 puestos, 100 números (2 cifras) o 1.000 números (3 cifras), con combos promocionales.',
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
                <p className="mt-1 text-sm text-slate-600">Ideal para probar o hacer tu primera rifa.</p>
                <ul className="mt-4 space-y-2 text-sm text-slate-700">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>1 rifa activa incluida</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Tablero en vivo 50, 100 o 1.000 números</span>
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
                <p className="mt-1 text-sm text-slate-300">
                  Para quienes administran múltiples rifas o sorteos seguidos.
                </p>
                <ul className="mt-4 space-y-2 text-sm text-slate-200">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Rifas ilimitadas en paralelo</span>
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
      </main>

      <SiteFooter className="max-w-6xl mx-auto px-4 py-8 mt-6 border-t border-slate-200" />
    </div>
  );
}
