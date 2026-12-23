<h1 align="center">Wax Attic Splash</h1>

An interactive introduction to the one-of-one clothing at [Wax Attic](https://waxattic.com/).

Scroll, swipe, or use the chapter controls to watch a cube morph into a
human head across four chapters. Drag or press and hold to burn through the
artwork. The Shopify storefront is one click away throughout.

Astro builds the static site for Firebase Hosting. TypeScript ties together
Three.js, custom WebGL shaders, GSAP transitions, and canvas effects. The site
loads artwork by chapter, adapts rendering quality to performance, and respects
reduced motion. Without WebGL, the text, navigation, and shop link still work.

## Development

Use Node.js 24.16 or newer within the Node 24 release line and Yarn Classic.
The Nix shell also includes Just, Podman, Firebase CLI, Google Cloud CLI, and
OpenTofu.

```sh
nix develop
yarn install
yarn dev
```

### Podman and Traefik

After running `yarn install` on the host, start the container with
`just local-up` or `yarn podman:dev`. This requires the external `local-proxy`
network and the shared Traefik proxy listening on port 80.

Traefik routes `http://site.wax-attic-splash.localhost/` to Astro on port
`4321`. Compose sets `LOCAL_DEV_HTTP=1` and `PUBLIC_SITE_URL` for local HTTP.
Use `just local-logs` to follow logs and `just local-down` to remove the stack.

## Project structure

- [src/pages/index.astro](src/pages/index.astro) defines the chapters and
  assembles the UI from `src/components/` and `src/styles/`.
- [src/game/experience.ts](src/game/experience.ts) coordinates asset loading,
  chapter transitions, gestures, and visual effects.
- [src/game/renderer/](src/game/renderer/) handles the 3D scene, materials,
  interaction, and frame updates. Custom shaders live in `src/game/shaders.ts`.

## Asset pipeline

Generated assets are committed, so a fresh checkout needs no conversion.
When changing an original, commit it together with the updated output.

- **Geometry** — After editing `src/assets/source/geometry/human-head-basemesh.obj`
  or the geometry pipeline, run `yarn generate:geometry` to rebuild the head and
  morph data in `src/assets/generated/`. Run `yarn check:geometry` to verify
  reproducibility and the runtime decoder.
- **Media** — Edit originals in `src/assets/source/media/`, then run
  `yarn optimize:media` to refresh `src/assets/media/`. Add new files to
  [scripts/optimize-media.mjs](scripts/optimize-media.mjs).

## Scripts

- `yarn dev` starts Astro locally.
- `yarn build` runs Astro's strict TypeScript checks and writes the static site
  to `dist/`.
- `yarn lint` checks TypeScript, Astro components, CSS, and formatting.
- `yarn format` formats supported source and configuration files and fixes CSS
  lint issues where possible.
- `yarn preview` serves the built site locally.

## Testing

Run `yarn test` to match CI. It runs `yarn lint`, `yarn build`, and
`yarn check:geometry` in order.

The separate `yarn test:e2e` command builds the site and runs Playwright tests
covering chapter navigation, touch and burn gestures, shop access, reduced
motion, rendering quality, and recovery when WebGL or assets are unavailable.

Run `yarn playwright install chromium` once, then `yarn test:e2e`. On NixOS
you can use an installed Chromium instead of downloading a browser.

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH="$(command -v chromium)" yarn test:e2e
```

Playwright serves the production build at `http://127.0.0.1:4381` for the
duration of the tests. The development server can stay running. Shop visits
are intercepted locally. To rerun tests against the existing build, use
`yarn playwright test` with the same browser environment.

## Contributing

### Commit messages

Commit messages and pull request titles must follow the Conventional Commits
format:

```text
<type>(optional-scope): description
```

Common types include `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`,
`build`, `ci`, `chore`, and `revert`. For example:

```text
feat: add shop navigation
fix(infra): correct Firebase CNAME output
```

`yarn install` configures a Git `commit-msg` hook that checks messages locally.
GitHub requires both `test` and `commitlint` on an up-to-date branch before
merging to `master`.

### Merging pull requests

Use an authenticated GitHub CLI (`gh`) and the installed project dependencies.
Replace `11` with the open PR number. Run the dry run first to see the exact
message and head revision without merging.

```sh
just merge 11 --dry-run
just merge 11
```

The helper checks that the PR targets `master`, is ready to merge, and has
passed its checks, including Firebase Preview for same-repository PRs.
It keeps the individual commits so Release Please can use them for the
changelog and version bump. A PR titled `feat(ui): add chapter controls`
merges as `chore(merge): add chapter controls (#11)` to avoid a second
changelog entry. Release PRs keep their `chore(master): release X.Y.Z` title
with the PR number appended.

CI and `just merge` lint both the original title and the proposed merge
message. If the title implies a release, at least one non-merge commit
introduced by the PR must support that version bump or a larger one.

| PR title marker            | Minimum bump | Example qualifying commit                |
| -------------------------- | ------------ | ---------------------------------------- |
| `fix:`, `perf:`, `revert:` | Patch        | `fix: include the shop link`             |
| `feat:`                    | Minor        | `feat(ui): add chapter arrows`           |
| `!` before the colon       | Major        | `refactor(api)!: remove legacy controls` |

A `BREAKING CHANGE:` or `BREAKING-CHANGE:` footer on an individual commit
also qualifies for a major bump. If the check fails, correct the PR title
or the commit that introduces the change.

The merge body defaults to empty. To include one, add
`--body-file path/to/body.txt` to both commands. Keep each line within 100
characters and leave release notes and breaking changes on the individual
commits.

Each invocation reads the current PR. The merge request requires the exact
head revision checked in that invocation and preserves the individual commits.
After GitHub merges, the helper verifies the parents and message and waits
up to ten minutes for CI, Commitlint, and Release Please on the merge commit.
If a check fails after the merge, inspect that run before taking further action.
The helper leaves the local checkout and release tags alone.

## Firebase Hosting

`firebase.json` points Hosting at `dist/`, enables clean URLs, and sets cache
headers for static assets and HTML. **Run `yarn test` before a manual deploy.**
Both commands publish the existing `dist/` without rebuilding it.

- `yarn firebase:preview` deploys a seven-day preview on the staging site.
- `yarn firebase:deploy` deploys to the live production site.

GitHub Actions handles test and deploy automation:

- `CI` runs `yarn test` on pushes and pull requests.
- `Commitlint` tests the merge helper and checks the PR commits, title, and
  proposed merge subject. On pushes to `master` it checks the actual commit.
- `Firebase Preview` deploys a 7-day Firebase Hosting preview channel for pull
  requests opened from this repository.
- `Release Please` opens and maintains release PRs from conventional commits on
  `master`.
- `Firebase Staging` deploys the staging site's live channel when an `-rc`
  release tag is pushed, such as `v0.1.1-rc1`.
- `Firebase Production` deploys live Firebase Hosting when a non-`-rc` release
  tag is pushed, such as `v0.1.1`.

Configure these GitHub Actions secrets:

- `RELEASE_PLEASE_TOKEN`
- `WIF_PROVIDER`
- `GCP_SA_EMAIL`

## Infrastructure

OpenTofu/Terraform configuration lives under `terraform/`:

- `terraform/shared` enables Firebase APIs, configures budget guardrails, and creates the GitHub Actions Workload Identity Federation deploy identity.
- `terraform/environments/staging` creates the staging Firebase Hosting site and outputs the optional CNAME target for external DNS.
- `terraform/environments/production` creates the production Firebase Hosting site and outputs manual DNS records for `shop.waxattic.com`.

Copy the relevant `terraform.tfvars.example` files before applying.

This repository does not manage `waxattic.com` DNS because that zone is owned
outside this project. Coordinate the `manual_dns_*` outputs with the DNS owner
when attaching `shop.waxattic.com` to Firebase Hosting. Attach
`www.shop.waxattic.com` as a permanent redirect to the canonical `shop`
hostname. Both custom-domain attachments remain manual until DNS control is
available to this stack or moved into a DNS-owning infrastructure repo. Do not
change the `waxattic.com` or `www.waxattic.com` Shopify records.

The shared stack also declares an empty authoritative `roles/editor` binding to
remove legacy default-service-account Editor grants. Apply only after reviewing
that the plan removes the expected broad grants and does not remove any required
human or workload principal.
