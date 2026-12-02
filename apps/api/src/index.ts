import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import { PrismaClient, PlanCode, PaymentProvider, PaymentStatus, SubscriptionStatus } from "@prisma/client";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { env } from "./config.js";
import { verifyTelegramInitData, telegramApi } from "./telegram.js";
import { createMarzbanUser } from "./marzban.js";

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

async function provisionSubscription(input: {
  userId: string;
  telegramId: bigint;
  plan: PlanKey;
  months: Months;
  startsAt?: Date;
}) {
  const start = input.startsAt ?? new Date();
  const expiresAt = new Date(start.getTime() + input.months * 30 * DAY);
  const username = `sh${input.telegramId.toString()}_${randomBytes(4).toString("hex")}`.slice(0, 32);

  const provisioned = await createMarzbanUser({
    username,
    expiresAt,
    dataLimitBytes: DAILY_TRAFFIC_BYTES
  });

  return prisma.subscription.create({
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
    where: { ownerId: userId, status: SubscriptionStatus.ACTIVE },
    orderBy: { expiresAt: "desc" }
  });
  return { user, subscription };
});

app.post("/api/trial/activate", { preHandler: auth }, async (request, reply) => {
  const userId = getUserId(request);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

  if (user.trialActivatedAt) {
    return reply.code(409).send({ error: "Пробный период уже использован" });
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

app.post("/api/payments/stars/invoice", { preHandler: auth }, async (request, reply) => {
  const parsed = z.object({
    plan: z.enum(["BASIC", "DUO", "FAMILY"]),
    months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)])
  }).safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: "Invalid plan or period" });

  const userId = getUserId(request);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const { plan, months } = parsed.data;

  let amountStars: number;
  try {
    amountStars = starsPrice(plan, months);
  } catch (error) {
    request.log.error({ err: error }, "Stars price is missing");
    return reply.code(503).send({ error: "Оплата пока не настроена для этого тарифа." });
  }

  const payload = randomUUID();
  const payment = await prisma.payment.create({
    data: {
      userId,
      provider: PaymentProvider.TELEGRAM_STARS,
      status: PaymentStatus.PENDING,
      plan: plan as PlanCode,
      months,
      amountRub: planPrice(plan, months),
      amountStars,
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

  const successfulPayment = update.message?.successful_payment;
  if (successfulPayment) {
    const payment = await prisma.payment.findUnique({
      where: { invoicePayload: successfulPayment.invoice_payload },
      include: { user: true }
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
          await prisma.payment.update({
            where: { id: payment.id },
            data: { subscriptionId: subscription.id }
          });
        } catch (error) {
          request.log.error({ err: error, paymentId: payment.id }, "Payment received but VPN provisioning failed");
        }
      }
    }
  }

  return { ok: true };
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
