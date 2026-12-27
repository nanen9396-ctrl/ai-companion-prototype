# Living House Daylight And Open Play Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add system-time day/night rooms, freer cooking and non-prescriptive life interactions, a theory-based harmony game, a persistent shared flower, and room-specific grounded character poses.

**Architecture:** Keep the existing React/localStorage prototype and add pure domain helpers to `livingGame.js` so all rules are testable without a browser. `LivingMiniGame.jsx` owns cooking and harmony interaction; `LivingGamePanel.jsx` owns time-aware scenery, pose selection, and the balcony plant panel. No new dependency is required.

**Tech Stack:** React 19, Vite, Lucide, native Web Audio, localStorage, CSS animations.

## Global Constraints

- Preserve every existing chat, shop, wardrobe, notification, and activation behavior.
- Do not add a package dependency.
- Use system local time: day is 06:00 through 17:59; all other hours use the night scene.
- Cooking and ordinary life events have no single correct answer.
- Music requires functional-harmony knowledge but accepts multiple valid progressions.
- The shared flower persists inside `ai-companion.livingGame`.
- Remove the visible room refresh command.

---

### Task 1: Domain rules

**Files:**
- Modify: `src/livingGame.js`
- Test: `qa/living-game-test.mjs`

**Interfaces:**
- Produces: `getHouseTimePhase(date)`, `createDishResult(config, ingredientIds, techniqueId)`, `evaluateHarmonyProgression(config, chordIds)`, `applyPlantCare(plant, action, now)`, and open-ended `applyMissionMove`.

- [ ] Write assertions for day/night boundaries, arbitrary pair/sequence completion, multiple valid harmonies, invalid unresolved harmony, ingredient combinations, plant growth, and balcony event capacity.
- [ ] Run `node qa/living-game-test.mjs` and confirm missing exports/old fixed-answer behavior fails.
- [ ] Implement the smallest pure helpers and config data.
- [ ] Re-run the content test to green.

### Task 2: Day scene and room poses

**Files:**
- Create: `public/assets/living-house-day.png`
- Create: `public/assets/living-pose-kitchen.png`
- Create: `public/assets/living-pose-balcony.png`
- Create: `public/assets/living-pose-living.png`
- Create: `public/assets/living-pose-wardrobe.png`
- Modify: `src/living-house.css`

**Interfaces:**
- Consumes: existing `living-house-v2.png` and `living-outfit-home.png` as visual references.
- Produces: exact-layout daylight background and transparent home-outfit pose assets.

- [ ] Generate one geometry-preserving daylight edit of the six-cell house map.
- [ ] Generate four identity-preserving pose assets on chroma key and remove the key to alpha.
- [ ] Verify transparent corners, sensible subject coverage, and room grounding.

### Task 3: Open cooking and harmony UI

**Files:**
- Modify: `src/LivingMiniGame.jsx`
- Modify: `src/living-house.css`
- Test: `qa/living-ui-smoke.mjs`

**Interfaces:**
- Consumes: cooking/harmony configs and pure evaluators from Task 1.
- Produces: `onComplete({ memory, result })` payloads.

- [ ] Add failing browser assertions for cooking ingredient selection and harmony progression completion.
- [ ] Implement a 2-5 ingredient cooking bench with technique choice and generated dish result.
- [ ] Implement four-slot chord progression composition, native Web Audio audition, and theory feedback.
- [ ] Keep memory/timing games for non-cooking variety.

### Task 4: Plant, time, poses, and refresh removal

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/LivingGamePanel.jsx`
- Modify: `src/living-house.css`
- Test: `qa/living-ui-smoke.mjs`

**Interfaces:**
- Consumes: `livingGame.plant`, room pose map, and `getHouseTimePhase`.
- Produces: persisted care actions and time-aware scene source.

- [ ] Add a permanent balcony flower hotspot and plant care panel.
- [ ] Persist watering/fertilizing/pruning and record only growth-stage memories.
- [ ] Select room pose assets for the home outfit and retain purchased outfit rendering.
- [ ] Switch day/night assets on mount and once per minute.
- [ ] Remove the visible refresh button and backfill room events deterministically.

### Task 5: Verification and delivery

**Files:**
- Modify: `qa/capture-living-preview.mjs`
- Create: deployment ZIP beside the project directory.

- [ ] Run content and full browser tests.
- [ ] Capture day/night-capable room, cooking, harmony, balcony flower, and mobile screenshots.
- [ ] Inspect character grounding, text fit, hotspot count, and panel overlap.
- [ ] Run the production build.
- [ ] Package root deployment files while excluding 3D experiments, QA, output, caches, `dist`, and `node_modules`.
