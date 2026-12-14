"use client";

import { useEffect, useRef } from "react";

/**
 * The product video, under the hero copy. It plays muted while it's on
 * screen and pauses when it isn't; the controls are there to unmute, seek
 * or go full screen. With reduced motion it waits for the play button.
 * Captions come from a WebVTT track, on by default.
 */
export function HeroVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    // Once someone uses the controls, the page stops deciding for them.
    let userControlled = false;
    const take = () => {
      userControlled = true;
    };
    video.addEventListener("seeking", take);
    video.addEventListener("volumechange", take);

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry || reduced) return;
        if (entry.intersectionRatio >= 0.5) {
          if (!userControlled) void video.play().catch(() => {});
        } else if (!video.paused) {
          video.pause();
        }
      },
      { threshold: [0, 0.5] },
    );
    observer.observe(video);
    return () => {
      observer.disconnect();
      video.removeEventListener("seeking", take);
      video.removeEventListener("volumechange", take);
    };
  }, []);

  return (
    <figure className="lp-hero-video" data-progress>
      <div className="lp-hero-video-frame">
        <video
          ref={videoRef}
          className="lp-hero-video-media"
          poster="/video/metervanta-agency-poster.jpg"
          controls
          muted
          playsInline
          preload="metadata"
          width={1920}
          height={1080}
          aria-label="MeterVanta product video: how an AI agency finds and stops a customer that costs more than it pays"
        >
          <source src="/video/metervanta-agency.mp4" type="video/mp4" />
          <track
            kind="captions"
            src="/video/metervanta-agency.vtt"
            srcLang="en"
            label="English"
            default
          />
        </video>
      </div>
      <figcaption className="lp-hero-video-caption">
        Three minutes, one agency: the customer that costs more than it pays,
        and how MeterVanta finds it and stops the overspend. Demo data.
      </figcaption>
    </figure>
  );
}
