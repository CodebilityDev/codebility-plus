"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { toast } from "sonner";

import { updateMemberAccess } from "@/actions/home/members/members";
import { Button } from "@/components/global/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@codevs/ui/card";
import { Switch } from "@codevs/ui/switch";
import { Textarea } from "@codevs/ui/textarea";
import type { MemberProfile } from "@/types/home/members/members";

export default function MemberAccessCard({ member }: { member: MemberProfile }) {
  const router = useRouter();
  const [roleId, setRoleId] = useState(member.roleId ?? 0);
  const [active, setActive] = useState(member.isActive);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const roleChanged = roleId !== (member.roleId ?? 0);
  const statusChanged = active !== member.isActive;
  const changed = roleChanged || statusChanged;

  async function handleSave() {
    if (!changed) return;

    if (!active && member.isActive) {
      const confirmed = window.confirm(
        "Deactivate " + member.firstName + "? They will lose access to /home until reactivated.",
      );

      if (!confirmed) return;
    }

    setPending(true);
    setError(null);

    try {
      await updateMemberAccess(member.id, {
        ...(roleChanged ? { roleId } : {}),
        ...(statusChanged ? { active } : {}),
        reason,
      });

      toast.success("Member access updated");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not update access.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Access</CardTitle>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Role and active status take effect on the member&apos;s next request.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <label className="flex flex-col gap-2 text-sm font-medium text-gray-700 dark:text-gray-300">
          System role
          <select
            value={roleId}
            onChange={(event) => setRoleId(Number(event.target.value))}
            className="h-11 rounded-md border border-gray-200 bg-white px-3 text-sm font-normal text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          >
            {member.roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-200 px-4 py-3 dark:border-gray-800">
          <div>
            <p className="text-sm font-medium text-gray-900 dark:text-white">
              Active access
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {active
                ? "Can use the member area and protected actions."
                : "Blocked from /home and protected actions."}
            </p>
          </div>
          <Switch
            checked={active}
            onCheckedChange={setActive}
            aria-label="Member active access"
          />
        </div>

        <Textarea
          label="Reason for this change, optional"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          variant="resume"
          rows={3}
        />

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <Button
          type="button"
          className="w-auto self-end"
          onClick={() => void handleSave()}
          disabled={!changed}
          loading={pending}
          loadingText="Saving..."
        >
          Save access
        </Button>
      </CardContent>
    </Card>
  );
}
