Third-party code served from this site (no CDN, so no visitor data goes to a third party):
- pdf-lib.esm.min.js: pdf-lib 1.17.1 (MIT, https://github.com/Hopding/pdf-lib, pdf-lib.LICENSE.md), the npm package's
  dist/pdf-lib.esm.min.js without its source map comment. Loaded on demand by js/cvpdf.js to build CV PDFs.
- supabase-js.esm.js: @supabase/supabase-js 2.45.4 (MIT, supabase-js.LICENSE), bundled into one ES module with
  `esbuild entry.mjs --bundle --format=esm --platform=browser --minify` where entry.mjs is
  `export { createClient } from "@supabase/supabase-js";`. Imported by js/supabase.js. To upgrade, rebuild it the same way.
- worker.sql-wasm.js + sql-wasm.wasm: sql.js 1.10.3 (MIT, sql.js.LICENSE), SQLite compiled to WebAssembly, copied as is
  from the npm package's dist/. js/sqlrun.js runs it as a Web Worker (a 5 s limit stops runaway queries).
  CI uses the same version from npm (devDependency sql.js) in scripts/check-content.mjs.
- js-yaml.esm.min.js: js-yaml 4.1.0 (MIT, https://github.com/nodeca/js-yaml, js-yaml.LICENSE), YAML 1.2 parser, bundled
  into one minified ES module with `esbuild entry.mjs --bundle --format=esm --platform=browser --minify
  --legal-comments=inline` where entry.mjs is `export { load, loadAll, YAMLException } from "js-yaml";` (package
  dist/js-yaml.mjs). Imported by js/filecheck.js ("fix this file" exercises), loaded on demand; CI imports the same file.
- pyodide/ (not in git): Pyodide 314.0.7 (MPL-2.0, https://pyodide.org, CPython 3.14 compiled to WebAssembly), copied
  from the npm devDependency by scripts/copy-pyodide.mjs at build time. js/pyworker.js loads it on demand for the
  runnable Python exercises; CI runs the same version in scripts/check-content.mjs. Standard library only.
- formula.esm.min.js: fast-formula-parser 1.0.19 (MIT, fast-formula-parser.LICENSE, with its MIT dependencies chevrotain,
  jstat, bessel, bahttext), bundled with `esbuild entry.mjs --bundle --format=esm --platform=browser --minify
  --legal-comments=inline` where entry.mjs is `export { default as FormulaParser, FormulaError } from "fast-formula-parser";`.
  Imported by js/excelcheck.js (Excel formula exercises), loaded on demand; CI imports the same file.
- whisper/ (not in git): the mock interview's speech-to-text, written by scripts/copy-whisper.mjs at build time (hash
  checks): transformers.js 4.3.2 (Apache-2.0) with ONNX Runtime Web (MIT) and Whisper base (Apache-2.0, ~100 MB).
  Loaded by js/speechworker.js only when someone answers by voice.
- mediapipe/ (not in git): the mock interview's body language, written by scripts/copy-mediapipe.mjs at build time (hash
  checks): MediaPipe Tasks Vision 1.2.3 (Apache-2.0: vision_bundle.mjs + wasm/) and the Face Landmarker model
  (Apache-2.0, ~3.8 MB). Loaded by js/bodylang.js only when the camera is on.
Fonts are in fonts/ (Inter and Source Serif 4 from @fontsource, SIL Open Font License).
