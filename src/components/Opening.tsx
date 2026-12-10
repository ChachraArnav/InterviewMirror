import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * The opening: a dressing-room mirror in a dark room, one continuous 3D shot
 * driven by scroll. The bulbs come on one by one while the mirror shows what
 * the app does: the transcript, the follow-up, the delivery numbers.
 * The mirror's contents are example content and say so.
 */

const SERIF = '"Instrument Serif", Georgia, serif';
const SANS = '"Hanken Grotesk Variable", system-ui, sans-serif';
type G = CanvasRenderingContext2D;

function base(g: G) {
  const gr = g.createLinearGradient(0, 0, 1280, 840);
  gr.addColorStop(0, "#3a2228");
  gr.addColorStop(1, "#1c0e12");
  g.fillStyle = gr;
  g.fillRect(0, 0, 1280, 840);
  g.fillStyle = "rgba(255,255,255,.05)";
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(520, 0);
  g.lineTo(140, 840);
  g.lineTo(0, 840);
  g.fill();
}
function chip(g: G, x: number, y: number, t: string) {
  g.font = `600 30px ${SANS}`;
  const w = g.measureText(t).width + 28;
  g.fillStyle = "#ffd9a8";
  g.beginPath();
  g.roundRect(x, y - 32, w, 44, 22);
  g.fill();
  g.fillStyle = "#2a0b0c";
  g.fillText(t, x + 14, y);
}
function example(g: G) {
  g.font = `500 22px ${SANS}`;
  g.fillStyle = "rgba(251,238,230,.45)";
  g.fillText("Example", 1150, 800);
}

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);

/**
 * What the mirror shows at each stage, drawn for a progress t from 0 to 1, so
 * the content builds up with the scroll (words appear, bars fill, numbers
 * count) rather than switching between still pictures.
 */
const FACES: ((g: G, t: number) => void)[] = [
  (g) => {
    base(g);
    const r = g.createRadialGradient(640, 360, 40, 640, 380, 330);
    r.addColorStop(0, "rgba(255,217,168,.30)");
    r.addColorStop(1, "rgba(255,217,168,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 1280, 840);
    g.fillStyle = "rgba(18,7,11,.55)";
    g.beginPath();
    g.ellipse(640, 330, 120, 150, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(640, 760, 330, 240, 0, Math.PI, 0);
    g.fill();
    g.font = `400 44px ${SERIF}`;
    g.fillStyle = "rgba(251,238,230,.7)";
    g.textAlign = "center";
    g.fillText("Your camera appears here", 640, 120);
    g.textAlign = "left";
  },
  (g, t) => {
    base(g);
    g.font = `400 46px ${SERIF}`;
    g.fillStyle = "#fbeee6";
    g.fillText("Tell me about a team project.", 80, 120);
    const words: [string, boolean][] = [
      ["So,", false], ["um,", true], ["in", false], ["my", false], ["second", false], ["year", false], ["I", false], ["led", false], ["a", false], ["team", false], ["project", false],
      ["where", false], ["we", false], ["built", false], ["a", false], ["web", false], ["app.", false], ["I,", false], ["like,", true], ["set", false], ["up", false], ["the", false],
      ["database", false], ["and", false], ["wrote", false], ["most", false], ["of", false], ["the", false], ["API.", false], ["We", false], ["had", false], ["a", false],
      ["deadline", false], ["problem,", false], ["you know,", true], ["so", false], ["I", false], ["split", false], ["the", false], ["work", false], ["into", false], ["smaller", false], ["tasks.", false],
    ];
    const shown = t * (words.length + 4);
    let x = 80,
      y = 230;
    words.forEach(([w, filler], i) => {
      g.font = `400 40px ${SERIF}`;
      const ww = g.measureText(w + " ").width + (filler ? 30 : 0);
      if (x + ww > 1200) {
        x = 80;
        y += 72;
      }
      const a = clamp01(shown - i);
      if (a > 0) {
        g.globalAlpha = a;
        if (filler) chip(g, x, y, w);
        else {
          g.fillStyle = "rgba(251,238,230,.92)";
          g.fillText(w, x, y);
        }
        g.globalAlpha = 1;
      }
      x += ww;
    });
    const fillers = words.filter(([, f], i) => f && shown > i).length;
    g.font = `600 26px ${SANS}`;
    g.fillStyle = "#ff7a59";
    g.fillText(`${fillers} filler word${fillers === 1 ? "" : "s"} · ${Math.round(31 * clamp01(t * 1.1))} seconds`, 80, 760);
    example(g);
  },
  (g, t) => {
    base(g);
    g.font = `600 24px ${SANS}`;
    g.fillStyle = "#ffd9a8";
    g.fillText("Follow-up", 80, 110);
    const q1 = "What would you do differently",
      q2 = "if the deadline moved up again?";
    const chars = Math.round(clamp01(t * 1.6) * (q1.length + q2.length));
    g.font = `400 58px ${SERIF}`;
    g.fillStyle = "#fbeee6";
    g.fillText(q1.slice(0, chars), 80, 190);
    g.fillText(q2.slice(0, Math.max(0, chars - q1.length)), 80, 256);
    ([["Situation", 0.9], ["Task", 0.7], ["Action", 0.85], ["Result", 0.35]] as const).forEach(([n, v], i) => {
      const y = 380 + i * 92;
      const k = easeOut((t - 0.3 - i * 0.08) / 0.4);
      g.globalAlpha = clamp01(k * 3);
      g.font = `600 28px ${SANS}`;
      g.fillStyle = "rgba(251,238,230,.8)";
      g.fillText(n, 80, y + 10);
      g.fillStyle = "rgba(255,255,255,.1)";
      g.beginPath();
      g.roundRect(300, y - 14, 760, 28, 14);
      g.fill();
      if (k > 0.02) {
        g.fillStyle = v < 0.5 ? "#ff7a59" : "#ffd9a8";
        g.beginPath();
        g.roundRect(300, y - 14, Math.max(28, 760 * v * k), 28, 14);
        g.fill();
      }
      g.globalAlpha = 1;
    });
    g.globalAlpha = clamp01((t - 0.8) / 0.2);
    g.font = `400 30px ${SERIF}`;
    g.fillStyle = "#ff9d82";
    g.fillText("Add the result: what shipped, and how it went.", 80, 790);
    g.globalAlpha = 1;
    example(g);
  },
  (g, t) => {
    base(g);
    ([["Pace", 142, "", "words a minute"], ["Eye contact", 71, "%", "of the answer"], ["Fillers", 3, "", "in 31 seconds"], ["Longest pause", 1.8, " s", "before “so”"]] as const).forEach(([n, v, unit, sub], i) => {
      const x = 80 + (i % 2) * 580,
        y = 110 + Math.floor(i / 2) * 330;
      const k = easeOut((t - i * 0.12) / 0.55);
      g.globalAlpha = clamp01(k * 2);
      g.fillStyle = "rgba(255,255,255,.06)";
      g.beginPath();
      g.roundRect(x, y + (1 - k) * 30, 540, 290, 26);
      g.fill();
      g.font = `600 26px ${SANS}`;
      g.fillStyle = "rgba(251,238,230,.65)";
      g.fillText(n, x + 34, y + 60 + (1 - k) * 30);
      g.font = `400 120px ${SERIF}`;
      g.fillStyle = "#ffd9a8";
      const shownValue = v * k;
      g.fillText(`${Number.isInteger(v) ? Math.round(shownValue) : shownValue.toFixed(1)}${unit}`, x + 30, y + 190 + (1 - k) * 30);
      g.font = `500 26px ${SANS}`;
      g.fillStyle = "rgba(251,238,230,.6)";
      g.fillText(sub, x + 34, y + 245 + (1 - k) * 30);
      g.globalAlpha = 1;
    });
    example(g);
  },
  (g, t) => {
    base(g);
    const r = g.createRadialGradient(640, 420, 40, 640, 420, 560);
    r.addColorStop(0, `rgba(255,217,168,${(0.35 * clamp01(t * 1.5)).toFixed(3)})`);
    r.addColorStop(1, "rgba(255,217,168,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 1280, 840);
    g.globalAlpha = clamp01((t - 0.2) / 0.5);
    g.font = `italic 400 120px ${SERIF}`;
    g.fillStyle = "#fbeee6";
    g.textAlign = "center";
    g.fillText("You’re on.", 640, 460 + (1 - clamp01((t - 0.2) / 0.5)) * 24);
    g.textAlign = "left";
    g.globalAlpha = 1;
  },
];

export function Opening({ captions }: { captions: ReactNode[] }) {
  const wrap = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const rail = useRef<HTMLSpanElement>(null);
  const capEls = useRef<(HTMLDivElement | null)[]>([]);
  const [failed, setFailed] = useState(false);
  const S = captions.length - 1;

  useEffect(() => {
    const el = wrap.current;
    const cv = canvas.current;
    if (!el || !cv) return;
    let raf = 0;
    let alive = true;
    let cleanup = () => {};

    (async () => {
      const THREE = await import("three");
      const { RoundedBoxGeometry } = await import("three/examples/jsm/geometries/RoundedBoxGeometry.js");
      const { EffectComposer } = await import("three/examples/jsm/postprocessing/EffectComposer.js");
      const { RenderPass } = await import("three/examples/jsm/postprocessing/RenderPass.js");
      const { UnrealBloomPass } = await import("three/examples/jsm/postprocessing/UnrealBloomPass.js");
      const { OutputPass } = await import("three/examples/jsm/postprocessing/OutputPass.js");
      if (!alive) return;
      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
      } catch {
        setFailed(true);
        return;
      }
      // Integrated graphics struggle with glow at full resolution: render at up to 1.25x and drop to 1x if frames run slow.
      let ratio = Math.min(devicePixelRatio, 1.25);
      renderer.setPixelRatio(ratio);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      const scene = new THREE.Scene();
      scene.background = new THREE.Color("#12070b");
      scene.fog = new THREE.Fog("#12070b", 8, 20);
      const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
      scene.add(new THREE.HemisphereLight("#5a2a2a", "#12070b", 0.5));
      const key = new THREE.PointLight("#ffd9a8", 0, 9, 1.6);
      key.position.set(0, 0.2, 1.6);
      scene.add(key);

      // A back wall with soft folds, like a curtain, and a counter below the mirror.
      const folds = document.createElement("canvas");
      folds.width = 512;
      folds.height = 64;
      const fg0 = folds.getContext("2d")!;
      for (let x = 0; x < 512; x++) {
        const v = 0.5 + 0.5 * Math.sin((x / 512) * Math.PI * 18) + 0.15 * Math.sin((x / 512) * Math.PI * 53);
        fg0.fillStyle = `rgb(${30 + v * 16},${11 + v * 5},${16 + v * 6})`;
        fg0.fillRect(x, 0, 1, 64);
      }
      const wallTex = new THREE.CanvasTexture(folds);
      wallTex.colorSpace = THREE.SRGBColorSpace;
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(22, 12), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 }));
      wall.position.set(0, 1, -1.2);
      scene.add(wall);
      const counter = new THREE.Mesh(new RoundedBoxGeometry(6.4, 0.12, 1.6, 3, 0.04), new THREE.MeshStandardMaterial({ color: "#2a1418", roughness: 0.35, metalness: 0.1 }));
      counter.position.set(0, -1.62, 0.2);
      scene.add(counter);

      // The mirror: frame, glass drawn on a canvas, and a ring of bulbs.
      const W = 3.2,
        H = 2.1;
      const frame = new THREE.Mesh(new RoundedBoxGeometry(W + 0.5, H + 0.5, 0.12, 4, 0.12), new THREE.MeshStandardMaterial({ color: "#2b1013", roughness: 0.3, metalness: 0.45 }));
      frame.position.z = -0.06;
      scene.add(frame);
      const face = document.createElement("canvas");
      face.width = 1280; // drawn in 1280x840 units
      face.height = 840;
      const fg = face.getContext("2d")!;
      const faceTex = new THREE.CanvasTexture(face);
      faceTex.colorSpace = THREE.SRGBColorSpace;
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: faceTex, color: "#e6dbd5", toneMapped: false }));
      glass.position.z = 0.005;
      scene.add(glass);
      const per = (n: number, a: number, b: number) => Array.from({ length: n }, (_, i) => a + (b - a) * (i / (n - 1)));
      const spots = [
        ...per(9, -W / 2 - 0.1, W / 2 + 0.1).map((x) => [x, H / 2 + 0.25]),
        ...per(6, H / 2 + 0.02, -H / 2 - 0.02).map((y) => [W / 2 + 0.25, y]),
        ...per(9, W / 2 + 0.1, -W / 2 - 0.1).map((x) => [x, -H / 2 - 0.25]),
        ...per(6, -H / 2 - 0.02, H / 2 + 0.02).map((y) => [-W / 2 - 0.25, y]),
      ];
      const bulbGeo = new THREE.SphereGeometry(0.085, 16, 12);
      const bulbs = spots.map(([x, y]) => {
        const b = new THREE.Mesh(bulbGeo, new THREE.MeshStandardMaterial({ color: "#4a3a30", emissive: new THREE.Color("#ffd9a8"), emissiveIntensity: 0, roughness: 0.2 }));
        b.position.set(x, y, 0.08);
        scene.add(b);
        return b;
      });

      let shown = "";
      const paint = (seg: number, local: number) => {
        fg.globalAlpha = 1;
        FACES[seg](fg, 1);
        const inT = clamp01((local - 0.12) / 0.8);
        fg.globalAlpha = clamp01((local - 0.05) / 0.2);
        FACES[seg + 1](fg, inT);
        fg.globalAlpha = 1;
        faceTex.needsUpdate = true;
      };
      void document.fonts?.ready.then(() => {
        shown = "";
      });

      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.25, 0.9);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());

      const CAM = [
        [[1.6, -0.6, 7.4], [-0.2, 0, 0]],
        [[1.1, 0, 5.9], [0.1, 0.05, 0]],
        [[-0.8, 0.2, 5.6], [-0.1, 0.05, 0]],
        [[0.8, -0.15, 5.6], [0.1, 0, 0]],
        [[1.5, -0.3, 6.6], [0, 0, 0]],
      ];
      const ease = (t: number) => t * t * (3 - 2 * t);
      const clamp = (t: number) => Math.max(0, Math.min(1, t));
      const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const look = new THREE.Vector3();
      let smooth = 0,
        narrow = false,
        fit = 1,
        slow = 0,
        lastT = 0;
      const resize = () => {
        const w = cv.clientWidth,
          h = cv.clientHeight;
        renderer.setSize(w, h, false);
        composer.setSize(w, h);
        camera.aspect = w / h;
        camera.fov = w < h ? 62 : 36;
        camera.updateProjectionMatrix();
        narrow = w < 1000;
        // Pull the camera back on screens narrower than 16:9 so the whole mirror stays in frame.
        fit = Math.max(1, Math.pow(16 / 9 / (w / h), 0.75));
      };
      const ro = new ResizeObserver(resize);
      ro.observe(cv);
      resize();

      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        const rect = el.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top >= innerHeight) return;
        const span = rect.height - innerHeight;
        const target = span > 0 ? clamp(-rect.top / span) : 0;
        // The scene follows the scroll continuously, with a little easing so the wheel's steps don't show.
        const dt = Math.min(0.05, (now - (lastT || now)) / 1000);
        lastT = now;
        // Follows the scroll with light easing even with reduced motion: it only moves when you scroll.
        smooth += (target - smooth) * (1 - Math.exp(-dt * 16));
        slow = slow * 0.95 + (dt > 0.024 ? 1 : 0) * 0.05;
        if (slow > 0.6 && ratio > 1) {
          ratio = 1;
          renderer.setPixelRatio(1);
          composer.setPixelRatio(1);
          slow = 0;
        }
        const s = smooth * S,
          seg = Math.min(S - 1, Math.floor(s)),
          local = s - seg,
          tt = now / 1000;
        const lit = 4 + smooth * (bulbs.length - 4);
        bulbs.forEach((b, i) => {
          const on = clamp(lit - i);
          const flick = reduce || on >= 1 ? 1 : 1 - 0.06 * Math.max(0, Math.sin(tt * 7 + i * 3.1));
          (b.material as InstanceType<typeof THREE.MeshStandardMaterial>).emissiveIntensity = on * 1.9 * flick;
        });
        key.intensity = 0.4 + smooth * 2.2;
        const mix = `${seg}:${Math.round(local * 160)}`;
        if (mix !== shown) {
          paint(seg, local);
          shown = mix;
        }
        const ck = ease(local),
          C0 = CAM[seg],
          C1 = CAM[seg + 1];
        const off = narrow ? 0 : -1.05;
        look.set(lerp(C0[1][0], C1[1][0], ck) + off, lerp(C0[1][1], C1[1][1], ck) + (narrow ? -0.55 : 0), lerp(C0[1][2], C1[1][2], ck));
        camera.position.set(
          lerp(C0[0][0], C1[0][0], ck) + off + (reduce ? 0 : Math.sin(tt * 0.25) * 0.06),
          lerp(C0[0][1], C1[0][1], ck) + (reduce ? 0 : Math.sin(tt * 0.31) * 0.04),
          lerp(C0[0][2], C1[0][2], ck),
        );
        camera.position.sub(look).multiplyScalar(fit).add(look);
        camera.lookAt(look);
        composer.render();
        const pos = smooth * S;
        capEls.current.forEach((c, i) => {
          if (!c) return;
          const d = pos - i;
          const o = clamp(1 - Math.abs(d) * 2.2);
          c.style.opacity = String(o);
          c.style.transform = `translateY(${(-d * 60).toFixed(1)}px)`;
          const on = o > 0.5;
          c.style.pointerEvents = on ? "auto" : "none";
          c.toggleAttribute("inert", !on);
          c.setAttribute("aria-hidden", String(!on));
        });
        if (rail.current) rail.current.style.transform = `scaleY(${smooth})`;
      };
      raf = requestAnimationFrame(tick);
      cleanup = () => {
        ro.disconnect();
        composer.dispose();
        renderer.dispose();
      };
    })().catch(() => setFailed(true));

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      cleanup();
    };
  }, [S]);

  if (failed) return <section className="opening flat">{captions[0]}</section>;

  return (
    <section ref={wrap} className="opening" style={{ height: `${S * 90 + 100}vh` }} aria-label="What Interview Mirror does">
      <div className="opening-stage">
        <canvas ref={canvas} className="opening-canvas" aria-hidden="true" />
        <div className="opening-caps">
          {captions.map((c, i) => (
            <div
              key={i}
              ref={(el) => {
                capEls.current[i] = el;
              }}
              className="opening-cap"
              style={i ? { opacity: 0 } : undefined}
            >
              {c}
            </div>
          ))}
        </div>
        <span className="opening-rail" aria-hidden="true">
          <span ref={rail} />
        </span>
      </div>
    </section>
  );
}
