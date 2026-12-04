import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { chinaFestivalInputSchema } from "@/lib/schemas/china-festival";
export const runtime="nodejs";
type Ctx={params:Promise<{id:string}>};
async function allowed(){return (await getCurrentUser())?.role==="ADMIN";}
export async function PATCH(req:Request,ctx:Ctx){if(!await allowed())return NextResponse.json({message:"无权访问"},{status:403});const {id}=await ctx.params;const body=await req.json().catch(()=>null);if(body&&typeof body==="object"&&"isActive" in body&&Object.keys(body).length===1&&typeof body.isActive==="boolean"){const row=await prisma.chinaFestival.updateMany({where:{id,country:"CN"},data:{isActive:body.isActive}});return row.count?NextResponse.json({success:true}):NextResponse.json({message:"节日不存在"},{status:404});}const parsed=chinaFestivalInputSchema.partial().safeParse(body);if(!parsed.success||!Object.keys(parsed.data??{}).length)return NextResponse.json({message:"更新数据不合法"},{status:422});try{return NextResponse.json(await prisma.chinaFestival.update({where:{id},data:parsed.data}));}catch{return NextResponse.json({message:"节日不存在或标识冲突"},{status:404});}}
export async function DELETE(_req:Request,ctx:Ctx){if(!await allowed())return NextResponse.json({message:"无权访问"},{status:403});const {id}=await ctx.params;const result=await prisma.chinaFestival.deleteMany({where:{id,country:"CN"}});return result.count?NextResponse.json({success:true}):NextResponse.json({message:"节日不存在"},{status:404});}
