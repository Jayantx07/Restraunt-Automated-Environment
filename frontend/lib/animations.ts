"use client";

import { useEffect, type RefObject } from "react";
import gsap from "gsap";

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Staggers matching child elements inside `containerRef` whenever `depsKey` changes.
 * Properly cleans up via gsap.context() so Next.js <Activity> & StrictMode stay clean.
 */
export function useGsapStagger(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
  depsKey: string | number,
  options?: { y?: number; duration?: number; stagger?: number },
): void {
  const y = options?.y ?? 14;
  const duration = options?.duration ?? 0.42;
  const stagger = options?.stagger ?? 0.045;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || prefersReducedMotion()) return;

    const ctx = gsap.context(() => {
      const targets = el.querySelectorAll(selector);
      if (targets.length === 0) return;

      gsap.fromTo(
        targets,
        { opacity: 0, y, scale: 0.98 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration,
          stagger,
          ease: "power3.out",
          clearProps: "transform,opacity",
        },
      );
    }, el);

    return () => ctx.revert();
  }, [containerRef, selector, depsKey, y, duration, stagger]);
}

/**
 * Subtle pop animation triggered on a target element (e.g. quantity numeral or active dock icon).
 */
export function pulsePop(el: HTMLElement | null, scale = 1.14): void {
  if (!el || prefersReducedMotion()) return;
  gsap.fromTo(
    el,
    { scale: 0.88 },
    {
      scale: 1,
      duration: 0.36,
      ease: "back.out(2.2)",
      keyframes: [
        { scale, duration: 0.14, ease: "power2.out" },
        { scale: 1, duration: 0.24, ease: "back.out(2)" },
      ],
      clearProps: "transform",
    },
  );
}
