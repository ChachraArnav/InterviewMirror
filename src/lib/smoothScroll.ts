import Lenis from "lenis";
import { useEffect } from "react";

/**
 * Inertial smooth scrolling (Lenis), the same setup as the portfolio. The
 * wheel's steps become one gliding motion, so scroll-driven 3D follows it
 * smoothly. Only with a mouse or trackpad. It stays on with reduced motion:
 * the page only moves when you scroll it, and gliding is gentler than jumping.
 */
export function useSmoothScroll(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1, anchors: true, autoRaf: true });
    return () => lenis.destroy();
  }, [enabled]);
}
