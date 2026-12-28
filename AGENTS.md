# Uttarakhand Daily - Workspace Rules

- **Architecture**: Monorepo with `web/` (Next.js App Router, TypeScript, Tailwind CSS) and `backend/` (Python 3.11+ ingestion worker).
- **Data Layer**: Supabase (PostgreSQL) for persistent storage and Upstash Redis (REST API) for feed caching.
- **UI & Theming**: Every UI component MUST support both Light Mode and Dark Mode using `next-themes` (`class` strategy) and Tailwind `dark:` variants. Never hardcode white backgrounds or black text without a `dark:` counterpart.
- **Security**: Never hardcode API keys or secrets. Always read from `.env` / `.env.local` and keep `.env.example` updated.
- **Code Quality**: Keep news fetchers modular inside `backend/sources/` so new sources (like X API) can be added without modifying core logic.
