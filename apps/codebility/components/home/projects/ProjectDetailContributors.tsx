"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { toast } from "sonner";

import {
  getContributorRemovalImpact,
  removeContributor,
} from "@/actions/home/projects/contributors";
import OverlayTrigger from "@/components/global/OverlayTrigger";
import { Button } from "@/components/global/ui/button";
import type {
  ContributorRemovalImpact,
  ProjectContributor,
} from "@/types/home/projects/projects";

import { Avatar, AvatarFallback, AvatarImage } from "@codevs/ui/avatar";
import { Badge } from "@codevs/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@codevs/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@codevs/ui/dialog";
import { Textarea } from "@codevs/ui/textarea";

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Manila",
  });
}

export default function ProjectDetailContributors({
  projectId,
  contributors,
  canManage,
}: {
  projectId: string;
  contributors: ProjectContributor[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [target, setTarget] = useState<ProjectContributor | null>(null);
  const [impact, setImpact] = useState<ContributorRemovalImpact | null>(null);
  const [impactError, setImpactError] = useState<string | null>(null);
  const [loadingImpact, setLoadingImpact] = useState(false);
  const [reason, setReason] = useState("");

  async function openRemove(contributor: ProjectContributor) {
    setTarget(contributor);
    setImpact(null);
    setImpactError(null);
    setReason("");
    setLoadingImpact(true);

    try {
      const result = await getContributorRemovalImpact(
        projectId,
        contributor.codevId,
      );
      setImpact(result);
    } catch (caught) {
      setImpactError(
        caught instanceof Error
          ? caught.message
          : "Could not load the removal impact.",
      );
    } finally {
      setLoadingImpact(false);
    }
  }

  function closeRemove() {
    if (pendingId) return;
    setTarget(null);
    setImpact(null);
    setImpactError(null);
    setReason("");
  }

  async function handleRemove() {
    if (!target || !impact) return;

    setPendingId(target.codevId);
    setError(null);

    try {
      await removeContributor(projectId, target.codevId, reason);
      toast.success("Contributor removed from the project");
      setPendingId(null);
      closeRemove();
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not remove the contributor.",
      );
    } finally {
      setPendingId(null);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4 pb-2">
        <CardTitle className="text-lg">Contributors</CardTitle>
        {canManage && (
          <OverlayTrigger
            type="projectContributorPicker"
            data={{ projectId }}
            dataObject={{ currentContributorIds: contributors.map((c) => c.codevId) }}
          >
            Add contributors
          </OverlayTrigger>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {contributors.length === 0 ? (
          <p className="text-sm text-muted-foreground">No contributors yet</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {contributors.map((contributor) => (
              <li
                key={contributor.id}
                className="flex items-center gap-3 rounded-md border border-gray-200 bg-gray-50 px-3 py-2 dark:border-gray-700 dark:bg-gray-800"
              >
                <Avatar className="h-8 w-8">
                  <AvatarImage
                    src={contributor.imageUrl ?? undefined}
                    alt={`${contributor.firstName} ${contributor.lastName}`}
                  />
                  <AvatarFallback>
                    {contributor.firstName.charAt(0)}
                    {contributor.lastName.charAt(0)}
                  </AvatarFallback>
                </Avatar>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">
                    {contributor.firstName} {contributor.lastName}
                  </span>
                  {contributor.displayPosition && (
                    <span className="truncate text-xs text-muted-foreground">
                      {contributor.displayPosition}
                    </span>
                  )}
                </span>
                <Badge variant="secondary">
                  {contributor.role === "team_leader" ? "Team leader" : "Member"}
                </Badge>
                {contributor.joinedAt && (
                  <span className="hidden text-xs text-muted-foreground sm:inline">
                    {formatDate(contributor.joinedAt)}
                  </span>
                )}
                {canManage && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-auto"
                    onClick={() => void openRemove(contributor)}
                    disabled={pendingId !== null}
                  >
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) closeRemove();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove contributor</DialogTitle>
            <DialogDescription>
              {target
                ? `Remove ${target.firstName} ${target.lastName} from this project?`
                : "Remove this contributor from the project?"}
            </DialogDescription>
          </DialogHeader>

          {loadingImpact ? (
            <p className="text-sm text-muted-foreground">
              Checking affected tasks...
            </p>
          ) : impactError ? (
            <p role="alert" className="text-sm text-destructive">
              {impactError}
            </p>
          ) : impact ? (
            <div className="flex flex-col gap-3 text-sm">
              <p>
                <strong>{impact.activeTaskCount}</strong> active task
                {impact.activeTaskCount === 1 ? "" : "s"} will be unassigned.
                <br />
                <strong>{impact.doneTaskCount}</strong> completed task
                {impact.doneTaskCount === 1 ? "" : "s"} will stay credited to
                this member.
              </p>
              {impact.activeTaskNames.length > 0 ? (
                <div className="max-h-40 overflow-y-auto rounded-md border border-gray-200 p-3 dark:border-gray-800">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Active tasks
                  </p>
                  <ul className="list-inside list-disc text-sm">
                    {impact.activeTaskNames.map((title) => (
                      <li key={title}>{title}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {impact.isTeamLeader ? (
                <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
                  This member is a team leader. The last team leader cannot be
                  removed.
                </p>
              ) : null}
              <Textarea
                label="Reason, optional"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                variant="resume"
                rows={2}
              />
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="hollow"
              className="w-auto"
              onClick={closeRemove}
              disabled={pendingId !== null}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="w-auto"
              onClick={() => void handleRemove()}
              disabled={!impact || impactError !== null}
              loading={pendingId !== null}
              loadingText="Removing..."
            >
              Remove and unassign tasks
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
