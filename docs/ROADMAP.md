# Roadmap

See [CHANGELOG.md](./CHANGELOG.md) for what is done.

---

## Skipped — Group 26 — Electron Native File I/O *(deferred)*
- **Native open/save** (`electron/main.ts`, `electron/preload.ts`, `ProjectStore.tsx`, `SettingsModal.tsx`): replace web-style import/export with native `dialog.showOpenDialog` / `showSaveDialog` IPC in Electron. Projects open/save like Word documents. Web app keeps existing download/upload flow. Cmd+S saves without dialog once a path is known.

---

## Skipped — Group 27 — Help System *(deferred)*
- Consolidate scattered `?` buttons into a shared `HelpPopover` component. Add a Help nav entry linking to a topic index modal. Optionally: first-time onboarding highlights on first project load (hand-rolled, no library dependency). Design discussion required before implementation.

---

## Deferred / N/A
- **Projects of a newer version**: the app opens a file from a version newer than itself without a word, and may then put cuts on other words. Before `PROJECT_VERSION` changes again, let `importProjectFromJson` refuse such a file and say that the app needs an update. Do not put the check into `ProjectSchema`: a good stored project would show as damaged.
- Google Drive backup integration
- **On Stage sidebar — per-entrance/exit granularity**: it updates per scene (one snapshot for each, from `computeOnStageByScene`). Finer tracking needs a snapshot after every entrance and exit, and a look at which speech is at the top of the screen; speeches and directions already have `data-unit-id`, and `lib/ui/scriptPlace.ts` reads it.
- **Line Buddy — right or wrong**: after a line is revealed, the actor marks it right or wrong with a key, sees the number of mistakes at the end of the scene, and goes over only those lines again.
