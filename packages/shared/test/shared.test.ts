import { describe, expect, it } from 'vitest';
import { parseDeepLink, routes, toDeepLink, formatEuro, PhoneSchema, DeviceCreateSchema } from '../src';

describe('deep link', () => {
  it('costruisce e rilegge i link delle notifiche', () => {
    const link = toDeepLink(routes.repair('7f0c1a2b-0000-4000-8000-000000000001'));
    expect(link).toBe('bottegatech://riparazioni/7f0c1a2b-0000-4000-8000-000000000001');
    expect(parseDeepLink(link)).toBe('/riparazioni/7f0c1a2b-0000-4000-8000-000000000001');
    expect(parseDeepLink(toDeepLink(routes.repairQuote('abc')))).toBe('/riparazioni/abc/preventivo');
  });

  it('rifiuta percorsi non in elenco o link esterni', () => {
    expect(parseDeepLink('https://phishing.example/riparazioni/1')).toBeNull();
    expect(parseDeepLink('bottegatech://impostazioni/elimina-account')).toBeNull();
    expect(parseDeepLink('bottegatech://riparazioni/../../x')).toBeNull();
    expect(parseDeepLink(42)).toBeNull();
    expect(() => toDeepLink('/admin')).toThrow();
  });

  it('ignora query string e slash finale', () => {
    expect(parseDeepLink('bottegatech://piani/?utm=x')).toBe('/piani');
  });
});

describe('formattazione', () => {
  it('formatta i centesimi in euro italiani', () => {
    expect(formatEuro(6900).replace(/\s/g, ' ')).toBe('69,00 €');
  });
});

describe('validazione', () => {
  it('normalizza i numeri di telefono italiani', () => {
    expect(PhoneSchema.parse('333 123 4567')).toBe('+393331234567');
    expect(PhoneSchema.parse('0039 333 1234567')).toBe('+393331234567');
    expect(PhoneSchema.safeParse('12').success).toBe(false);
  });

  it('accetta IMEI con spazi e rifiuta IMEI corti', () => {
    expect(DeviceCreateSchema.parse({ category: 'iphone', model: 'iPhone 13', imei: '35 6789 0123 4567 8' }).imei).toBe(
      '356789012345678',
    );
    expect(DeviceCreateSchema.safeParse({ category: 'iphone', model: 'iPhone 13', imei: '123' }).success).toBe(false);
  });
});
