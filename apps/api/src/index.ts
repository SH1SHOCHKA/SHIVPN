import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import { PrismaClient, PlanCode, PaymentProvider, PaymentStatus, SubscriptionStatus, FamilyMemberStatus } from "@prisma/client";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "./config.js";
import { verifyTelegramInitData, telegramApi } from "./telegram.js";
import { createMarzbanUser, updateMarzbanUserExpiry, disableMarzbanUser } from "./marzban.js";

Object.defineProperty(BigInt.prototype, "toJSON", {
  value(this: bigint) { return this.toString(); },
  configurable: true
});

const prisma = new PrismaClient();
const app = Fastify({ logger: true });

const DAY = 24 * 60 * 60 * 1000;
const DAILY_TRAFFIC_BYTES = 50n * 1024n * 1024n * 1024n;

const plans = {
  BASIC: {
    title: "Базовый",
    seats: 1,
    devicesPerSeat: 3,
    prices: { 1: 199, 3: 183, 6: 165, 12: 149 },
    discounts: { 1: 0, 3: 8, 6: 17, 12: 25 }
  },
  DUO: {
    title: "На двоих",
    seats: 2,
    devicesPerSeat: 3,
    prices: { 1: 329, 3: 297, 6: 275, 12: 246 },
    discounts: { 1: 0, 3: 9, 6: 16, 12: 25 }
  },
  FAMILY: {
    title: "Семейный",
    seats: 5,
    devicesPerSeat: 6,
    prices: { 1: 499, 3: 463, 6: 415, 12: 374 },
    discounts: { 1: 0, 3: 7, 6: 16, 12: 25 }
  }
} as const;

type PlanKey = keyof typeof plans;
type Months = 1 | 3 | 6 | 12;

function planPrice(plan: PlanKey, months: Months): number {
  return plans[plan].prices[months] * months;
}

function starsPrice(plan: PlanKey, months: Months): number {
  const key = `STARS_${plan}_${months}`;
  const value = Number(process.env[key] ?? 0);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Telegram Stars price is not configured: ${key}`);
  }
  return value;
}

function randomCode(length = 10): string {
  return randomBytes(8).toString("base64url").slice(0, length).toUpperCase();
}

async function auth(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
  } catch {
    return reply.code(401).send({ error: "Unauthorized" });
  }
}

function getUserId(request: FastifyRequest): string {
  return (request.user as { userId: string }).userId;
}

async function adminAuth(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
  } catch {
    return reply.code(401).send({ error: "Unauthorized" });
  }
  const user = await prisma.user.findUnique({
    where: { id: getUserId(request) },
    select: { telegramId: true }
  });
  const allowed = env.ADMIN_TELEGRAM_IDS.split(",").map((id) => id.trim()).filter(Boolean);
  if (!user || !allowed.includes(user.telegramId.toString())) {
    return reply.code(403).send({ error: "Forbidden" });
  }
}

async function provisionSubscription(input: {
  userId: string;
  telegramId: bigint;
  plan: PlanKey;
  months: Months;
  startsAt?: Date;
}) {
  const start = input.startsAt ?? new Date();
  const account = await prisma.user.findUniqueOrThrow({ where: { id: input.userId } });
  const bonusDays = account.bonusDaysBalance;
  const existing = await prisma.subscription.findFirst({
    where: {
      ownerId: input.userId,
      status: SubscriptionStatus.ACTIVE,
      expiresAt: { gt: start }
    },
    include: { members: { where: { status: FamilyMemberStatus.ACTIVE } } },
    orderBy: { expiresAt: "desc" }
  });

  if (existing) {
    if (plans[input.plan].seats < existing.members.length + 1) {
      throw new Error("Selected plan has fewer seats than the current family membership");
    }
    const baseExpiry = existing.expiresAt && existing.expiresAt > start ? existing.expiresAt : start;
    const expiresAt = new Date(baseExpiry.getTime() + (input.months * 30 + bonusDays) * DAY);
    if (existing.marzbanUsername) {
      await updateMarzbanUserExpiry(existing.marzbanUsername, expiresAt);
    }
    for (const member of existing.members) {
      if (member.marzbanUsername) await updateMarzbanUserExpiry(member.marzbanUsername, expiresAt);
    }
    const updated = await prisma.subscription.update({
      where: { id: existing.id },
      data: {
        plan: input.plan as PlanCode,
        status: SubscriptionStatus.ACTIVE,
        expiresAt,
        seats: plans[input.plan].seats,
        devicesPerSeat: plans[input.plan].devicesPerSeat,
        dailyTrafficBytes: DAILY_TRAFFIC_BYTES
      }
    });
    if (bonusDays > 0) {
      await prisma.user.update({ where: { id: input.userId }, data: { bonusDaysBalance: 0 } });
    }
    return updated;
  }

  const expiresAt = new Date(start.getTime() + (input.months * 30 + bonusDays) * DAY);
  const username = `sh${input.telegramId.toString()}_${randomBytes(4).toString("hex")}`.slice(0, 32);
  const provisioned = await createMarzbanUser({
    username,
    expiresAt,
    dataLimitBytes: DAILY_TRAFFIC_BYTES
  });
  const subscription = await prisma.subscription.create({
    data: {
      ownerId: input.userId,
      plan: input.plan as PlanCode,
      status: SubscriptionStatus.ACTIVE,
      startsAt: start,
      expiresAt,
      seats: plans[input.plan].seats,
      devicesPerSeat: plans[input.plan].devicesPerSeat,
      dailyTrafficBytes: DAILY_TRAFFIC_BYTES,
      marzbanUsername: provisioned.username,
      subscriptionUrl: provisioned.subscriptionUrl
    }
  });
  if (bonusDays > 0) {
    await prisma.user.update({ where: { id: input.userId }, data: { bonusDaysBalance: 0 } });
  }
  return subscription;
}

app.register(helmet);
app.register(cors, {
  origin: env.MINI_APP_URL ? [env.MINI_APP_URL] : false,
  credentials: true
});
app.register(jwt, { secret: env.JWT_SECRET });

app.get("/health", async () => ({ ok: true, service: "shivpn-api" }));

app.get("/api/plans", async () => ({
  plans: Object.entries(plans).map(([code, plan]) => ({
    code,
    ...plan,
    periods: ([1, 3, 6, 12] as Months[]).map((months) => ({
      months,
      monthlyRub: plan.prices[months],
      totalRub: planPrice(code as PlanKey, months),
      discountPercent: plan.discounts[months]
    }))
  }))
}));

app.post("/api/auth/telegram", async (request, reply) => {
  const body = z.object({ initData: z.string().min(1) }).safeParse(request.body);
  if (!body.success) return reply.code(400).send({ error: "initData is required" });

  try {
    const tgUser = verifyTelegramInitData(body.data.initData, env.TELEGRAM_BOT_TOKEN);
    const telegramId = BigInt(tgUser.id);
    let user = await prisma.user.findUnique({ where: { telegramId } });

    if (!user) {
      user = await prisma.user.create({
        data: {
          telegramId,
          username: tgUser.username,
          firstName: tgUser.first_name,
          lastName: tgUser.last_name,
          photoUrl: tgUser.photo_url,
          referralCode: randomCode()
        }
      });
    } else {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          username: tgUser.username,
          firstName: tgUser.first_name,
          lastName: tgUser.last_name,
          photoUrl: tgUser.photo_url
        }
      });
    }

    const token = app.jwt.sign({ userId: user.id }, { expiresIn: "7d" });
    return { token, user: { id: user.id, username: user.username, firstName: user.firstName } };
  } catch (error) {
    request.log.warn({ err: error }, "Telegram authentication failed");
    return reply.code(401).send({ error: "Telegram authentication failed" });
  }
});

app.get("/api/me", { preHandler: auth }, async (request) => {
  const userId = getUserId(request);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      firstName: true,
      lastName: true,
      photoUrl: true,
      email: true,
      referralCode: true,
      trialActivatedAt: true
    }
  });
  const subscription = await prisma.subscription.findFirst({
    where: { ownerId: userId, status: SubscriptionStatus.ACTIVE, expiresAt: { gt: new Date() } },
    orderBy: { expiresAt: "desc" }
  });
  const familyMembership = await prisma.familyMember.findFirst({
    where: { userId, status: FamilyMemberStatus.ACTIVE },
    include: { subscription: true }
  });
  return { user, subscription, familyMembership };
});


app.get("/api/referrals/me", { preHandler: auth }, async (request) => {
  const userId = getUserId(request);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const referrals = await prisma.referral.findMany({
    where: { inviterId: userId },
    include: { invitee: { select: { username: true, firstName: true, createdAt: true } } },
    orderBy: { createdAt: "desc" }
  });
  const shareUrl = env.TELEGRAM_BOT_USERNAME
    ? `https://t.me/${env.TELEGRAM_BOT_USERNAME}?startapp=ref_${user.referralCode}`
    : null;
  return { referralCode: user.referralCode, shareUrl, referrals };
});

app.post("/api/referrals/apply", { preHandler: auth }, async (request, reply) => {
  const parsed = z.object({ code: z.string().trim().min(4).max(64) }).safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: "Некорректный реферальный код" });

  const userId = getUserId(request);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.referredById || await prisma.referral.findUnique({ where: { inviteeId: userId } })) {
    return reply.code(409).send({ error: "Реферальный код уже применён" });
  }
  const hasPaid = await prisma.payment.findFirst({
    where: { userId, status: PaymentStatus.PAID }
  });
  if (hasPaid) return reply.code(409).send({ error: "Код можно применить только до первой покупки" });

  const inviter = await prisma.user.findUnique({ where: { referralCode: parsed.data.code.toUpperCase() } });
  if (!inviter || inviter.id === userId) {
    return reply.code(400).send({ error: "Реферальный код не найден" });
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { referredById: inviter.id } }),
    prisma.referral.create({ data: { inviterId: inviter.id, inviteeId: userId } })
  ]);
  return { ok: true };
});

app.get("/api/family", { preHandler: auth }, async (request) => {
  const userId = getUserId(request);
  const owned = await prisma.subscription.findFirst({
    where: { ownerId: userId, status: SubscriptionStatus.ACTIVE, expiresAt: { gt: new Date() } },
    include: { members: { where: { status: FamilyMemberStatus.ACTIVE }, include: { user: { select: { username: true, firstName: true } } } }, familyInvite: true },
    orderBy: { expiresAt: "desc" }
  });
  const joined = await prisma.familyMember.findFirst({
    where: { userId, status: FamilyMemberStatus.ACTIVE },
    include: { subscription: { include: { owner: { select: { username: true, firstName: true } } } } }
  });
  return { owned, joined };
});

app.post("/api/family/invite", { preHandler: auth }, async (request, reply) => {
  const userId = getUserId(request);
  const subscription = await prisma.subscription.findFirst({
    where: { ownerId: userId, status: SubscriptionStatus.ACTIVE, expiresAt: { gt: new Date() } },
    orderBy: { expiresAt: "desc" }
  });
  if (!subscription || subscription.seats < 2) {
    return reply.code(409).send({ error: "Для семейного приглашения нужен тариф «На двоих» или «Семейный»" });
  }

  const invite = await prisma.familyInvite.upsert({
    where: { subscriptionId: subscription.id },
    create: { subscriptionId: subscription.id, createdById: userId, code: randomCode(), active: true },
    update: { active: true }
  });
  return { code: invite.code };
});


app.delete("/api/family/members/:memberId", { preHandler: auth }, async (request, reply) => {
  const parsed = z.object({ memberId: z.string().min(1) }).safeParse(request.params);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid member id" });
  const userId = getUserId(request);
  const member = await prisma.familyMember.findFirst({
    where: {
      id: parsed.data.memberId,
      status: FamilyMemberStatus.ACTIVE,
      subscription: { ownerId: userId }
    }
  });
  if (!member) return reply.code(404).send({ error: "Участник семьи не найден" });

  try {
    if (member.marzbanUsername) await disableMarzbanUser(member.marzbanUsername);
    await prisma.familyMember.update({
      where: { id: member.id },
      data: { status: FamilyMemberStatus.REMOVED }
    });
    return { ok: true };
  } catch (error) {
    request.log.error({ err: error, memberId: member.id }, "Could not remove family member");
    return reply.code(503).send({ error: "Не удалось отключить участника. Попробуйте позже." });
  }
});

app.post("/api/family/join", { preHandler: auth }, async (request, reply) => {
  const parsed = z.object({ code: z.string().trim().min(4).max(64) }).safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: "Введите код приглашения" });

  const userId = getUserId(request);
  const invite = await prisma.familyInvite.findUnique({
    where: { code: parsed.data.code.toUpperCase() },
    include: { subscription: true }
  });
  if (!invite || !invite.active || invite.subscription.status !== SubscriptionStatus.ACTIVE ||
      !invite.subscription.expiresAt || invite.subscription.expiresAt <= new Date()) {
    return reply.code(404).send({ error: "Приглашение недействительно или подписка закончилась" });
  }
  if (invite.createdById === userId) return reply.code(400).send({ error: "Нельзя вступить в собственную семью" });

  const existing = await prisma.familyMember.findUnique({
    where: { subscriptionId_userId: { subscriptionId: invite.subscriptionId, userId } }
  });
  if (existing?.status === FamilyMemberStatus.ACTIVE) {
    return reply.code(409).send({ error: "Вы уже состоите в этой семье" });
  }

  const otherFamilyMembership = await prisma.familyMember.findFirst({
    where: { userId, status: FamilyMemberStatus.ACTIVE, subscriptionId: { not: invite.subscriptionId } }
  });
  if (otherFamilyMembership) {
    return reply.code(409).send({ error: "Вы уже состоите в другой семье" });
  }

  const membersCount = await prisma.familyMember.count({
    where: { subscriptionId: invite.subscriptionId, status: FamilyMemberStatus.ACTIVE }
  });
  if (membersCount >= invite.subscription.seats - 1) {
    return reply.code(409).send({ error: "В семье больше нет свободных мест" });
  }

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const member = existing
    ? await prisma.familyMember.update({ where: { id: existing.id }, data: { status: FamilyMemberStatus.ACTIVE } })
    : await prisma.familyMember.create({ data: { subscriptionId: invite.subscriptionId, userId } });

  try {
    const username = `sh${user.telegramId.toString()}_${randomBytes(4).toString("hex")}`.slice(0, 32);
    const provisioned = await createMarzbanUser({
      username,
      expiresAt: invite.subscription.expiresAt,
      dataLimitBytes: invite.subscription.dailyTrafficBytes
    });
    const updatedMember = await prisma.familyMember.update({
      where: { id: member.id },
      data: { marzbanUsername: provisioned.username, subscriptionUrl: provisioned.subscriptionUrl }
    });
    return { member: updatedMember };
  } catch (error) {
    await prisma.familyMember.delete({ where: { id: member.id } });
    request.log.error({ err: error }, "Family member provisioning failed");
    return reply.code(503).send({ error: "Не удалось выдать доступ. Попробуйте позже." });
  }
});

app.post("/api/promo/validate", { preHandler: auth }, async (request, reply) => {
  const parsed = z.object({ code: z.string().trim().min(1).max(64) }).safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: "Введите промокод" });
  const promo = await prisma.promoCode.findUnique({ where: { code: parsed.data.code.toUpperCase() } });
  const now = new Date();
  if (!promo || !promo.active || (promo.startsAt && promo.startsAt > now) ||
      (promo.expiresAt && promo.expiresAt <= now) ||
      (promo.maxRedemptions !== null && promo.redeemedCount >= promo.maxRedemptions)) {
    return reply.code(404).send({ error: "Промокод недействителен" });
  }
  const userId = getUserId(request);
  const used = await prisma.promoRedemption.findUnique({
    where: { promoCodeId_userId: { promoCodeId: promo.id, userId } }
  });
  if (used) return reply.code(409).send({ error: "Вы уже использовали этот промокод" });
  return { code: promo.code, discountPercent: promo.discountPercent, bonusDays: promo.bonusDays };
});

app.post("/api/trial/activate", { preHandler: auth }, async (request, reply) => {
  const userId = getUserId(request);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

  if (user.trialActivatedAt) {
    return reply.code(409).send({ error: "Пробный период уже использован" });
  }
  const hasExistingAccess = await prisma.subscription.findFirst({
    where: { ownerId: userId, status: SubscriptionStatus.ACTIVE, expiresAt: { gt: new Date() } }
  });
  const hasFamilyAccess = await prisma.familyMember.findFirst({
    where: { userId, status: FamilyMemberStatus.ACTIVE, subscription: { status: SubscriptionStatus.ACTIVE, expiresAt: { gt: new Date() } } }
  });
  const hasPaidOrder = await prisma.payment.findFirst({
    where: { userId, status: PaymentStatus.PAID }
  });
  if (hasExistingAccess || hasFamilyAccess || hasPaidOrder) {
    return reply.code(409).send({ error: "Пробный период доступен только до первой покупки" });
  }

  const claim = await prisma.user.updateMany({
    where: { id: userId, trialActivatedAt: null },
    data: { trialActivatedAt: new Date() }
  });
  if (claim.count !== 1) return reply.code(409).send({ error: "Пробный период уже использован" });

  try {
    const start = new Date();
    const expiresAt = new Date(start.getTime() + 3 * DAY);
    const username = `sh${user.telegramId.toString()}_${randomBytes(4).toString("hex")}`.slice(0, 32);
    const provisioned = await createMarzbanUser({
      username,
      expiresAt,
      dataLimitBytes: DAILY_TRAFFIC_BYTES
    });
    const subscription = await prisma.subscription.create({
      data: {
        ownerId: userId,
        plan: PlanCode.BASIC,
        status: SubscriptionStatus.ACTIVE,
        startsAt: start,
        expiresAt,
        seats: 1,
        devicesPerSeat: 3,
        dailyTrafficBytes: DAILY_TRAFFIC_BYTES,
        marzbanUsername: provisioned.username,
        subscriptionUrl: provisioned.subscriptionUrl
      }
    });
    return { subscription };
  } catch (error) {
    await prisma.user.update({ where: { id: userId }, data: { trialActivatedAt: null } });
    request.log.error({ err: error }, "Trial provisioning failed");
    return reply.code(503).send({ error: "Не удалось активировать пробный период. Попробуйте позже." });
  }
});


app.get("/api/payments/:paymentId", { preHandler: auth }, async (request, reply) => {
  const parsed = z.object({ paymentId: z.string().min(1) }).safeParse(request.params);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid payment id" });
  const payment = await prisma.payment.findFirst({
    where: { id: parsed.data.paymentId, userId: getUserId(request) },
    include: { subscription: { select: { expiresAt: true, subscriptionUrl: true, plan: true } } }
  });
  if (!payment) return reply.code(404).send({ error: "Платёж не найден" });
  return {
    id: payment.id,
    status: payment.status,
    amountStars: payment.amountStars,
    subscription: payment.subscription
  };
});

app.post("/api/payments/stars/invoice", { preHandler: auth }, async (request, reply) => {
  const parsed = z.object({
    plan: z.enum(["BASIC", "DUO", "FAMILY"]),
    months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]),
    promoCode: z.string().trim().min(1).max(64).optional()
  }).safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid plan or period" });

  const userId = getUserId(request);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const { plan, months } = parsed.data;
  const activeSubscription = await prisma.subscription.findFirst({
    where: { ownerId: userId, status: SubscriptionStatus.ACTIVE, expiresAt: { gt: new Date() } },
    include: { members: { where: { status: FamilyMemberStatus.ACTIVE } } },
    orderBy: { expiresAt: "desc" }
  });
  if (activeSubscription && plans[plan].seats < activeSubscription.members.length + 1) {
    return reply.code(409).send({ error: "Сначала удалите участников семьи или выберите тариф с достаточным количеством мест." });
  }

  let baseStars;
  try {
    baseStars = starsPrice(plan, months);
  } catch (error) {
    request.log.error({ err: error }, "Stars price is missing");
    return reply.code(503).send({ error: "Оплата пока не настроена для этого тарифа." });
  }

  let promo = null;
  if (parsed.data.promoCode) {
    promo = await prisma.promoCode.findUnique({
      where: { code: parsed.data.promoCode.toUpperCase() }
    });
    const now = new Date();
    if (!promo || !promo.active || (promo.startsAt && promo.startsAt > now) ||
        (promo.expiresAt && promo.expiresAt <= now) ||
        (promo.maxRedemptions !== null && promo.redeemedCount >= promo.maxRedemptions)) {
      return reply.code(400).send({ error: "Промокод недействителен" });
    }
    const used = await prisma.promoRedemption.findUnique({
      where: { promoCodeId_userId: { promoCodeId: promo.id, userId } }
    });
    if (used) return reply.code(409).send({ error: "Вы уже использовали этот промокод" });
  }

  const discount = promo?.discountPercent ?? 0;
  const amountStars = Math.max(1, Math.round(baseStars * (100 - discount) / 100));
  const amountRub = Math.round(planPrice(plan, months) * (100 - discount) / 100);
  const payload = randomUUID();
  const payment = await prisma.payment.create({
    data: {
      userId,
      provider: PaymentProvider.TELEGRAM_STARS,
      status: PaymentStatus.PENDING,
      plan: plan as PlanCode,
      months,
      amountRub,
      amountStars,
      promoCodeId: promo?.id,
      invoicePayload: payload
    }
  });

  try {
    const invoiceUrl = await telegramApi<string>(env.TELEGRAM_BOT_TOKEN, "createInvoiceLink", {
      title: `SHIVPN — ${plans[plan].title}`,
      description: `VPN-подписка на ${months} мес.`,
      payload,
      provider_token: "",
      currency: "XTR",
      prices: [{ label: `SHIVPN ${plans[plan].title}`, amount: amountStars }]
    });
    return { paymentId: payment.id, invoiceUrl };
  } catch (error) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: PaymentStatus.FAILED }
    });
    request.log.error({ err: error }, "Could not create Telegram Stars invoice");
    return reply.code(502).send({ error: "Не удалось создать счёт Telegram Stars" });
  }
});

app.post("/api/telegram/webhook", async (request, reply) => {
  const secret = request.headers["x-telegram-bot-api-secret-token"];
  if (secret !== env.TELEGRAM_WEBHOOK_SECRET) {
    return reply.code(401).send({ error: "Invalid webhook secret" });
  }

  const update = request.body as {
    pre_checkout_query?: {
      id: string;
      from: { id: number };
      currency: string;
      total_amount: number;
      invoice_payload: string;
    };
    message?: {
      from?: { id: number };
      chat?: { id: number };
      text?: string;
      successful_payment?: {
        currency: string;
        total_amount: number;
        invoice_payload: string;
        telegram_payment_charge_id: string;
        provider_payment_charge_id?: string;
      };
    };
  };

  if (update.pre_checkout_query) {
    const query = update.pre_checkout_query;
    const pending = await prisma.payment.findUnique({
      where: { invoicePayload: query.invoice_payload },
      include: { user: true }
    });
    const valid = Boolean(
      pending &&
      pending.status === PaymentStatus.PENDING &&
      pending.provider === PaymentProvider.TELEGRAM_STARS &&
      pending.amountStars === query.total_amount &&
      query.currency === "XTR" &&
      pending.user.telegramId === BigInt(query.from.id)
    );

    await telegramApi(env.TELEGRAM_BOT_TOKEN, "answerPreCheckoutQuery", {
      pre_checkout_query_id: query.id,
      ok: valid,
      ...(!valid ? { error_message: "Счёт недействителен или уже обработан. Создайте новый заказ." } : {})
    });
  }

  const message = update.message;
  if (message?.text && message.chat) {
    if (message.text.startsWith("/start")) {
      const replyMarkup = env.MINI_APP_URL
        ? { inline_keyboard: [[{ text: "Открыть SHIVPN", web_app: { url: env.MINI_APP_URL } }]] }
        : undefined;
      await telegramApi(env.TELEGRAM_BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: "Добро пожаловать в SHIVPN! Откройте Mini App, чтобы выбрать тариф и управлять подпиской.",
        ...(replyMarkup ? { reply_markup: replyMarkup } : {})
      });
    } else if (message.text.startsWith("/paysupport")) {
      const contact = env.SUPPORT_USERNAME
        ? `Напишите в поддержку: @${env.SUPPORT_USERNAME.replace(/^@/, "")}`
        : "Откройте раздел «Настройки → Помощь» в Mini App, чтобы связаться с поддержкой.";
      await telegramApi(env.TELEGRAM_BOT_TOKEN, "sendMessage", {
        chat_id: message.chat.id,
        text: `Поддержка платежей SHIVPN. ${contact}`
      });
    }
  }

  const successfulPayment = update.message?.successful_payment;
  if (successfulPayment) {
    const payment = await prisma.payment.findUnique({
      where: { invoicePayload: successfulPayment.invoice_payload },
      include: { user: true, promoCode: true }
    });
    const telegramSenderId = update.message?.from?.id;
    const validPayment = Boolean(
      payment &&
      payment.status === PaymentStatus.PENDING &&
      payment.provider === PaymentProvider.TELEGRAM_STARS &&
      successfulPayment.currency === "XTR" &&
      payment.amountStars === successfulPayment.total_amount &&
      telegramSenderId !== undefined &&
      payment.user.telegramId === BigInt(telegramSenderId)
    );

    if (validPayment && payment) {
      const updated = await prisma.payment.updateMany({
        where: { id: payment.id, status: PaymentStatus.PENDING },
        data: {
          status: PaymentStatus.PAID,
          telegramChargeId: successfulPayment.telegram_payment_charge_id,
          providerChargeId: successfulPayment.provider_payment_charge_id,
          paidAt: new Date()
        }
      });

      if (updated.count === 1) {
        try {
          const subscription = await provisionSubscription({
            userId: payment.userId,
            telegramId: payment.user.telegramId,
            plan: payment.plan as PlanKey,
            months: payment.months as Months
          });

          let friendBonusDays = payment.promoCode?.bonusDays ?? 0;
          const referral = await prisma.referral.findUnique({ where: { inviteeId: payment.userId } });
          const inviterBonusByMonths: Record<number, number> = { 1: 15, 3: 45, 6: 60, 12: 60 };
          const inviterBonusDays = referral && !referral.qualifiedAt
            ? inviterBonusByMonths[payment.months] ?? 0
            : 0;
          if (referral && !referral.qualifiedAt) friendBonusDays += 7;

          if (friendBonusDays > 0 && subscription.marzbanUsername && subscription.expiresAt) {
            const newExpiry = new Date(subscription.expiresAt.getTime() + friendBonusDays * DAY);
            await updateMarzbanUserExpiry(subscription.marzbanUsername, newExpiry);
            await prisma.subscription.update({
              where: { id: subscription.id },
              data: { expiresAt: newExpiry }
            });
          }

          if (payment.promoCodeId) {
            await prisma.$transaction([
              prisma.promoRedemption.create({
                data: { promoCodeId: payment.promoCodeId, userId: payment.userId }
              }),
              prisma.promoCode.update({
                where: { id: payment.promoCodeId },
                data: { redeemedCount: { increment: 1 } }
              })
            ]);
          }

          if (referral && !referral.qualifiedAt) {
            const inviterSubscription = await prisma.subscription.findFirst({
              where: {
                ownerId: referral.inviterId,
                status: SubscriptionStatus.ACTIVE,
                expiresAt: { gt: new Date() }
              },
              include: { members: { where: { status: FamilyMemberStatus.ACTIVE } } },
              orderBy: { expiresAt: "desc" }
            });

            if (inviterSubscription?.marzbanUsername && inviterSubscription.expiresAt) {
              const baseExpiry = inviterSubscription.expiresAt > new Date()
                ? inviterSubscription.expiresAt
                : new Date();
              const newExpiry = new Date(baseExpiry.getTime() + inviterBonusDays * DAY);
              await updateMarzbanUserExpiry(inviterSubscription.marzbanUsername, newExpiry);
              await prisma.subscription.update({
                where: { id: inviterSubscription.id },
                data: { expiresAt: newExpiry }
              });
              for (const member of inviterSubscription.members) {
                if (member.marzbanUsername) await updateMarzbanUserExpiry(member.marzbanUsername, newExpiry);
              }
            } else {
              await prisma.user.update({
                where: { id: referral.inviterId },
                data: { bonusDaysBalance: { increment: inviterBonusDays } }
              });
            }

            await prisma.referral.update({
              where: { id: referral.id },
              data: {
                qualifiedAt: new Date(),
                inviterBonusDays,
                inviteeBonusDays: 7
              }
            });
          }

          await prisma.payment.update({
            where: { id: payment.id },
            data: { subscriptionId: subscription.id }
          });
          const chatId = update.message?.chat?.id;
          if (chatId && subscription.subscriptionUrl) {
            await telegramApi(env.TELEGRAM_BOT_TOKEN, "sendMessage", {
              chat_id: chatId,
              text: `Оплата SHIVPN прошла успешно! Ваша ссылка на VPN-подписку:\\n\\n${subscription.subscriptionUrl}`
            });
          }
        } catch (error) {
          request.log.error({ err: error, paymentId: payment.id }, "Payment received but VPN provisioning failed");
        }
      }
    }
  }

  return { ok: true };
});


app.post("/api/admin/promos", { preHandler: adminAuth }, async (request, reply) => {
  const parsed = z.object({
    code: z.string().trim().min(3).max(64).regex(/^[A-Za-z0-9_-]+$/),
    discountPercent: z.number().int().min(0).max(90).default(0),
    bonusDays: z.number().int().min(0).max(365).default(0),
    maxRedemptions: z.number().int().positive().optional(),
    expiresAt: z.string().datetime().optional()
  }).safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid promo code settings" });

  try {
    const promo = await prisma.promoCode.create({
      data: {
        code: parsed.data.code.toUpperCase(),
        discountPercent: parsed.data.discountPercent,
        bonusDays: parsed.data.bonusDays,
        maxRedemptions: parsed.data.maxRedemptions,
        expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null
      }
    });
    return reply.code(201).send({ promo });
  } catch {
    return reply.code(409).send({ error: "Промокод с таким кодом уже существует" });
  }
});

app.get("/api/admin/payments", { preHandler: adminAuth }, async () => {
  return prisma.payment.findMany({
    include: { user: { select: { telegramId: true, username: true } }, subscription: true },
    orderBy: { createdAt: "desc" },
    take: 100
  });
});

app.post("/api/admin/payments/:paymentId/retry-provision", { preHandler: adminAuth }, async (request, reply) => {
  const parsed = z.object({ paymentId: z.string().min(1) }).safeParse(request.params);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid payment id" });
  const payment = await prisma.payment.findUnique({
    where: { id: parsed.data.paymentId },
    include: { user: true }
  });
  if (!payment || payment.status !== PaymentStatus.PAID || payment.subscriptionId) {
    return reply.code(409).send({ error: "Платёж не найден или уже обработан" });
  }

  try {
    const subscription = await provisionSubscription({
      userId: payment.userId,
      telegramId: payment.user.telegramId,
      plan: payment.plan as PlanKey,
      months: payment.months as Months
    });
    await prisma.payment.update({
      where: { id: payment.id },
      data: { subscriptionId: subscription.id }
    });
    return { ok: true, subscription };
  } catch (error) {
    request.log.error({ err: error, paymentId: payment.id }, "Manual provisioning retry failed");
    return reply.code(503).send({ error: "Provisioning failed again" });
  }
});

app.setErrorHandler((error, request, reply) => {
  request.log.error({ err: error }, "Unhandled request error");
  reply.code(500).send({ error: "Internal server error" });
});

const start = async () => {
  try {
    await app.listen({ port: env.PORT, host: env.HOST });
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
};

process.on("SIGINT", async () => {
  await app.close();
  await prisma.$disconnect();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  await app.close();
  await prisma.$disconnect();
  process.exit(0);
});

void start();
