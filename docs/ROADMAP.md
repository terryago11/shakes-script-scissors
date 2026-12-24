# Roadmap

See [CHANGELOG.md](./CHANGELOG.md) for what is done.

---

## Skipped — Group 26 — Electron Native File I/O *(deferred)*
- **Native open/save** (`electron/main.ts`, `electron/preload.ts`, `ProjectStore.tsx`, `SettingsModal.tsx`): replace web-style import/export with native `dialog.showOpenDialog` / `showSaveDialog` IPC in Electron. Projects open/save like Word documents. Web app keeps existing download/upload flow. Cmd+S saves without dialog once a path is known.

---

## Skipped — Group 27 — Help System *(deferred)*
- Consolidate scattered `?` buttons into a shared `HelpPopover` component. Add a Help nav entry linking to a topic index modal. Optionally: first-time onboarding highlights on first project load (hand-rolled, no library dependency). Design discussion required before implementation.

---

## Known Issues / Tech Debt

- **React key warning in `CastingManager`** — "Each child in a list should have a unique 'key' prop. Check the render method of `CastingManager`." Reproducible by editing a character-card alias and then switching to a different cast option. All explicit `.map()` calls in `CastingManager.tsx`, `CharacterCard.tsx`, and `CompareCastOptions.tsx` have been audited and carry `key` props; root cause not yet located. Needs browser DevTools inspection with the full component stack to pinpoint the offending list.

---

## Deferred / N/A
- Google Drive backup integration
- **On Stage sidebar — per-entrance/exit granularity**: it updates per scene (one snapshot for each, from `computeOnStageByScene`). Finer tracking needs a snapshot after every entrance and exit, and a look at which speech is at the top of the screen; speeches and directions already have `data-unit-id`, and `lib/ui/scriptPlace.ts` reads it.
- **Line Buddy — right or wrong**: after a line is revealed, the actor marks it right or wrong with a key, sees the number of mistakes at the end of the scene, and goes over only those lines again.
