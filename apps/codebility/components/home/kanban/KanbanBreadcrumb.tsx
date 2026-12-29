"use client";

import { Fragment } from "react";

import Link from "next/link";

import { cn } from "@/utils/global/cn";

interface KanbanBreadcrumbItem {
  label: string;
  href: string;
}

export default function KanbanBreadcrumb({
  items,
  className,
}: {
  items: KanbanBreadcrumbItem[];
  className?: string;
}) {
  return (
    <nav aria-label="breadcrumb" className={cn("mb-2", className)}>
      <ol className="flex flex-wrap items-center gap-1 text-[13px] leading-4 text-gray-500 dark:text-[color:var(--cb-w40)]">
        {items.map((item, index) => (
          <Fragment key={item.href}>
            {index > 0 ? (
              <li
                role="presentation"
                aria-hidden="true"
                className="text-gray-400 dark:text-[color:var(--cb-w40)]"
              >
                /
              </li>
            ) : null}
            <li>
              <Link
                href={item.href}
                aria-current={index === items.length - 1 ? "page" : undefined}
                className="text-[13px] leading-4 text-gray-500 transition-colors hover:text-gray-900 dark:text-[color:var(--cb-w40)] dark:hover:text-[color:var(--cb-w75)]"
              >
                {item.label}
              </Link>
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}
