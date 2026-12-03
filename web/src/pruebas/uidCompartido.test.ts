import { enmascarar, revisarUid } from '../utilidades/uid';

describe('regla del UID compartida con la API', () => {
  it.each([
    ['04:a1:b2:c3', 'valido', '04A1B2C3'],
    ['04 A1 B2 C3', 'valido', '04A1B2C3'],
    ['0411223344556a', 'valido', '0411223344556A'],
    ['0077705923', 'decimal', '0077705923'],
    ['04A1B2C', 'invalido', '04A1B2C'],
    ['zz112233', 'invalido', 'ZZ112233'],
    ['  ', 'vacio', ''],
  ])('%s → %s', (valor, estado, normalizado) => {
    expect(revisarUid(valor)).toEqual({ estado, normalizado });
  });

  it('enmascara el UID leído y el que llega de la API', () => {
    expect(enmascarar('04A1B2C3')).toBe('••••B2C3');
    expect(enmascarar('****B2C3')).toBe('••••B2C3');
  });
});
