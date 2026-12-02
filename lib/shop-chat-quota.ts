import { prisma } from "@/lib/prisma";
import { nextChatBudget } from "@/lib/shop-chat";

// One fixed private row; no schema change and no unbounded daily row creation.
export async function consumeChatBudget() {
  return prisma.$transaction(async tx => {
    await tx.setting.upsert({
      where: { key: "chatbot_pilot_budget_v1" },
      create: { key: "chatbot_pilot_budget_v1", value: "{}", group: "chatbot", public: false },
      update: { public: false },
    });
    const rows = await tx.$queryRaw<Array<{ value: string }>>`SELECT value FROM \`Setting\` WHERE \`key\` = 'chatbot_pilot_budget_v1' FOR UPDATE`;
    if (!rows.length) return false;
    let previous: unknown;
    try { previous = JSON.parse(rows[0].value); } catch { return false; }
    const next = nextChatBudget(previous);
    if (!next) return false;
    await tx.setting.update({ where: { key: "chatbot_pilot_budget_v1" }, data: { value: JSON.stringify(next) } });
    return true;
  }, { maxWait: 5000, timeout: 5000 });
}

// Fixed shared counter for anonymous requests; never create a row per visitor/IP.
export async function consumePublicChatBudget() {
  return prisma.$transaction(async tx => {
    await tx.setting.upsert({
      where: { key: "chatbot_public_requests_v1" },
      create: { key: "chatbot_public_requests_v1", value: "{}", group: "chatbot", public: false },
      update: { public: false },
    });
    const rows = await tx.$queryRaw<Array<{ value: string }>>`SELECT value FROM \`Setting\` WHERE \`key\` = 'chatbot_public_requests_v1' FOR UPDATE`;
    if (!rows.length) return false;
    let previous: unknown;
    try { previous = JSON.parse(rows[0].value); } catch { return false; }
    const next = nextChatBudget(previous, Date.now(), { day: 1000, minute: 60 });
    if (!next) return false;
    await tx.setting.update({ where: { key: "chatbot_public_requests_v1" }, data: { value: JSON.stringify(next) } });
    return true;
  }, { maxWait: 5000, timeout: 5000 });
}
