import { formatCop, formatDateCo } from './format';

export interface DigitalTicketParams {
  raffleName: string;
  raffleSlug: string;
  buyerName: string;
  numbers: string[];
  totalCop: number;
  status: 'pending' | 'paid' | 'mixed';
  prizeText: string;
  lotteryName: string;
  drawDate: string;
  organizerName?: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function downloadDigitalTicketPng(params: DigitalTicketParams): void {
  const width = 840;
  const height = 520;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Fondo general
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, width, height);

  // Tarjeta principal
  drawRoundedRect(ctx, 24, 24, width - 48, height - 48, 28);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#cbd5e1';
  ctx.stroke();

  // Cabecera índigo
  ctx.save();
  drawRoundedRect(ctx, 24, 24, width - 48, 118, 28);
  ctx.clip();
  ctx.fillStyle = '#4338ca';
  ctx.fillRect(24, 24, width - 48, 118);
  ctx.restore();

  ctx.fillStyle = '#c7d2fe';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('BOLETA DIGITAL · RIFAS COLOMBIA', 56, 62);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px system-ui, sans-serif';
  const title =
    params.raffleName.length > 40 ? params.raffleName.slice(0, 39) + '…' : params.raffleName;
  ctx.fillText(title, 56, 102);

  // Badge de estado
  const isPaid = params.status === 'paid';
  const badgeText = isPaid ? 'PAGADO ✓' : params.status === 'mixed' ? 'PAGO PARCIAL' : 'PENDIENTE DE PAGO';
  const badgeBg = isPaid ? '#dcfce7' : '#fef3c7';
  const badgeColor = isPaid ? '#166534' : '#92400e';
  drawRoundedRect(ctx, width - 255, 56, 200, 44, 22);
  ctx.fillStyle = badgeBg;
  ctx.fill();
  ctx.fillStyle = badgeColor;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, width - 155, 83);
  ctx.textAlign = 'left';

  // Caja de números
  drawRoundedRect(ctx, 52, 166, width - 104, 118, 18);
  ctx.fillStyle = '#eef2ff';
  ctx.fill();
  ctx.strokeStyle = '#c7d2fe';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#4338ca';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('NÚMEROS ASIGNADOS', 74, 194);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px system-ui, sans-serif';
  const numsStr = params.numbers.join(' · ');
  const displayNums = numsStr.length > 34 ? numsStr.slice(0, 33) + '…' : numsStr;
  ctx.fillText(displayNums, 74, 240);

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(
    `Titular: ${params.buyerName}   ·   Total: ${formatCop(params.totalCop)}`,
    74,
    270
  );

  // Detalles inferiores
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(`Premio: ${params.prizeText.slice(0, 56)}`, 56, 330);

  ctx.fillStyle = '#475569';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(`Sorteo: ${formatDateCo(params.drawDate)} · ${params.lotteryName}`, 56, 366);
  if (params.organizerName) {
    ctx.fillText(`Organiza: ${params.organizerName}`, 56, 398);
  }

  // Pie
  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(52, 430);
  ctx.lineTo(width - 52, 430);
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(
    'Comprobante informativo generado en Rifas Colombia. Verifica el estado en el tablero oficial de la rifa.',
    56,
    460
  );

  const link = document.createElement('a');
  link.download = `boleta-${params.raffleSlug}.png`;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  link.remove();
}
