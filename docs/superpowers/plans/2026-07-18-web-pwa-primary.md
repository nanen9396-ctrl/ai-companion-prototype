# Web PWA Primary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the current React Web app the primary product and turn it into an installable, update-safe mobile PWA without changing existing chat, activation, memory, reminder, or shared-life behavior.

**Architecture:** Keep the Vite React frontend and all existing Vercel/Supabase APIs. Add only a standards-based Web App Manifest, a small production-only Service Worker registration module, and a personal-center installation entry. API requests remain network-only; document navigation is network-first so a Vercel deployment is visible immediately.

**Tech Stack:** React 19, Vite 6, native Web App Manifest, native Service Worker API, Node test runner.

## Global Constraints

- The React Web app in `src/` is the primary deliverable.
- The native Mini Program remains archived reference work and receives no new product changes.
- No new runtime dependency.
- Existing user data, activation, chat and API behavior must remain unchanged.

---

### Task 1: PWA contract

**Files:**
- Create: `tests/pwa.test.mjs`
- Create: `public/manifest.webmanifest`
- Create: `public/sw.js`
- Create: `src/pwa.js`
- Modify: `index.html`
- Modify: `src/main.jsx`

- [ ] Write and run a failing test for manifest metadata, production registration, network-first navigation and API cache exclusion.
- [ ] Add the minimal manifest, registration module and Service Worker implementation.
- [ ] Run `node --test tests/pwa.test.mjs` and confirm it passes.

### Task 2: Mobile installation entry

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/styles.css`
- Test: `tests/pwa.test.mjs`

- [ ] Add a failing source-level test for an accessible personal-center install command.
- [ ] Add the install button and iOS fallback help using the existing personal-center patterns.
- [ ] Run the focused test and existing UI tests.

### Task 3: Primary-product documentation and verification

**Files:**
- Modify: `AGENTS.md`
- Modify: `README.md`
- Modify: `package.json`

- [ ] Declare Web/PWA as the primary product and document Vercel continuous deployment.
- [ ] Add the PWA test to the existing backend regression command.
- [ ] Run the complete test command and production build.
- [ ] Verify home, personal center, manifest and Service Worker on a mobile browser viewport.

