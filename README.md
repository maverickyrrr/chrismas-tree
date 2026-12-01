# Golden Noël · 金色圣诞夜

Interactive Christmas tree based on [moleculemmeng020425/christmas-tree](https://github.com/moleculemmeng020425/christmas-tree) (upstream README declares MIT). Built with React 18, React Three Fiber, Three.js, and MediaPipe Tasks Vision. Six original illustrated winter landscapes are included in public/cards.

Install locked dependencies with npm ci --legacy-peer-deps, then use npm run dev or npm run build. The production site serves dist at the domain root. Serve localhost or HTTPS to enable the optional camera and sharing APIs.

MediaPipe's Google Gesture Recognizer (float16 v1) and the matching WASM runtime are hosted under public/vision. Camera processing runs locally. Model source: https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task
Glow lights adapt the [Three.js r169 custom particle example](https://github.com/mrdoob/three.js/blob/r169/examples/webgl_buffergeometry_custom_attributes_particles.html) and its spark1.png sprite. The bundled MIT notice is in public/particles/LICENSE-three.txt.
