set dotenv-load := true

default:
  just --list

fmt:
  tofu fmt -recursive terraform
  nix fmt

check:
  yarn test
  just tofu-fmt-check
  just nix-check

local-up:
  podman compose -f compose.yml up

local-down:
  podman compose -f compose.yml down

local-logs:
  podman compose -f compose.yml logs -f

commitlint range="HEAD~1..HEAD":
  yarn commitlint --from {{range}}

# Validate and merge a green PR, or preview with --dry-run
[positional-arguments]
merge pr *options:
  @node scripts/merge.mjs "$@"

tofu-fmt:
  tofu fmt -recursive terraform

tofu-fmt-check:
  tofu fmt -check -recursive terraform

tofu-validate stack:
  cd terraform/{{stack}} && tofu init -backend=false && tofu validate

tofu-validate-all:
  just tofu-validate shared
  just tofu-validate environments/staging
  just tofu-validate environments/production

firebase-preview:
  yarn firebase:preview

firebase-deploy:
  yarn firebase:deploy

nix-check:
  nix flake check path:$PWD
