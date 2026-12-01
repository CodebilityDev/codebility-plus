import { z } from "zod";

const PathsSchema = z.object({
  auth: z.object({
    signIn: z.string().min(1),
    signUp: z.string().min(1),
    callback: z.string().min(1),
    passwordReset: z.string().min(1),
    passwordUpdate: z.string().min(1),
    onboarding: z.string().min(1),
  }),
  app: z.object({
    home: z.string().min(1),
    applicants: z.string().min(1),
    kanban: z.string().min(1),
    projects: z.string().min(1),
    members: z.string().min(1),
  }),
});

const pathsConfig = PathsSchema.parse({
  auth: {
    signIn: "/auth/sign-in",
    signUp: "/auth/sign-up",
    callback: "/auth/callback",
    passwordReset: "/auth/password-reset",
    passwordUpdate: "/auth/update-password",
    onboarding: "/auth/onboarding",
  },
  app: {
    home: "/home",
    applicants: "/home/applicants",
    kanban: "/home/kanban",
    projects: "/home/projects",
    members: "/home/members",
  },
} satisfies z.infer<typeof PathsSchema>);

export default pathsConfig;
