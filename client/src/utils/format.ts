export const COLOMBIAN_LOTTERIES = [
  'Lotería de Bogotá',
  'Lotería de Medellín',
  'Lotería del Valle',
  'Lotería de Cundinamarca',
  'Lotería de Boyacá',
  'Lotería del Tolima',
  'Lotería del Huila',
  'Lotería de Santander',
  'Lotería del Cauca',
  'Lotería de Manizales',
  'Lotería de la Cruz Roja',
  'Lotería del Quindío',
  'Lotería del Meta',
  'Chontico',
  'Dorado',
  'Culona',
  'Paisita',
  'Sinuano',
  'Astro',
  'Super Astro',
] as const;

// Valores de puesto de $1.000 en $1.000 COP (hasta $50.000 + valores frecuentes superiores)
export const TICKET_PRICE_OPTIONS: number[] = [
  ...Array.from({ length: 50 }, (_, idx) => (idx + 1) * 1000),
  60000,
  70000,
  80000,
  90000,
  100000,
  150000,
  200000,
  500000,
];

export function formatCop(amount: number): string {
  const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
  return '$' + rounded.toLocaleString('es-CO');
}

export function calculateTotalCop(
  count: number,
  ticketPriceCop: number,
  comboCount?: number | null,
  comboPriceCop?: number | null
): number {
  if (count <= 0) return 0;
  if (comboCount && comboCount >= 2 && comboPriceCop && comboPriceCop > 0) {
    const combos = Math.floor(count / comboCount);
    const remainder = count % comboCount;
    return combos * comboPriceCop + remainder * ticketPriceCop;
  }
  return count * ticketPriceCop;
}

export function formatDateCo(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const raw = date.toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function getDrawCountdown(
  ymd: string,
  status: 'draft' | 'active' | 'closed' = 'active'
): { daysRemaining: number; label: string; tone: 'today' | 'soon' | 'normal' | 'past' } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const todayBogota = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const [ty, tm, td] = todayBogota.split('-').map(Number);
  const [dy, dm, dd] = ymd.split('-').map(Number);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  const drawUtc = Date.UTC(dy, dm - 1, dd);
  const daysRemaining = Math.round((drawUtc - todayUtc) / 86_400_000);

  if (status === 'closed') {
    return { daysRemaining, label: 'Sorteo finalizado', tone: 'past' };
  }
  if (daysRemaining === 0) {
    return { daysRemaining: 0, label: '¡Hoy es el sorteo!', tone: 'today' };
  }
  if (daysRemaining === 1) {
    return { daysRemaining: 1, label: '¡Falta 1 día para el sorteo!', tone: 'soon' };
  }
  if (daysRemaining > 1) {
    return {
      daysRemaining,
      label: `Faltan ${daysRemaining} días para el sorteo`,
      tone: daysRemaining <= 3 ? 'soon' : 'normal',
    };
  }
  return { daysRemaining, label: 'Fecha de sorteo cumplida', tone: 'past' };
}

export function formatDateTimeCo(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function normalizeColombianPhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hadPlus = trimmed.startsWith('+');
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return null;
  if (!hadPlus && digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (!hadPlus && digits.length === 10 && digits.startsWith('3')) {
    return `+57${digits}`;
  }
  if (!/^[1-9]\d{7,14}$/.test(digits)) {
    return null;
  }
  return `+${digits}`;
}

export function buildWhatsAppDirectUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const full = digits.length === 10 && digits.startsWith('3') ? `57${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildPaymentConfirmedWhatsAppMessage(params: {
  buyerName: string;
  raffleName: string;
  numbers: string[];
  prizeText: string;
  drawDate: string;
  lotteryName: string;
}): string {
  const numsText = params.numbers.join(', ');
  const plural = params.numbers.length === 1 ? 'tu número' : 'tus números';
  return (
    `¡Hola ${params.buyerName}! ✅ Hemos recibido y confirmado tu pago para la rifa *${params.raffleName}*.\n\n` +
    `🎟️ *${plural === 'tu número' ? 'Número comprado' : 'Números comprados'}:* ${numsText}\n` +
    `🏆 *Premio:* ${params.prizeText}\n` +
    `📅 *Fecha del sorteo:* ${formatDateCo(params.drawDate)} (${params.lotteryName})\n\n` +
    `¡Gracias por participar y mucha suerte en el sorteo! 🍀🎉`
  );
}

export function buildPaymentReminderWhatsAppMessage(params: {
  buyerName: string;
  raffleName: string;
  numbers: string[];
  totalCop: number;
  paymentInstructions: string;
}): string {
  return (
    `¡Hola ${params.buyerName}! 👋 Te recordamos que tienes apartado(s) el/los número(s) *${params.numbers.join(', ')}* en la rifa *${params.raffleName}*.\n\n` +
    `💰 *Total a pagar:* ${formatCop(params.totalCop)}\n` +
    `💳 *Instrucciones de pago:*\n${params.paymentInstructions}\n\n` +
    `Cuando realices el pago, envíanos el comprobante por aquí para confirmarlo. ¡Gracias!`
  );
}

export function buildPaymentProofWhatsAppMessage(params: {
  buyerName: string;
  raffleName: string;
  numbers: string[];
  totalCop: number;
}): string {
  return (
    `¡Hola! 👋 Soy *${params.buyerName}*. Acabo de apartar en la rifa *${params.raffleName}*:\n\n` +
    `🎟️ *Número(s):* ${params.numbers.join(', ')}\n` +
    `💰 *Total:* ${formatCop(params.totalCop)}\n\n` +
    `Te envío mi comprobante de pago por aquí para que por favor los confirmes. ¡Gracias!`
  );
}

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
const MAX_IMAGE_DATA_URL_LENGTH = 700_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('No se pudo leer la imagen.'));
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo procesar la imagen seleccionada.'));
    img.src = src;
  });
}

export async function compressPrizeImageFile(file: File): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Formato no compatible. Usa una imagen PNG, JPG, WebP o GIF.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  if (file.type === 'image/gif' && rawDataUrl.length <= MAX_IMAGE_DATA_URL_LENGTH) {
    return rawDataUrl;
  }

  const img = await loadImage(rawDataUrl);
  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no pudo procesar la imagen.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  let out = canvas.toDataURL('image/webp', 0.82);
  if (!out.startsWith('data:image/webp') || out.length > MAX_IMAGE_DATA_URL_LENGTH) {
    out = canvas.toDataURL('image/jpeg', 0.82);
  }
  if (out.length > MAX_IMAGE_DATA_URL_LENGTH) {
    out = canvas.toDataURL('image/jpeg', 0.65);
  }
  if (out.length > MAX_IMAGE_DATA_URL_LENGTH) {
    throw new Error('La imagen sigue siendo muy pesada. Prueba con otra imagen más pequeña.');
  }
  return out;
}
