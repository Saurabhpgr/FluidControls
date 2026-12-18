# Employee Training Management and Compliance System (ETMCS / FluidControl ETMS) — Code Package

This folder preserves the verified runnable source code, database initialization script, and technical reference documentation for **FluidControl ETMS**.

## Folder Layout

| Directory | Contents |
|---|---|
| `Frontend/` | React 19.3 + TypeScript + Vite 8.3 SPA (`src/`, `public/`, `scripts/`, `package.json`, `vite.config.ts`, `tsconfig*.json`, Tailwind & PostCSS configs). |
| `Backend/` | Documentation of the serverless Supabase Cloud BaaS layer (GoTrue Auth, PostgREST, PostgreSQL `PL/pgSQL` RPCs & triggers, S3 Storage). There is no standalone Express/Node backend server. |
| `Database/` | Complete, dummy-data-free [database_setup.sql](file:///e:/FluidControls/Employee_Training_Management_System/03_Code/Database/database_setup.sql) script creating all 12 tables, constraints, indexes, triggers, RLS policies, 3 RPCs, and the `training-materials` bucket. |
| `API_Documentation/` | Supabase PostgREST table contracts, RPC signatures, Storage endpoints, Auth endpoints, and optional EmailJS dispatch interface. |
| `Code_Documentation/` | Frontend module-by-module guide, routing, state management, export engines, and PostgreSQL schema documentation. |

## Core Technology Stack

- **Frontend Framework:** React `^19.3.0`, React DOM `^19.3.0`, TypeScript `~6.0.2`, Vite `^8.3.0`
- **Routing & Server State:** `react-router-dom` `^7.18.4`, `@tanstack/react-query` `^5.104.0`
- **Styling & UI:** Tailwind CSS `^3.4.19`, Radix UI (`checkbox`, `dialog`, `label`, `popover`, `select`, `slot`, `switch`, `tabs`), `lucide-react` `^1.48.0`, `sonner` `^2.0.8`
- **Analytics & Exports:** `recharts` `^3.10.1`, `jspdf` `^4.2.1`, `jspdf-autotable` `^5.0.8`, SheetJS `xlsx` `^0.18.5`
- **Backend / Database:** `@supabase/supabase-js` `^2.117.2` on Supabase Cloud (PostgreSQL, PostgREST, GoTrue Auth, Storage)

## Quick Start (From `Frontend/`)

```powershell
cd Frontend
npm install
# Create .env.local with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev
```

Application runs on `http://localhost:5173`.
