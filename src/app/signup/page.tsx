import { AuthPage } from "@/components/flow/AuthPage";
export default function SignUpPage() { return <AuthPage mode="signUp" title="Create your FLOW account" description="Start a verified workspace for your student organization." clerkConfigured={Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)} />; }
