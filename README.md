# SMX Edit Viewer

Watch published StepManiaX edits in your browser, in time with the music. Paste
an edit code or link, browse recent edits, or open a random one.

It supports Single, Dual and Full charts. Team charts aren't supported.

## Player features

- Seek, change playback rate and scroll speed, and loop a section with
  optional lead-in and lead-out time
- Assist Tick, plus a sync offset for lining the chart up with the audio
- Expanded view that fills the browser window
- Links to a moment, such as `/edit/2P6-239?t=45` or `?t=1:30`
- Download the whole chart as an image
- Playtest mode: play along with mappable keys to check rhythm and sync. Its
  timing is approximate and isn't official SMX scoring.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play or pause |
| `←` / `→` | Seek 1 second (5 with `Shift`) |
| `↑` / `↓` | Change scroll speed |
| `Home` / `End` | Jump to the start or end |
| `A` / `B` / `C` | Set the loop start, set the loop end, clear the loop |
| `M` | Mute |
| `F` | Expand the player (`Esc` to leave) |

In playtest mode, lane keys take priority over these shortcuts.

## Development

```bash
npm install
npm run dev
```

Then open <http://localhost:3000>. No environment variables are needed.

| Command | What it does |
| --- | --- |
| `npm test` | Run the tests and watch for changes |
| `npx vitest run` | Run the tests once |
| `npm run lint` | Lint the code |
| `npm run build` | Build for production |

The app is built with Next.js and React, and draws charts on a canvas. The code
is organised as follows:

- `app/`: pages and the API route that loads an edit
- `components/viewer/`: the player
- `lib/smx/`: chart parsing, timing, drawing, looping and playtest judging
- `lib/smx573/`: edit details and the browse catalog
- `docs/`: notes on the APIs, the chart format and the project plan

Edit details come from the 573 API (`api.smx.573.no`), and charts and music come
from StepManiaX (`data.stepmaniax.com`).
