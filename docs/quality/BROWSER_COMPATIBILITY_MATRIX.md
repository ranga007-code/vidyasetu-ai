# VidyaSetu AI RC7 — Browser & Responsive Compatibility Matrix (`BROWSER_COMPATIBILITY_MATRIX.md`)

**Date:** 2026-12-29 · **Branch:** `feat/rc7-ui-ux-excellence` (tested locally at `http://localhost:8195`; live RC6 baseline `vidyasetu-ai-00016-fnv`)

## 1. Viewport Matrix (Chromium / Emulated)

| Width (px) | Route | Horizontal Overflow | Elements Checked | Status |
| :-: | :--- | :-: | :-: | :-: |
| **320×700** | `/` | `0` | 222 | **PASS** |
| **360×740** | `/` | `0` | 222 | **PASS** |
| **375×812** | `/` | `0` | 222 | **PASS** |
| **390×844** | `/`, `/live-demo`, `/learn` | `0` | 222 / 51 / 56 | **PASS** |
| **768×1024** | `/` | `0` | 222 | **PASS** |
| **1024×768** | `/` | `0` | 222 | **PASS** |
| **1280×720** | `/` | `0` | 222 | **PASS** |
| **1440×900** | `/`, `/demo`, `/live-demo` | `0` | 222+ | **PASS** |
| **1920×1080** | `/` | `0` | 222 | **PASS** |

## 2. Browser Engine & Physical Device Matrix

| Environment | Type | Status | Notes |
| :--- | :--- | :-: | :--- |
| **Chrome / Chromium (desktop)** | Emulated / automated | **PASS** | `0` console/CSP/network errors, `44–48px` targets, keyboard `tablist` |
| **Chrome / Chromium (mobile viewports)** | Emulated | **PASS** | `320–390px` `0px` overflow, Tamil & Hindi scripts crisp |
| **Physical Mic (Teacher Studio)** | Physical device (owner-confirmed RC3 `00008-xnc`) | **PASS** | AudioWorklet static same-origin asset verified end-to-end |
| **Firefox (desktop)** | Browser engine | **NOT RUN** | Engine unavailable in environment |
| **Safari / WebKit (macOS)** | Browser engine | **NOT RUN** | Engine unavailable in environment |
| **Microsoft Edge** | Browser engine | **NOT RUN** | Engine unavailable in environment |
| **iPhone Safari** | Physical device | **NOT RUN** | Requires physical iOS test |
| **Android Chrome** | Physical device | **NOT RUN** | Requires physical Android test |
