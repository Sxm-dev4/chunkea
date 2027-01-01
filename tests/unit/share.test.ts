import { describe, it, expect } from 'vitest';
import { designHash, readDesignHash } from '../../src/builder/share';
import { createBuilderStore } from '../../src/builder/store';
import { memoryStorage } from '../../src/lib/storage';
import { COMBOS } from '../../src/data/combos';
import { phoneLook } from '../../src/data/phones';

describe('Diseños compartidos', () => {
  it('restaura posiciones, colores y giros exactos y permite deshacer', () => {
    const store = createBuilderStore({ storage: memoryStorage() });
    store.setPhone('iphone-15');
    store.setPhoneColor(phoneLook('iphone-15').colors[1]!.id);
    store.addCharm('plata-osito');
    const id = store.getState().charms[0]!.uid;
    store.rotateCharm(id, 15);
    store.moveCharm(id, 42.312521, 68.02);
    const hash = designHash(store.getState());
    const design = readDesignHash(hash);
    expect(design).toMatchObject({
      model: 'iPhone 15',
      phoneColor: store.getState().phoneColor,
      charms: [{ id: 'plata-osito', x: 42.312521, y: 68.02, r: store.getState().charms[0]!.r }],
    });
    store.clear();
    store.importDesign(design!);
    expect(designHash(store.getState())).toBe(hash);
    store.undo();
    expect(store.getState().charms).toHaveLength(0);
    store.undo();
    expect(designHash(store.getState())).toBe(hash);
  });
  it('acepta modelos con tildes y rechaza diseños parciales o con piezas inexistentes', () => {
    const store = createBuilderStore({ storage: memoryStorage() });
    store.setPhone('otro');
    store.setModel('Edición Ñ');
    store.surprise();
    const state = store.getState();
    const hash = designHash(state);
    expect(readDesignHash(hash)?.model).toBe('Edición Ñ');
    expect(readDesignHash(hash.slice(0, -3))).toBeNull();
    expect(
      readDesignHash(designHash({ ...state, charms: [{ id: 'inexistente', x: 50, y: 50, r: 0 }] })),
    ).toBeNull();
  });
  it.each(COMBOS)('carga todas las piezas de $name en posiciones reproducibles', (combo) => {
    const store = createBuilderStore({ storage: memoryStorage() });
    store.loadCombo(combo);
    const hash = designHash(store.getState());
    expect(readDesignHash(hash)?.charms.map((c) => c.id)).toEqual(combo.items);
    store.loadCombo(combo);
    expect(designHash(store.getState())).toBe(hash);
  });
});
