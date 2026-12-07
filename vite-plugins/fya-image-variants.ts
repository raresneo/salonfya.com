/**
 * Variante WebP generate la build, fără fișiere binare în repo.
 *
 * Pentru fiecare .jpg/.jpeg/.png din `public/images` scriem în
 * `dist/_v/<lățime>/<cale originală>.webp` câte o variantă pe lățime.
 * Originalele rămân neatinse și sunt în continuare `src`-ul imaginilor
 * (fallback, lightbox, og:image, poster video).
 *
 * Clientul (SmartImage din src/lib/motion.tsx) află că variantele există
 * dintr-un global pus în <head> doar când generarea a reușit:
 * `window.__FYA_VARIANTS__ = [480, 960, 1600]`. În dev, în teste și dacă
 * sharp nu pornește, globalul lipsește și site-ul se comportă ca înainte.
 *
 * Cache: `node_modules/.cache/fya-images`, cheie = hash-ul conținutului, deci
 * build-urile următoare pe Vercel nu recodează ce nu s-a schimbat.
 */
import { createHash } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

export const VARIANT_WIDTHS = [480, 960, 1600] as const;

const SOURCE_EXT = /\.(?:jpe?g|png)$/i;
/** `?` și `#` ar rupe URL-ul; spațiile și parantezele se codează, ca în catalog. */
const UNSAFE = /[?#]/;
const WEBP_QUALITY = 76;

type Options = {
  /** Imagine preîncărcată în <head> pe o singură rută (posterul din hero). */
  preload?: { route: string; image: string };
};

async function walk(dir: string, out: string[] = []): Promise<string[]> {
  let entries: import('node:fs').Dirent[] = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (entry.isFile() && SOURCE_EXT.test(entry.name)) out.push(full);
  }
  return out;
}

async function pool<T>(items: T[], size: number, worker: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const item = items[next++];
      await worker(item);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(size, items.length)) }, run));
}

const fileExists = (file: string) => fs.access(file).then(() => true, () => false);

/** Aceeași codare pe segmente ca helperul `p()` din src/data/catalog.ts. */
const encodePath = (publicPath: string): string => publicPath.split('/').map(encodeURIComponent).join('/');

export function fyaImageVariants(options: Options = {}): Plugin {
  let config: ResolvedConfig;
  let ready = false;
  /** cale publică (`/images/...`) -> fișierul din cache pentru fiecare lățime */
  const produced = new Map<string, Map<number, string>>();

  return {
    name: 'fya-image-variants',

    configResolved(resolved) {
      config = resolved;
    },

    async buildStart() {
      if (config.command !== 'build' || ready) return;
      const started = Date.now();
      const publicDir = config.publicDir;
      if (!publicDir) return;

      let sharp: any;
      try {
        const mod: any = await import('sharp');
        sharp = mod.default || mod;
      } catch (error) {
        config.logger.warn(`[fya-images] sharp indisponibil, servim imaginile originale: ${(error as Error).message}`);
        return;
      }

      const cacheDir = path.join(config.root, 'node_modules', '.cache', 'fya-images');
      await fs.mkdir(cacheDir, { recursive: true });

      const files = await walk(path.join(publicDir, 'images'));
      const jobs = files
        .map((source) => ({ source, rel: '/' + path.relative(publicDir, source).split(path.sep).join('/') }))
        .filter((job) => !UNSAFE.test(job.rel));

      let encoded = 0;
      let reused = 0;
      let failed = 0;

      await pool(jobs, Math.max(2, os.cpus().length), async (job) => {
        try {
          const input = await fs.readFile(job.source);
          const hash = createHash('md5').update(input).digest('hex');
          const byWidth = new Map<number, string>();
          for (const width of VARIANT_WIDTHS) {
            const cached = path.join(cacheDir, `${hash}-w${width}-q${WEBP_QUALITY}.webp`);
            if (await fileExists(cached)) {
              reused += 1;
            } else {
              const output: Buffer = await sharp(input)
                .rotate()
                .resize({ width, withoutEnlargement: true })
                .webp({ quality: WEBP_QUALITY, effort: 4 })
                .toBuffer();
              const temp = `${cached}.${process.pid}.tmp`;
              await fs.writeFile(temp, output);
              await fs.rename(temp, cached);
              encoded += 1;
            }
            byWidth.set(width, cached);
          }
          produced.set(job.rel, byWidth);
        } catch (error) {
          failed += 1;
          config.logger.warn(`[fya-images] sar peste ${job.rel}: ${(error as Error).message}`);
        }
      });

      // Dacă nimic nu a ieșit, clientul nu trebuie să ceară variante care nu există.
      ready = produced.size > 0;
      config.logger.info(
        `[fya-images] ${produced.size}/${jobs.length} imagini, ${encoded} variante noi, ${reused} din cache, ${failed} erori, ${((Date.now() - started) / 1000).toFixed(1)}s`
      );
    },

    transformIndexHtml() {
      const parts: string[] = [];
      if (ready) parts.push(`window.__FYA_VARIANTS__=${JSON.stringify(VARIANT_WIDTHS)};`);

      const preload = options.preload;
      const publicDir = config.publicDir;
      if (preload && publicDir && existsSync(path.join(publicDir, ...preload.image.split('/').filter(Boolean)))) {
        // Doar pe ruta care chiar afișează imaginea; altfel ar fi un download irosit.
        parts.push(
          [
            '(function(){',
            `if(location.pathname!==${JSON.stringify(preload.route)})return;`,
            "var l=document.createElement('link');",
            "l.rel='preload';l.as='image';",
            `l.href=${JSON.stringify(encodePath(preload.image))};`,
            "l.setAttribute('fetchpriority','high');",
            'document.head.appendChild(l);',
            '})();',
          ].join('')
        );
      }

      if (parts.length === 0) return undefined;
      return [{ tag: 'script', children: parts.join(''), injectTo: 'head-prepend' as const }];
    },

    async closeBundle() {
      if (config.command !== 'build' || !ready) return;
      const outDir = path.resolve(config.root, config.build.outDir);
      const copies: Array<{ from: string; to: string }> = [];
      for (const [rel, byWidth] of produced) {
        for (const [width, cached] of byWidth) {
          copies.push({ from: cached, to: path.join(outDir, '_v', String(width), ...rel.split('/').filter(Boolean)) + '.webp' });
        }
      }
      await pool(copies, 16, async ({ from, to }) => {
        await fs.mkdir(path.dirname(to), { recursive: true });
        await fs.copyFile(from, to);
      });
      config.logger.info(`[fya-images] ${copies.length} fișiere scrise în ${path.relative(config.root, path.join(outDir, '_v'))}`);
    },
  };
}
