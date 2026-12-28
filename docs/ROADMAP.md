# Roadmap

See [CHANGELOG.md](./CHANGELOG.md) for what is done.

---

## Skipped — Group 26 — Electron Native File I/O *(deferred)*
- **Native open/save** (`electron/main.ts`, `electron/preload.ts`, `ProjectStore.tsx`, `SettingsModal.tsx`): replace web-style import/export with native `dialog.showOpenDialog` / `showSaveDialog` IPC in Electron. Projects open/save like Word documents. Web app keeps existing download/upload flow. Cmd+S saves without dialog once a path is known.

---

## Skipped — Group 27 — Help System *(deferred)*
- Consolidate scattered `?` buttons into a shared `HelpPopover` component. Add a Help nav entry linking to a topic index modal. Optionally: first-time onboarding highlights on first project load (hand-rolled, no library dependency). Design discussion required before implementation.

---

## Deferred — Accounts and a Database *(researched December 2026, not planned)*

The question was whether people could log in to accounts of their own and keep their projects in a database. It can be done, as a medium-sized project. Nothing was built or tried.

**What it would cost**: nothing extra for a small team, if the plan at the web host includes MySQL and daily backups, as Hostinger's Business plan does. Space is no problem: the example project takes about 21 KB. Supabase (database and login as a service) was the other choice. Its free plan pauses a project after a week without use, which does not suit work between productions, and the paid one was $25 a month.

**What helps**: a project is one JSON document that is already checked (`ProjectSchema`) and converted from older versions (`upgradeProject`). It is read and written through one file, `projectStorage.ts`, where `StoredCopy` already keeps two tabs from overwriting each other.

**What takes work**:
- **Accounts**: the login cookie only says that somebody is logged in, not who. Users, invitations, new passwords by email and deleting an account are all missing.
- **Ownership**: `middleware.ts` can only tell whether somebody is logged in. Every request for a project has to check that it belongs to that person.
- **Saving**: every edit is saved at once and in full. A server can be slow, out of reach, or have a newer version.
- **Shared computers**: the browser's storage is the same for everybody who logs in there, so the next person would see the projects of the last.
- **The same project twice**: a project file keeps its id, so two people who open one file have projects with the same id. The id alone cannot be the key in the database.
- **Tests**: CI would need a database, also to try the copy for the live site.

**The plan, if it comes to that**:
1. Try whether the live app can reach MySQL at the host at all.
2. Keep one app: accounts are on only when a database is set up. The desktop app stays as it is.
3. Keep the copy in the browser, and bring the database up to date from it a moment after each edit. Then a bad connection loses no work (Kleppmann et al. 2019, "Local-first software", [doi:10.1145/3359591.3359737](https://doi.org/10.1145/3359591.3359737)).
4. Give each stored project a version number. The server refuses to save over a newer version, and people choose between keeping both and replacing one (Kung and Robinson 1981, "On Optimistic Methods for Concurrency Control", [doi:10.1145/319566.319567](https://doi.org/10.1145/319566.319567)).
5. Accounts by invitation only, and no editing by two people at once, which would be a much larger project.

**Before anybody outside the team gets an account**:
- Move the app to a hosting account of its own. Other websites in the same account may be able to read its files (see [live-site.md](live-site.md)), and so perhaps the password of the database.
- Find out what the privacy law asks of whoever keeps names, email addresses and unpublished work. Israel's [changed in August 2025](https://www.loc.gov/item/global-legal-monitor/2025-11-17/israel-amendment-to-privacy-protection-law-goes-into-effect/).

If the aim is only to lose no work, or to use several computers, the Google Drive backup below may be enough.

---

## Deferred / N/A
- **Projects of a newer version**: the app opens a file from a version newer than itself without a word, and may then put cuts on other words. Before `PROJECT_VERSION` changes again, let `importProjectFromJson` refuse such a file and say that the app needs an update. Do not put the check into `ProjectSchema`: a good stored project would show as damaged.
- Google Drive backup integration
- **On Stage sidebar — per-entrance/exit granularity**: it updates per scene (one snapshot for each, from `computeOnStageByScene`). Finer tracking needs a snapshot after every entrance and exit, and a look at which speech is at the top of the screen; speeches and directions already have `data-unit-id`, and `lib/ui/scriptPlace.ts` reads it.
- **Line Buddy — right or wrong**: after a line is revealed, the actor marks it right or wrong with a key, sees the number of mistakes at the end of the scene, and goes over only those lines again.
