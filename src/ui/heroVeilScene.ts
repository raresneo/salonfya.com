/**
 * Voalul 3D din hero (Three.js). Fișierul se încarcă doar prin import() din
 * src/lib/immersive.ts, după `load` și doar pe dispozitive care îl pot duce,
 * deci nu intră în bundle-ul inițial și nu atinge LCP.
 *
 * Un singur plan subdivizat, deformat în vertex shader ca un tul prins sus și
 * lăsat liber jos. Fără texturi, fără lumini, fără post-procesare.
 */
import {
  DoubleSide,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';

const VERTEX = /* glsl */ `
uniform float uTime;
uniform float uScroll;
uniform vec2 uPointer;
varying vec2 vUv;
varying vec3 vNormalV;

vec3 drape(vec3 p, vec2 st) {
  float t = uTime * 0.32;
  float hang = 1.0 - st.y;
  float sway = 0.25 + 0.75 * hang;
  float w = sin(p.x * 5.2 + t * 1.25 + p.y * 2.1) * 0.55
          + sin(p.x * 9.4 - t * 0.85 + p.y * 5.3 + 1.7) * 0.30
          + sin((p.x + p.y) * 14.0 + t * 1.6) * 0.15;
  p.z += w * 0.26 * sway + uScroll * hang * 0.9;
  p.x += sin(t * 0.55 + p.y * 3.1) * 0.035 * hang + uPointer.x * 0.06 * hang;
  p.y += cos(t * 0.4 + p.x * 2.3) * 0.02 * hang + uPointer.y * 0.04 * hang + uScroll * 0.35;
  return p;
}

void main() {
  vUv = uv;
  float e = 0.004;
  vec3 p0 = drape(position, uv);
  vec3 px = drape(position + vec3(e, 0.0, 0.0), uv + vec2(e, 0.0));
  vec3 py = drape(position + vec3(0.0, e, 0.0), uv + vec2(0.0, e));
  vec4 mv = modelViewMatrix * vec4(p0, 1.0);
  vec3 tx = (modelViewMatrix * vec4(px, 1.0)).xyz - mv.xyz;
  vec3 ty = (modelViewMatrix * vec4(py, 1.0)).xyz - mv.xyz;
  vNormalV = normalize(cross(tx, ty));
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uTint;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vNormalV;

void main() {
  vec3 n = normalize(vNormalV);
  float fold = 1.0 - abs(n.z);
  float sheen = smoothstep(0.0, 0.25, fold);
  float light = abs(dot(n, normalize(vec3(-0.35, 0.55, 0.75))));
  float edge = smoothstep(0.0, 0.2, vUv.x) * smoothstep(0.0, 0.2, 1.0 - vUv.x)
             * smoothstep(0.0, 0.12, 1.0 - vUv.y) * smoothstep(0.0, 0.35, vUv.y);
  float alpha = (0.04 + 0.30 * sheen + 0.08 * light) * edge * uOpacity;
  vec3 color = uTint * (0.70 + 0.42 * light);
  gl_FragColor = vec4(color, alpha);
}
`;

/** Sub ~24 cadre/secundă voalul face mai mult rău decât bine: îl scoatem. */
const SLOW_FRAME_SECONDS = 0.042;
const WARMUP_FRAMES = 40;
const SAMPLE_FRAMES = 90;

export function mountVeil(host: HTMLElement): () => void {
  const coarse = window.matchMedia('(pointer: coarse)').matches;

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: !coarse, powerPreference: 'default' });
  } catch {
    return () => {};
  }

  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2));

  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, 0.1, 40);
  camera.position.set(0, 0, 6);

  const segments = coarse ? 56 : 96;
  const geometry = new PlaneGeometry(1, 1, segments, segments);
  const uniforms = {
    uTime: { value: 0 },
    uScroll: { value: 0 },
    uPointer: { value: new Vector2(0, 0) },
    // ivoriul temei, în sRGB direct: shaderul scrie culoarea fără conversie
    uTint: { value: new Vector3(0.957, 0.925, 0.878) },
    uOpacity: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: DoubleSide,
  });
  const veil = new Mesh(geometry, material);
  veil.frustumCulled = false;
  scene.add(veil);

  let hostHeight = 1;
  let raf = 0;
  let running = false;
  let visible = true;
  let disposed = false;
  let last = 0;
  let frames = 0;
  let sampled = 0;
  let sampleTime = 0;
  const pointerTarget = new Vector2(0, 0);

  const layout = () => {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    hostHeight = height;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    const viewHeight = 2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
    const viewWidth = viewHeight * camera.aspect;
    const portrait = camera.aspect < 0.9;
    // Drapat în diagonală spre dreapta sus, departe de titlu și de butoane.
    veil.scale.set(viewWidth * (portrait ? 1.5 : 0.85), viewHeight * 1.2, 1);
    veil.position.set(viewWidth * (portrait ? 0.12 : 0.2), viewHeight * 0.16, 0);
    veil.rotation.z = portrait ? -0.3 : -0.42;
  };

  const frame = (now: number) => {
    raf = 0;
    if (disposed || !running) return;

    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    last = now;

    frames += 1;
    if (frames > WARMUP_FRAMES && sampled < SAMPLE_FRAMES) {
      sampled += 1;
      sampleTime += dt;
      if (sampled === SAMPLE_FRAMES && sampleTime / SAMPLE_FRAMES > SLOW_FRAME_SECONDS) {
        dispose();
        return;
      }
    }

    uniforms.uTime.value += dt;
    uniforms.uOpacity.value = Math.min(1, uniforms.uOpacity.value + dt / 1.8);
    uniforms.uScroll.value = Math.min(1, Math.max(0, (window.scrollY || 0) / hostHeight));
    uniforms.uPointer.value.lerp(pointerTarget, Math.min(1, dt * 2.5));

    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  };

  const start = () => {
    if (disposed || running || !visible || document.hidden) return;
    running = true;
    last = 0;
    raf = requestAnimationFrame(frame);
  };

  const stop = () => {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };

  const onVisibility = () => {
    if (document.hidden) stop();
    else start();
  };

  const onPointer = (event: PointerEvent) => {
    pointerTarget.set((event.clientX / window.innerWidth) * 2 - 1, -((event.clientY / window.innerHeight) * 2 - 1));
  };

  const onContextLost = (event: Event) => {
    event.preventDefault();
    dispose();
  };

  // Rulăm doar cât hero-ul e pe ecran și tabul e activ.
  const intersection = new IntersectionObserver((entries) => {
    for (const entry of entries) visible = entry.isIntersecting;
    if (visible) start();
    else stop();
  });
  intersection.observe(host);

  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(layout) : null;
  resize?.observe(host);

  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('webglcontextlost', onContextLost);
  if (!coarse) window.addEventListener('pointermove', onPointer, { passive: true });

  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    intersection.disconnect();
    resize?.disconnect();
    document.removeEventListener('visibilitychange', onVisibility);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    window.removeEventListener('pointermove', onPointer);
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    try {
      renderer.forceContextLoss();
    } catch {
      // contextul poate fi deja pierdut
    }
    canvas.remove();
  }

  layout();
  start();

  return dispose;
}
