import ENV, { NODE_ENVS } from '@src/common/env.js';
import logger from '@src/utils/logger.utils.js';
import nodemailer, { type Transporter } from 'nodemailer';
import Mail from 'nodemailer/lib/mailer/index.js';
import SESTransport from 'nodemailer/lib/ses-transport/index.js';
import SMTPTransport from 'nodemailer/lib/smtp-transport/index.js';
import Stream from 'stream';

interface SMTPClientInitOptions {
  appName: string;
  provider: string;
  email: string;
  password: string;

  host: string | undefined;
  port: number | undefined;
}

export class SMTPClient {
  private static instance: SMTPClient;

  private constructor(
    private readonly transporter: Transporter,
    private readonly appName: string,
    private readonly email: string,
    private readonly provider: string,
  ) {}

  public static init(options: SMTPClientInitOptions) {
    if (!SMTPClient.instance) {
      if (!options.provider || !options.email || !options.password)
        throw new Error('[SMTPClient] SMTP credentials not set. Initialization failed.');

      // The below 'host' and 'port' properties are overridden based on the 'service' value.
      // If you plan to use Ethereal for testing, you can generate test accounts manually
      // see: https://ethereal.email/
      const transporter = nodemailer.createTransport({
        host: options.host ?? 'smtp.ethereal.email',
        port: options.port ?? 587,
        ...(!options.host ? { service: options.provider } : {}),
        auth: {
          user: options.email,
          pass: options.password,
        },
      });

      SMTPClient.instance = new SMTPClient(
        transporter,
        options.appName,
        options.email,
        options.provider,
      );
      Object.freeze(SMTPClient.instance);
    } else {
      logger.warn('[SMTPClient] Attempted to initialize more than once!');
    }

    return SMTPClient.getInstance();
  }

  public static getInstance(): SMTPClient {
    if (!SMTPClient.instance)
      throw new Error('[SMTPClient] getInstance() called before initialization!');

    return SMTPClient.instance;
  }

  public async sendMail({
    to,
    subject,
    text,
    html,
    attachments,
  }: {
    to: string | Mail.Address | (string | Mail.Address)[];
    subject: string;
    text?: string | Buffer | Stream.Readable;
    html?: string | Buffer | Stream.Readable;
    attachments?: Mail.Attachment[];
  }) {
    if (!this.transporter) return;

    const isDebug = ENV.NODE_ENV === NODE_ENVS.DEVELOPMENT || ENV.NODE_ENV === NODE_ENVS.TEST;
    const isEthereal = this.provider.toLowerCase() === 'ethereal';

    if (isDebug) {
      logger.info('[Ethereal] New mail draft:');
      logger.info({
        from: `'${this.appName}' <${this.email}>`,
        to,
        subject,
        text,
        html,
        attachments,
      });
    }

    const info: SESTransport.SentMessageInfo | SMTPTransport.SentMessageInfo =
      (await this.transporter.sendMail({
        from: `'${this.appName}' <${this.email}>`,
        to,
        subject,
        text,
        html,
        attachments,
      })) as SESTransport.SentMessageInfo | SMTPTransport.SentMessageInfo;

    if (isDebug) {
      logger.info('[Ethereal] Message sent:');
      logger.info(info.messageId);

      if (isEthereal) {
        logger.info('[Ethereal] Preview URL:');
        logger.info(nodemailer.getTestMessageUrl(info));
      }
    }

    return info;
  }
}

SMTPClient.init({
  appName: ENV.APP_NAME,
  email: ENV.SMTP_EMAIL,
  password: ENV.SMTP_PASS,
  provider: ENV.SMTP_PROVIDER,

  host: ENV.SMTP_HOST,
  port: ENV.SMTP_PORT,
});
