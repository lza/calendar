import {redirect} from "next/navigation";
import {getCurrentUser} from "@/lib/session";
import {prisma} from "@/lib/prisma";
import ChinaFestivalManager from "@/components/china-festival-manager";
export const dynamic="force-dynamic";
export default async function Page(){const user=await getCurrentUser();if(!user)redirect("/login?next=%2Fadmin%2Fchina-festivals");if(user.role!=="ADMIN")redirect("/calendar/2027");const rows=await prisma.chinaFestival.findMany({where:{country:"CN"},orderBy:[{sortOrder:"asc"},{name:"asc"}]});return <ChinaFestivalManager initial={rows.map(r=>({...r,dateRule:r.dateRule as any,createdAt:r.createdAt.toISOString(),updatedAt:r.updatedAt.toISOString()}))}/>;}
