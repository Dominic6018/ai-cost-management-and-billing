# Video quality assurance

Checked on 15 Dec 2026. Results are as measured; nothing here is assumed.

## Files

| File                                                    | Result                                                                                                                       |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `out/metervanta-agency-product-video.mp4`               | 180.01 s, 1920×1080, 30 fps, H.264 + AAC, 63.6 MB (ffprobe)                                                                  |
| `out/metervanta-agency-product-video-captioned.mp4`     | 180.01 s, 1920×1080, 30 fps, H.264 + AAC, 64.6 MB (ffprobe); burned-in captions checked at 0:45 and 2:16                     |
| `out/metervanta-agency-product-video.srt` / `.vtt`      | 44 cues, longest 76 characters, same timing as the burned-in captions                                                        |
| `out/metervanta-thumbnail.png`                          | 1920×1080 PNG, 1.3 MB; "Your busiest customer could be your biggest loss." with Customer C −$350 (revenue minus AI API cost) |
| Landing page copy, `public/video/metervanta-agency.mp4` | Re-encoded CRF 31, faststart, 14.2 MB; frame at 1:16 (also the poster) checked: product screen text legible                  |

## Audio

- Integrated loudness −14.96 LUFS (target −14 to −16), true peak −1.36
  dBTP, loudness range 7.5 LU, measured on the landing page copy. Measured with ffmpeg `loudnorm` analysis;
  Remotion's bundled ffmpeg has no `ebur128` filter.
- Every sound is synthesised by `scripts/audio.mjs`: no third-party music
  or samples, so no licence applies.
- The score is an upbeat 120 bpm groove. Loudness by section follows the
  story: build −17 to −14 LUFS, the break before the reveal −22.5, the
  drop and solution about −14 to −15, a short breakdown at 2:00 −22.4,
  the ring-out −26. Every sound effect stays on its cue.
- **No voiceover.** Only the robotic Windows SAPI voices were available,
  and a synthetic-voice service would need an account key. The narration
  is delivered as on-screen headlines and captions;
  `voiceover-script.md` is ready to record.

## Picture

Reviewed as stills at about 35 frames across all nine scenes, five of them
from the captioned composition. Fixed during review:

- the "Most active" badge covered Customer C's name;
- C's $1,350 cost bar overran its card and its label collided with the
  "pays $1,000" line;
- the reconciliation screen was fully visible for only about 1.5 s
  (now about 5 s);
- the invoice cards' labels wrapped; the cost-per-task value overflowed;
- task counts paired November totals with a 30-day cost, so they were
  removed;
- the Projects screen's label said the run was "stopped" while the screen
  itself says "No run has been stopped"; it now names the open breaker.

Light palette (15 Dec 2026): 14 stills across all nine scenes were checked
again, and two frames (0:45 and 2:16) were taken from the rendered MP4. Fixed:

- the "demo data" tag was hidden behind product screens; it now sits on
  its own pill above them;
- in the captioned cut, the caption bar covered the Anthropic quote and its
  source line, and the headline after it. Captions now sit at the bottom
  edge, and the tag moves to the top-right. Rechecked with captions at
  0:45, 0:50, 0:56 (the longest cue, 76 characters), 1:38 and 2:13.

New logo (15 Dec 2026): the reveal, end card and thumbnail use the new
logo, and every product screen was captured again so its sidebar shows it
too. Outside the sidebar, seven of the eight screens used match the previous
captures pixel for pixel; on the customers screen the month-end forecasts
differ by a few cents. Checked on frames from the rendered MP4s at 0:45,
1:03, 1:10, 1:56, 2:31 and 2:57.

## Content checks against the brief

| Requirement                                                                        | Result                                                                    |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 3:00, 1920×1080, 30 fps, H.264/AAC MP4                                             | Met (ffprobe above)                                                       |
| Business value before technology                                                   | Scenes 1–3 are the agency's problem in money; the product appears at 0:55 |
| Authentic product screens for at least half of the solution                        | About 56 s of 103 s (scenes 5–8), from the real app on synthetic data     |
| At most two external statistics, verified                                          | One, Anthropic's "about 4× more tokens", attributed with source and date  |
| Metric named correctly                                                             | "Revenue minus AI API cost", "before salaries or support"; never "profit" |
| Billed isn't collected                                                             | Stated on screen in scene 7                                               |
| No model routing, no reversed charges, no savings claims, no testimonials or logos | None in the video (see claims-and-sources.md)                             |
| Captions                                                                           | Burned-in version plus .srt and .vtt                                      |
| End card visible at least 4 s                                                      | 5.5 s                                                                     |
| Loudness −14 to −16 LUFS                                                           | −14.96 LUFS                                                               |
| Narration                                                                          | **Not met**: no voice available here (see Audio)                          |

## Rendering

Rendered locally with Remotion 4.0.548 at Idle priority: one worker each.
