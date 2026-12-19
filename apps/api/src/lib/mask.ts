/**
 * Mascheramento dei dati sensibili. Seriale e IMEI completi non lasciano mai
 * il server: l'app riceve solo le ultime cifre.
 */

export function last4(value: string): string {
  return value.slice(-4);
}

export function maskSerialLast4(l4: string | null): string | null {
  return l4 ? `••••••${l4}` : null;
}

export function maskImeiLast4(l4: string | null): string | null {
  return l4 ? `••••••••••• ${l4}` : null;
}

export function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!user || !domain) return '•••';
  const visible = user.slice(0, Math.min(2, user.length));
  return `${visible}${'•'.repeat(Math.max(1, Math.min(6, user.length - visible.length)))}@${domain}`;
}

export function maskPhone(phone: string): string {
  return phone.length <= 4 ? '••••' : `${phone.slice(0, 3)} ••• ••${phone.slice(-3)}`;
}

function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/**
 * Sostituisce i numeri di carta (13–19 cifre, Luhn valido) con una versione
 * mascherata. Usato sui messaggi di chat prima del salvataggio.
 */
export function maskCardNumbers(text: string): { text: string; masked: boolean } {
  let masked = false;
  const out = text.replace(/\b(?:\d[ -]?){12,18}\d\b/g, (match) => {
    const digits = match.replace(/[ -]/g, '');
    if (digits.length < 13 || digits.length > 19 || !luhnValid(digits)) return match;
    masked = true;
    return `•••• •••• •••• ${digits.slice(-4)}`;
  });
  return { text: out, masked };
}

/**
 * Controllo di sicurezza sui testi delle notifiche push: niente sequenze che
 * sembrano IMEI (15 cifre), seriali Apple (10–12 alfanumerici maiuscoli con
 * cifre), codici OTP o numeri di carta.
 */
export function findSensitive(text: string): string | null {
  if (/\b\d{15}\b/.test(text)) return 'imei';
  if (/\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{10,12}\b/.test(text)) return 'serial';
  if (/\b\d{6}\b/.test(text)) return 'otp';
  if (maskCardNumbers(text).masked) return 'card';
  return null;
}
