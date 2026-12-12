"use client";

import { useEffect, useRef, useState } from "react";

/** Adds `data-shown` once the element scrolls into view, so CSS can animate it in (see `.reveal` in globals.css). */
export function Reveal({ children, className = "", as: Tag = "div", delay = 0 }: { children: React.ReactNode; className?: string; as?: "div" | "li" | "section"; delay?: number }) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref as never} data-shown={shown ? "" : undefined} className={`reveal ${className}`} style={delay ? { transitionDelay: `${delay}ms` } : undefined}>
      {children}
    </Tag>
  );
}

/** Cycles through items on a timer; used by the live visuals. With reduced motion it shows the last step and stays there. */
export function useTicker(length: number, every = 2200) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // No motion: show the finished picture instead of the first frame.
      const id = setTimeout(() => setI(length - 1), 0);
      return () => clearTimeout(id);
    }
    const id = setInterval(() => setI((x) => (x + 1) % length), every);
    return () => clearInterval(id);
  }, [length, every]);
  return i;
}
