import type { Metadata } from "next";

import { signOut } from "@/actions/global/auth-session";
import { Button } from "@/components/global/ui/button";

export const metadata: Metadata = {
  title: "Account inactive | Codebility",
  robots: { index: false, follow: false },
};

export default function InactivePage() {
  return (
    <section className="bg-backgroundColor text-primaryColor flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 shadow-sm dark:border-gray-800 dark:bg-gray-950">
        <p className="text-sm font-semibold uppercase tracking-wide text-gray-500">
          Account inactive
        </p>
        <h1 className="mt-3 text-3xl font-semibold text-gray-900 dark:text-white">
          Your Codebility access is paused
        </h1>
        <p className="mt-4 text-sm leading-6 text-gray-600 dark:text-gray-400">
          An admin has set your account to inactive. Your projects, tasks, and
          completed work are still saved. Contact the team if you think this was
          a mistake or when you are ready to return.
        </p>
        <form action={signOut} className="mt-6">
          <Button type="submit" variant="default">
            Sign out
          </Button>
        </form>
      </div>
    </section>
  );
}
