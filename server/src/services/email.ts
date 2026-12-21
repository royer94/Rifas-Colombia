export async function sendPasswordResetEmail(params: {
  to: string;
  displayName: string;
  username: string;
  resetUrl: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || 'Rifas Colombia <onboarding@resend.dev>';

  if (!apiKey) {
    return { sent: false, reason: 'NO_EMAIL_PROVIDER' };
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: 'Recupera tu acceso a Rifas Colombia',
      html: `
        <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;">
          <h2 style="color:#1e293b;margin-bottom:8px;">Hola ${params.displayName}</h2>
          <p style="color:#475569;line-height:1.6;">
            Recibimos una solicitud para restablecer la contraseña de tu usuario <strong>@${params.username}</strong> en Rifas Colombia.
          </p>
          <p style="margin:24px 0;">
            <a href="${params.resetUrl}" style="background:#4f46e5;color:#fff;padding:12px 24px;border-radius:12px;text-decoration:none;font-weight:bold;display:inline-block;">
              Crear nueva contraseña
            </a>
          </p>
          <p style="color:#64748b;font-size:13px;">
            Este enlace vence en 30 minutos. Si no fuiste tú, puedes ignorar este correo.
          </p>
        </div>
      `,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error('Error enviando correo Resend:', res.status, errText);
    return { sent: false, reason: 'EMAIL_SEND_FAILED' };
  }

  return { sent: true };
}
