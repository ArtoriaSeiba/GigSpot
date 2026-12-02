import { AuthEntry } from "@/components/auth-entry";
import { safeAuthCallback } from "@/lib/auth-callback";
import { appOrigin, googleCredentials } from "@/lib/auth-config";

export default async function RegisterPage({ searchParams }: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const { callbackUrl } = await searchParams;
  const callback = typeof callbackUrl === "string" ? safeAuthCallback(callbackUrl, appOrigin()) : null;
  return <AuthEntry register callback={callback} googleEnabled={Boolean(googleCredentials())} />;
}
