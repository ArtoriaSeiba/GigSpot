import { cookies } from "next/headers";
import { AuthEntry } from "@/components/auth-entry";
import { appOrigin, googleCredentials } from "@/lib/auth-config";
import { safeAuthCallback } from "@/lib/auth-callback";

function signInError(code?: string) {
  switch (code) {
    case undefined:
      return undefined;
    case "Callback":
    case "OAuthCallback":
    case "OAuthSignin":
      return "Google sign-in could not finish. Try Continue with Google again.";
    case "OAuthAccountNotLinked":
      return "This Google account could not be linked. Sign out of any other GigSpot session and try the Google account with your GigSpot email.";
    case "AccessDenied":
      return "Access was denied. Try a verified Google account. If the app is in testing, ask the app owner to add you as a test user.";
    case "CredentialsSignin":
      return "Check your email and password. If you registered with Google, use Continue with Google.";
    case "Configuration":
      return "Sign-in is temporarily unavailable. Contact the app administrator.";
    default:
      return "Sign-in could not finish. Try again or use your original sign-in method.";
  }
}

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ error?: string | string[]; callbackUrl?: string }>;
}) {
  const { error, callbackUrl } = await searchParams;
  const origin = appOrigin();
  let callback = typeof callbackUrl === "string" ? safeAuthCallback(callbackUrl, origin) : null;
  if (error && !callback && origin) {
    const jar = await cookies();
    const name = origin.startsWith("https:") ? "__Secure-next-auth.callback-url" : "next-auth.callback-url";
    callback = safeAuthCallback(jar.get(name)?.value, origin);
  }
  return <AuthEntry callback={callback} googleEnabled={Boolean(googleCredentials())} signInError={signInError(Array.isArray(error) ? error[0] : error)} />;
}
