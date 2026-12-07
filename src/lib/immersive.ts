/**
 * Stratul imersiv: animații legate de scroll (framer-motion) și voalul 3D din hero.
 *
 * Rulează din App ca un „enhancer” peste DOM-ul deja randat, pe selectori
 * existenți. Paginile nu își schimbă markup-ul și nici textele: dacă acest
 * modul nu pornește (reduced motion, eroare, browser vechi), site-ul arată
 * exact ca fără el.
 *
 * - hero: imaginea se adâncește (zoom + parallax), textul urcă și se stinge
 * - coperți și cadre editoriale: parallax și zoom lent în ramă
 * - numele colecției iese de sub imagine când cardul intră în ecran
 * - voal 3D (Three.js), încărcat după `load`, doar sub 980px și pe dispozitive capabile
 */
import { useEffect, useRef } from 'react';
import { scroll } from 'framer-motion';

import { readReducedMotion } from './reducedMotion';

type Cleanup = () => void;

const PARALLAX = '.coll-grid .item-frame, .atelier-pin figure, .strip figure';
const EMERGE = '.coll-grid .item-meta';

const noop: Cleanup = () => {};

const safe = (attach: () => Cleanup): Cleanup => {
  try {
    return attach() || noop;
  } catch {
    return noop;
  }
};

const clamp01 = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** Doar ce e încă sub ecran: un element deja vizibil nu trebuie să sară. */
const belowFold = (node: Element): boolean => node.getBoundingClientRect().top >= window.innerHeight;

/** Progresul unui element prin viewport, scris într-o proprietate CSS. */
const track = (target: HTMLElement, property: string, offset: [string, string]): Cleanup => {
  let last = '';
  return scroll(
    (progress: number, info: any) => {
      const next = clamp01(info?.y?.progress ?? progress).toFixed(3);
      if (next === last) return;
      last = next;
      target.style.setProperty(property, next);
    },
    { target, offset } as any
  );
};

const enhanceHero = (hero: HTMLElement): Cleanup => {
  const stop = track(hero, '--fx-hero', ['start start', 'end start']);
  return () => {
    stop();
    hero.style.removeProperty('--fx-hero');
  };
};

const enhanceParallax = (frame: HTMLElement): Cleanup => {
  frame.classList.add('fx-par');
  const stop = track(frame, '--fx-p', ['start end', 'end start']);
  return () => {
    stop();
    frame.classList.remove('fx-par');
    frame.style.removeProperty('--fx-p');
  };
};

const enhanceEmerge = (meta: HTMLElement): Cleanup => {
  const card = meta.parentElement || meta;
  meta.classList.add('fx-emerge');
  const show = () => meta.classList.add('is-out');
  // Pornim când marginea de jos a cardului a urcat în ecran, măsurat din scroll.
  // Nu folosim un IntersectionObserver pe text: e mascat complet cu clip-path,
  // iar Chrome nu raportează ca vizibil un element tăiat în întregime.
  const stop = scroll(
    (progress: number, info: any) => {
      if (clamp01(info?.y?.progress ?? progress) > 0.04) show();
    },
    { target: card, offset: ['end end', 'end start'] } as any
  );
  // Plasă de siguranță: textul nu rămâne ascuns dacă măsurarea nu pornește.
  const safety = window.setTimeout(() => {
    if (card.getBoundingClientRect().bottom < window.innerHeight) show();
  }, 4000);
  return () => {
    stop();
    window.clearTimeout(safety);
    meta.classList.remove('fx-emerge', 'is-out');
  };
};

/** 3D doar unde are sens: WebGL2, fără Save-Data, fără rețea lentă, fără dispozitiv slab. */
const canRunVeil = (): boolean => {
  // Pe desktop voalul trecea ca o bandă prin zona chipului (runda 2, 7 dec):
  // de la 980px în sus nu îl mai încărcăm deloc, nici Three.js.
  if (window.matchMedia('(min-width: 980px)').matches) return false;
  if (!('WebGL2RenderingContext' in window)) return false;
  const nav = navigator as any;
  const connection = nav.connection;
  if (connection && (connection.saveData || /(^|-)(2g|3g)$/.test(String(connection.effectiveType || '')))) return false;
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory < 4) return false;
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency < 4) return false;
  return true;
};

const enhanceVeil = (hero: HTMLElement): Cleanup => {
  const anchor = hero.querySelector('.hero-in');
  if (!anchor || anchor.parentElement !== hero || !canRunVeil()) return noop;

  let cancelled = false;
  let dispose: Cleanup | undefined;
  let host: HTMLDivElement | undefined;
  let timer = 0;
  let idle = 0;

  const boot = () => {
    if (cancelled || !hero.isConnected) return;
    import('../ui/heroVeilScene')
      .then(({ mountVeil }) => {
        if (cancelled || !hero.isConnected || anchor.parentElement !== hero) return;
        host = document.createElement('div');
        host.className = 'hero-veil';
        host.setAttribute('aria-hidden', 'true');
        // Între imagine și text: voalul nu acoperă niciodată titlul sau butoanele.
        hero.insertBefore(host, anchor);
        dispose = mountVeil(host);
      })
      .catch(() => {
        // fără 3D pagina rămâne completă
      });
  };

  // După `load` și într-un moment liber, ca să nu concureze cu LCP sau cu video-ul.
  const queue = () => {
    timer = window.setTimeout(() => {
      const ric = (window as any).requestIdleCallback;
      if (typeof ric === 'function') idle = ric(boot, { timeout: 2500 });
      else boot();
    }, 800);
  };

  if (document.readyState === 'complete') queue();
  else window.addEventListener('load', queue, { once: true });

  return () => {
    cancelled = true;
    window.removeEventListener('load', queue);
    if (timer) window.clearTimeout(timer);
    if (idle && typeof (window as any).cancelIdleCallback === 'function') (window as any).cancelIdleCallback(idle);
    if (dispose) dispose();
    if (host) host.remove();
  };
};

/**
 * Atașează efectele pentru ruta curentă și le desface la schimbarea ei.
 * Paginile lazy apar după primul render, deci urmărim inserările din <main>.
 */
export const useImmersive = (routeKey: string): void => {
  const firstRoute = useRef(true);

  // Tranziție scurtă între pagini; nu la prima încărcare, ca să nu atingă LCP.
  useEffect(() => {
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    if (readReducedMotion()) return;
    const main = document.getElementById('main');
    if (!main) return;

    const done = (event: Event) => {
      if (event.target === main) main.classList.remove('page-in');
    };
    main.classList.remove('page-in');
    void main.offsetWidth;
    main.classList.add('page-in');
    main.addEventListener('animationend', done);
    return () => {
      main.removeEventListener('animationend', done);
      main.classList.remove('page-in');
    };
  }, [routeKey]);

  useEffect(() => {
    if (typeof window === 'undefined' || readReducedMotion()) return;
    const main = document.getElementById('main');
    if (!main || typeof MutationObserver !== 'function') return;

    const seen = new WeakSet<Element>();
    const cleanups: Cleanup[] = [];
    let frame = 0;

    const scan = () => {
      frame = 0;

      const hero = main.querySelector<HTMLElement>('.hero');
      if (hero && !seen.has(hero)) {
        seen.add(hero);
        cleanups.push(safe(() => enhanceHero(hero)));
        cleanups.push(safe(() => enhanceVeil(hero)));
      }

      main.querySelectorAll<HTMLElement>(PARALLAX).forEach((node) => {
        if (seen.has(node) || !belowFold(node)) return;
        seen.add(node);
        cleanups.push(safe(() => enhanceParallax(node)));
      });

      main.querySelectorAll<HTMLElement>(EMERGE).forEach((node) => {
        if (seen.has(node) || !belowFold(node)) return;
        seen.add(node);
        cleanups.push(safe(() => enhanceEmerge(node)));
      });
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(scan);
    };

    const observer = new MutationObserver(schedule);
    observer.observe(main, { childList: true, subtree: true });
    schedule();

    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      cleanups.forEach((cleanup) => safe(() => (cleanup(), noop)));
    };
  }, [routeKey]);
};
