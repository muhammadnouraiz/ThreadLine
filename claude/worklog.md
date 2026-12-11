---
description: Send today's work in this project to the Threadline log (saved directly, no inbox)
argument-hint: "[optional notes, e.g. gave demo to Sir]"
allowed-tools: AskUserQuestion, Bash(pwd:*), Bash(date:*), Bash(git branch:*), Bash(git log:*), Bash(git diff:*), Bash(curl:*)
---

# /worklog: send today's work to Threadline

## Context (collected automatically)

- Folder: !`pwd -W 2>/dev/null || pwd`
- Today's date: !`date +%F`
- Git branch: !`git branch --show-current 2>/dev/null || echo "(not a git repository)"`
- Commits since midnight:
!`git log --since=midnight --format="  - %s" 2>/dev/null | head -40`
- Uncommitted changes:
!`git diff --stat HEAD 2>/dev/null | tail -15`
- Notes from the user: $ARGUMENTS

## What to do

0. **Ask which project.** First fetch the saved projects (never print the token):

   ```bash
   curl -sS --max-time 10 -G "${THREADLINE_URL:-http://localhost:3000}/api/inbox/projects" \
     -H "Authorization: Bearer $THREADLINE_TOKEN" --data-urlencode "folder=<folder from above>"
   ```

   The reply is `{"projects":[{"id","name","hasDescription"}...],"matched":{"id","name"}|null}`. If it fails, see the error list in step 3 and stop.

   Then use the AskUserQuestion tool to ask "Which project is this work for?":
   - List the saved projects as options. Put the `matched` one first with " (Recommended)" after its name. AskUserQuestion allows at most 4 options, so if there are more than 3 projects, show the matched one plus the most likely others, and say in the question that they can type any other project name under "Other".
   - Always include an option labeled "New project" ("Create a new project; type its name under Other").
   - If the user picks "New project" without a name, ask once more for the name.

   If the answer is a name that is not in the list (a new project), create it (the color is picked automatically, and the folder's name is saved as its folder rule so /worklog recommends this project next time in this folder):

   ```bash
   curl -sS --max-time 10 -X POST "${THREADLINE_URL:-http://localhost:3000}/api/inbox/projects" \
     -H "Authorization: Bearer $THREADLINE_TOKEN" -H "Content-Type: application/json" \
     --data-binary @- <<'JSON'
   {"name": "<project name>", "folder": "<folder from above>"}
   JSON
   ```

   Keep the chosen project's `id` for step 2, and note whether it `hasDescription` (a project you just created has none). Match typed names to the list ignoring case.

1. **Write 3 to 8 bullets** describing the work done in this session today, using:
   - this conversation (what was actually built, fixed, tested, researched or decided),
   - the commits and changes above,
   - the user's notes above (always include them, e.g. "gave demo to Sir" becomes "Gave the demo to Sir.").

   Style, matching the user's work report:
   - Past tense, one sentence each, ending with a full stop.
   - Simple, plain English a manager understands. Say what changed for the user or the client, not how the code works.
   - Name features and modules the way the team does (e.g. "Zoom attendance", "Direct Debit", "Litigation module").
   - Mention Sir or Maam when they asked for something or were shown something.
   - No code, file names, paths, function names, commands, URLs, tokens or secrets.
   - Leave out trivial steps (opening files, running the dev server) and anything not done today.

   Good examples:
   - Fixed WhatsApp messages failing because of the wrong language code.
   - Tested class scheduling and attendance, and wrote what was still not working and why.
   - Merged the latest Legal Matters code and gave the demo with Sir and the stakeholders.

1b. **Project description (required when the chosen project has none).** If `hasDescription` is false (always the case for a project you just created), you MUST also write a short summary of **what the project is**, not what was done today: 1 to 3 plain sentences saying what the product or system is, who it is for and what it does (e.g. "A learning platform for a school where coordinators run courses, live Zoom classes and attendance, and students watch recorded lessons."). No task lists, dates or fixes. Base it on the folder, the code and README you can see, and this conversation. If `hasDescription` is true, skip this and leave `summary` out. It is saved once; Threadline never overwrites an existing description.

2. **Send them** with one Bash call, filling in the JSON. Use the folder exactly as shown above with forward slashes (replace any `\` with `/`), and escape any `"` inside a bullet as `\"`. Never print, echo or show the token.

   ```bash
   curl -sS --max-time 20 -w '\nHTTP %{http_code}\n' -X POST "${THREADLINE_URL:-http://localhost:3000}/api/inbox" \
     -H "Authorization: Bearer $THREADLINE_TOKEN" \
     -H "Content-Type: application/json" \
     --data-binary @- <<'JSON'
   {
     "source": "claude-code",
     "date": "<today's date from above>",
     "folder": "<folder from above>",
     "branch": "<branch from above, or null if not a git repository>",
     "projectId": <id chosen in step 0>,
     "summary": "<description from step 1b; leave this line out if the project already has one>",
     "tasks": ["<bullet 1>", "<bullet 2>"]
   }
   JSON
   ```

3. **Report back** in this format:

   **Sent to Threadline** (or **Not sent** if it failed)
   - the bullets, one per line

   Then one line from the reply: the project it was filed under, whether the project description was saved (`descriptionSaved`; if so, show it), how many bullets were added and how many were already there. It is saved straight to the Log page.

   If the request failed, show the bullets anyway so nothing is lost, and say why:
   - connection refused or timed out: Threadline is not running. Start it with `npm run dev:server` in the Threadline folder (or check THREADLINE_URL), then run /worklog again.
   - HTTP 401: the token is wrong or missing. THREADLINE_TOKEN must be set in Windows and match Threadline's .env; restart VS Code after setting it.
   - HTTP 503: THREADLINE_TOKEN is missing from Threadline's .env.
   - HTTP 400 saying the project has no description: write the description as in step 1b, add it as `"summary"`, and send again (do not ask the user).
   - Any other HTTP 400: show the server's error message.
