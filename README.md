# Medley Cohort Health Snapshot

Internal dashboard for Cohort Managers to monitor participant engagement and identify at-risk participants across coaching cohorts.

## Requirements

- Node.js 20+
- pnpm (`npm install -g pnpm`)
- Docker (for PostgreSQL)

## Setup

```bash
# Install dependencies (--ignore-scripts avoids a pnpm 11 esbuild warning)
pnpm install --ignore-scripts

# Copy env file (defaults match docker-compose)
cp .env.example .env
```

## Running

```bash
pnpm dev
```

This starts everything in one command:
1. PostgreSQL in Docker (auto-seeds schema + data on first run)
2. API at http://localhost:3001
3. Frontend at http://localhost:3000

## Testing

```bash
# Unit tests (no database needed)
pnpm test

# Manual API test
curl http://localhost:3001/cohorts/a0000000-0000-0000-0000-000000000001/snapshot | jq .
```

## Reset the database

```bash
pnpm db:reset
```

## Project structure

```
packages/
  shared/   TypeScript interfaces shared between API and frontend
  api/      Express + TypeScript + pg (raw SQL, no ORM)
  web/      React + Vite + TailwindCSS
db/
  schema.sql   Run once to create all tables
  seed.sql     Loads all 22 participants, 3 groups, 8 sessions, full attendance + survey data
NOTES.md     Frame and Reflect written sections (Part 1 + Part 3 of the exercise)
```
