"use client";

import { useEffect } from "react";

/**
 * The landing page's motion, in one place and on shared listeners:
 *
 * - `[data-reveal]` blocks below the fold fade up as they scroll in.
 * - `[data-motion]` sections pause their animations while off screen.
 * - The header gets a background once the page scrolls.
 * - `.lp-glow-card` cards light up under the pointer.
 *
 * It renders nothing; without it the page is complete, only still.
 */
export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".lp");
    if (!root) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    // Hide only what's below the fold, so nothing on screen flickers.
    root.classList.add("lp-js");
    const reveals = [...root.querySelectorAll<HTMLElement>("[data-reveal]")];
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
    for (const element of reveals) {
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

    const header = root.querySelector<HTMLElement>(".lp-header");
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (header) header.dataset.scrolled = String(scrollY > 24);
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    let glowFrame = 0;
    let lastEvent: PointerEvent | null = null;
    const onPointer = (event: PointerEvent) => {
      lastEvent = event;
      if (glowFrame) return;
      glowFrame = requestAnimationFrame(() => {
        glowFrame = 0;
        const card = (
          lastEvent?.target as Element | null
        )?.closest<HTMLElement>(".lp-glow-card");
        if (!card || !lastEvent) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${lastEvent.clientX - rect.left}px`);
        card.style.setProperty("--my", `${lastEvent.clientY - rect.top}px`);
      });
    };
    if (!reduced)
      root.addEventListener("pointermove", onPointer, { passive: true });

    return () => {
      revealer.disconnect();
      pauser.disconnect();
      window.removeEventListener("scroll", onScroll);
      root.removeEventListener("pointermove", onPointer);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(glowFrame);
    };
  }, []);

  return null;
}
