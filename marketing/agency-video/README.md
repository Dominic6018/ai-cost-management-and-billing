# MeterVanta agency product video

A three-minute product video (1920×1080, 30 fps) about one fictional agency,
its three customers, and the one that costs more than it pays. Built with
[Remotion](https://www.remotion.dev/) as code, so every frame is editable and
re-renderable. It is its own project: the app's build, lint and type check
don't include it.

- `storyboard.md`: the film scene by scene
- `voiceover-script.md`: the narration, ready to record (not yet recorded)
- `claims-and-sources.md`: every claim and what backs it
- `video-quality-assurance.md`: what was checked, and the results

## Make it

```sh
npm install
npm run captions          # cues → src/data/captions.json, .srt, .vtt
npm run audio             # the original score and effects → public/audio/score.wav
npm run render            # out/metervanta-agency-product-video.mp4
npm run render:captioned  # out/metervanta-agency-product-video-captioned.mp4
npm run thumbnail         # out/metervanta-thumbnail.png
npm run studio            # preview and edit in the browser
node scripts/stills.mjs 380 2300   # single frames into out/stills
```

Rendering is heavy; on a busy machine add `--concurrency=2`.

## Where things are

- `src/data/agency.ts`: the one dataset: customers, revenue, AI cost. The
  demo database the product screens were captured from was seeded from it.
- `src/data/script.json`: scenes, timings, headlines, narration and sound
  cues. Captions and audio are generated from it.
- `src/scenes/`: one file per scene; `src/fx/Atmosphere.tsx` is the budget
  field that runs under all of them; `src/ui/kit.tsx` the shared pieces.
- `public/screens/`: product screens, captured from MeterVanta running
  locally on synthetic data (`seed/capture.mjs`).
- `seed/`: the demo data (`agency.ts`), the API checks behind the
  animated claims (`verify-api.mjs`) and the screen capture (`capture.mjs`).
  They refuse any database that isn't on localhost.

## Refreshing the product screens

With a local Postgres, from the repository root:

```sh
DATABASE_URL=postgres://…@localhost/agency_video npm run db:migrate
DATABASE_URL=… npm run db:seed
DATABASE_URL=… npx tsx marketing/agency-video/seed/agency.ts
```

Run the app against that database, create a local admin
(`npm run user -- create …`) and run `seed/capture.mjs` with its password
file. Crop coordinates in the scenes assume 1440×900 captures at 2× scale.

Pages with a rolling 30-day window change from one day to the next, and the
scenes quote their figures. The current captures were taken on 15 Dec 2026
with the local app's clock held at 14 Dec 2026, 18:42 UTC, the time of the
first capture, so the figures match.

## Music and sound

All audio is synthesised by `scripts/audio.mjs`; there is no third-party
music or sample in the video. The score is an upbeat 120 bpm groove
(kick, clap, hats, bass, plucks and chord stabs, with the music ducked
under the kick): a minor build while the costs run away, a break and a
riser before the reveal, which lands as the drop into a bright major
groove under the solution. It is normalised to −15 LUFS.

## Look

A light palette (`src/theme.ts`): warm paper ground, near-black text, and
accents deepened for contrast on light. The product screens are the
app's dark-mode captures, so they read as windows on the page.
