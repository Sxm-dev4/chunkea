import { renderIdFor } from '../../data/phones';
import { supportsWebGL } from '../../lib/env';
import type { BuilderStore } from '../store';
import { fetchModel, hasModel } from './modelFiles';
import type { SceneController } from './scene';

export interface View3DOptions {
  stage: HTMLElement;
  store: BuilderStore;
  /** La escena ya cargó (ocurre una sola vez). */
  onLoaded(controller: SceneController): void;
  /** Se abrió o se cerró la vista 3D. */
  onToggle(active: boolean): void;
}

/** Con ahorro de datos o red 2G no se descarga nada por adelantado. */
function canPrefetch(): boolean {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  return !connection?.saveData && !/2g/.test(connection?.effectiveType ?? '');
}

const whenIdle = (task: () => void): void => {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(task, { timeout: 2000 });
  else window.setTimeout(task, 200);
};

/**
 * Vista 3D bajo demanda: three.js va en un chunk aparte. Cuando el armador se acerca a la
 * pantalla (o el dedo va hacia "Ver en 3D") se precargan three.js y el modelo del celular
 * elegido, para que al pulsar el botón el 3D aparezca casi de inmediato.
 * Sin WebGL, o si falla, se queda la vista con el render.
 */
export function mountView3D(options: View3DOptions): void {
  const { stage } = options;
  // Comprobar WebGL abre un contexto: se hace cuando el navegador está libre, no en la carga
  if (!('IntersectionObserver' in window)) {
    if (supportsWebGL()) setUp(options);
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      whenIdle(() => {
        if (supportsWebGL()) setUp(options, canPrefetch());
      });
    },
    { rootMargin: '100% 0px' },
  );
  observer.observe(stage);
}

function setUp({ stage, store, onLoaded, onToggle }: View3DOptions, prefetch = false): void {
  const tools = stage.querySelector<HTMLElement>('#stageTools');
  const toggle = stage.querySelector<HTMLButtonElement>('#tool3dToggle');
  if (!tools || !toggle) return;
  tools.hidden = false;

  let loaded = false;
  let active = false;

  const setActive = (next: boolean): void => {
    active = next;
    stage.classList.toggle('is-3d', next);
    toggle.textContent = next ? 'Ver foto' : 'Ver en 3D';
    onToggle(next);
  };

  const load = async (): Promise<void> => {
    stage.classList.add('loading3d');
    toggle.disabled = true;
    try {
      const [{ mountScene }] = await Promise.all([import('./scene'), document.fonts.ready]);
      const controller = await mountScene(stage, store, {
        reset: stage.querySelector<HTMLButtonElement>('#tool3dReset'),
        spin: stage.querySelector<HTMLButtonElement>('#tool3dSpin'),
      });
      loaded = true;
      onLoaded(controller);
      setActive(true);
    } catch (err) {
      console.warn('La vista 3D no está disponible; se queda la foto del forro.', err);
      tools.hidden = true;
    } finally {
      stage.classList.remove('loading3d');
      toggle.disabled = false;
    }
  };

  toggle.addEventListener('click', () => {
    if (loaded) setActive(!active);
    else void load();
  });

  /* ---------- Precarga ---------- */
  let warmed = false;
  const prefetchModel = (): void => {
    const { phoneId, size } = store.getState();
    const renderId = renderIdFor(phoneId, size);
    if (hasModel(renderId)) fetchModel(renderId).catch(() => undefined);
  };
  const warm = (): void => {
    if (warmed || loaded) return;
    warmed = true;
    import('./scene').catch(() => (warmed = false));
    prefetchModel();
  };
  for (const type of ['pointerenter', 'touchstart', 'focus'] as const)
    toggle.addEventListener(type, warm, { once: true, passive: true });
  // Si cambia el celular antes de abrir el 3D, se adelanta la descarga del nuevo modelo
  store.subscribe((_, event) => {
    if (warmed && !loaded && (event.type === 'phone-changed' || event.type === 'size-changed'))
      prefetchModel();
  });
  if (prefetch) whenIdle(warm);
}
