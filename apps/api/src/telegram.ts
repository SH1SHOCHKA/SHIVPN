import { createHmac, timingSafeEqual } from "node:crypto";

export type TelegramWebAppUser = {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
};

export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = 86_400
): TelegramWebAppUser {
  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");
  const authDate = Number(params.get("auth_date"));
  const userRaw = params.get("user");

  if (!receivedHash || !Number.isFinite(authDate) || !userRaw) {
    throw new Error("Invalid Telegram initData");
  }

  if (Math.abs(Math.floor(Date.now() / 1000) - authDate) > maxAgeSeconds) {
    throw new Error("Telegram initData has expired");
  }

  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expectedHash = createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  const received = Buffer.from(receivedHash, "hex");
  const expected = Buffer.from(expectedHash, "hex");

  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw new Error("Telegram initData signature is invalid");
  }

  const user = JSON.parse(userRaw) as TelegramWebAppUser;
  if (!Number.isSafeInteger(user.id) || user.id <= 0 || !user.first_name) {
    throw new Error("Invalid Telegram user payload");
  }

  return user;
}

export async function telegramApi<T>(
  botToken: string,
  method: string,
  payload: Record<string, unknown>
): Promise<T> {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });

  const result = (await response.json()) as {
    ok: boolean;
    result?: T;
    description?: string;
  };

  if (!response.ok || !result.ok || result.result === undefined) {
    throw new Error(result.description ?? `Telegram API error: ${method}`);
  }

  return result.result;
}
