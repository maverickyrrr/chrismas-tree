# Golden Noël · 金色圣诞夜

Interactive Christmas tree based on [moleculemmeng020425/christmas-tree](https://github.com/moleculemmeng020425/christmas-tree) (upstream README declares MIT). Each visitor message becomes a landscape postcard. Photo credits are in THIRD_PARTY_NOTICES.md.

Use Node.js 22.13 or newer. Install with `npm ci --legacy-peer-deps`, then run `npm run dev`. Development and `npm run preview` share a persistent SQLite file in `.noel-data/`. Set `NOEL_DATA_DIR` to choose a different local data directory.

`npm run build` emits the frontend in `dist/client` and the Sites Worker in `dist/server`. The published wall stores messages in D1 (`DB`) and uploaded photos in R2 (`BUCKET`), independent of preview data. The local preview stores photos under `.noel-data/photos/`. Migrations are in `drizzle/`. Serve localhost or HTTPS for the optional camera and sharing APIs.

MediaPipe's Google Gesture Recognizer (float16 v1) and the matching WASM runtime are hosted under public/vision. Camera processing runs locally. Model source: https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task
Glow lights adapt the [Three.js r169 custom particle example](https://github.com/mrdoob/three.js/blob/r169/examples/webgl_buffergeometry_custom_attributes_particles.html) and its spark1.png sprite. The bundled MIT notice is in public/particles/LICENSE-three.txt.
