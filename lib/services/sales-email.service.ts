import nodemailer from 'nodemailer'

export interface SalesSmtpConfig {
  host: string
  port: number
  user: string
  pass: string
  fromName: string
}

export function getSalesSmtpConfig(): SalesSmtpConfig | null {
  const user = process.env.SALES_SMTP_USER?.trim()
  const pass = process.env.SALES_SMTP_PASS?.trim()
  if (!user || !pass) return null

  const host = process.env.SALES_SMTP_HOST?.trim() || 'smtp.gmail.com'
  const port = Number(process.env.SALES_SMTP_PORT || '465') || 465
  const fromName = process.env.SALES_SMTP_FROM_NAME?.trim() || 'Triple S Production'

  return { host, port, user, pass, fromName }
}

export function isSalesSmtpConfigured(): boolean {
  return Boolean(getSalesSmtpConfig())
}

export async function sendSalesSmtpEmail(params: {
  to: string
  subject: string
  body: string
  replyTo?: string
}): Promise<{ messageId: string; fromEmail: string }> {
  const cfg = getSalesSmtpConfig()
  if (!cfg) {
    throw new Error('Sales SMTP is not configured in environment variables.')
  }

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  })

  try {
    const info = await transporter.sendMail({
      from: `"${cfg.fromName}" <${cfg.user}>`,
      to: params.to,
      replyTo: params.replyTo || cfg.user,
      subject: params.subject,
      text: params.body,
    })

    return {
      messageId: info.messageId || '',
      fromEmail: cfg.user,
    }
  } catch (err: unknown) {
    const raw = err instanceof Error ? err.message : String(err)
    if (
      raw.includes('535') ||
      raw.toLowerCase().includes('username and password not accepted') ||
      raw.toLowerCase().includes('invalid login') ||
      raw.toLowerCase().includes('application-specific password')
    ) {
      throw new Error(
        `Gmail rejected the password for ${cfg.user}. Google requires a 16-character Gmail App Password for SMTP (enable 2-Step Verification on ${cfg.user}, create an App Password, and set SALES_SMTP_PASS in .env.local).`
      )
    }
    throw new Error(raw || 'Failed to send email via SMTP')
  }
}
