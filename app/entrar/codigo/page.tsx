import { redirect } from "next/navigation";
import { getCurrentUser, SIGN_IN_PATH } from "@/lib/auth";
import { CodeForm } from "@/modules/core/components/CodeForm";
import { Screen } from "@/components/ui/Screen";
import { checkEmail } from "@/modules/core/rules";

export default async function CodePage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string | string[] }>;
}) {
  if (await getCurrentUser()) redirect("/");

  const { email: raw } = await searchParams;
  const email = checkEmail(Array.isArray(raw) ? raw[0] : raw);
  if (!email.ok) redirect(SIGN_IN_PATH);

  return (
    <Screen
      title="Type the code"
      back={{ label: "Use another email", href: SIGN_IN_PATH }}
    >
      <p className="text-muted">
        We sent a code to <span className="text-fg">{email.value}</span>. It is
        valid for 10 minutes.
      </p>
      <CodeForm email={email.value} />
    </Screen>
  );
}
