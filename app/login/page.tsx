import { redirect } from "next/navigation";
import { getPasswordHash, NOT_SET_UP } from "@/lib/session";
import LoginForm from "./LoginForm";

// Read AUTH_DISABLED on every visit. Built as a static page, /login would keep
// the value from the build and could redirect to "/" for ever.
export const dynamic = "force-dynamic";

export default function LoginPage() {
  if (process.env.AUTH_DISABLED === "true") {
    redirect("/");
  }
  return <LoginForm problem={getPasswordHash() ? null : NOT_SET_UP} />;
}
