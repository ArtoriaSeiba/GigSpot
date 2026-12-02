<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## GigSpot

- This app uses Next.js 16 App Router, React 19, TypeScript, and Tailwind CSS 4. Pages and layouts live in `src/app`, route handlers in `src/app/api`, and shared UI in `src/components`. Tailwind theme and utilities live in `src/app/globals.css`.
- Await route `params` and `cookies()` on the server. Client pages can unwrap promised `params` with React's `use()`.
- NextAuth v4 is configured in `src/lib/auth.ts`. Band-scoped handlers resolve membership and roles through `src/lib/band-context.ts` and the `activeBandId` cookie. Preserve the existing session and authorization behavior when changing UI. The request proxy lives in `src/proxy.ts`.
- Prisma 5 uses MySQL and `prisma/schema.prisma`. Keep existing API contracts and the schema intact for UI-only work.
- The rehearsal route is `src/app/dashboard/rehearse/[setlistId]/page.tsx`. Its client components load song or gig setlist context from existing read endpoints. Keep camera access, ArUco detection, MediaPipe hand landmarks, and canvas projection in `rehearsal-camera.tsx` alongside the route.
- Use `npm run dev` for local development and `npm run lint` for ESLint. `npx tsc --noEmit --incremental false` checks TypeScript without writing build output.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
