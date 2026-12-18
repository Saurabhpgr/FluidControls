# Role-Wise Standard Operating Procedure: System / Database Administrator

**Role ID:** `SOP-ROLE-DBA`  
**Access Scope:** Direct Supabase Dashboard, SQL Editor, Auth Console, Storage Manager, and repository CLI.

---

## 1. Schema Deployment & Maintenance
1. Maintain [database_setup.sql](file:///e:/FluidControls/database_setup.sql) as the single source of schema truth (12 tables, `employee_code_seq`, triggers, RLS policies, 3 `SECURITY DEFINER` RPCs, `training-materials` bucket, zero dummy records).
2. After running DDL or RPC updates in Supabase SQL Editor, execute `NOTIFY pgrst, 'reload schema';` to prevent `PGRST202` schema cache errors.

## 2. Access & Security Governance
1. Manage HR accounts in **Supabase Authentication -> Users** matching `HR_ALLOWED_EMAILS` / `HR_ALLOWED_DOMAINS` (`fluidcontrols.com`, `fluidcontrol.com`).
2. Never relax RLS policies (`auth.uid() IS NOT NULL`) or re-introduce anonymous uploads to `training-materials`.
3. Never permanently disable `trg_protect_employee_code` or `trg_protect_audit_log` outside documented transactional maintenance windows.

## 3. Verification & Backup Operations
1. Run `npm run build`, `npm run check-hardcoding`, `npm run test:reconciliation`, and `npm run test:employee-code` after upgrades or schema changes.
2. Verify automated Supabase backups / Point-in-Time Recovery (PITR) on production Pro instances.
