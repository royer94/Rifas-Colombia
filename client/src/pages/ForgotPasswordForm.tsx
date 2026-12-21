import { useState } from 'react';
import { ArrowLeft, CheckCircle2, LifeBuoy } from 'lucide-react';
import { ApiError, apiFetch } from '../utils/api';
import { normalizeColombianPhone } from '../utils/format';

export function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (contactName.trim().length < 2) {
      setError('Escribe tu nombre.');
      return;
    }
    const phone = normalizeColombianPhone(contactPhone);
    if (!phone) {
      setError(
        'Ingresa tu WhatsApp válido (ej: 3001234567 en Colombia o +1 3055550199 con indicativo).'
      );
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/admin/auth/forgot', {
        method: 'POST',
        body: JSON.stringify({
          contactName: contactName.trim(),
          contactPhone: phone,
          username: username.trim(),
        }),
      });
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo enviar la solicitud.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-lg p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-sm">
            <LifeBuoy className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">Recuperar acceso</h1>
            <p className="text-xs text-slate-500">¿Olvidaste tu usuario o tu contraseña?</p>
          </div>
        </div>

        {sent ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0" />
              <p className="text-sm text-emerald-950 leading-relaxed">
                <strong>Solicitud enviada.</strong> El administrador de la plataforma la revisará y te
                contactará por WhatsApp al número que dejaste con tu usuario y una{' '}
                <strong>clave temporal</strong>. Al entrar, cámbiala por una nueva.
              </p>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="w-full rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold py-3 text-sm"
            >
              Volver a iniciar sesión
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-sm text-slate-600 leading-relaxed">
              Déjanos tus datos y el administrador te escribirá por WhatsApp para devolverte el acceso.
            </p>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm font-semibold text-rose-800"
              >
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">
                Tu nombre <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Ej: María Fernanda Gómez"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">
                Tu WhatsApp <span className="text-rose-600">*</span>
              </label>
              <input
                type="tel"
                inputMode="tel"
                required
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="Ej: 3001234567 o +1 3055550199"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <p className="mt-1 text-xs text-slate-500">
                Usa el mismo WhatsApp que pusiste como organizador de tus rifas, así te identificamos más rápido.
              </p>
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">
                Tu usuario <span className="text-slate-400 font-normal">(si lo recuerdas)</span>
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Déjalo vacío si no lo recuerdas"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-extrabold py-3 text-base shadow-md transition"
            >
              {submitting ? 'Enviando...' : 'Solicitar ayuda'}
            </button>

            <button
              type="button"
              onClick={onBack}
              className="w-full inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-indigo-600 hover:text-indigo-800"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Volver a iniciar sesión</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
