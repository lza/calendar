import "dotenv/config";
import { randomUUID } from "node:crypto";
import { db, pool } from "../lib/db/client";
import { chinaFestival } from "../lib/db/schema";
import { validateDatabaseTarget } from "../lib/database-target";

const festivals = [
  ["yuan-dan","元旦",{type:"solar-fixed",month:1,day:1,offsetDays:0,durationDays:1},"公历新年"],
  ["chun-jie","春节",{type:"lunar-fixed",month:1,day:1,offsetDays:0,durationDays:1},"农历新年"],
  ["yuan-xiao","元宵节",{type:"lunar-fixed",month:1,day:15,offsetDays:0,durationDays:1},"上元节"],
  ["long-tai-tou","龙抬头",{type:"lunar-fixed",month:2,day:2,offsetDays:0,durationDays:1},"春龙节"],
  ["qing-ming","清明节",{type:"solar-term",term:"清明",offsetDays:0,durationDays:1},"二十四节气之一"],
  ["duan-wu","端午节",{type:"lunar-fixed",month:5,day:5,offsetDays:0,durationDays:1},""],
  ["qi-xi","七夕节",{type:"lunar-fixed",month:7,day:7,offsetDays:0,durationDays:1},"乞巧节"],
  ["zhong-yuan","中元节",{type:"lunar-fixed",month:7,day:15,offsetDays:0,durationDays:1},"盂兰盆节"],
  ["zhong-qiu","中秋节",{type:"lunar-fixed",month:8,day:15,offsetDays:0,durationDays:1},""],
  ["chong-yang","重阳节",{type:"lunar-fixed",month:9,day:9,offsetDays:0,durationDays:1},""],
  ["han-yi","寒衣节",{type:"lunar-fixed",month:10,day:1,offsetDays:0,durationDays:1},""],
  ["xia-yuan","下元节",{type:"lunar-fixed",month:10,day:15,offsetDays:0,durationDays:1},""],
  ["la-ba","腊八节",{type:"lunar-fixed",month:12,day:8,offsetDays:0,durationDays:1},""],
  ["xiao-nian-north","小年（北方）",{type:"lunar-fixed",month:12,day:23,offsetDays:0,durationDays:1},""],
  ["xiao-nian-south","小年（南方）",{type:"lunar-fixed",month:12,day:24,offsetDays:0,durationDays:1},""],
  ["chu-xi","除夕",{type:"lunar-last-day",month:12,offsetDays:0,durationDays:1},"腊月最后一天"],
] as const;

async function main() {
  validateDatabaseTarget(process.env, "seed-reference");
  const now = new Date();
  await db.transaction(async (tx) => {
    for (const [sortOrder, [key, name, dateRule, description]] of festivals.entries()) {
      await tx.insert(chinaFestival).values({
        id: randomUUID(), country: "CN", key, name, dateRule, dateRuleSchemaVersion: 1,
        description, sortOrder, updatedAt: now,
      }).onConflictDoUpdate({
        target: [chinaFestival.country, chinaFestival.key],
        set: { name, dateRule, dateRuleSchemaVersion: 1, description, sortOrder, updatedAt: now },
      });
    }
  });
  console.log(`中国节日初始化完成：${festivals.length} 条`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(async () => { await pool.end(); });
