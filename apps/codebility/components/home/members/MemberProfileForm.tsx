"use client";

import type { FormEvent } from "react";
import { useState } from "react";

import { useRouter } from "next/navigation";

import { toast } from "sonner";

import { Button } from "@/components/global/ui/button";
import { updateMemberProfile } from "@/actions/home/members/members";
import { Card, CardContent, CardHeader, CardTitle } from "@codevs/ui/card";
import { Input } from "@codevs/ui/input";
import { Textarea } from "@codevs/ui/textarea";
import type { MemberProfile } from "@/types/home/members/members";

function readField(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

function splitList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function MemberProfileForm({ member }: { member: MemberProfile }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    const data = new FormData(event.currentTarget);

    try {
      await updateMemberProfile(member.id, {
        firstName: readField(data, "firstName"),
        lastName: readField(data, "lastName"),
        displayPosition: readField(data, "displayPosition"),
        positions: splitList(readField(data, "positions")),
        techStacks: splitList(readField(data, "techStacks")),
        headline: readField(data, "headline"),
        about: readField(data, "about"),
        yearsOfExperience: readField(data, "yearsOfExperience"),
        phoneNumber: readField(data, "phoneNumber"),
        address: readField(data, "address"),
        github: readField(data, "github"),
        linkedin: readField(data, "linkedin"),
        facebook: readField(data, "facebook"),
        discord: readField(data, "discord"),
        portfolioWebsite: readField(data, "portfolioWebsite"),
        imageUrl: readField(data, "imageUrl"),
        reason: readField(data, "reason"),
      });

      toast.success("Member profile updated");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not update the member.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Profile</CardTitle>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Editing profile fields does not change the member&apos;s email,
          username, password, or MFA settings.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input name="firstName" label="First name" defaultValue={member.firstName} variant="lightgray" required />
            <Input name="lastName" label="Last name" defaultValue={member.lastName} variant="lightgray" required />
            <Input
              name="email"
              label="Email"
              defaultValue={member.email}
              variant="lightgray"
              readOnly
              aria-readonly="true"
            />
            <Input
              name="username"
              label="Username"
              defaultValue={member.username ?? ""}
              variant="lightgray"
              readOnly
              aria-readonly="true"
            />
            <Input
              name="displayPosition"
              label="Display position"
              defaultValue={member.displayPosition ?? ""}
              variant="lightgray"
            />
            <Input
              name="yearsOfExperience"
              label="Years of experience"
              type="number"
              min={0}
              max={80}
              defaultValue={member.yearsOfExperience ?? ""}
              variant="lightgray"
            />
            <Input
              name="positions"
              label="Positions, comma separated"
              defaultValue={member.positions.join(", ")}
              variant="lightgray"
            />
            <Input
              name="techStacks"
              label="Tech stacks, comma separated"
              defaultValue={member.techStacks.join(", ")}
              variant="lightgray"
            />
            <Input
              name="phoneNumber"
              label="Phone number"
              defaultValue={member.phoneNumber ?? ""}
              variant="lightgray"
            />
            <Input
              name="address"
              label="Address"
              defaultValue={member.address ?? ""}
              variant="lightgray"
            />
          </div>

          <Input
            name="headline"
            label="Headline"
            defaultValue={member.headline ?? ""}
            variant="lightgray"
          />

          <Textarea
            name="about"
            label="About"
            defaultValue={member.about ?? ""}
            variant="resume"
            rows={6}
            className="min-h-32"
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input name="github" label="GitHub URL" defaultValue={member.github ?? ""} variant="lightgray" />
            <Input name="linkedin" label="LinkedIn URL" defaultValue={member.linkedin ?? ""} variant="lightgray" />
            <Input name="facebook" label="Facebook URL" defaultValue={member.facebook ?? ""} variant="lightgray" />
            <Input name="discord" label="Discord URL or handle" defaultValue={member.discord ?? ""} variant="lightgray" />
            <Input
              name="portfolioWebsite"
              label="Portfolio URL"
              defaultValue={member.portfolioWebsite ?? ""}
              variant="lightgray"
            />
            <Input
              name="imageUrl"
              label="Profile image URL"
              defaultValue={member.imageUrl ?? ""}
              variant="lightgray"
            />
          </div>

          <Textarea
            name="reason"
            label="Reason for this change, optional"
            variant="resume"
            rows={2}
          />

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end">
            <Button
              type="submit"
              className="w-auto"
              loading={pending}
              loadingText="Saving..."
            >
              Save profile
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}