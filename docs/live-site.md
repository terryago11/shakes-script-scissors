# The Live Site

How a new version of the web app gets online, for whoever looks after the site. To run the app on your own computer, see [SETUP.md](SETUP.md).

The site is hosted at Hostinger. Hostinger watches one branch of this repository and puts every change to it online by itself. The app can reach it in two ways, and the settings at Hostinger decide which one is used.

| | GitHub builds the app | Hostinger builds the app |
|---|---|---|
| Branch that Hostinger watches | `live` | `main` |
| When a build fails | A red cross on GitHub, and nothing changes on the site | Only Hostinger shows it, and nothing changes on the site |
| The plays | All 38 come with the app | 37 are read from dracor.org while people use the site |

## How GitHub builds it

Every pull request and every merge runs `.github/workflows/ci.yml`:

1. The job **Build the live site and try it** builds the app and packs it into `out/live` with `scripts/live-copy.mjs`: the server, the pages, the 38 plays, and a `package.json` without a build script.
2. `scripts/check-live-copy.mjs` starts that copy with `npm ci` and `node server.js`, as a web host does. It logs in, opens every play and makes PDFs.
3. The job **Lint & type-check & build** checks the code and runs the tests. It fails when step 1 or 2 failed, and then the pull request cannot be merged.
4. After a merge, the job **Put it on the branch "live"** replaces that branch with the copy from step 1.

Never change the branch `live` by hand: the next merge replaces it. The branch has one commit, which names the version and the commit of `main` it was made from.

What keeps this safe:

- **The branch is public.** Only what `live-copy.mjs` lists goes in, so no `.env` file can. The script makes the keys useless that Next.js puts into every build, because one of them leads past the login, and it stops when something else looks like a key. If a secret ever gets onto the branch, change the secret: what was public once may have been copied.
- **The first job does without the packages that check the code or build the desktop app**, some 500. If one of them had bad code in it, that code could change what goes online. For the same reason this job does not use the store of packages that GitHub keeps between runs.
- **Only the last job may write to the repository**, and it runs nothing out of the packed copy.

To try the copy on your own computer:

```bash
npm run build && node scripts/live-copy.mjs && node scripts/check-live-copy.mjs
```

## The settings at Hostinger

| Setting | GitHub builds | Hostinger builds |
|---|---|---|
| Branch | `live` | `main` |
| Framework | Other | Next.js |
| Build command | none | `npm run build` |
| Output directory | none | `.next` |
| Entry file | `server.js` | `index.js` (not used for Next.js) |
| Node.js version | 22 | 22 |

The environment variables (`AUTH_PASSWORD_HASH`, `SESSION_SECRET`) are the same both ways. They stay at Hostinger and are never part of a build.

**Pull request previews: off.** Hostinger can also build every pull request and put it on an address of its own. Such a preview runs in the same hosting account as the site and gets the same environment variables, so the code of a pull request can read the password hash and the secret before anybody has merged it. The repository is public, and anyone can open a pull request. GitHub tries every pull request already. The switch is in the dashboard of the website, in the menu ⋮ beside **Redeploy**: **Turn off pull request previews**.

**The hosting account** may hold other websites. Code that runs in this app can then read their files, and the other way round. That is a reason to look at every update of a package before you merge it.

After you change these settings:

1. Start a deployment, and wait until Hostinger calls it completed.
2. Log in. The version is at the foot of the home page.
3. Open a play, and save a cue script as a PDF. The PDFs need packages in a folder that some hosts leave out (`.next/node_modules`).
4. Open `/server.js` and `/.env` at the address of the site in a private window. The login page or an error has to come, not the file.
5. After the next merge, look whether Hostinger has started a deployment by itself.

**To let Hostinger build again**, enter the settings of the other column and start a deployment. Projects are not affected: they are in the browsers of the people who use the site.

## Changing the team password

Make a new hash as in [SETUP.md](SETUP.md), Step 8, put it into the variable `AUTH_PASSWORD_HASH` at Hostinger, and restart the app. That also ends every login. `SESSION_SECRET` needs a new value only when somebody may have seen that one.

## Taking back a version that has a fault

Both ways build the same `main`, so other settings do not help. Open the pull request of that version on GitHub, click **Revert**, and merge the new pull request. Starting an old run again on GitHub does not publish it.

## When a new version does not arrive

1. **On GitHub**, open the **Actions** tab. A red cross there means that a check, the build or the copy failed. Nothing was put on the branch `live`. If Hostinger watches `main`, it builds the app all the same: look there.
2. **At Hostinger**, look at the newest deployment and its log. While one fails, the version before it stays online.
