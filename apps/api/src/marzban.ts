import { env, parseJsonEnv } from "./config.js";

type MarzbanToken = { access_token: string; token_type: string };
type MarzbanUser = {
  username: string;
  subscription_url?: string | null;
  expire?: number | null;
  status?: string;
};

let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (!env.MARZBAN_BASE_URL || !env.MARZBAN_USERNAME || !env.MARZBAN_PASSWORD) {
    throw new Error("Marzban is not configured");
  }

  if (cachedToken && cachedToken.expiresAt > Date.now() + 30_000) {
    return cachedToken.value;
  }

  const body = new URLSearchParams({
    username: env.MARZBAN_USERNAME,
    password: env.MARZBAN_PASSWORD
  });

  const response = await fetch(`${env.MARZBAN_BASE_URL}/api/admin/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body
  });

  if (!response.ok) {
    throw new Error(`Marzban authentication failed (${response.status})`);
  }

  const data = (await response.json()) as MarzbanToken;
  cachedToken = {
    value: data.access_token,
    expiresAt: Date.now() + 20 * 60 * 1000
  };
  return data.access_token;
}

export async function createMarzbanUser(input: {
  username: string;
  expiresAt: Date;
  dataLimitBytes: bigint;
}): Promise<{ username: string; subscriptionUrl: string }> {
  if (!env.MARZBAN_BASE_URL) throw new Error("Marzban is not configured");

  const token = await getAccessToken();
  const proxies = parseJsonEnv<Record<string, unknown>>(env.MARZBAN_DEFAULT_PROXIES, {});
  const inbounds = parseJsonEnv<Record<string, unknown>>(env.MARZBAN_DEFAULT_INBOUNDS, {});

  if (Object.keys(proxies).length === 0 || Object.keys(inbounds).length === 0) {
    throw new Error("Set MARZBAN_DEFAULT_PROXIES and MARZBAN_DEFAULT_INBOUNDS before provisioning");
  }

  const response = await fetch(`${env.MARZBAN_BASE_URL}/api/user`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      username: input.username,
      status: "active",
      expire: Math.floor(input.expiresAt.getTime() / 1000),
      data_limit: input.dataLimitBytes.toString(),
      data_limit_reset_strategy: "day",
      proxies,
      inbounds
    })
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Marzban user creation failed (${response.status}): ${message}`);
  }

  const user = (await response.json()) as MarzbanUser;
  if (!user.subscription_url) {
    throw new Error("Marzban did not return a subscription URL");
  }

  return { username: user.username, subscriptionUrl: user.subscription_url };
}


export async function updateMarzbanUserExpiry(username: string, expiresAt: Date): Promise<void> {
  if (!env.MARZBAN_BASE_URL) throw new Error("Marzban is not configured");
  const token = await getAccessToken();
  const response = await fetch(
    `${env.MARZBAN_BASE_URL}/api/user/${encodeURIComponent(username)}`,
    {
      method: "PUT",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({ expire: Math.floor(expiresAt.getTime() / 1000) })
    }
  );
  if (!response.ok) {
    throw new Error(`Marzban expiry update failed (${response.status}): ${await response.text()}`);
  }
}


export async function disableMarzbanUser(username: string): Promise<void> {
  if (!env.MARZBAN_BASE_URL) throw new Error("Marzban is not configured");
  const token = await getAccessToken();
  const response = await fetch(
    `${env.MARZBAN_BASE_URL}/api/user/${encodeURIComponent(username)}`,
    {
      method: "PUT",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({ status: "disabled" })
    }
  );
  if (!response.ok) {
    throw new Error(`Marzban user disable failed (${response.status}): ${await response.text()}`);
  }
}
