---
description: Send past days of work in this project (from git history) to the Threadline log, one entry per day
argument-hint: "[from date, e.g. 2026-12-01] [to date, optional, defaults to yesterday]"
allowed-tools: AskUserQuestion, Bash(pwd:*), Bash(date:*), Bash(git branch:*), Bash(git log:*), Bash(git config:*), Bash(curl:*)
---

# /worklog-backfill: send past days of work to Threadline

## Context (collected automatically)

- Folder: !`pwd -W 2>/dev/null || pwd`
- Today's date: !`date +%F`
- Git branch: !`git branch --show-current 2>/dev/null || echo "(not a git repository)"`
- My git name: !`git config user.name 2>/dev/null`
- My commits in the last 45 days, all branches, newest first (date | message):
!`git log --all --since="45 days ago" --author="$(git config user.name)" --date=short --format="  %ad | %s" 2>/dev/null | head -400`
- Arguments from the user: $ARGUMENTS

## What to do

0. **Ask which project**, exactly as /worklog does: fetch `GET ${THREADLINE_URL:-http://localhost:3000}/api/inbox/projects?folder=<folder>` with `Authorization: Bearer $THREADLINE_TOKEN` (never print the token), then use AskUserQuestion to offer the saved projects (the `matched` one first, marked " (Recommended)") plus a "New project" option. For a new name, create it with `POST .../api/inbox/projects` and body `{"name": "<name>", "folder": "<folder>"}` (the folder name becomes its folder rule). Keep the project's `id`. If the project has no description (`hasDescription` false, always true for a project you just created), you MUST write one as /worklog does (1 to 3 plain sentences saying what the project is, who it is for and what it does; not the work done) and send it as `"summary"` in the first day's request only.

1. **Pick the date range.**
   - If the user gave a start date (any format, e.g. `2026-12-01`, `1 Dec`, `last week`), start there. If not, start 7 days before today.
   - If the user gave an end date, end there. If not, end **yesterday** (today is handled by /worklog).
   - Only use commits inside that range. If no commits are listed above in that range, say so and stop.

2. **Group the commits by day.** For each day that has commits, write 2 to 8 bullets about what was done that day, based only on that day's commit messages. Merge commits that are about the same thing into one bullet. Skip merge commits, version bumps and trivial chores.

   Style, matching the user's work report:
   - Past tense, one sentence each, ending with a full stop.
   - Simple, plain English a manager understands. Say what changed for the user or the client, not how the code works.
   - No code, file names, paths, function names, commands, URLs, tokens or secrets.

3. **Send one request per day**, one Bash call per day, oldest day first. Use the folder exactly as shown above with forward slashes (replace any `\` with `/`), and escape any `"` inside a bullet as `\"`. Never print, echo or show the token. Sending the same day twice is safe: Threadline skips bullets it already has.

   ```bash
   curl -sS --max-time 20 -w '\nHTTP %{http_code}\n' -X POST "${THREADLINE_URL:-http://localhost:3000}/api/inbox" \
     -H "Authorization: Bearer $THREADLINE_TOKEN" \
     -H "Content-Type: application/json" \
     --data-binary @- <<'JSON'
   {
     "source": "claude-code",
     "date": "<that day, YYYY-MM-DD>",
     "folder": "<folder from above>",
     "branch": "<branch from above, or null>",
     "projectId": <id chosen in step 0>,
     "tasks": ["<bullet 1>", "<bullet 2>"]
   }
   JSON
   ```

4. **Report back**: a short list of each day sent with its bullets, the project it was filed under, and how many bullets were added. End with: "They are saved straight to the Log."

   If a request fails, keep going with the other days, then show which days failed and why:
   - connection refused or timed out: Threadline is not running. Start it with `npm start` in the Threadline folder, then run the command again.
   - HTTP 401: the token is wrong or missing (THREADLINE_TOKEN in Windows must match Threadline's .env; restart VS Code after setting it).
   - HTTP 400 saying the project has no description: add `"summary"` (see step 0) and send that day again.
   - Any other HTTP 400: show the server's error message.
