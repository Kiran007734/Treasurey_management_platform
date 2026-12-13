import { StudentAuth } from "@/components/flow/StudentAuth";
import {notFound} from "next/navigation";
import {getLoginPortal} from "@/server/auth/portals";
export default async function Page({params}:{params:Promise<{portal:string}>}){const {portal}=await params;if(!getLoginPortal(portal))notFound();return <StudentAuth mode="signin" portal={portal}/>;}
