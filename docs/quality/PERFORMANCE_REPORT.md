# VidyaSetu AI RC7 — Performance Report (`PERFORMANCE_REPORT.md`)

**Date:** 2026-12-29 · **Note:** Single-run lab/staging measurements — **not** real-world Core Web Vitals percentiles (`p95`/`p99`).

| Metric | Measured Value | Source / Context |
| :--- | :-: | :--- |
| Client JS bundle (RC7) | `692.02 KB` (`185.16 KB` gzip) | `vite build` (`dist/client/assets/index-BeeA6j6K.js`) |
| Client CSS bundle (RC7) | `37.49 KB` (`7.43 KB` gzip) | `vite build` (`dist/client/assets/index-DJrimbRO.css`) |
| Build time | `960 ms` | Local `vite build` |
| Homepage audio loading | Lazy (`preload="none"`) | Zero audio bytes fetched until Play clicked |
| Live Translate WS setup | `483–540 ms` | Prior Cloud Run staging runs (`00004-zrz` / `00007-kpx`) |
| First translated audio / caption | `1,403–1,844 ms` | Live Cloud Run WSS (`00012-p6f` / `00016-fnv`) |
| Multimodal PDF analysis | `6,065 ms` | Recorded Gemini 4 Hydrogen (`ohms-law.pdf`) |
| Multimodal handwriting analysis | `9,330–10,776 ms` | Live Chrome (`00014-7cm`) & recorded fixture |
| Multimodal whiteboard analysis | `8,853–10,736 ms` | Recorded & live Cloud Run (`00014-7cm`) |
| Grounded quiz generation | `7,596–8,150 ms` | Live API & Chrome E2E (`00016-fnv`) |
| Local Socket.IO event fan-out (`25` learners) | `42 ms` join, `40.8 MB` RSS | Controlled local test (NOT sustained 25-user live audio) |
| **Lighthouse CLI (Perf / A11y / BP)** | **`NOT RUN`** | `lighthouse` binary not installed in environment |
