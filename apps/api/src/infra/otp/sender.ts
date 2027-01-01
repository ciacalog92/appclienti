import type { OtpChannel, OtpPurpose } from '@bottega/shared';

export interface OtpMessage {
  channel: OtpChannel;
  destination: string;
  code: string;
  purpose: OtpPurpose;
}

/**
 * Invio codici OTP. In produzione: email transazionale (es. Postmark, SES) e
 * SMS (es. provider italiano). Il testo non contiene altro che il codice.
 */
export interface OtpSender {
  send(message: OtpMessage): Promise<void>;
}

export class MemoryOtpSender implements OtpSender {
  readonly sent: OtpMessage[] = [];
  constructor(private readonly log?: (msg: string) => void) {}
  async send(message: OtpMessage) {
    this.sent.push(message);
    this.log?.(`[otp] ${message.channel} ${message.purpose} → codice inviato (demo)`);
  }
  lastCodeFor(destination: string): string | undefined {
    return [...this.sent].reverse().find((m) => m.destination === destination)?.code;
  }
}
