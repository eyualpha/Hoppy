import nodemailer, { SentMessageInfo, Transporter } from 'nodemailer';

import {
  renderWelcomeEmailHtml,
  renderWelcomeEmailText,
  WelcomeEmailParams,
} from '../templates/welcome.template';

export interface EmailChannelOptions {
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  pass?: string;
  from?: string;
  transporter?: Transporter;
}

export class EmailChannel {
  private transporter: Transporter;
  private from: string;

  constructor(options?: EmailChannelOptions) {
    this.from = options?.from || process.env.EMAIL_FROM || 'notifications@hoppy.local';

    if (options?.transporter) {
      this.transporter = options.transporter;
    } else {
      const isTest = process.env.NODE_ENV === 'test';
      const host = options?.host || process.env.SMTP_HOST || 'smtp.ethereal.email';
      const port = options?.port || parseInt(process.env.SMTP_PORT || '587', 10);
      const secure = options?.secure ?? (process.env.SMTP_SECURE === 'true' || port === 465);
      const user = options?.user || process.env.SMTP_USER;
      const pass = options?.pass || process.env.SMTP_PASS;

      if (isTest && !options?.host && !process.env.SMTP_HOST) {
        // Safe in-memory JSON transport for test suites to prevent unmocked network sockets
        this.transporter = nodemailer.createTransport({ jsonTransport: true });
      } else {
        this.transporter = nodemailer.createTransport({
          host,
          port,
          secure,
          auth: user ? { user, pass } : undefined,
        });
      }
    }
  }

  get underlyingTransporter(): Transporter {
    return this.transporter;
  }

  setTransporter(transporter: Transporter): void {
    this.transporter = transporter;
  }

  async sendWelcomeEmail(params: WelcomeEmailParams): Promise<SentMessageInfo> {
    const html = renderWelcomeEmailHtml(params);
    const text = renderWelcomeEmailText(params);

    return this.transporter.sendMail({
      from: this.from,
      to: params.email,
      subject: `Welcome to Hoppy, ${params.username}! 🐇`,
      html,
      text,
    });
  }
}
