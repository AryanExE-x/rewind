# Rewind

Every codebase has a story.

This is the browser-only dashboard prototype. The files inside `dist` are the complete private preview, including the local fonts, profile images and all interaction code. No API keys, build step, database or account are needed.

## Run it

Extract the ZIP first. Open `dist/index.html` in a modern browser. For the most reliable clipboard and canvas exports, serve the folder over localhost. From the extracted project directory, use either command if you have the corresponding runtime installed.

- Node.js — `npx serve dist`
- Python on Windows — `py -m http.server 8000 --directory dist`

Open the localhost address printed by the server. For Vercel, the website is a static project. Use the Other framework preset, leave the build command empty and set the output directory to `dist`.

## Explore the demo

- Press Space to start or pause. Use the left and right arrow keys to step one commit at a time.
- Drag the timeline back to January, select a higher speed and watch the repository grow. The diamonds are milestones.
- Select a folder to isolate it or browse the file list. Select a dot to inspect its history. Use the mouse wheel to zoom, drag to pan and press 0 to recenter.
- Search with Ctrl K or Command K. Press F to hide the header and sidebar. Escape closes the active panel.
- Use the Export menu for a PNG, a commit CSV or a 15-second WebM story. WebM requires a compatible browser. Keep the tab visible while recording.
- The Share command copies a direct link to the chosen repository, branch and commit. A private deployment still requires access.

## Files

| File | Purpose |
| --- | --- |
| dist/index.html | App shell, navigation and controls |
| dist/style.css | Responsive layout, styles and local fonts |
| dist/app.js | Timeline, playback, panels, search, comparison and exports |
| dist/history.js | Sample histories, file creation and contributor records |
| dist/graph.js | Canvas layout, animation, hit testing and zoom |
| dist/icons.js | Embedded SVG icons |
| dist/assets | Logo, fictional portraits, fonts and font licenses |

## Demo boundaries

All three repositories use generated histories. Names, commits, line counts, contributors, folder connections and milestones are illustrative. The explanations are prewritten examples. No live GitHub data, authentication, AI service or Supabase project is connected. The graph uses the browser's Canvas 2D API.

For a production version, replace the sample history generator with a data adapter. Keep the existing commit and file identifiers consistent across the timeline, file tree and map. Fetch secrets and generate explanations on a server.
