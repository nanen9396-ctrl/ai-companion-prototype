# Launch Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add authenticated sessions, durable user-state synchronization, privacy controls and AI-companion safety gates without changing existing companion and living-game behavior.

**Architecture:** Exchange activation codes for signed HMAC sessions and authenticate every protected server route from the token. Add a small storage adapter that uses Supabase REST when configured and the existing JSON store locally, then synchronize a strict user-state payload from the React client. Keep compliance UI inside the existing personal center and modal patterns.

**Tech Stack:** React 19, Vite, Vercel Functions, Node.js standard library, Supabase REST API, existing CSS and QA scripts.

## Global Constraints

- Preserve all existing chat, schedule, living-game, shop, weather and device behavior.
- Add no frontend or backend runtime dependency.
- Keep current test character and assets configurable; do not silently replace them.
- Never expose `SESSION_SECRET` or `SUPABASE_SERVICE_ROLE_KEY` to the browser.
- JSON storage is local-development fallback only.

---

### Task 1: Session and safety primitives

**Files:**
- Create: `api/auth.js`
- Create: `api/safety.js`
- Test: `qa/launch-foundation-test.mjs`

**Interfaces:**
- Produces: `createSessionToken(user)`, `verifySessionToken(token)`, `requireUser(req)`, `safetyReplyFor(text)`.

- [ ] Write assertions for valid, tampered and expired tokens plus high-risk and normal text.
- [ ] Run the test and verify missing modules fail.
- [ ] Implement HMAC sessions and the minimum high-risk response classifier.
- [ ] Re-run the test and verify all assertions pass.

### Task 2: Persistent account state

**Files:**
- Create: `api/models/supabase.js`
- Create: `api/models/userState.js`
- Create: `api/state.js`
- Create: `api/account.js`
- Create: `api/report.js`
- Modify: `api/models/user.js`
- Modify: `api/models/device.js`
- Modify: `api/models/jsonStore.js`
- Create: `migrations/003_create_user_states_and_reports.sql`
- Test: `qa/launch-foundation-test.mjs`

**Interfaces:**
- Produces: authenticated GET/PUT/DELETE `/api/state`, DELETE `/api/account`, POST `/api/report`, and optional Supabase-backed model persistence.

- [ ] Add failing assertions for state sanitization, size rejection and user-scoped deletion.
- [ ] Implement the Supabase REST helper and local fallback.
- [ ] Implement user state, account deletion and report models/routes.
- [ ] Re-run model assertions.

### Task 3: Protect existing APIs

**Files:**
- Modify: `api/activate.js`
- Modify: `api/chat.js`
- Modify: `api/devices.js`
- Test: `qa/launch-foundation-test.mjs`

**Interfaces:**
- Consumes: `createSessionToken`, `requireUser`.
- Produces: activation response containing `sessionToken`, authenticated chat and device routes.

- [ ] Add handler assertions proving a forged `x-user-id` is ignored.
- [ ] Return a signed session during activation.
- [ ] Replace raw `userId` trust in chat and devices with verified session identity.
- [ ] Re-run route assertions.

### Task 4: Client sync and data controls

**Files:**
- Create: `src/productConfig.js`
- Create: `src/launchFoundation.js`
- Modify: `src/App.jsx`
- Modify: `src/styles.css`
- Test: `qa/launch-foundation-test.mjs`
- Test: `qa/launch-ui-smoke.mjs`

**Interfaces:**
- Produces: AI/privacy consent, two-hour use reminder, cloud state synchronization, data export/clear/delete/report controls and configurable product naming.

- [ ] Add failing pure-helper assertions for state serialization and use reminders.
- [ ] Add client auth headers and cloud state pull/push.
- [ ] Add the first-run consent and personal-center data panel using existing modal styles.
- [ ] Add a browser smoke flow for consent and data controls.
- [ ] Re-run pure and browser tests.

### Task 5: Documentation, build and deployment package

**Files:**
- Modify: `.env.example`
- Modify: `README.md`
- Modify: `vercel.json` only if route configuration requires it.
- Create: latest root deployment ZIP in `outputs/`.

**Interfaces:**
- Documents: `SESSION_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `COMPANION_NAME`, `VITE_COMPANION_NAME`, and migration order.

- [ ] Run all content and API assertions.
- [ ] Run the browser smoke tests at mobile width.
- [ ] Run the production build and inspect output for errors.
- [ ] Build a root-ready deployment ZIP excluding caches, screenshots, experiments and secrets.
- [ ] Verify archive entries and remove only older root deployment ZIPs after the new archive passes verification.
