---
name: Reports module export build
description: pdfkit and exceljs must be added to the esbuild external list in build.mjs or the @swc/helpers CJS resolution breaks at runtime
---

**Rule:** When adding npm packages that use fontkit, @swc/helpers, or other complex CJS dependency chains, externalize them in `artifacts/api-server/build.mjs` rather than letting esbuild bundle them.

**Why:** The build.mjs esbuild config has `"@swc/*"` in its external list. pdfkit depends on fontkit which was compiled with @swc/helpers and tries to `require('@swc/helpers/cjs/_define_property.cjs')` at runtime. When esbuild externalizes @swc/* but bundles pdfkit, the require() polyfill cannot resolve the sub-dependency relative to fontkit's location, causing `MODULE_NOT_FOUND` at server startup.

**How to apply:** For any new npm package that has complex CJS/native sub-dependencies (pdfkit, exceljs, sharp-like), add it to the `external: [...]` array near the top of `artifacts/api-server/build.mjs`. Node will then load it directly from node_modules at runtime where all sub-deps are resolved correctly.
