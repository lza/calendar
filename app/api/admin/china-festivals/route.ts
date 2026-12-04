import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { chinaFestivalInputSchema } from "@/lib/schemas/china-festival";
export const runtime="nodejs";
async function admin(){const user=await getCurrentUser();return user?.role==="ADMIN"?user:null;}
export async function GET(){if(!await admin())return NextResponse.json({message:"无权访问"},{status:403});const rows=await prisma.chinaFestival.findMany({where:{country:"CN"},orderBy:[{sortOrder:"asc"},{name:"asc"}]});return NextResponse.json(rows);}
export async function POST(req:Request){if(!await admin())return NextResponse.json({message:"无权访问"},{status:403});const parsed=chinaFestivalInputSchema.safeParse(await req.json().catch(()=>null));if(!parsed.success)return NextResponse.json({message:"节日数据不合法",issues:parsed.error.issues},{status:422});try{const row=await prisma.chinaFestival.create({data:{...parsed.data,country:"CN"}});return NextResponse.json(row,{status:201});}catch{return NextResponse.json({message:"节日标识已存在或保存失败"},{status:409});}}
