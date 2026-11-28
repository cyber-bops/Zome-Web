// Copies MediaPipe's WebAssembly from node_modules into public/, so the
// selfie's face tracking is served by this app and no script or model comes
// from another site (see app/(app)/live-selfie.tsx). Runs before dev and build.
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const from = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const to = join(root, 'public', 'mediapipe', 'wasm')
mkdirSync(to, { recursive: true })
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) copyFileSync(join(from, f), join(to, f))
console.log('mediapipe: copied the face tracker into public/mediapipe/wasm')
