# Video quality assurance

Checked on 15 Dec 2026. Results are as measured; nothing here is assumed.

## Files

| File                                                    | Result                                                                                                                       |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `out/metervanta-agency-product-video.mp4`               | 180.01 s, 1920×1080, 30 fps, H.264 + AAC, 70.8 MB (ffprobe)                                                                  |
| `out/metervanta-agency-product-video-captioned.mp4`     | 180.01 s, 1920×1080, 30 fps, H.264 + AAC, 71 MB (ffprobe); burned-in captions checked at 2:16                                |
| `out/metervanta-agency-product-video.srt` / `.vtt`      | 44 cues, longest 76 characters, same timing as the burned-in captions                                                        |
| `out/metervanta-thumbnail.png`                          | 1920×1080 PNG, 1.8 MB; "Your busiest customer could be your biggest loss." with Customer C −$350 (revenue minus AI API cost) |
| Landing page copy, `public/video/metervanta-agency.mp4` | Re-encoded CRF 31, faststart, 16.0 MB; frame at 1:16 checked: product screen text legible                                    |

## Audio

- Integrated loudness −15.07 LUFS (target −14 to −16), true peak −1.34
  dBTP, loudness range 5.9 LU. Measured with ffmpeg `loudnorm` analysis;
  Remotion's bundled ffmpeg has no `ebur128` filter.
- Every sound is synthesised by `scripts/audio.mjs`: no third-party music
  or samples, so no licence applies.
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
| Loudness −14 to −16 LUFS                                                           | −15.07 LUFS                                                               |
| Narration                                                                          | **Not met**: no voice available here (see Audio)                          |

## Rendering

Rendered locally with Remotion 4.0.548 at Idle priority: the main version
with two workers, the captioned version with one.
