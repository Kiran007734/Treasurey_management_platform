import { redirect } from "next/navigation";
export default async function Page({searchParams}:{searchParams:Promise<{invitation?:string}>}){const {invitation}=await searchParams;redirect("/sign-up"+(invitation?"?invitation="+encodeURIComponent(invitation):""));}
