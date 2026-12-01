# Member points

Task points are stored on the member, not recalculated from completed tasks.

## Source of truth

`codev.points` is the running balance used by profiles and future rankings.

`points_history` is the append-only ledger. A task completion writes one row per credited member with type `task_completion`.

`codev_points` remains the per-skill breakdown used by existing profile views.

`codev_total_points` now calculates `total_points` as the stored `codev.points` balance plus attendance points.

## Award rules

- Primary assignee receives `tasks.points`.
- Sidekicks receive 50 percent, rounded down.
- A task is complete when it is archived or placed in a column named `Done` or `Completed`.
- Points require an assignee and a positive task point value.
- The award is guarded by `tasks.approved_at` and an existing ledger row, so retries and refreshes do not double-credit.
- Once awarded, points stay credited if the task is reopened or moved out of Done.
- Existing completed tasks are not recalculated from tasks. The stored balance is backfilled from the existing `codev_points` ledger to avoid double-counting old completions.

## Migration

Apply after the member management migration:

```bash
cd apps/codebility
supabase db push
```

The points migration is `supabase/migrations/20261201_add_member_points.sql`. It adds:

- `codev.points`
- the backfill from `codev_points`
- the updated `codev_total_points` view
- `award_task_points`
- the task completion trigger

The internal award function refuses direct RPC calls and only runs from the trigger.

## Ranking later

A ranking page can query:

```sql
select codev_id, first_name, last_name, total_points
from public.codev_total_points
order by total_points desc;
```

or read `codev.points` directly when attendance is not part of the ranking.

No task scan or recalculation is needed.
