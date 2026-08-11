import { AuthPage } from "@/components/flow/AuthPage";
export default function ForgotPasswordPage() { return <AuthPage mode="signIn" title="Reset your password" description="Password recovery is handled by Clerk's secure identity flow." clerkConfigured={Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)} />; }
