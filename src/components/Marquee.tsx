import { useEffect, useRef, type ReactNode } from "react";

/** A theatre marquee: rows of bulbs chasing around the sign. Driven by a timer, so it runs everywhere. */
export function Marquee({ children }: { children: ReactNode }) {
  const sign = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sign.current;
    if (!el) return;
    let step = 0;
    const id = setInterval(() => {
      step = (step + 1) % 3;
      el.dataset.step = String(step);
    }, 160);
    return () => clearInterval(id);
  }, []);
  const row = Array.from({ length: 30 }, (_, i) => <i key={i} data-k={i % 3} />);
  return (
    <div className="marquee" ref={sign} data-step="0">
      <div className="marquee-row top" aria-hidden="true">
        {row}
      </div>
      {children}
      <div className="marquee-row bottom" aria-hidden="true">
        {row}
      </div>
    </div>
  );
}
