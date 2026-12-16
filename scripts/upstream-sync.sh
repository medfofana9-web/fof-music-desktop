#!/usr/bin/env bash
# Brings LiMusic's newest master (https://github.com/SimoHypers/limusic) into FOF Music, on a branch.
# Run by .github/workflows/upstream-sync.yml once a week; also works by hand from a clean master.
#
# It settles the conflicts this fork always has with upstream, the same way every time:
#   src-tauri/tauri.conf.json   ours (FOF Music's name, bundle id, icon), with upstream's version
#   Cargo.lock                  ours, then cargo brings the workspace crates and any new ones in line
#   ui/pnpm-lock.yaml           rebuilt by pnpm from the merged package.json
#   .github/workflows/*         FOF Music keeps only its own; any workflow upstream adds or edits goes
# Any other conflict stops the run and is written to $GITHUB_OUTPUT (status=conflict) with the files.
#
# Leaves the merge committed on the current branch. Writes status=uptodate|merged|conflict,
# version=<upstream version> and upstream=<sha> to $GITHUB_OUTPUT when that is set.
set -euo pipefail
out() { if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "$1" >> "$GITHUB_OUTPUT"; fi; echo "$1"; }

git remote get-url upstream >/dev/null 2>&1 || git remote add upstream https://github.com/SimoHypers/limusic
git fetch --no-tags -q upstream master
U=$(git rev-parse FETCH_HEAD)
out "upstream=$U"
if git merge-base --is-ancestor "$U" HEAD; then
	out "status=uptodate"
	exit 0
fi
VERSION=$(git show "$U:src-tauri/tauri.conf.json" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).version))')
out "version=$VERSION"
OURS_WORKFLOWS=$(git ls-tree --name-only HEAD .github/workflows/ | sort)

git merge --no-ff --no-commit "$U" >/dev/null 2>&1 || true

left=()
while IFS= read -r f; do
	[ -n "$f" ] || continue
	case "$f" in
		src-tauri/tauri.conf.json) git checkout --ours -- "$f" ;;
		Cargo.lock) git checkout --ours -- "$f" ;;
		ui/pnpm-lock.yaml) git checkout --theirs -- "$f" ;;
		.github/workflows/*)
			if echo "$OURS_WORKFLOWS" | grep -qxF "$f"; then left+=("$f"); else git rm -q --cached -- "$f" 2>/dev/null || true; rm -f -- "$f"; fi ;;
		*) left+=("$f") ;;
	esac
done < <(git diff --name-only --diff-filter=U)

if [ ${#left[@]} -gt 0 ]; then
	out "status=conflict"
	out "files=${left[*]}"
	git merge --abort
	exit 0
fi

# Workflows upstream added or changed without a conflict: FOF Music runs only its own.
while IFS= read -r f; do
	if ! echo "$OURS_WORKFLOWS" | grep -qxF "$f"; then git rm -q -f -- "$f"; fi
done < <(git diff --cached --name-only --diff-filter=AM -- .github/workflows/)

# FOF Music's identity with upstream's version number.
node -e '
const fs = require("fs"), p = "src-tauri/tauri.conf.json";
const s = fs.readFileSync(p, "utf8");
const t = s.replace(/("version"\s*:\s*")[^"]*(")/, "$1" + process.argv[1] + "$2");
if (t === s && !s.includes(`"version": "${process.argv[1]}"`)) throw new Error("no version field in tauri.conf.json");
fs.writeFileSync(p, t);' "$VERSION"
git add src-tauri/tauri.conf.json

# The lock file: our pins, with the workspace crates at the new version and anything upstream added.
cargo update --workspace -q
git add Cargo.lock

if git diff --cached --quiet -- ui/package.json ui/pnpm-lock.yaml; then :; else
	(cd ui && pnpm install --lockfile-only --silent)
	git add ui/pnpm-lock.yaml
fi

LOG=$(git log --no-merges --format='- %s' "HEAD..$U" | grep -viE '^- (chore\((i18n|l10n)\)|translations? update|weblate)' | head -40 || true)
git -c user.name="FOF Music upstream sync" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
	commit -q -m "Bring in LiMusic $VERSION

Weekly sync with https://github.com/SimoHypers/limusic (upstream $U). FOF Music keeps its own name, bundle id, icon and workflows.

$LOG"
out "status=merged"
