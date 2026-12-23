---
title: "WCR Pull-End One-Cue Card - Plan"
date: 2026-12-22
type: feat
topic: pull-end-one-cue-card
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# WCR Pull-End One-Cue Card - Plan

## Goal Capsule
- **Objective:** Every own death in a WCR raid pull produces one trustworthy next-pull cue before the next pull, without scrubbing logs or VOD.
- **Means:** Extend the local WCR fork with a dedicated Latest pull entry, one shared full-pull log timeline, and optional per-encounter plan inputs.
- **Product authority:** The single local player, on their own WCR raid pulls and characters.
- **Execution profile:** One pull request on `feat/pull-end-one-cue-card`, shipped by `ce-work` through the current pipeline. The change is implementable from this plan without a product decision.
- **Stop conditions:** Stop if implementation contradicts a session-settled decision, if a required verification command cannot run because the toolchain is missing, or if a test proves the model cannot be implemented without inventing product behavior.
- **Open blockers:** None.

---

## Product Contract

### Summary
Give every own death in a WCR raid pull one deterministic cue card on a dedicated Latest pull entry. The card uses the pull's combat log and an optional per-encounter plan baseline to name one confidence-gated next-pull action, with repeat timing or a watch-for fallback when a diagnosis cannot be made.

### Problem Frame
After a world-first progression pull ends, the lesson is buried in logs and video. Reviewing takes time you do not have before the next pull, and missed defensive decisions are only clear after the fact.

The existing WCR deaths panel works only after a video is opened and shows facts without the next-pull call. What the log shows and what you do differently on the next pull stay disconnected.

### Key Decisions
- **Dedicated log-first entry, separate from the video list.** `Governs R2, R3, R4, R5.` (session-settled: user-approved — chosen over waiting for video processing or injecting a synthetic video row: gives the cue earlier without duplicating video-list state.)
- **Optional plan baseline from two separate inputs: NSRT reminders and a priority list.** `Governs R7, R8, R9, R10, R11.` (session-settled: user-directed — chosen over log-only inference or a single combined plan input: per-boss reminders and must-cover abilities can shape the baseline independently.)
- **Evidence-gated diagnosis with a conservative fallback.** `Governs R14, R20, R29.` (session-settled: user-approved — chosen over always producing a best guess: a missing call is safer than a confident wrong one.)
- **Plan gap is always a secondary line.** `Governs R22, R23.` (session-settled: user-directed — chosen over making plan gap the primary finding or a precedence step: the primary finding must stay visible when the plan also failed.)
- **Presses judged by threat neutralized, not post-mitigation damage.** `Governs R15, R16.` (session-settled: user-approved — chosen over calling any low-damage press wasted: a defensive that turns a lethal hit survivable did its job.)
- **Burst-level must-cover coverage, own damage only.** `Governs R17, R18, R19.` (session-settled: user-directed — chosen over ticking each damage event separately: every tick of one lethal burst needs cover and unrelated raid damage stays out.)
- **Tunable finding precedence.** `Governs R20, R28.` (session-settled: user-directed — chosen over fixing the precedence in code: the order and fallback defaults still need refinement.)
- **Single local player, own pulls only.** `Governs R1, R13.` (session-settled: user-directed — chosen over raid-team features: only the local player's own deaths and personal survival buttons matter.)

### Requirements

**Cue Surface and Pull Lifecycle**
- R1. The cue is built for one local player's own WCR raid encounters; non-raid recordings, other players' deaths, and raid-team features are out of scope.
- R2. The card appears on a dedicated Latest pull entry in WCR, separate from the video list, as soon as the pull's combat-log window is complete after encounter end and before video processing finishes.
- R3. The Latest pull entry shows only the newest raid pull and is replaced when the next raid pull's log completes; older cues remain on that pull's video and deaths panel.
- R4. When the pull's video becomes available it attaches to the same pull, and the existing click-to-jump-to-my-death control works from each cue card.
- R5. Every own death in the pull gets its own cue card in death-time order; a pull with no own death shows a quiet "No own death" state in the Latest pull entry.
- R6. Each card presents one own death as a short next-pull if-then action with the finding it rests on and any secondary notes, not a long report or list of every possible fix.

**Plan Inputs and Baseline**
- R7. For each encounter, difficulty, and character, WCR stores two independent optional inputs: an NSRT reminder plan and a priority ability list; with neither filled, the card still runs from log evidence alone.
- R8. The NSRT input accepts raw reminder lines, uses only lines for the current character's tag, and ignores the phase field; no sync with NSRT or another site is required.
- R9. The priority input accepts one or two entries, one per line, each an exact log ability name (matched case-insensitively) or a numeric spell ID, with top-to-bottom order as priority.
- R10. Every listed priority ability is mandatory on every occurrence; when two abilities are listed both are mandatory, order only resolves a contested cooldown, and a conflict inside the plan is a plan gap.
- R11. The plan is only a baseline: the combat log wins when they disagree, NSRT reminder times are not strict deadlines, and a reminder matters only when it bears on the death.

**Shared Timeline, Evidence, and Coverage**
- R12. The cue and the existing deaths panel use one shared timeline built from the whole pull log, including incoming hits, absorbs, immunities, misses, HP, heals, casts/channels, cooldown states, and deaths.
- R13. The personal budget includes every personal survival button visible in the log (spec defensives, self-heals, racials, survival trinkets, healthstone, healing potion) and excludes other players' cooldowns; other players' heals only set HP context and are never graded.
- R14. The card emits no diagnosis or plan-gap finding without explicit log evidence for the deciding fact and a complete, validated spec kit; when either is incomplete it emits a conservative repeat or watch-for cue instead.
- R15. A defensive press did its job when it absorbed, immunized, or otherwise stopped a hit, or turned a lethal hit into one the player survived; low logged damage after mitigation alone does not make it wasted.
- R16. When the log cannot reconstruct what a press stopped, the legacy test (no single hit of at least 15% max HP and HP above 70% during the press window) may be used only as an internal fallback, never shown as a verdict.
- R17. One enemy cast or application is one occurrence; the ability's own ticks within a 5-second window form one burst, unrelated raid damage is excluded from that burst, and longer periodic damage stays background.
- R18. If a burst would be lethal, every damaging tick in it must be covered; one or more personal survival buttons may share the job, and partial coverage is not enough.
- R19. A hit is covered only when a personal survival effect is active at the hit or an instant heal was cast before it with its HP still present; an expired cast does not count, a partial press is insufficient cover, and a required cover with no press while a suitable button was ready is a missed cover.

**Diagnosis and Cue Output**
- R20. The default finding precedence is missed cover → cooldown spent too early → insufficient cover → repeat timing → damage-sequence fallback; this order is an editable local setting, starting with these defaults.
- R21. A "cooldown spent too early" diagnosis applies only to an off-plan press that bought no survival and left the cooldown unavailable for a later lethal event; a plan-assigned press that leaves a later hit uncovered is a plan gap, not a personal early spend.
- R22. A plan gap is always an extra line beside the primary finding, never the primary or only finding; when the plan is the only fault the primary line is "No cover for [event]" with the plan-gap line explaining why.
- R23. A plan gap is recorded when the plan assigns an earlier spend that leaves a later hit uncovered, when two must-cover abilities collide or an NSRT reminder and a must-cover ability need the same cooldown before it returns, or when one button cannot cover every tick of a lethal burst.
- R24. When a diagnosis supports a button choice, it names one default and at most one backup, never every ready defensive; it prefers the tool reserved or named by the plan for that event, otherwise the cheapest sufficient ready personal button.
- R25. The in-pull sequence this cue reinforces is Recognize → check reserve → spend or hold → re-book; delivery remains between pulls, not a live overlay.

**Repeat and Damage-Sequence Fallback**
- R26. A repeat is the same killing blow on the immediately previous WCR pull for the same character, boss, and difficulty; wipe and kill pulls both count.
- R27. A repeat always turns the card red; when another finding wins it remains only the red repeat callout, and when no confident diagnosis exists repeat timing comes before the damage-sequence fallback.
- R28. The default damage-sequence fallback tries, in order: a prior boss hit within 8 seconds that took at least 25% max HP or left the player under 40% before recovery, naming both hits and the gap; HP under 35% entering the killing blow; a boss debuff present at the hit; then an unfinished cast or channel at the hit. This sub-order uses the same tunable defaults as the finding precedence.
- R29. If none of the confident findings or damage-sequence links applies, the card states the observed fact and what to watch for and does not invent a cause or fix.

### Key Flows

- F1. Log-first cue and video attach
  - **Trigger:** WCR finishes a raid encounter and the pull's combat-log window is complete.
  - **Steps:** Build the shared timeline and pull record; evaluate each own death; write the cue cards; show the dedicated Latest pull entry; attach the video to the same pull when processing saves it and enable each existing jump-to-my-death.
  - **Outcome:** Cards are visible before any video is opened and remain with the video and deaths panel afterward.
  - **Covers:** R2, R3, R4, R5, R12.

```mermaid
flowchart TB
  A[Encounter ends; log window complete] --> B[Build shared timeline and pull record]
  B --> C[Evaluate every own death]
  C --> D[Latest pull entry shows cue cards]
  E[Video processing finishes] --> F[Attach video to same pull]
  D -. newest until next raid pull .-> F
  F --> G[Each card can jump to its death]
```

- F2. Plan-guided death evaluation
  - **Trigger:** An own death is evaluated after the pull's log is complete.
  - **Steps:** Load the optional encounter plan inputs; check the evidence gate. When the gate passes, build all present findings and choose the first key in the editable five-key precedence (including repeat timing and damage-sequence fallback), attach any plan-gap line beside it, and use a plain watch-for cue when no key applies. When the gate fails, emit only repeat timing or plain watch-for. Apply the red repeat callout whenever repeat timing is present.
  - **Outcome:** One primary line for that death, with an optional plan-gap note and at most one default plus one backup button. Under the gate-failed path, at most the conservative repeat-timing or watch-for cue with no diagnosis or button.
  - **Covers:** R6, R7, R10, R14, R20, R22, R24, R25, R26, R27, R28, R29.

### Acceptance Examples

- AE1. **Cards before the video, then the same cards with the video**
  - **Covers:** R2, R3, R4, R5.
  - **Given:** A raid pull has ended, its combat-log window is complete, video processing is still running, and the player died twice.
  - **When:** The log window completes.
  - **Then:** The Latest pull entry appears with two cards in death order, without opening a video. When the video is saved it attaches to the same pull and each card's existing jump opens that death. When the next raid pull's log completes, the Latest entry replaces this one while the older cards stay with the older pull's video and deaths panel.
- AE2. **No own death**
  - **Covers:** R5.
  - **Given:** A completed raid pull in which the player did not die.
  - **When:** The Latest pull entry is shown.
  - **Then:** It shows the quiet "No own death" state and creates no cue card.
- AE3. **No plan is still usable**
  - **Covers:** R7, R14, R29.
  - **Given:** No NSRT plan and no priority list exist for the encounter, difficulty, and character.
  - **When:** An own death has complete log evidence for a finding.
  - **Then:** The card produces its normal cue and creates no plan-gap line for the absent plan.
- AE4. **Plan matching and log override**
  - **Covers:** R8, R9, R10, R11.
  - **Given:** The current character's NSRT block includes lines for the current tag and another tag, and the priority list includes an exact ability name in different case plus a numeric spell ID.
  - **When:** The death is evaluated.
  - **Then:** Only current-tag reminders are used; either priority form matches its ability occurrence; two listed abilities are both mandatory and order resolves only a contested cooldown. A log event that disagrees with a reminder time wins, and a reminder that does not bear on the death creates no finding.
- AE5. **Plan gap and early spend stay separate**
  - **Covers:** R21, R22, R23.
  - **Given:** In one pull the plan assigns an earlier defensive and a later lethal hit is left uncovered; in another, an off-plan press stops nothing and is still cooling when the lethal hit lands.
  - **When:** Each death is evaluated.
  - **Then:** The first gives the primary line "No cover for [event]" plus a secondary plan-gap line, not "cooldown spent too early." The second gives "cooldown spent too early" with no plan-gap line. A collision between two must-cover abilities or between the NSRT plan and a must-cover ability likewise adds a plan-gap line beside the primary finding, never as the only line.
- AE6. **Threat neutralized, even with low logged damage**
  - **Covers:** R15, R16.
  - **Given:** A personal defensive absorbed, immunized, or stopped a hit, or turned a would-be lethal hit into one the player survived, while logged damage is low and HP stays above 70%.
  - **When:** The press is evaluated.
  - **Then:** It is not called wasted or spent too early, and the 15% / 70% test is not shown. If the log cannot reconstruct the threat, that test may be used internally only and no verdict text appears.
- AE7. **Lethal multihit burst**
  - **Covers:** R17, R18, R19.
  - **Given:** One enemy cast lands three damaging ticks within 3 seconds that would be lethal, with an unrelated raid tick in the same window.
  - **When:** A defensive covers two ticks and expires before the third, or a suitable defensive was ready and none was pressed.
  - **Then:** The first is insufficient cover, not full coverage; the second is a missed cover. The unrelated raid tick is excluded, and a 20-second periodic effect is background, not a must-cover burst.
- AE8. **Incomplete evidence does not get a diagnosis**
  - **Covers:** R14, R29.
  - **Given:** The spec kit is incomplete or the log is missing a decisive fact.
  - **When:** The death is evaluated.
  - **Then:** No diagnosis and no plan-gap finding are emitted; the card uses a conservative repeat-timing or watch-for cue and invents no cause or button.
- AE9. **Repeat leads fallback, then damage sequence**
  - **Covers:** R20, R26, R27, R28, R29.
  - **Given:** The same killing blow killed the player on the immediately previous pull for the same character, boss, and difficulty; that previous pull may be a kill or a wipe.
  - **When:** This pull's death is evaluated.
  - **Then:** The card turns red. If another finding is confident it stays primary and repeat is only the red callout. If no confident diagnosis exists, repeat timing is used before the damage-sequence fallback. Without a repeat, the fallback tries the setup hit (within 8 seconds, at least 25% max HP or leaving the player under 40% before recovery), then HP under 35% entering the killing blow, then a boss debuff present at the hit, then an unfinished cast or channel, and otherwise a plain watch-for with no invented fix.
- AE10. **Finding order is editable**
  - **Covers:** R20, R28.
  - **Given:** The local setting is edited so insufficient cover ranks above missed cover.
  - **When:** A death has confident findings for both.
  - **Then:** The edited order determines the primary finding, and the same setting can tune the damage-sequence sub-order.
- AE11. **Other players' heals are context, not budget**
  - **Covers:** R13.
  - **Given:** Another player's heal changes the player's HP before a lethal hit, and that other player's cooldown is available.
  - **When:** The death is evaluated.
  - **Then:** The heal is reflected in HP context, the other player's cooldown is not part of the personal budget, and the cue does not grade the healer.

### Scope Boundaries
- No live in-pull overlay, automated in-pull call, or real-time prompting; the cue works between pulls from the completed log.
- No other-player deaths or healing grades, other-player cooldown budgets, raid-team plans, or shared/multi-user storage.
- No non-raid WCR recordings, standalone companion app, or external sync with NSRT or other sites.
- No changes to recorded video files or existing video-list semantics; the cue entry and its records stay separate in WCR's local data.
- No redesign of the existing deaths panel beyond consuming the shared timeline and keeping its cue cards; the existing jump control is reused.
- No on-demand import or backfill of pre-feature raid videos into the pull/cue store; videos with no pull record keep the existing deaths-panel error or cached legacy annotations.
- No background retry of unavailable pull records; they stay explicitly unavailable.

### Dependencies / Assumptions
- The local WCR fork is the delivery surface. Relevant existing pieces are the pure death engine (`src/main/deaths/engine.ts`), death types, defensive table, cache, and IPC (`src/main/deaths/types.ts`, `defensives.ts`, `cache.ts`, `ipc.ts`), pull handling and video processing (`src/parsing/LogHandler.ts`, `src/main/VideoProcessQueue.ts`), the deaths panel (`src/renderer/DeathsPanel.tsx`), and local configuration (`src/config/ConfigService.ts`).
- Today death analysis starts only when a video is opened (`deaths:analyze` from the panel) and cache entries are keyed by video identity. A log-first pull record and cue store are new and must exist before any video attaches.
- The current engine parses only part of the pull log window; the shared timeline requires wider extraction of damage, absorbs, immunities, misses, healing, casts/channels, and cooldown facts while keeping large logs off the UI thread.
- The existing defensive table (`defensives.ts`) is a best-effort base-cooldown list. A complete, validated per-spec survival kit, including charges, cooldown modifiers, racials, survival trinkets, and consumables, is needed before diagnoses that depend on it can pass R14.
- Local combat logs provide boss cast, aura, player cast/channel, damage, and healing events; when cast or application lines are unavailable, same-spell ticks within 1 second are grouped as the fallback burst.
- Raw NSRT reminder lines are supplied by the local user per encounter, difficulty, and character; the character tag identifies the relevant lines, and the phase field is ignored in this version.
- The existing click-to-jump-to-my-death control is the only video navigation this feature relies on.
- Node and npm exist at `C:\Program Files\nodejs` on this machine but are not on the PowerShell PATH used by non-login shells; prepend that directory before running npm verification commands.

### Outstanding Questions
- None.

### Sources / Research
- Existing fork surfaces: `src/main/deaths/engine.ts`, `src/main/deaths/types.ts`, `src/main/deaths/defensives.ts`, `src/main/deaths/cache.ts`, `src/main/deaths/ipc.ts`, `src/main/VideoProcessQueue.ts`, `src/parsing/LogHandler.ts`, `src/renderer/DeathsPanel.tsx`, `src/config/ConfigService.ts`.
- NSRT reminder format guide: https://wowutils.com/viserio-cooldowns/guide/nsrt-guide
- Recognition-primed decision making in sport (basis for Recognize → check reserve → spend or hold → re-book): https://pmc.ncbi.nlm.nih.gov/articles/PMC9252097
- If-then planning in sport (basis for one short action cue per death): https://maikbieleke.com/publications/bieleke-wolff-englert-2021-z-sportpsychol/article.pdf

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Capture eligible pulls from the existing raid activity before video processing.** Trigger from `LogHandler.handleEncounterEndLine` after the raid activity records its end and before `endActivity` waits on overrun, OBS stop, or the video queue. An eligible pull is a non-calibration `RaidEncounter` activity ended normally with its combat-log window complete; forced, manual, zone-change, calibration, and non-raid ends are ignored. The window is `[ENCOUNTER_START - 10 s, ENCOUNTER_END + 3 s]`, evaluated after a 3-second settle without the existing engine's future look-ahead. The pull key and job ordering use the WCR activity/video metadata start value (second-precision `startDate.getTime()` from the encounter-start line, never raw sub-second log text). Jobs commit in pull-start order so a late older evaluation cannot replace a newer Latest pull, and a pull that video processing later discards still keeps its log-first cue.
- KTD2. **Extract one shared timeline in a worker and store evidence, not answers.** A dedicated Node worker entry parses the bounded log window as a stream and produces a compact, serializable pull timeline for the single local player: incoming damage, absorbs, immunities, misses, HP and heal events, auras, casts/channels, own deaths, and spec/gear context when logged (race comes from the per-character profile). The worker has bounded timeout and crash recovery; failure records an unavailable-log status instead of a partial timeline. The worker runs only for newly captured pulls; pre-feature videos without a pull record keep the legacy deaths-panel path, and the stored timeline is the one source for both cue cards and the existing deaths-panel annotations. Electron Vite gains a second main-build entry so the worker is emitted beside `main.js`; its output filename mapping gives the main entry `main.js` and the worker entry `cueWorker.js` rather than the current fixed `main.js` name for every entry. Heavy parsing never runs on Electron's main thread.
- KTD3. **Gate confident findings on a validated survival kit and explicit timeline facts.** The survival kit is versioned local catalog data covering spec defensives, self-heals, racials, survival trinkets, healthstone, and healing potion, with cooldown, charges, duration, cover capability, and validation status. A kit is complete for a pull only when its spec entry is validated, the character's stored race is known, and every source category the player can use in that pull resolves to a catalog entry. Combat logs contain spec but not race; race is a required per-character local setting keyed by character GUID in `profiles/<characterGUID>.json`, editable beside the Latest page's character selector, and an unknown race fails closed. Without a complete kit or the deciding facts, cover and early-spend diagnoses, damage-sequence links, and all plan gaps are disabled; only repeat timing or watch-for text remains. Press value comes first from explicit stopped-hit or turned-lethal-survivable evidence; the legacy 15% / 70% test is internal only when damage reconstruction is unavailable and never appears in cue copy.
- KTD4. **Use one pure evaluator with a sidecar plan-feasibility check.** For each own death, a pure evaluator derives candidate findings from the stored timeline, kit, plan, precedence setting, and previous-pull context. The first present key in the saved five-key precedence wins, including repeat timing and damage-sequence fallback, when the evidence gate passes; a gate failure considers only repeat timing or watch-for. Plan gaps are computed by separate plan-feasibility checks and never enter precedence. Recommendation cost is compared by effective cooldown seconds, then numeric spell ID; a plan-reserved or plan-named suitable button wins first. The default precedence and damage-sequence defaults stay in one shared settings object so the same tuned order drives the primary pick and the fallback sub-order.
- KTD5. **Persist versioned records under `userData` and derive cards on read.** Keep pull records, index, plans, character profiles, and settings in versioned JSON files under `app.getPath('userData')/deaths/cues`: `pulls/<pullKey>.json`, `index.json`, `plans/<scopeKey>.json`, `profiles/<characterGUID>.json`, and `settings.json`. Writes use atomic replace; corrupt or missing files fall back to defaults and a rebuilt index. A pull record stores identity, timeline evidence, WCL-independent annotations input, log status, known own-death metadata, and video attachment; cue cards are always derived from that record plus current plan, precedence, kit version, and repeat context, so editing an input immediately updates the Latest pull and older panels re-derive when opened. Startup prunes unattached pull records except the newest pull overall and the immediate previous pull per character/encounter/difficulty; any record with an attached video is kept. Deleting a video drops its attachment and makes the record eligible on the next prune. No new keys go through `ConfigService`, whose store cleanup removes unknown keys, and no cards are stored stale beside changed settings.
- KTD6. **Attach videos in both orders after metadata is written and push updates independently of `videoSaved`.** After `VideoProcessQueue.processVideoQueueItem` successfully writes metadata for a raid video, the service attaches it to the record matching exact `(playerGUID, encounterID, difficultyID, start)`, where `start` is the WCR activity/video metadata value (second-precision epoch from the encounter-start line); the attachment stores the video's `videoName`, which maps to the existing disk or cloud `RendererVideo`. Attachment is idempotent and bidirectional: metadata write attaches to an existing record, and after a pull record commits the cue service looks up already-saved raid video metadata by the same identity and stores a matching `videoName` when present. The existing `videoSaved` channel and shape stay unchanged. One new `cueUpdated` main-to-renderer push tells the Latest page to refetch after pull commits, plan/precedence/profile saves, and video attachment. `deaths:analyze` reads the same pull record when present; when no pull record exists, the existing deaths-panel error or cached legacy annotations apply, with no record creation and no cue cards.
- KTD7. **Reuse the existing own-death jump through a pending-target handoff.** The dedicated Latest page cannot call `VideoPlayer` directly, so its card jump writes a pending death target in `App` state, selects the attached `RendererVideo` by `videoName`, opens it in the normal Raids category, and passes the target down to `DeathsPanel`. `DeathsPanel` runs its existing own-death jump logic once annotations load, reusing the timestamp offset formula and `data-death-id` scroll target. No attached or loadable video leaves the jump disabled with a clear "Video not attached yet" or "No local video" label, and navigation clears the pending target.

### High-Level Technical Design

```mermaid
flowchart TB
  A[LogHandler: normal ENCOUNTER_END] --> B[Cue service captures raid pull snapshot]
  B --> C[Wait 3 s log settle, queue worker]
  C --> D[Worker streams bounded log window into shared timeline]
  D --> E[Atomic pull record + index update]
  E --> F[Pure evaluator reads timeline, kit, plan, precedence, previous pull]
  F --> G[Latest pull IPC/push]
  F --> H[deaths:analyze shared annotations + cards]
  E --> J[Attach matching saved video when either side arrives]
  I[VideoProcessQueue writes metadata] --> J
  J --> F
  K[Plan, precedence, or profile save] --> F
  L[Renderer: Latest pull page] --> G
  L --> M[Jump pending target in App]
  M --> N[VideoPlayer + DeathsPanel existing jump and cue cards]
  H --> N
```

The evaluation path is a pure derivation. A pull record never stores a final verdict; it stores the evidence and identity needed to derive cards against the current plan, precedence, and kit version.

```mermaid
flowchart TB
  A[Own death in timeline] --> B{Complete kit and decisive evidence?}
  B -- no --> H[Repeat timing if previous pull matches, else plain watch-for]
  B -- yes --> C[Test coverage, press value, plan feasibility, repeat, and damage-sequence facts]
  C --> D[Build confirmed findings and fallback candidates]
  D --> E[Choose first present key in saved five-key precedence]
  E --> G[One primary line + optional plan-gap line + at most default and backup]
  E -- none --> W[Plain watch-for]
  G --> J[Red repeat callout if repeat]
  H --> J
  W --> J
  J --> K[Card in death-time order]
```

### Assumptions
- A pull produces a Latest entry only when WCR has an active non-calibration raid encounter and a normal encounter end; pulls excluded by existing WCR recording gates do not get a record.
- The 3-second settle after `ENCOUNTER_END` is the defined completion point of the combat-log window, and `ENCOUNTER_START - 10 s` through `ENCOUNTER_END + 3 s` is the parsed range.
- The pull key uses the WCR activity/video metadata second-precision `start` value; parsed sub-second log timestamps never form a separate key.
- Versioned JSON under `userData/deaths/cues` is the local store; no existing death-cache file format or video metadata file is rewritten.
- The plan editor lives on the Latest pull page and uses encounter ID, difficulty selector, and a character selector populated from WCR videos and the latest pull; saved keys are character GUID plus encounter ID plus difficulty ID. Beside the character selector, a required race selector saves the per-character profile by GUID.
- Pre-feature raid videos are not imported into the pull store; videos with no pull record keep the existing deaths-panel error or cached legacy annotations and no cue cards.
- The kit catalog ships with validated entries where available; an unknown race profile, unvalidated spec, or unmapped equipped survival item is treated as incomplete and triggers the conservative repeat or watch-for fallback.
- Unattached pull records outside the newest pull overall and the immediate previous pull per character/encounter/difficulty are pruned on startup; records with attached videos are kept.
- Damage-sequence tie-breaks not fixed by the Product Contract are deterministic: the most recent qualifying setup hit, most recently applied hostile debuff, and latest unfinished cast start win; equal timestamps use spell ID.
- The precedence setting is a required permutation of the five finding keys; the damage-sequence setting is a required permutation of its four keys. A custom order intentionally overrides the default rank of repeat versus fallback.
- Missing-own-death metadata while the log is unavailable is shown as "Log unavailable", not as "No own death". A known own death whose log cannot be read gets only an observed-time fallback card.
- New UI copy is hard-coded English like `DeathsPanel`; config keys are avoided entirely, and no existing localization pipeline is added.

---

## Implementation Units

### U1. Shared timeline extraction and model
- **Goal:** Produce one Electron-free, compact, lossless-enough timeline for the single local player from a bounded raid pull log window, including the evidence surfaces every later unit needs.
- **Requirements:** R1, R5, R12, R13, R17, R19, R28, R29; KTD1, KTD2.
- **Dependencies:** None.
- **Files:** `src/main/cues/types.ts` (new), `src/main/cues/timeline.ts` (new), `src/main/cues/logWindow.ts` (new helper over existing `src/main/deaths/logFile.ts`), `src/__tests__/cues/timeline.test.ts` (new).
- **Approach:**
  - Define the shared serializable pull identity, raw event, occurrence, own-death, kit context, and timeline model; do not import Electron or filesystem code into the pure types.
  - Stream the bounded window with existing log-file discovery, without loading the full log into memory; record timestamps in milliseconds relative to encounter start while preserving absolute keys.
  - Parse incoming boss and raid damage, HP and heal events, absorbs, immunities, misses, aura applications and removals, player cast starts, successes, channels and interrupts, UNIT_DIED and self-affiliation metadata, spec/gear context when present in `COMBATANT_INFO` (race is not in the log), and death events using the existing own-player and duplicate-death rules.
  - Group one enemy cast or application and its own same-spell damage ticks within 5 seconds into one occurrence; when same-spell ticks continue beyond that 5-second window, classify the occurrence as a longer periodic background effect and exclude it from must-cover bursts; when no cast or application anchor exists, group same-spell ticks within 1 second; keep unrelated raid damage out of the occurrence's tick list.
  - Mark incomplete evidence explicitly when the window cannot be read or required anchors are missing; never synthesize ticks, cooldowns, or deaths from metadata inside the timeline.
- **Test scenarios:**
  - A synthetic log with one own death and other players present yields exactly one own death at the logged timestamp with the correct killing blow and HP, not other players' deaths.
  - Aura, heal, absorb, immunity, miss, cast-start, unfinished-cast, and channel events all survive extraction with ordered timestamps; an unrelated raid tick still contributes to HP context but not to the boss occurrence's ticks.
  - A three-tick cast within 5 seconds is one burst; a 20-second periodic effect whose same-spell ticks continue beyond 5 seconds is classified as background; without cast/application lines same-spell ticks within 1 second fall back to one group.
  - The pull record identity uses the WCR second-precision activity start, not a sub-second raw log timestamp.
  - The parser stops at `ENCOUNTER_END + 3 s`, includes the 10 seconds before the start, and excludes the next pull's events.
  - Duplicate UNIT_DIED lines within 2 seconds collapse to one death, the special damage-immune death rule is respected, and a truncated or unreadable window returns an explicit parse evidence failure.
- **Verification:** `npm test -- --runInBand src/__tests__/cues/timeline.test.ts`

### U2. Validated survival kit, cover model, and press value
- **Goal:** Resolve the local player's complete personal survival kit from validated catalog data and grade presses by threat neutralized and burst coverage.
- **Requirements:** R13, R14, R15, R16, R17, R18, R19; KTD3.
- **Dependencies:** U1.
- **Files:** `src/main/cues/survivalKit.ts` (new), `src/main/cues/kitCatalog.ts` (new catalog data and validation), `src/main/cues/coverage.ts` (new), `src/__tests__/cues/survivalKit.test.ts` (new), `src/__tests__/cues/coverage.test.ts` (new).
- **Approach:**
  - Catalog entries cover class/spec defensives, self-heals, racials, survival trinkets, healthstone, and healing potion, including spell ID, source category, cooldown, charges, duration, and cover capability; a schema validator and manifest mark a spec entry complete only when required data is present.
  - Build the pull's kit context from the validated spec, the character's stored race profile, and equipped trinket/consumable evidence; mark the kit incomplete when the race profile is missing, the spec is not validated, any available source category cannot resolve, or a personal survival cast or consumable visible in the log has no catalog match; unknown or absent context fails closed.
  - Recompute cooldown and charge state through the timeline, including active durations and instant heals; evaluate each tick against active coverage, instant-heal HP still present at the hit, expiry, shared multi-button coverage, and ready-suitable-button checks.
  - Derive press outcomes from explicit stopped-hit, absorbed, immunized, or turned-lethal-survivable evidence; when that evidence cannot be reconstructed, compute the 15% / 70% internal fallback result with an internal-only flag that never enters cue copy.
  - Detect lethal bursts from own occurrence ticks and expose the coverage/press outcome facts the evaluator consumes.
- **Test scenarios:**
  - A validated kit with a ready defensive at the lethal hit reports it as ready and suitable; a complete kit with only an expired earlier cast reports the tool on cooldown; an incomplete spec, missing race profile, unmapped trinket, or an unrecognized personal cooldown or consumable cast in the log fails the gate; adding the race profile resolves the racial entries and can complete the kit.
  - A lethal three-tick burst fully covered by one active defensive is covered; a defensive covering two ticks and expiring before the third yields insufficient cover; no press with a suitable ready button yields missed cover; a suitable button on cooldown yields no confident finding.
  - A button that added an absorb or immunity, or turned a lethal hit into a survivable one, records that it did its job even when damage logged after mitigation is tiny and HP stays above 70%; the legacy test never appears in output.
  - An instant heal counts only when cast before the hit and its HP remains at the hit; an expired instant heal does not.
  - Another player's heal raises HP context but that player's cooldown is excluded from available personal buttons.
- **Verification:** `npm test -- --runInBand src/__tests__/cues/survivalKit.test.ts src/__tests__/cues/coverage.test.ts`

### U3. Plan input and precedence parsing
- **Goal:** Convert raw NSRT reminder text, priority ability lines, and precedence settings into validated, deterministic plan and settings objects.
- **Requirements:** R7, R8, R9, R10, R20, R28; KTD4, KTD5.
- **Dependencies:** U1 for shared keys/types.
- **Files:** `src/main/cues/planInputs.ts` (new), `src/main/cues/precedence.ts` (new), `src/__tests__/cues/planInputs.test.ts` (new), `src/__tests__/cues/precedence.test.ts` (new).
- **Approach:**
  - Normalize CRLF/LF, trim priority lines, drop blank lines, accept one or two priority entries, treat pure numeric entries as positive integer spell IDs, reject invalid numeric-looking values, duplicates, and more than two entries with inline errors, and keep accepted entries in top-to-bottom order.
  - Parse raw NSRT blocks token by token, ignore blank, malformed, header, other-tag, and unparseable lines, ignore the phase field, and produce reminders only for the current character tag; an input with no applicable reminder behaves as no plan.
  - Define the five-key finding precedence and four-key damage-sequence order, the default arrays, permutation validation, corrupt-value fallback to defaults with a warning, and reset-to-defaults output.
  - Resolve priority entries at evaluation time against the pull's exact log ability names case-insensitively or spell IDs; unmatched accepted entries remain stored but inert and never create a plan gap.
- **Test scenarios:**
  - An NSRT block matching the character tag plus another tag and a header yields only current-tag reminders; blank, malformed, CRLF, and header lines are ignored and phase is ignored; only other-tag lines behave exactly like no plan.
  - Priority lines accept one case-insensitive ability-name entry and one numeric spell ID in order; a third line, a duplicate resolving to the same entry, a zero, negative, or non-integer numeric token is rejected with a validation error.
  - A priority entry matching nothing in a pull produces no must-cover constraint and no plan gap in a pure resolution test.
  - A valid permutation of all five findings saves; a missing, duplicate, or unknown key falls back to the default order with a warning; a valid damage-sequence permutation saves and reset returns both canonical defaults.
- **Verification:** `npm test -- --runInBand src/__tests__/cues/planInputs.test.ts src/__tests__/cues/precedence.test.ts`

### U4. Diagnosis evaluator, repeat, plan gaps, and cue formatting
- **Goal:** Derive ordered cue cards from a stored timeline, including confident findings, secondary plan gaps, repeat context, damage-sequence fallback, recommendations, and concise cue text.
- **Requirements:** R6, R10, R11, R14, R15, R20, R21, R22, R23, R24, R25, R26, R27, R28, R29; KTD3, KTD4.
- **Dependencies:** U1, U2, U3.
- **Files:** `src/main/cues/evaluatePull.ts` (new), `src/main/cues/repeat.ts` (new), `src/main/cues/formatCue.ts` (new), `src/__tests__/cues/evaluatePull.test.ts` (new), `src/__tests__/cues/formatCue.test.ts` (new).
- **Approach:**
  - Evaluate each own death in time order; keep confident findings (missed cover, cooldown spent too early, insufficient cover) behind the complete-kit and explicit-evidence gate, and keep plan gaps in a separate sidecar that never enters precedence.
  - With the evidence gate passed, rank all present keys (missed cover, cooldown spent too early, insufficient cover, repeat timing, damage-sequence fallback) by the saved five-key precedence. Apply the red repeat callout whenever repeat timing is present, even if another key wins. When the gate fails, emit only repeat timing or plain watch-for, never a damage-sequence link.
  - Compute repeat from the newest earlier retained pull with the same character GUID, encounter ID, and difficulty ID, matching any own death's killing blow by ability ID or case-insensitive name; both kill and wipe pulls count and pre-feature videos do not backfill.
  - Apply the damage-sequence sub-order with deterministic tie-breaks: a prior boss hit within 8 seconds taking at least 25% max HP or leaving HP under 40% before recovery above 40%, naming both hits and the gap; HP under 35% entering the killing blow; a hostile debuff present at the hit; an unfinished cast or channel at the hit; then an observed-fact watch-for with no invented cause or fix.
  - Build a recommendation only where evidence supports one: plan-reserved or plan-named suitable button first, else suitable ready buttons sorted by effective cooldown seconds then spell ID with exactly one default and at most one backup; omit recommendations when the kit or evidence gate fails.
  - Detect plan gaps for an assigned earlier spend leaving a later hit uncovered, collisions between two must-cover ability occurrences or a NSRT reminder and a must-cover occurrence before cooldown return, and one button that cannot cover every tick of a lethal burst. When the plan is the only fault, format the primary line as `No cover for [event]` with the plan-gap line beneath; otherwise attach the gap line beside the primary.
  - Format every card as a short next-pull if-then line plus finding label, repeat callout, optional plan-gap line, and at most default/backup button names; reinforce Recognize → check reserve → spend or hold → re-book without offering live play.
- **Test scenarios:**
  - A complete kit with a ready suitable button and no press yields a missed-cover card with default and one backup; an insufficient coverage death names the uncovered tick action; a clearly off-plan wasted press still recharging yields cooldown spent too early.
  - A plan-assigned earlier spend leaving a later lethal hit uncovered yields primary `No cover for [event]` plus a plan-gap line and never early-spend; an off-plan early press yields early-spend with no plan-gap; priority collision and a single-button short duration add plan-gap lines without becoming primary.
  - Complete-kit evidence stops a false early-spend despite low logged damage; clearing the kit, removing race, or removing decisive log facts suppresses all confident findings, damage-sequence links, plan gaps, and button choices, then emits repeat timing or plain watch-for only.
  - No plan still produces normal diagnosis; an unmatched priority entry is inert; a case-insensitive exact ability name and numeric ID both match occurrences; a reminder that does not affect the death creates no finding.
  - A repeat is detected across kill and wipe for the immediate prior same character, boss, and difficulty, not across another boss; repeat red appears while another finding wins, and repeat timing beats damage sequence when no confident finding exists.
  - Damage-sequence fallback fires for setup hit (including both-hit gap text and recovery boundary), low HP entering hit, hostile debuff, unfinished cast, and plain watch-for in order; unrelated raid damage never changes thresholds or coverage.
  - The default precedence picks missed cover over the other findings; an edited permutation makes insufficient cover win when both exist; backup count is at most one when several suitable ready buttons exist.
  - Multiple own deaths produce cards in death-time order; a death with no gate-passed finding emits only repeat timing, damage-sequence fallback, or plain watch-for according to the saved precedence and never invents a cause or button.
- **Verification:** `npm test -- --runInBand src/__tests__/cues/evaluatePull.test.ts src/__tests__/cues/formatCue.test.ts`

### U5. Log-first coordinator, worker, durable stores, and IPC
- **Goal:** Capture eligible completed pulls before video processing, run the timeline parser off the main thread, persist pull evidence/plans/settings safely, and expose them to the renderer with update pushes.
- **Requirements:** R1, R2, R3, R7, R8, R9, R14, R20, R28; KTD1, KTD2, KTD5, KTD6.
- **Dependencies:** U1, U2, U3, U4.
- **Files:** `src/main/cues/cueStore.ts` (new), `src/main/cues/cueService.ts` (new), `src/main/cues/cueWorker.ts` (new worker entry), `src/main/cues/cueIpc.ts` (new), `src/parsing/LogHandler.ts` (modify), `src/main/Manager.ts` (modify registration), `electron.vite.config.ts` (modify main worker entry), `src/main/preload.ts` (modify channels and wrappers), `src/renderer/preload.d.ts` (modify declarations), `src/__tests__/cues/cueStore.test.ts` (new), `src/__tests__/cues/cueService.test.ts` (new).
- **Approach:**
  - Capture after `activity.end` in `handleEncounterEndLine` before awaiting `endActivity`: accept only active non-calibration raid activities with normal end, snapshot identity and metadata using the WCR second-precision activity start, and schedule evaluation after the 3-second settle with window through `ENCOUNTER_END + 3 s`.
  - Send one bounded job at a time to the dedicated worker; configure the second main-build input and per-entry output filenames so `cueWorker.js` lands beside `main.js`. Parse and return a timeline or a typed failure. A crash, timeout, or missing log creates an unavailable-status record using known own-death metadata rather than a partial record; no background retry runs, and the unavailable state is never treated as complete.
  - Commit records atomically with index updates; `Latest` is chosen by greatest pull start time and replaced only when a newer pull commits. Duplicate pull keys overwrite idempotently; late older completions never change Latest. On startup rebuild a missing or corrupt index from pull records, retain records with attached videos, newest pull overall, and immediate previous per character/encounter/difficulty, and prune other unattached records; missing settings or plans use defaults.
  - Evaluate latest on read from stored evidence plus current plan/settings and previous-pull index; no rendered cards are persisted. Saving a plan keys by character GUID, encounter ID, and difficulty ID and pushes a refresh; saving a per-character race profile keys by character GUID, validates the race value, and pushes a refresh; saving precedence validates the permutation, persists atomically, and pushes a refresh.
  - Register IPC for latest retrieval, plan get/save, profile get/save, settings get/save, and `cueUpdated`; keep the existing `videoSaved` API unchanged and add only typed wrappers and channel declarations.
- **Test scenarios:**
  - A normal non-calibration raid end schedules one job after the settle using the WCR second-precision start as key, not a sub-second raw log timestamp; calibration, forced/manual, zone-change, and non-raid ends do not create a record; a pull discarded later by minimum duration still keeps its record.
  - Two pulls commit in start order; a slow older job finishing after a newer pull writes its own file but leaves Latest on the newer pull; replaying the same pull key is idempotent; an existing record survives a newer job failure.
  - An unreadable or timed-out worker produces an unavailable record with known own-death metadata and no partial timeline; a failure never overwrites a complete record, and no background retry is scheduled.
  - The store round-trips pull, plan, profile, and settings JSON atomically; corrupt index rebuilds from pull files; missing plan/settings yields defaults; a saved race profile is keyed by GUID and an unknown profile remains null; startup pruning keeps attached-video records, newest overall, and immediate previous per scope while removing older unattached records; a save plan with invalid scope or settings with a non-permutation returns an error without modifying stored values.
  - Saving a plan, precedence, or race profile changes the derived Latest cards on the next read and sends one `cueUpdated`; IPC wrappers and channel typing expose latest, plan, profile, settings, and push.
- **Verification:** `npm test -- --runInBand src/__tests__/cues/cueStore.test.ts src/__tests__/cues/cueService.test.ts && npm run build`

### U6. Video attachment and shared deaths-panel path
- **Goal:** Attach processed raid videos to their log-first pull record and make the existing deaths panel consume the same timeline and cards.
- **Requirements:** R3, R4, R5, R12, R14, R29; KTD2, KTD3, KTD5, KTD6.
- **Dependencies:** U5.
- **Files:** `src/main/VideoProcessQueue.ts` (modify), `src/storage/DiskClient.ts` (modify saved-video lookup), `src/main/cues/cueService.ts` (modify attachment), `src/main/cues/cueStore.ts` (modify index/attachment read), `src/main/cues/deathAnnotations.ts` (new shared projection to existing annotations), `src/main/deaths/types.ts` (modify response optional cue fields), `src/main/deaths/ipc.ts` (modify to use pull records), `src/__tests__/cues/videoAttach.test.ts` (new), `src/__tests__/cues/deathsPanelBridge.test.ts` (new).
- **Approach:**
  - After metadata write succeeds in `processVideoQueueItem` for non-calibration raid video, mark `videoName` by exact identity `(playerGUID, encounterID, difficultyID, WCR second-precision start)` on the matching record when present; after a pull record commits, query saved raid video metadata through `DiskClient` by the same identity and attach a matching `videoName` if the video already exists. Attachment is idempotent, stores category, never creates a pull record, and keeps `videoSaved` unchanged.
  - Derive existing `PullAnnotations` fields that the deaths panel uses from the shared timeline so a pull's death facts and cue cards agree; keep own-death grouping fields and death IDs compatible with `DeathsPanel`'s current expectations.
  - In `deaths:analyze`, resolve a readable pull record first. For a video with no pull record, including pre-feature videos, keep the existing legacy error or cached annotations path with no record creation and no cue cards.
  - For an unavailable pull record, return the existing panel error plus observed-time fallback cue cards where known deaths exist; do not retry in the background or mutate the record.
  - Reconcile attachment when a video is absent later by treating the jump as unavailable in the renderer and retaining the record and cues until startup retention pruning, rather than deleting them immediately.
- **Test scenarios:**
  - A saved raid video with matching encounter, difficulty, GUID, and WCR second-precision start attaches its `videoName` to exactly one record whether metadata is written before or after the record commits; wrong identity or non-raid category creates no attachment; repeating attach is idempotent.
  - A raid video with no pull record, including a pre-feature video with a readable log, keeps the legacy error or cached annotations and creates no record, cue cards, or Latest change.
  - Opening a video with no record and a missing log returns the existing error or legacy cached annotations without cue cards; an unavailable pull record returns error plus observed-time fallback cards and no diagnosis or button.
  - A raw log timestamp with sub-second text still resolves to the WCR second-precision activity start key; reopening an unavailable record leaves its explicit unavailable state without a background retry.
  - Existing death cache tests remain valid for legacy cache reads, and new pull records never write into the old video-keyed cache.
- **Verification:** `npm test -- --runInBand src/__tests__/cues/videoAttach.test.ts src/__tests__/cues/deathsPanelBridge.test.ts src/__tests__/deaths/engine.test.ts`

### U7. Dedicated Latest pull page, cue cards, and plan/settings editors
- **Goal:** Give the user a dedicated Latest pull surface that shows cue cards from log completion, plan inputs, and tunable precedence without opening a video.
- **Requirements:** R2, R3, R5, R6, R7, R8, R9, R10, R11, R20, R24, R28; KTD5, KTD6.
- **Dependencies:** U5, U6.
- **Files:** `src/renderer/LatestPullPage.tsx` (new), `src/renderer/CueCard.tsx` (new), `src/renderer/App.tsx` (modify page state and push subscription), `src/renderer/Layout.tsx` (modify route), `src/renderer/SideMenu.tsx` (modify menu entry), `src/main/types.ts` (modify `Pages`), `src/__tests__/cues/LatestPullPage.test.tsx` (new), `src/__tests__/cues/CueCard.test.tsx` (new).
- **Approach:**
  - Add a dedicated Latest page route and navigation item; on mount fetch latest pull, plan, and settings, and refetch when the App's push token changes after `cueUpdated`; a push refetch updates cards, attachment state, and latest metadata without overwriting dirty plan fields, which reload only on scope change or after a successful save.
  - Render explicit states: no raid pull recorded yet, loading/error, log unavailable without death check, log unavailable with observed-time fallback cards, quiet "No own death", and complete cards in death order; never show "No own death" when the log was not read.
  - Render each card from shared card fields with primary if-then cue, finding label, repeat red styling, optional plan-gap secondary line, default and backup button names, and a jump button controlled by attachment availability; card copy never exposes raw log IDs or internal thresholds.
  - Add a plan panel scoped by encounter ID, difficulty, and character selector populated from the latest pull and known WCR videos; load the selected plan, edit NSRT and priority text areas, save through an explicit action with disabled pending state, saved confirmation, and inline validation or IPC failure that keeps the typed text; represent absent inputs as blank optional fields. Beside the character selector, add a required race selector that saves the character profile by GUID through IPC.
  - Add precedence controls with separate reorderable main-finding and damage-sequence lists, up/down moves that persist immediately through settings IPC, and a reset-to-defaults action; show a default-fallback warning if stored precedence was corrupt; on a failed immediate precedence or reset write, revert the control and show an inline error.
  - Keep the page usable without a plan and do not render editing controls inside in-pull playback or as a live overlay.
- **Test scenarios:**
  - With a latest record containing two own deaths, the page renders two cards in death order with no video required; changing the push token refreshes cards without overwriting an unsaved plan draft; no-own-death shows the quiet state; no record shows the initial quiet state.
  - Log unavailable with no known death shows the explicit unavailable state, not "No own death"; unavailable with a known own death renders the observed-time fallback card with no diagnosis, plan gap, or button.
  - Card displays one primary line, finding label, optional plan-gap note, at most default/backup names, repeat red indicator, and disables jump when no video name is attached; attached video shows enabled jump trigger.
  - Plan editor loads a saved plan by scope, accepts blank optional inputs, rejects a third priority line inline without saving, surfaces normalization of CRLF/whitespace, saves through the explicit action with pending/saved states, and keeps typed text with an inline error when IPC save fails; selecting another character/encounter/difficulty loads that scope's plan and race profile, and saving a race stores it by character GUID.
  - Reordering findings saves immediately and updates derived cards; reset restores canonical defaults; a failed immediate precedence or reset write reverts the control with an inline error; malformed stored precedence shows defaults plus warning.
- **Verification:** `npm test -- --runInBand src/__tests__/cues/LatestPullPage.test.tsx src/__tests__/cues/CueCard.test.tsx`

### U8. Jump-to-death handoff and shared cue cards in DeathsPanel
- **Goal:** Make a cue card's jump open the attached video and land on that own death through the existing control, and show the same cue cards in the existing deaths panel.
- **Requirements:** R3, R4, R5, R6, R12, R24; KTD7.
- **Dependencies:** U6, U7.
- **Files:** `src/renderer/App.tsx` (modify pending target state and navigation), `src/renderer/Layout.tsx` (modify prop flow), `src/renderer/CategoryPage.tsx` (modify prop flow), `src/renderer/VideoPlayer.tsx` (modify pending jump consumption), `src/renderer/DeathsPanel.tsx` (modify shared cue section and auto-jump), `src/renderer/CueCard.tsx` (modify optional jump callback), `src/renderer/cueJump.ts` (new pure selection helper), `src/__tests__/cues/cueJump.test.tsx` (new), `src/__tests__/cues/DeathsPanelCues.test.tsx` (new).
- **Approach:**
  - Add pending target state in App with attached `videoName`, death identity/timestamp, and a clearing path; the Latest page jump resolves the attached video from current video state, opens it in the normal raid category and existing player, and leaves no synthetic video row or second player.
  - Pass the pending target through Layout, CategoryPage, and VideoPlayer to DeathsPanel; keep the existing seek formula and own-death scroll target by invoking the same death-jump handler, then clear the pending target on completion or navigation.
  - Render shared cue cards in DeathsPanel from `deaths:analyze`'s optional cue fields in death-time order; its cards reuse the same jump handler when attached, and show fallback cards without buttons when the shared record is unavailable.
  - Disable the jump with "Video not attached yet" when no video name is stored and "No local video" when the attached video is not in current video state; never navigate to an empty player.
- **Test scenarios:**
  - Clicking a Latest card with an attached video sets the pending target, selects that video, and reaches the normal raid player; clicking with no attached video leaves state unchanged and shows the disabled label.
  - When annotations load for the matched video, DeathsPanel auto-seeks to the death using the existing timestamp offset and scrolls to its `data-death-id` once; a declined or interrupted target clears on navigation; two own deaths with the same timestamp are disambiguated by card identity.
  - DeathsPanel renders cue cards in death order alongside existing death rows using the shared response; error-plus-cues state displays cards without fabricating annotations; no cue cards appear for legacy error with no record.
  - A pending target for another video does not consume or seek the current video; missing attached video in current state renders the no-local-video disabled status.
- **Verification:** `npm test -- --runInBand src/__tests__/cues/cueJump.test.tsx src/__tests__/cues/DeathsPanelCues.test.tsx`

---

## Verification Contract

| Unit | Focused command | Required evidence |
| --- | --- | --- |
| U1 | `npm test -- --runInBand src/__tests__/cues/timeline.test.ts` | Parser/window/grouping tests pass; no full-log memory fallback |
| U2 | `npm test -- --runInBand src/__tests__/cues/survivalKit.test.ts src/__tests__/cues/coverage.test.ts` | Kit validation, coverage, press value, and gate tests pass |
| U3 | `npm test -- --runInBand src/__tests__/cues/planInputs.test.ts src/__tests__/cues/precedence.test.ts` | Input normalization, validation, and permutation tests pass |
| U4 | `npm test -- --runInBand src/__tests__/cues/evaluatePull.test.ts src/__tests__/cues/formatCue.test.ts` | Candidate precedence, plan gap, repeat, fallback, and copy tests pass |
| U5 | `npm test -- --runInBand src/__tests__/cues/cueStore.test.ts src/__tests__/cues/cueService.test.ts && npm run build` | Store/service tests pass including profiles and pruning, and worker artifact builds |
| U6 | `npm test -- --runInBand src/__tests__/cues/videoAttach.test.ts src/__tests__/cues/deathsPanelBridge.test.ts src/__tests__/deaths/engine.test.ts` | Attachment in both orders, shared panel response, and legacy engine tests pass |
| U7 | `npm test -- --runInBand src/__tests__/cues/LatestPullPage.test.tsx src/__tests__/cues/CueCard.test.tsx` | Latest states, card rendering, plan/editor validation, save states, and push refresh tests pass |
| U8 | `npm test -- --runInBand src/__tests__/cues/cueJump.test.tsx src/__tests__/cues/DeathsPanelCues.test.tsx` | Pending jump, shared panel cards, disabled states, and cleanup tests pass |

| Final gate | Command | Pass condition |
| --- | --- | --- |
| All automated tests | `npm test -- --runInBand` | Exit 0, all suites pass, no failing or unhandled suite |
| Lint | `npm run lint` | Exit 0 with no new lint errors |
| Build | `npm run build` then `Get-Item release/app/dist/main/cueWorker.js` | Exit 0 and worker artifact exists beside the main process bundle |
| Worker/app smoke | `npm start` with a local raid log | A completed raid pull appears on the Latest page before its video, the video later attaches, and a card jump lands on the recorded own death |

This shell did not resolve `node` on PATH even though `C:\Program Files\nodejs\node.exe` and `npm.cmd` exist; every command above assumes that directory is prepended to PATH first. The smoke check is a user-visible acceptance check on the branch, not a substitute for the automated gates.

---

## Definition of Done
- All eight units are implemented with the files and boundaries above; no production behavior outside this plan is added.
- The shared timeline, kit gate, evaluator, store, IPC/push, attachment bridge, Latest page, and jump handoff pass their focused tests and the full verification contract.
- R1–R29 are traceable through the implementation and tests, with AE1–AE11 covered at scenario level and F1–F2 exercised by integration-level unit tests.
- Perfect-kit diagnosis and deliberately incomplete-kit fallback both produce the specified behavior; no diagnosis, plan gap, or button is emitted from incomplete evidence.
- Missing log, no own death, no plan, corrupt store, late older evaluation, pre-feature video without backfill, pruned unattached record, repeat across kill or wipe, and deleted/missing video states each have a passing test.
- Existing engine/cache behavior, video list semantics, and `videoSaved` shape remain unchanged; no recorded video files are modified.
- `git status` contains only intended source, test, config, and plan changes; generated test/temp store files stay outside the repository.

---

## Appendix
- Primary baseline code paths: `src/main/deaths/logFile.ts` for bounded log lookup, `src/main/deaths/engine.ts` for existing own-death parsing rules, `src/main/deaths/defensives.ts` as the seed data for the validated kit, `src/main/VideoProcessQueue.ts` for the metadata-write attachment point, `src/parsing/LogHandler.ts` for encounter-end capture, `src/renderer/DeathsPanel.tsx` for the existing own-death jump and panel layout, and `src/renderer/App.tsx` for page, video selection, and IPC push plumbing.
