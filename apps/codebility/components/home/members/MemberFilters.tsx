"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/components/global/ui/button";
import { Input } from "@codevs/ui/input";
import type {
  MemberListFilters,
  MemberProjectOption,
  MemberRoleOption,
} from "@/types/home/members/members";
import { buildMembersHref } from "@/utils/home/members/members";

export default function MemberFilters({
  filters,
  roles,
  projects,
}: {
  filters: MemberListFilters;
  roles: MemberRoleOption[];
  projects: MemberProjectOption[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState(filters.q);
  const [pending, startTransition] = useTransition();
  const lastSearch = useRef(filters.q);

  useEffect(() => {
    if (search === lastSearch.current) return;

    const timer = window.setTimeout(() => {
      lastSearch.current = search;
      startTransition(() => {
        router.replace(
          buildMembersHref({ ...filters, q: search.trim(), page: 1 }, 1),
          { scroll: false },
        );
      });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [filters, router, search, startTransition]);

  function update(next: Partial<MemberListFilters>) {
    const q = next.q ?? search.trim();

    lastSearch.current = q;

    startTransition(() => {
      router.replace(
        buildMembersHref({ ...filters, ...next, q, page: 1 }, 1),
        { scroll: false },
      );
    });
  }

  return (
    <div
      aria-busy={pending}
      className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto] md:items-end">
        <Input
          name="q"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name, email, or username"
          label="Search"
          labelClassName="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400"
          variant="lightgray"
        />
        <label className="flex flex-col gap-1 text-xs font-medium text-gray-500 dark:text-gray-400">
          Status
          <select
            value={filters.status}
            onChange={(event) =>
              update({ status: event.target.value as MemberListFilters["status"] })
            }
            className="h-11 rounded-md border border-gray-200 bg-white px-3 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          >
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="all">All</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-gray-500 dark:text-gray-400">
          Role
          <select
            value={filters.roleId ?? ""}
            onChange={(event) =>
              update({
                roleId: event.target.value
                  ? Number(event.target.value)
                  : null,
              })
            }
            className="h-11 rounded-md border border-gray-200 bg-white px-3 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          >
            <option value="">All roles</option>
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-gray-500 dark:text-gray-400">
          Project
          <select
            value={filters.projectId ?? ""}
            onChange={(event) =>
              update({ projectId: event.target.value || null })
            }
            className="h-11 rounded-md border border-gray-200 bg-white px-3 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          >
            <option value="">All projects</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          className="w-auto"
          onClick={() => {
            setSearch("");
            lastSearch.current = "";
            update({ q: "" });
          }}
          disabled={!filters.q && !filters.roleId && !filters.projectId && filters.status === "active"}
        >
          Reset
        </Button>
      </div>
    </div>
  );
}
