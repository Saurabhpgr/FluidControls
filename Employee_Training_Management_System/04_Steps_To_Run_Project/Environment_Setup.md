# Environment Setup Guide — FluidControl ETMS (ETMCS)

## 1. Prerequisites & Verified Software Versions

| Component | Required / Verified Version | Notes |
|---|---|---|
| **Node.js** | v20 LTS or newer (verified with local Node runtime) | Runs Vite 8.3 bundler, TypeScript 6.0, and test scripts |
| **npm** | v10+ | Included with Node.js |
| **Supabase Project** | Cloud PostgreSQL 15+ | Hosts Database, GoTrue Auth, PostgREST, and Storage |
| **Modern Browser** | Chrome, Edge, Firefox, or Safari | Supports ES2020+, `FileReader`, `localStorage`, and optional webcam `getUserMedia` |

---

## 2. Environment Variables (`.env.local`)

In the project root (`e:\FluidControls\`) — or `03_Code/Frontend/` if running from the deliverable copy — create a file named **`.env.local`** with the following variables:

### Required Variables

```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-supabase-anon-public-key>
```

* **Where to find them:** Supabase Dashboard -> **Project Settings** -> **Data API / API** (`Project URL` and `anon` `public` key).
* **Security Warning:** Never place the Supabase `service_role` key into any `VITE_*` variable; `vite` embeds all `VITE_*` keys into the client JavaScript bundle.

### Optional Variables (Automatic Schedule Emails via EmailJS)

```env
VITE_EMAILJS_SERVICE_ID=<your-emailjs-service-id>
VITE_EMAILJS_TEMPLATE_ID=<your-emailjs-template-id>
VITE_EMAILJS_PUBLIC_KEY=<your-emailjs-public-key>
```

* Used by `dispatchAutomaticScheduleNotifications()` in `src/lib/mail.ts` when HR saves or updates a schedule.
* Expected EmailJS template parameters sent by the app: `to_email`, `to_name`, `employee_name`, `subject`, `message`, `training_name`, `scheduled_date`, `trainer_name`, `company_name`.
* If omitted, schedule saving still succeeds cleanly: notification logs write to the PostgreSQL `notifications` table, and HR can dispatch emails via `/emails` (**Gmail**, **Outlook Web**, or **mailto:**).

### Optional Automated Test Variables (for `npm run test:*`)

```env
TEST_HR_EMAIL=hr@fluidcontrol.com
TEST_HR_PASSWORD=<your-test-hr-password>
```

* Used optionally by `scripts/reconciliation-test.js` and `scripts/test-employee-code-integrity.js` if you want automated test scripts to sign into an authenticated HR test session rather than running strictly against `anon` RLS checks.
