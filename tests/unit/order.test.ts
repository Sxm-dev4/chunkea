import { describe, expect, it } from 'vitest';
import { formatCOP } from '../../src/builder/money';
import { buildOrderMessage, validateOrder, whatsappUrl } from '../../src/builder/order';
import type { PlacedCharm } from '../../src/builder/store';

const charm = (uid: number, id: string): PlacedCharm => ({ uid, id, x: 50, y: 50, r: 0 });

describe('formatCOP', () => {
  it('usa el formato colombiano sin decimales', () => {
    expect(formatCOP(60_000)).toBe('$60.000');
    expect(formatCOP(55_000)).toBe('$55.000');
  });
});

describe('validateOrder', () => {
  it('pide el modelo del celular', () => {
    expect(validateOrder({ model: '  ', charms: [charm(1, 'plata-osito')] })).toBe('missing-model');
  });

  it('pide al menos un chunki', () => {
    expect(validateOrder({ model: 'iPhone 15', charms: [] })).toBe('no-charms');
  });

  it('acepta un pedido completo', () => {
    expect(validateOrder({ model: 'iPhone 15', charms: [charm(1, 'plata-osito')] })).toBeNull();
  });
});

describe('buildOrderMessage', () => {
  const message = buildOrderMessage({
    size: 'grande',
    model: ' iPhone 15 Pro Max ',
    charms: [charm(1, 'plata-osito'), charm(2, 'plata-cereza'), charm(3, 'plata-osito')],
  });

  it('incluye producto, celular, conteo y total', () => {
    expect(message).toContain('*Producto:* Forro grande');
    expect(message).toContain('*Celular:* iPhone 15 Pro Max');
    expect(message).toContain('*Chunks (3/13):*');
    expect(message).toContain('*Total:* $60.000 + envío');
  });

  it('agrupa los chunkis repetidos', () => {
    expect(message).toContain('• Osito (plateado, pequeño) x2');
    expect(message).toContain('• Cereza');
    expect(message).not.toContain('• Cereza x');
  });

  it('distingue el mismo chunki en plateado y en dorado', () => {
    const both = buildOrderMessage({
      size: 'grande',
      model: 'iPhone 15',
      charms: [charm(1, 'plata-cruz'), charm(2, 'oro-cruz')],
    });
    expect(both).toContain('• Cruz (plateado, pequeño)');
    expect(both).toContain('• Cruz (dorado, pequeño)');
  });

  it('separa las variantes elegidas sin volver a pedir el color', () => {
    const variants = buildOrderMessage({
      size: 'grande',
      model: 'iPhone 15',
      charms: [charm(1, 'color-pato-rosa'), charm(2, 'color-pato-lila'), charm(3, 'color-pato-rosa')],
    });
    expect(variants).toContain('• Pato rosa cristal (colorido, pequeño) x2');
    expect(variants).toContain('• Pato lila cristal (colorido, pequeño)');
    expect(variants).not.toContain('color a confirmar');
  });

  it('pide confirmar el color o la inicial cuando hay que elegirlos', () => {
    const notes = buildOrderMessage({
      size: 'pequeno',
      model: 'iPhone 15',
      charms: [charm(1, 'color-hongo'), charm(2, 'color-hongo'), charm(3, 'oro-letras')],
    });
    expect(notes).toContain('• Hongo (colorido, pequeño) x2 — color a confirmar');
    expect(notes).toContain('• Letras (dorado, pequeño) — inicial a confirmar');
  });

  it('no usa emojis (el mensaje es texto plano)', () => {
    expect(message).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe('whatsappUrl', () => {
  it('codifica el mensaje en la URL de wa.me', () => {
    const url = whatsappUrl('Hola & chao\n¿sí?', '570000000000');
    expect(url).toBe('https://wa.me/570000000000?text=Hola%20%26%20chao%0A%C2%BFs%C3%AD%3F');
  });

  it('usa el número configurado por defecto', () => {
    expect(whatsappUrl('x')).toMatch(/^https:\/\/wa\.me\/\d{10,15}\?text=x$/);
  });
});
