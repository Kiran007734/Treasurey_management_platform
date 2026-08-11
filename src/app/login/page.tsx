import { AuthPage } from "@/components/flow/AuthPage";
export default function SignInPage() { return <AuthPage mode="signIn" title="Welcome back" description="Sign in with your protected FLOW identity." clerkConfigured={Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)} />; }
