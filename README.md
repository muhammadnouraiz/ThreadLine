# Threadline

*Every thread of work, in one line.*

A personal work log. Claude Code's `/worklog` command sends the day's work to an inbox as drafts; approved entries appear on a weekly timeline and export as a Word report or a JSON backup.

## Stack

- **Frontend:** Angular (standalone components, signals) and Tailwind CSS
- **Backend:** Node.js, Express and TypeScript, deployed as a Vercel serverless function
- **Database:** PostgreSQL (Neon) through Prisma

## Run locally

1. Copy `.env.example` to `.env` and fill it in (Neon connection strings, password, secrets).
2. `npm install`
3. `npm run db:deploy --workspace server` to create the tables.
4. In two terminals: `npm run dev:server` (API on :3000) and `npm run dev:client` (app on :4200).

## Claude Code `/worklog`

The command lives in [`claude/worklog.md`](claude/worklog.md).

1. Copy it to `%USERPROFILE%\.claude\commands\worklog.md` so it works in every project.
2. Set a Windows user environment variable `THREADLINE_TOKEN` to the same value as in `.env`, then restart VS Code.
3. Optional: set `THREADLINE_URL` to the deployed site (defaults to `http://localhost:3000`).
4. On the Projects page, add folder rules: a folder path containing the keyword belongs to that project.

Type `/worklog` (optionally followed by notes, e.g. `/worklog gave demo to Sir`) in a Claude Code session. Drafts wait in the Inbox until approved.
