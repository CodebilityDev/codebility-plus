# Member management

The member management page is admin-only. Admin means role ID `1`, the same role used by `FULL_ACCESS_ROLE_IDS`. No new permission column is required.

## Routes

| Route | Purpose |
|---|---|
| `/home/members` | Searchable, filterable, paginated member directory |
| `/home/members/[id]` | Member profile, role, active status, project links, recent audit activity |
| `/home/projects/[projectId]` | Add contributors and remove contributors with task-impact confirmation |

Non-admin navigation to `/home/members` returns a 404. The sidebar hides the link.

## Member changes

- Admins can edit profile fields, but not email, username, password, or MFA.
- Email, username, password, and MFA remain self-service.
- Admins can assign an existing system role and toggle `availability_status`.
- A member cannot change their own access, and the last active role-1 admin cannot be demoted or deactivated.
- Access changes take effect on the member's next request because the proxy reloads the account from the database for `/home` routes.
- Inactive members can still sign in, but are redirected to `/auth/inactive` and blocked from `/home`.
- Reactivating a member whose legacy `internal_status` is `INACTIVE` restores it to `GRADUATED`.

## Project removal

Removal happens on the project page, not the member profile. The confirmation dialog shows active task names and completed task counts before proceeding.

On confirmation, one database transaction:

1. Checks that the actor is a role-1 admin or the project's team leader.
2. Blocks removing the last `team_leader`.
3. Unassigns active tasks (`is_archive = false`) that belong to the project.
4. Leaves archived tasks and tasks in a column named `Done` or `Completed` credited to the member.
5. Deletes the `project_members` row.
6. Writes a `project_member_remove` audit row.

## Migration

Apply:

```bash
cd apps/codebility
supabase db push
```

The migration is `supabase/migrations/20261201_create_member_admin.sql`. It adds:

- `member_admin_audit`
- `admin_update_member_access`
- `remove_project_member`

Regenerate `types/global/supabase.ts` after applying the migration. The hand-written entries are present so the current build works before regeneration.

## Audit

`member_admin_audit` is append-only. Only role-1 admins can select rows. Admin profile updates insert directly under RLS. Role, status, and project-removal changes write from security-definer functions. The member detail page shows the latest ten entries.

## Verification

```bash
pnpm --filter codebility lint
pnpm --filter codebility typecheck
pnpm --filter codebility check:auth
pnpm codebility:build
```

Manual checks require an admin session and an applied migration:

- Confirm a normal member gets a 404 on `/home/members`.
- Change a role and confirm the target's sidebar and access change on their next request.
- Deactivate a member and confirm they land on `/auth/inactive`.
- Remove a project member with active and Done-column tasks and confirm only active tasks lose their assignee.
