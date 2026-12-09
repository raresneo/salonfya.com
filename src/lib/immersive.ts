/**
 * Stratul imersiv: introul de la prima vizită și animațiile legate de scroll
 * (framer-motion). Fără 3D: voalul Three.js a fost scos pe 7 dec, la cererea
 * lui Rareș.
 *
 * Rulează din App ca un „enhancer” peste DOM-ul deja randat, pe selectori
 * existenți. Paginile nu își schimbă markup-ul și nici textele: dacă acest
 * modul nu pornește (reduced motion, eroare, browser vechi), site-ul arată
 * exact ca fără el.
 *
 * - intro: doar pe `/`, doar la prima vizită, vezi `primeIntro`
 * - hero, la scroll: doar o mișcare ușoară de cameră (imaginea se apropie puțin, textul urcă puțin)
 * - hero, pe telefon: fundalul apare abia când video-ul redă, ca posterul să nu se suprapună cu el
 * - coperți și cadre editoriale: parallax și zoom lent în ramă
 * - numele colecției iese de sub imagine când cardul intră în ecran
 */
import { useEffect, useRef } from 'react';
import { scroll } from 'framer-motion';

import { readReducedMotion } from './reducedMotion';

type Cleanup = () => void;

const PARALLAX = '.coll-grid .item-frame, .atelier-pin figure, .strip figure';
const EMERGE = '.coll-grid .item-meta';

/** Clasa de pe <html> care pornește introul din immersive.css. */
const INTRO_CLASS = 'fx-intro';
/**
 * Reținem că introul a fost văzut, ca să nu se repete la vizitele următoare.
 *
 * Cheia poartă versiunea introului. Introul cu sigla (9 dec) a înlocuit
 * introul cu bare, dar folosea aceeași cheie, `fya_intro_seen`: cine văzuse
 * deja barele nu mai vedea niciodată sigla. La un intro nou, se schimbă și
 * cheia, ca fiecare vizitator să îl vadă o dată.
 */
const INTRO_KEY = 'fya_intro_seen_v2';

/**
 * Introul cinematic rulează o singură dată pe dispozitiv, doar când intrarea
 * se face pe homepage. Nu e un ecran de încărcare și nu blochează nimic: e
 * chiar hero-ul, care se deschide. Toată mișcarea e în CSS; aici doar decidem
 * dacă pornește.
 *
 * Decizia se ia la încărcarea modulului, înainte ca React să randeze hero-ul,
 * ca primul cadru pictat să fie deja cel de start. Altfel hero-ul ar apărea
 * întreg o clipă și abia apoi s-ar închide.
 *
 * Nu pornește: la reduced motion, pe altă pagină decât `/`, la o vizită
 * repetată, sau dacă browserul nu ne lasă să ținem minte (altfel ar rula la
 * fiecare încărcare). `?intro=1` îl forțează, pentru verificare.
 */
const primeIntro = (): void => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  try {
    if (window.location.pathname !== '/') return;
    if (readReducedMotion()) return;
    const forced = /[?&]intro=1(&|$)/.test(window.location.search);
    if (!forced && window.localStorage.getItem(INTRO_KEY)) return;
    window.localStorage.setItem(INTRO_KEY, '1');
    document.documentElement.classList.add(INTRO_CLASS);
  } catch {
    // fără acces la localStorage: fără intro
  }
};

primeIntro();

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

/** Clasa pusă pe .hero-media când fundalul poate fi arătat; vezi „poster și video” în immersive.css. */
const MEDIA_SHOWN = 'is-shown';

/**
 * Sub 980px, immersive.css ține fundalul hero-ului ascuns cât timp video-ul nu
 * a pornit, ca posterul să nu se vadă suprapus cu primul cadru (chip dublat pe
 * telefon, raportat de Rareș pe 7 dec). Aici spunem când poate apărea:
 *
 * - video-ul chiar redă cadre: apare lin, direct cu video-ul; posterul nu s-a
 *   văzut deloc
 * - redarea automată e refuzată (de ex. modul economic de pe iPhone) sau
 *   fișierul dă eroare: apare imediat, cu posterul, ca până acum
 * - nimic din toate astea în 3 secunde: îl arată CSS-ul singur, fără JS
 *
 * Pe desktop fundalul nu e ascuns; acolo doar punem clasa, ca o redimensionare
 * sub 980px să nu îl ascundă mai târziu. Clasa nu se scoate la cleanup: fără
 * ea, fundalul s-ar ascunde din nou.
 */
const enhanceHeroMedia = (hero: HTMLElement): Cleanup => {
  const media = hero.querySelector<HTMLElement>('.hero-media');
  const video = media ? media.querySelector('video') : null;
  if (!media || !video) return noop;

  const release = () => {
    video.removeEventListener('timeupdate', onTime);
    video.removeEventListener('error', show, true);
  };

  function show() {
    if (!media || media.classList.contains(MEDIA_SHOWN)) return;
    const hidden = parseFloat(window.getComputedStyle(media).opacity) < 0.01;
    media.classList.add(MEDIA_SHOWN);
    release();
    if (hidden && typeof media.animate === 'function') {
      media.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' });
    }
  }

  // `timeupdate` cu timp peste zero, nu `playing`: atunci cadrele chiar rulează
  // și posterul nu mai e desenat.
  function onTime() {
    if (video && !video.paused && video.currentTime > 0.1) show();
  }

  if (media.classList.contains(MEDIA_SHOWN)) return noop;

  video.addEventListener('timeupdate', onTime);
  // Erorile de pe <source> nu urcă în arbore; le prindem în faza de captură.
  video.addEventListener('error', show, true);
  onTime();

  // Dacă browserul refuză redarea automată, aflăm imediat, nu după 3 secunde.
  if (video.paused && !media.classList.contains(MEDIA_SHOWN)) {
    try {
      const attempt = video.play();
      if (attempt && typeof attempt.catch === 'function') attempt.catch(() => show());
    } catch {
      show();
    }
  }

  return release;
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

/**
 * Atașează efectele pentru ruta curentă și le desface la schimbarea ei.
 * Paginile lazy apar după primul render, deci urmărim inserările din <main>.
 */
export const useImmersive = (routeKey: string): void => {
  const firstRoute = useRef(true);

  // Introul aparține primei afișări a homepage-ului. Clasa rămâne cât hero-ul
  // e pe ecran (scoasă mai devreme, ar reporni zoomul lent și imaginea ar
  // sări) și dispare la prima navigare, deci întoarcerea pe `/` nu îl repetă.
  useEffect(() => {
    if (routeKey !== '/') document.documentElement.classList.remove(INTRO_CLASS);
  }, [routeKey]);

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
        cleanups.push(safe(() => enhanceHeroMedia(hero)));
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
