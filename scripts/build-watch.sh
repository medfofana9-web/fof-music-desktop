#!/usr/bin/env bash
# The body of .github/workflows/build-watch.yml. Needs GH_TOKEN, GITHUB_REPOSITORY, EVENT, and RUN_ID
# for a workflow_run event.
set -euo pipefail
R="repos/$GITHUB_REPOSITORY"

# Machines to try in turn when a build gets none. The first is each workflow's usual one.
runners() {
	case "$1" in
		fof-mac.yml) echo "macos-15 macos-26" ;; # Apple silicon only: macos-14 is retired, and an Intel build would ship the wrong app to the updater
		fof-ios.yml) echo "macos-15-intel macos-15 macos-26" ;;
	esac
}

# Whether no job of a run ever started on a machine.
never_started() {
	local started
	started=$(gh api "$R/actions/runs/$1/jobs?per_page=20" --jq '[.jobs[] | select(.runner_name != null and .runner_name != "")] | length')
	[ "$started" = 0 ]
}

# Starts a workflow again on the next machine kind, at most three times for one commit.
restart() { # run id
	local run wf branch sha tries last next list sim
	run=$(gh api "$R/actions/runs/$1")
	wf=$(jq -r '.path | split("/") | last' <<<"$run")
	branch=$(jq -r .head_branch <<<"$run")
	sha=$(jq -r .head_sha <<<"$run")
	tries=$(gh api "$R/actions/workflows/$wf/runs?head_sha=$sha&per_page=20" --jq '[.workflow_runs[] | select(.event == "workflow_dispatch" or .event == "push")] | length')
	if [ "$tries" -ge 4 ]; then
		echo "::warning::$wf on $branch got no machine $tries times; leaving it"
		report "$wf" "$branch" "$(jq -r .html_url <<<"$run")" "GitHub gave this build no machine $tries times in a row, on every kind tried. It needs starting again by hand later."
		return
	fi
	last=$(gh api "$R/actions/runs/$1/jobs?per_page=1" --jq '.jobs[0].labels[0] // empty')
	list=$(runners "$wf")
	next=$(awk -v last="$last" '{ for (i = 1; i <= NF; i++) if ($i == last) { print $((i % NF) + 1); exit } print $1 }' <<<"$list")
	sim=()
	if [ "$wf" = fof-ios.yml ] && ! gh api "$R/actions/runs/$1/jobs?per_page=20" --jq '.jobs[].name' | grep -q "iPhone app"; then
		sim=(-f simulator_only=true)
	fi
	echo "Starting $wf on $branch again on $next (last tried: ${last:-?})"
	gh workflow run "$wf" --ref "$branch" -f runner="$next" "${sim[@]}"
	echo "::notice title=Build restarted::$wf on $branch had no machine on ${last:-its usual one}; started again on $next"
}

# Opens or adds to the build-failed issue for a workflow.
report() { # workflow file, branch, run url, text
	gh label create build-failed --color D93F0B --description "A Mac or iPhone build on master failed" 2>/dev/null || true
	local title n
	case "$1" in fof-mac.yml) title="The Mac build failed" ;; *) title="The iPhone build failed" ;; esac
	n=$(gh issue list --label build-failed --state open --search "in:title \"$title\"" --limit 1 --json number --jq '.[0].number // empty')
	if [ -n "$n" ]; then
		gh issue comment "$n" --body "Failed again on $2: $3

$4"
	else
		gh issue create --label build-failed --title "$title" --body "On $2: $3

$4

_Opened by the build watch. The next build of $2 that passes closes this._"
	fi
}

# What went wrong, in a few lines: the failing job and step, and the first error notes.
why() { # run id
	local jobs out j
	jobs=$(gh api "$R/actions/runs/$1/jobs?per_page=20")
	out=$(jq -r '.jobs[] | select(.conclusion == "failure") | "- \(.name): \([.steps[] | select(.conclusion == "failure") | .name] | join(", "))"' <<<"$jobs")
	for j in $(jq -r '.jobs[] | select(.conclusion == "failure") | .id' <<<"$jobs"); do
		out="$out
$(gh api "$R/check-runs/$j/annotations" --jq '.[] | select(.annotation_level == "failure") | "  > " + (.message | gsub("\n"; " ") | .[0:300])' 2>/dev/null | head -5)"
	done
	printf '%s\n' "$out"
}

if [ "$EVENT" = workflow_run ]; then
	run=$(gh api "$R/actions/runs/$RUN_ID")
	wf=$(jq -r '.path | split("/") | last' <<<"$run")
	branch=$(jq -r .head_branch <<<"$run")
	conclusion=$(jq -r .conclusion <<<"$run")
	url=$(jq -r .html_url <<<"$run")
	echo "$wf on $branch: $conclusion"
	case "$conclusion" in
		success)
			if [ "$branch" = master ]; then
				case "$wf" in fof-mac.yml) title="The Mac build failed" ;; *) title="The iPhone build failed" ;; esac
				for n in $(gh issue list --label build-failed --state open --search "in:title \"$title\"" --json number --jq '.[].number'); do
					gh issue close "$n" --comment "Fixed: this build passed on master: $url"
				done
			fi ;;
		failure | cancelled | timed_out | startup_failure)
			if never_started "$RUN_ID"; then
				# A newer run of the same branch already under way makes this one moot.
				newer=$(gh api "$R/actions/workflows/$wf/runs?branch=$branch&per_page=5" --jq "[.workflow_runs[] | select(.id > $RUN_ID)] | length")
				if [ "$newer" = 0 ]; then restart "$RUN_ID"; else echo "a newer run is already going"; fi
			elif [ "$conclusion" != cancelled ] && [ "$branch" = master ]; then
				report "$wf" "$branch" "$url" "$(why "$RUN_ID")"
			fi ;;
	esac
	exit 0
fi

# On the clock: runs that have waited for a machine for more than 30 minutes.
cutoff=$(date -u -d '30 minutes ago' +%s)
for wf in fof-mac.yml fof-ios.yml; do
	for id in $(gh api "$R/actions/workflows/$wf/runs?status=queued&per_page=10" --jq ".workflow_runs[] | select((.created_at | fromdateiso8601) < $cutoff) | .id"); do
		if never_started "$id"; then
			echo "run $id of $wf has waited over 30 minutes for a machine"
			gh api -X POST "$R/actions/runs/$id/cancel" >/dev/null || true
			# The cancelled run's own completion is what starts it again (above).
		fi
	done
done
