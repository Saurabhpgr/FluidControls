# Execution Commands & Ports Reference

All commands run from the workspace root (`e:\FluidControls`) or `Employee_Training_Management_System/03_Code/Frontend`.

## 1. Dependency Installation

```powershell
npm install
```

*(Note: Package installation fetches dependencies defined in `package.json` cleanly via npm.)*

## 2. Development & Production Execution

| Action | Command | Port | URL / Output |
|---|---|---|---|
| **Start Dev Server** | `npm run dev` | `5173` (TCP, `host: true`) | `http://localhost:5173` (Vite HMR) |
| **Type Check & Production Build** | `npm run build` | — | Runs `tsc -b && vite build`; writes static assets to `dist/` |
| **Preview Production Build** | `npm run preview` | `4173` (default Vite preview) | Serves compiled `dist/` locally |
| **Strict Unused Symbol Typecheck** | `npx tsc -p tsconfig.app.json --noEmit --noUnusedLocals --noUnusedParameters` | — | Zero-error static compiler validation |

## 3. Quality & Integrity Verification Scripts

| Verification Suite | Command | What It Checks |
|---|---|---|
| **Zero-Hardcoding Guard** | `npm run check-hardcoding` | Scans `src/` via `scripts/check-hardcoding.js` for entity hardcoding or mock data |
| **Data Reconciliation Suite** | `npm run test:reconciliation` | Runs `scripts/reconciliation-test.js` checking RLS anon isolation, FK integrity & schedule parity |
| **Employee Code Integrity Suite** | `npm run test:employee-code` | Runs `scripts/test-employee-code-integrity.js` testing `FCxxx` regex, 1,000-code uniqueness & import collisions |

## 4. Verifying System Health After Startup

1. Open `http://localhost:5173` in Chrome or Edge.
2. Confirm automatic redirect to `/login` when unauthenticated.
3. Sign in with an authorized HR email/password (or Google OAuth).
4. Confirm navigation to `/dashboard` displays the 6 KPI cards and sidebar navigation without console errors.
5. Verify **Refresh Dashboard** runs `refresh_overdue_training_statuses()` without `PGRST202` errors.
