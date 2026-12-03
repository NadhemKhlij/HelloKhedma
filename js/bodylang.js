// Body language of the mock interview (#/mock, js/mock.js), measured on the device. MediaPipe Face Landmarker
// (Apache-2.0, served by this site from js/vendor/mediapipe/, scripts/copy-mediapipe.mjs, about 19 MB the first time,
// then the browser's cache) reads the camera picture a few times a second while the learner answers. No picture is
// kept or sent: only counts stay, with the interview in this browser.
// - loadFaceModel() -> Promise<boolean> (false when the browser cannot run it; the interview goes on without it)
// - watchFace(video, active) -> { stop() -> totals }: samples every SAMPLE_MS while active() is true.
//   totals: { frames, face, eye, smile, centered, move, moveFrames }: frames sampled, frames with a face, looking at
//   the camera, smiling, face centred and well sized; move = sum of head movement (share of face width per second).
// - addTotals(a, b), bodyChecks(totals) -> [{ id: face | eye | smile | steady | framing, level: ok | warn, value }]
//   (null when fewer than MIN_FRAMES were sampled); bodyLine(totals): one line of English for the AI report.
// Looking at the camera = head turned less than ~20° (nose against the face's sides), not tilted far up or down
// against the learner's own usual position, and eyes not looking away (blendshapes eyeLook*). Smiling = the mouth
// smile blendshapes above SMILE. These are rough measures from one camera: the report says so.
const BASE = new URL("./vendor/mediapipe/", import.meta.url);
const SAMPLE_MS = 250, MIN_FRAMES = 12, SMILE = 0.45, LOOK = 0.55, YAW = 0.12, PITCH = 0.12;
let landmarker = null, loading = null;
// MediaPipe's engine writes its own info lines to console.error / console.warn ("INFO: Created TensorFlow Lite XNNPACK
// delegate for CPU.", log lines such as "W1203 16:00:08 gl_context.cc…"): they are not errors, so they are dropped
// (from the first load on); everything else still reaches the console.
const MP_INFO = /^(INFO: |[IWE]\d{4} \d\d:\d\d:\d\d)/;
function quietMediaPipe() {
  for (const k of ["error", "warn", "info", "log"]) {
    const fn = console[k];
    if (fn.hkQuiet) continue;
    const wrapped = function (...a) { if (typeof a[0] === "string" && MP_INFO.test(a[0])) return; return fn.apply(this, a); };
    wrapped.hkQuiet = true;
    console[k] = wrapped;
  }
}

export function loadFaceModel() {
  if (loading) return loading;
  loading = (async () => {
    quietMediaPipe();
    const { FaceLandmarker, FilesetResolver } = await import(new URL("vision_bundle.mjs", BASE).href);
    const files = await FilesetResolver.forVisionTasks(new URL("wasm", BASE).href.replace(/\/$/, ""));
    const options = (delegate) => ({ baseOptions: { modelAssetPath: new URL("face_landmarker.task", BASE).href, delegate },
      runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true });
    try { landmarker = await FaceLandmarker.createFromOptions(files, options("GPU")); }
    catch { landmarker = await FaceLandmarker.createFromOptions(files, options("CPU")); }
    return true;
  })().catch((err) => { console.warn("face model:", err?.message || err); loading = null; return false; });
  return loading;
}

const empty = () => ({ frames: 0, face: 0, eye: 0, smile: 0, centered: 0, move: 0, moveFrames: 0 });
export const addTotals = (a, b) => Object.fromEntries(Object.keys(empty()).map((k) => [k, (a?.[k] || 0) + (b?.[k] || 0)]));

export function watchFace(video, active = () => true) {
  const totals = empty();
  const pitches = []; // the learner's usual head position (median), so a camera above or below the screen is not "looking away"
  let last = null, stopped = false;
  const timer = setInterval(() => {
    if (stopped || !landmarker || !active() || video.readyState < 2 || !video.videoWidth) return;
    let res;
    try { res = landmarker.detectForVideo(video, performance.now()); } catch { return; }
    totals.frames++;
    const lm = res?.faceLandmarks?.[0];
    if (!lm) { last = null; return; }
    totals.face++;
    const left = lm[234], right = lm[454], nose = lm[1], chin = lm[152], eyeL = lm[33], eyeR = lm[263];
    const width = Math.abs(right.x - left.x) || 1e-3;
    const yaw = (nose.x - (left.x + right.x) / 2) / width;
    const eyesY = (eyeL.y + eyeR.y) / 2;
    const pitch = (nose.y - eyesY) / Math.max(1e-3, chin.y - eyesY);
    pitches.push(pitch);
    if (pitches.length > 200) pitches.shift();
    const usual = [...pitches].sort((a, b) => a - b)[Math.floor(pitches.length / 2)];
    const shapes = Object.fromEntries((res.faceBlendshapes?.[0]?.categories || []).map((c) => [c.categoryName, c.score]));
    const look = Math.max(0, ...["eyeLookOutLeft", "eyeLookOutRight", "eyeLookInLeft", "eyeLookInRight", "eyeLookUpLeft",
      "eyeLookUpRight", "eyeLookDownLeft", "eyeLookDownRight"].map((k) => shapes[k] || 0));
    if (Math.abs(yaw) < YAW && Math.abs(pitch - usual) < PITCH && look < LOOK) totals.eye++;
    if (((shapes.mouthSmileLeft || 0) + (shapes.mouthSmileRight || 0)) / 2 > SMILE) totals.smile++;
    const cx = (left.x + right.x) / 2, cy = (lm[10].y + chin.y) / 2;
    if (cx > 0.25 && cx < 0.75 && cy > 0.2 && cy < 0.7 && width > 0.15 && width < 0.65) totals.centered++;
    const now = performance.now();
    if (last) {
      const dt = (now - last.t) / 1000;
      if (dt > 0 && dt < 1) { totals.move += Math.hypot(nose.x - last.x, nose.y - last.y) / width / dt; totals.moveFrames++; }
    }
    last = { x: nose.x, y: nose.y, t: now };
  }, SAMPLE_MS);
  return { stop() { stopped = true; clearInterval(timer); return { ...totals }; } };
}

const share = (n, of) => (of ? Math.round((n / of) * 100) : 0);
export function bodyChecks(x) {
  if (!x || x.frames < MIN_FRAMES) return null;
  const face = share(x.face, x.frames);
  const checks = [{ id: "face", level: face >= 80 ? "ok" : "warn", value: face }];
  if (x.face >= MIN_FRAMES) {
    const eye = share(x.eye, x.face), smile = share(x.smile, x.face), centered = share(x.centered, x.face);
    const move = x.moveFrames ? x.move / x.moveFrames : 0;
    checks.push({ id: "eye", level: eye >= 60 ? "ok" : "warn", value: eye },
      { id: "smile", level: smile >= 5 ? "ok" : "warn", value: smile },
      { id: "steady", level: move <= 0.6 ? "ok" : "warn", value: Math.round(move * 100) / 100 },
      { id: "framing", level: centered >= 70 ? "ok" : "warn", value: centered });
  }
  return checks;
}
export function bodyLine(x) {
  const c = bodyChecks(x);
  if (!c) return "";
  const v = Object.fromEntries(c.map((k) => [k.id, k.value]));
  return [`Camera (measured on the device, rough): face visible ${v.face}% of the answering time`,
    v.eye != null ? `, looking at the camera ${v.eye}%, smiling ${v.smile}%, face centred ${v.framing}%, head movement ${v.steady <= 0.6 ? "calm" : "frequent"}` : "", "."].join("");
}
