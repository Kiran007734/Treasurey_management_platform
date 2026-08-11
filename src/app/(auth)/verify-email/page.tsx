import { AuthPage } from "@/components/flow/AuthPage";
export default function VerifyEmailPage() { return <AuthPage mode="signUp" title="Verify your email" description="Confirm your email to continue setting up your organization." clerkConfigured={Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)} />; }
