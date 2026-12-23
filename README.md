# Vue 3 + Vite

This template should help get you started developing with Vue 3 in Vite. The template uses Vue 3 `<script setup>` SFCs, check out the [script setup docs](https://v3.vuejs.org/api/sfc-script-setup.html#sfc-script-setup) to learn more.

Learn more about IDE Support for Vue in the [Vue Docs Scaling up Guide](https://vuejs.org/guide/scaling-up/tooling.html#ide-support).

## Functional specification

The [Capability Studio workspace](.capability-studio/workspace.json) describes the existing lyrics and vocabulary training capabilities and proposed development directions. Observed definitions are based on source inspection, not runtime verification. The shared work board is maintained separately in Capability Studio.

## Focused browser check

Run `npm ci`, then `npx playwright install chromium` once and `npm run test:editor` on demand. This uses a fresh browser profile with a synthetic song to check that Cancel and Close do not persist vocabulary edits (including export and reload), and that explicit Save does. A locally installed Chromium can be supplied through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. It does not use or modify a real song library.
