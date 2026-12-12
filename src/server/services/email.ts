import nodemailer from 'nodemailer';

export interface EmailSendResult {
  delivered: boolean;
  provider: 'resend' | 'smtp';
}

export function isEmailServiceConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() || process.env.SMTP_HOST?.trim());
}

export async function sendOtpEmail(params: {
  to: string;
  fullName: string;
  code: string;
  purposeLabel: string;
}): Promise<EmailSendResult> {
  const from = process.env.EMAIL_FROM?.trim() || 'Surco Directo <seguridad@surcodirecto.co>';
  const subject = `${params.code} es tu código de verificación — Surco Directo`;
  const text = [
    `Hola ${params.fullName},`,
    '',
    `Tu código de verificación en dos pasos para ${params.purposeLabel} es: ${params.code}`,
    '',
    'Este código vence en 5 minutos y admite un máximo de 5 intentos.',
    'Si no solicitaste este código, cambia tu contraseña inmediatamente.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #121814;">
      <p style="font-size: 13px; color: #435148; margin: 0 0 8px;">Surco Directo · Seguridad de la cuenta</p>
      <h1 style="font-size: 20px; margin: 0 0 16px;">Código de verificación 2FA</h1>
      <p style="font-size: 15px; line-height: 1.5; margin: 0 0 20px;">
        Hola ${params.fullName.replace(/[<>]/g, '')}, usa este código para completar <strong>${params.purposeLabel}</strong>:
      </p>
      <div style="background: #eef1ec; border: 1px solid #dfe4dc; border-radius: 12px; padding: 18px; text-align: center; font-family: monospace; font-size: 28px; font-weight: 700; letter-spacing: 0.25em; color: #1b5e3a;">
        ${params.code}
      </div>
      <p style="font-size: 13px; color: #5e6d64; margin: 20px 0 0; line-height: 1.5;">
        Válido por <strong>5 minutos</strong> (máximo 5 intentos). Nunca compartas este código con terceros.
      </p>
    </div>
  `;

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject,
        text,
        html,
      }),
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error('Resend API error:', response.status, detail);
      throw new Error('No fue posible enviar el código 2FA por correo. Verifica la configuración de Resend.');
    }
    return { delivered: true, provider: 'resend' };
  }

  const smtpHost = process.env.SMTP_HOST?.trim();
  if (smtpHost) {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT || 587) === 465,
      auth:
        process.env.SMTP_USER && process.env.SMTP_PASS
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
          : undefined,
    });
    await transporter.sendMail({
      from,
      to: params.to,
      subject,
      text,
      html,
    });
    return { delivered: true, provider: 'smtp' };
  }

  throw new Error(
    'El envío de correos 2FA requiere configurar RESEND_API_KEY o SMTP_HOST en las variables de entorno del servidor.',
  );
}
