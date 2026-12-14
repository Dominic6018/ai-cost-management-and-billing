"use client";

import { useEffect } from "react";

/**
 * The landing page's motion, in one place and on shared listeners:
 *
 * - `[data-reveal]` blocks below the fold fade up as they scroll in.
 * - `[data-progress]` elements get --p, from 0 as they enter the screen to
 *   1 once they're well in view; their CSS draws from it. Only elements on
 *   screen are measured, once per frame at most.
 * - `[data-tilt]` elements lean a few degrees toward the pointer (--tx,
 *   --ty), on devices with a fine pointer.
 * - `[data-motion]` sections pause their looping animations off screen.
 * - The header gets a background once the page scrolls.
 *
 * It renders nothing. Without it, or with reduced motion, the page is
 * complete and still: --p falls back to 1 in the CSS.
 */
export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".lp");
    if (!root) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const fine = window.matchMedia("(pointer: fine)").matches;

    // Hide only what's below the fold, so nothing on screen flickers.
    root.classList.add("lp-js");
    const revealer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.reveal = "in";
          revealer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    for (const element of root.querySelectorAll<HTMLElement>("[data-reveal]")) {
      if (reduced || element.getBoundingClientRect().top < innerHeight) {
        element.dataset.reveal = "in";
      } else {
        element.dataset.reveal = "pending";
        revealer.observe(element);
      }
    }

    // Looping animations run only while their section is in view.
    const pauser = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        entry.target.classList.toggle("is-paused", !entry.isIntersecting);
      }
    });
    for (const element of root.querySelectorAll("[data-motion]")) {
      pauser.observe(element);
    }

    // Scroll progress, for the elements on screen.
    const active = new Set<HTMLElement>();
    const progress = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const element = entry.target as HTMLElement;
        if (entry.isIntersecting) {
          active.add(element);
        } else {
          active.delete(element);
          // Off screen: finished if it's above, not started if below.
          const above = entry.boundingClientRect.top < 0;
          element.style.setProperty("--p", above ? "1" : "0");
        }
      }
      measure();
    });
    if (!reduced) {
      root.classList.add("lp-progress");
      for (const element of root.querySelectorAll<HTMLElement>(
        "[data-progress]",
      )) {
        progress.observe(element);
      }
    }

    const header = root.querySelector<HTMLElement>(".lp-header");
    let frame = 0;
    const measure = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (header) header.dataset.scrolled = String(scrollY > 24);
        const height = innerHeight;
        for (const element of active) {
          const rect = element.getBoundingClientRect();
          // 0 when its top reaches the bottom of the screen; 1 when its
          // top is a third of the way down (or it has fully scrolled in).
          const span = Math.min(height * 0.62, rect.height + height * 0.05);
          const p = (height * 0.97 - rect.top) / span;
          element.style.setProperty(
            "--p",
            Math.min(1, Math.max(0, p)).toFixed(3),
          );
        }
      });
    };
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure, { passive: true });

    // A lean toward the pointer, eased by a CSS transition.
    let tiltFrame = 0;
    let lastEvent: PointerEvent | null = null;
    let tilted: HTMLElement | null = null;
    const settle = (element: HTMLElement | null) => {
      element?.style.setProperty("--tx", "0");
      element?.style.setProperty("--ty", "0");
    };
    const onPointer = (event: PointerEvent) => {
      lastEvent = event;
      if (tiltFrame) return;
      tiltFrame = requestAnimationFrame(() => {
        tiltFrame = 0;
        const target = (
          lastEvent?.target as Element | null
        )?.closest<HTMLElement>("[data-tilt]");
        if (tilted && tilted !== target) settle(tilted);
        tilted = target ?? null;
        if (!target || !lastEvent) return;
        const rect = target.getBoundingClientRect();
        const x = (lastEvent.clientX - rect.left) / rect.width - 0.5;
        const y = (lastEvent.clientY - rect.top) / rect.height - 0.5;
        target.style.setProperty("--tx", x.toFixed(3));
        target.style.setProperty("--ty", y.toFixed(3));
      });
    };
    if (fine && !reduced) {
      root.addEventListener("pointermove", onPointer, { passive: true });
    }

    return () => {
      revealer.disconnect();
      pauser.disconnect();
      progress.disconnect();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      root.removeEventListener("pointermove", onPointer);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(tiltFrame);
    };
  }, []);

  return null;
}
