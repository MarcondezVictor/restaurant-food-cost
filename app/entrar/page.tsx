import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { EmailForm } from "@/modules/core/components/EmailForm";
import { Screen } from "@/components/ui/Screen";

export default async function SignInPage() {
  if (await getCurrentUser()) redirect("/");

  return (
    <Screen title="Sign in" logo>
      <p className="text-muted">
        Type your email. We send a 6-digit code, no password.
      </p>
      <EmailForm />
    </Screen>
  );
}
