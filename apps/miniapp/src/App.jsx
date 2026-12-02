import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BrowserQRCodeReader } from "@zxing/browser";
import { QRCodeSVG } from "qrcode.react";
import {
  Activity, ArrowDownToLine, ArrowRight, BadgeCheck, Check, ChevronRight,
  CircleHelp, Copy, Crown, Gift, Globe2, House, Link2, LockKeyhole,
  LogOut, Moon, QrCode, ScanLine, Settings2, ShieldCheck, Sparkles,
  Sun, Users, WalletCards, Wifi, X
} from "lucide-react";
import { TmaScope } from "./sdkhub/Scope";
import TabBar from "./sdkhub/components/TabBar";
import { RegularButton } from "./sdkhub/components/Button";
import TextField from "./sdkhub/components/TextField";
import SegmentedControl from "./sdkhub/components/SegmentedControl";
import SectionList from "./sdkhub/components/SectionList";
import { Cell } from "./sdkhub/components/Cells";
import Text from "./sdkhub/components/Text";

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8080").replace(/\/$/, "");
const SUPPORT_URL = import.meta.env.VITE_SUPPORT_URL || "";
const OFFER_URL = import.meta.env.VITE_OFFER_URL || "";
const PRIVACY_URL = import.meta.env.VITE_PRIVACY_URL || "";
const BOT_USERNAME = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || "";

const CATALOG = [
  { code: "BASIC", title: "BASIC", subtitle: "Для одного", seats: 1, devices: 3, prices: { 1: 199, 3: 183, 6: 165, 12: 149 }, discounts: { 1: 0, 3: 8, 6: 17, 12: 25 }, icon: ShieldCheck },
  { code: "DUO", title: "DUO", subtitle: "Для двоих", seats: 2, devices: 3, prices: { 1: 329, 3: 297, 6: 275, 12: 246 }, discounts: { 1: 0, 3: 9, 6: 16, 12: 25 }, icon: Users },
  { code: "FAMILY", title: "FAMILY", subtitle: "Для всей семьи", seats: 5, devices: 6, prices: { 1: 499, 3: 463, 6: 415, 12: 374 }, discounts: { 1: 0, 3: 7, 6: 16, 12: 25 }, icon: Crown }
];
const PERIODS = [1, 3, 6, 12];
const PERIOD_LABELS = ["1 мес.", "3 мес.", "6 мес.", "12 мес."];

const translations = {
  ru: {
    home: "Главная", tariffs: "Тарифы", friends: "Друзья", subscription: "Подписка", settings: "Настройки",
    greeting: "Всё нужное для безопасного подключения", active: "Подписка активна", noSubscription: "Подписка ещё не оформлена",
    choosePlan: "Выбрать тариф", startTrial: "Попробовать 3 дня", trialNote: "Бесплатный период доступен один раз до первой покупки.",
    family: "Семейный доступ", familyText: "Поделитесь местом в подписке с близкими.", promo: "Промокод", apply: "Применить",
    period: "Период", perMonth: "в месяц", total: "Итого", pay: "Оплатить в Telegram Stars",
    offer: "Оплачивая, Вы принимаете условия оферты.", starsNote: "Оплата цифровой VPN-подписки внутри Telegram проводится в Stars. Точная сумма Stars будет показана в счёте.",
    friendsTitle: "Приглашайте друзей", friendsText: "Друг получит 7 дней после первой успешной покупки, а вы — бонусные дни.",
    copy: "Скопировать", share: "Поделиться", referrals: "Приглашённые пользователи", noReferrals: "Пока нет приглашённых пользователей.",
    subscriptionTitle: "Ваша подписка", expires: "Действует до", copyLink: "Скопировать ссылку", familySeats: "Места в семье",
    settingsTitle: "Настройки приложения", theme: "Оформление", language: "Язык", system: "Система", light: "Светлая", dark: "Тёмная",
    help: "Помощь и поддержка", faq: "Частые вопросы", offerLabel: "Публичная оферта", privacy: "Политика конфиденциальности",
    telegramRequired: "Откройте приложение через Telegram", telegramRequiredText: "Авторизация SHIVPN работает через подписанные данные Telegram Mini App. Откройте бота и запустите приложение оттуда.",
    loading: "Загружаем SHIVPN…", trialSuccess: "Пробный период активирован", promoSuccess: "Промокод применён", copied: "Скопировано",
    inviteFamily: "Создать приглашение", joinFamily: "Вступить по коду", enterFamilyCode: "Код семейного приглашения", scan: "Сканировать QR",
    referralCode: "Реферальный код", enterReferral: "Введите код друга", scanTitle: "Сканирование QR-кода", stopScan: "Закрыть сканер",
    noActive: "Нет активного доступа", noActiveText: "Выберите тариф или активируйте пробный период.", plan: "Тариф",
    faqPaymentQuestion: "Как оплатить подписку?", faqPaymentAnswer: "Цифровая подписка внутри Telegram оплачивается в Stars. Итоговая сумма показана в счёте Telegram.",
    faqLinkQuestion: "Где найти ссылку подключения?", faqLinkAnswer: "Откройте вкладку «Подписка». После активации там появятся ссылка и QR-код.",
    faqFamilyQuestion: "Как добавить участника семьи?", faqFamilyAnswer: "Владелец DUO или FAMILY создаёт приглашение. Участник вводит код или сканирует QR-код.",
    faqTrialQuestion: "Как работает пробный период?", faqTrialAnswer: "Пробный период длится 3 дня и доступен один раз для Telegram-аккаунта.",
    connectStep1: "Откройте вкладку «Подписка» после активации доступа.",
    connectStep2: "Скопируйте ссылку подключения или отсканируйте QR-код.",
    connectStep3: "В совместимом VPN-клиенте выберите импорт конфигурации по ссылке или QR-коду.",
    devices: "устройства на участника", traffic: "50 ГБ в день", seats: "мест", paymentError: "Не удалось создать счёт",
    connect: "Как подключить VPN", signOut: "Обновить данные", status: "Статус", familyOwner: "Ваша семейная подписка",
    familyMember: "Вы участник семейной подписки", bonus: "Бонусные дни", scanHint: "Наведите камеру на QR-код приглашения",
    promoInvalid: "Промокод не найден или уже использован", familyInviteCreated: "Приглашение создано", joinSuccess: "Вы присоединились к семье",
    trialUnavailable: "Пробный период недоступен", noLink: "Ссылка появится после активации доступа"
  },
  en: {
    home: "Home", tariffs: "Plans", friends: "Friends", subscription: "Subscription", settings: "Settings",
    greeting: "Everything you need for a safer connection", active: "Subscription active", noSubscription: "No subscription yet",
    choosePlan: "Choose a plan", startTrial: "Try 3 days free", trialNote: "One trial per account, before the first purchase.",
    family: "Family access", familyText: "Share your subscription with people close to you.", promo: "Promo code", apply: "Apply",
    period: "Period", perMonth: "per month", total: "Total", pay: "Pay with Telegram Stars",
    offer: "By paying, you accept the offer terms.", starsNote: "Digital VPN subscriptions inside Telegram are paid with Stars. The exact Stars amount appears in the invoice.",
    friendsTitle: "Invite friends", friendsText: "Your friend gets 7 days after their first successful purchase, and you receive bonus days.",
    copy: "Copy", share: "Share", referrals: "Invited users", noReferrals: "No invited users yet.",
    subscriptionTitle: "Your subscription", expires: "Expires", copyLink: "Copy link", familySeats: "Family seats",
    settingsTitle: "App settings", theme: "Appearance", language: "Language", system: "System", light: "Light", dark: "Dark",
    help: "Help and support", faq: "FAQ", offerLabel: "Terms of service", privacy: "Privacy policy",
    telegramRequired: "Open this app in Telegram", telegramRequiredText: "SHIVPN authentication uses signed Telegram Mini App data. Open the bot and launch the app there.",
    loading: "Loading SHIVPN…", trialSuccess: "Trial activated", promoSuccess: "Promo code applied", copied: "Copied",
    inviteFamily: "Create invite", joinFamily: "Join with a code", enterFamilyCode: "Family invite code", scan: "Scan QR",
    referralCode: "Referral code", enterReferral: "Enter a friend's code", scanTitle: "Scan QR code", stopScan: "Close scanner",
    noActive: "No active access", noActiveText: "Choose a plan or activate your trial.", plan: "Plan",
    faqPaymentQuestion: "How do I pay?", faqPaymentAnswer: "Digital subscriptions inside Telegram are paid with Stars. The final amount is shown in the Telegram invoice.",
    faqLinkQuestion: "Where is my connection link?", faqLinkAnswer: "Open the Subscription tab. Your link and QR code appear after access is activated.",
    faqFamilyQuestion: "How do I add a family member?", faqFamilyAnswer: "The DUO or FAMILY owner creates an invite. The member enters its code or scans the QR code.",
    faqTrialQuestion: "How does the trial work?", faqTrialAnswer: "The 3-day trial is available once per Telegram account.",
    connectStep1: "Open the Subscription tab after your access is activated.",
    connectStep2: "Copy the connection link or scan its QR code.",
    connectStep3: "In a compatible VPN client, choose import from link or QR code.",
    devices: "devices per member", traffic: "50 GB per day", seats: "seats", paymentError: "Could not create invoice",
    connect: "How to connect VPN", signOut: "Refresh data", status: "Status", familyOwner: "Your family subscription",
    familyMember: "You are a family member", bonus: "Bonus days", scanHint: "Point the camera at an invite QR code",
    promoInvalid: "Promo code not found or already used", familyInviteCreated: "Invite created", joinSuccess: "You joined the family",
    trialUnavailable: "Trial is unavailable", noLink: "The link will appear after access is activated"
  }
};

function telegramApp() {
  return window.Telegram?.WebApp || null;
}

async function request(path, { token, method = "GET", body } = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}

function money(value) {
  return new Intl.NumberFormat("ru-RU").format(value) + " ₽";
}

function date(value, locale = "ru-RU") {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(new Date(value));
}

function Avatar({ user, large = false }) {
  const initial = (user?.firstName || user?.username || "S").slice(0, 1).toUpperCase();
  return <span className={large ? "avatar avatar--large" : "avatar"}>{user?.photoUrl ? <img src={user.photoUrl} alt="" /> : initial}</span>;
}
function IconTile({ children, tone = "orange" }) {
  return <span className={`icon-tile icon-tile--${tone}`}>{children}</span>;
}

function Notice({ children, tone = "info" }) {
  return <div className={`notice notice--${tone}`}>{children}</div>;
}

function QrScanner({ onClose, onResult, t }) {
  const videoRef = useRef(null);
  const resultRef = useRef(onResult);
  const [error, setError] = useState("");
  useEffect(() => { resultRef.current = onResult; }, [onResult]);
  useEffect(() => {
    let controls;
    let cancelled = false;
    const reader = new BrowserQRCodeReader();
    async function start() {
      try {
        controls = await reader.decodeFromVideoDevice(undefined, videoRef.current, (result, _error, scannerControls) => {
          if (!result || cancelled) return;
          cancelled = true;
          (scannerControls || controls)?.stop();
          resultRef.current(result.getText());
        });
      } catch {
        setError("Не удалось открыть камеру. Проверьте разрешение на использование камеры.");
      }
    }
    start();
    return () => {
      cancelled = true;
      controls?.stop();
    };
  }, []);
  return (
    <div className="scanner-backdrop" role="dialog" aria-modal="true">
      <div className="scanner-panel">
        <div className="scanner-head"><strong>{t("scanTitle")}</strong><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18}/></button></div>
        <p>{t("scanHint")}</p>
        <video ref={videoRef} className="scanner-video" muted playsInline />
        {error && <Notice tone="error">{error}</Notice>}
        <RegularButton variant="outlined" label={t("stopScan")} isFill onClick={onClose} />
      </div>
    </div>
  );
}

export default function App() {
  const tg = useMemo(() => telegramApp(), []);
  const [theme, setTheme] = useState(() => localStorage.getItem("shivpn-theme") || "system");
  const [language, setLanguage] = useState(() => localStorage.getItem("shivpn-language") || "ru");
  const [tab, setTab] = useState(0);
  const [token, setToken] = useState("");
  const [user, setUser] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [referral, setReferral] = useState(null);
  const [family, setFamily] = useState(null);
  const [plans, setPlans] = useState(CATALOG);
  const [selectedPlan, setSelectedPlan] = useState("BASIC");
  const [period, setPeriod] = useState(1);
  const [promoCode, setPromoCode] = useState("");
  const [promo, setPromo] = useState(null);
  const [familyCode, setFamilyCode] = useState("");
  const [refCode, setRefCode] = useState("");
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanAction, setScanAction] = useState("referral");

  const t = useCallback((key) => translations[language]?.[key] || translations.ru[key] || key, [language]);
  const telegramScheme = tg?.colorScheme === "dark" ? "dark" : "light";
  const scheme = theme === "system" ? telegramScheme : theme;
  const currentPlan = plans.find((plan) => plan.code === selectedPlan) || CATALOG[0];
  const periodData = currentPlan.periods?.find((item) => item.months === period);
  const monthlyPrice = periodData?.monthlyRub ?? currentPlan.prices?.[period] ?? 199;
  const totalPrice = periodData?.totalRub ?? monthlyPrice * period;
  const discount = periodData?.discountPercent ?? currentPlan.discounts?.[period] ?? 0;
  const payableTotal = promo ? Math.max(0, Math.round(totalPrice * (100 - promo.discountPercent) / 100)) : totalPrice;
  const subscription = dashboard?.subscription || dashboard?.familyMembership?.subscription || null;
  const subscriptionLink = dashboard?.subscription?.subscriptionUrl || dashboard?.familyMembership?.subscriptionUrl || "";
  const isFamilyOwner = Boolean(family?.owned);
  const isFamilyMember = Boolean(family?.joined);

  const loadDashboard = useCallback(async (authToken) => {
    const [me, referrals, familyData, catalog] = await Promise.all([
      request("/api/me", { token: authToken }),
      request("/api/referrals/me", { token: authToken }),
      request("/api/family", { token: authToken }),
      request("/api/plans")
    ]);
    setDashboard(me);
    setUser(me.user);
    setReferral(referrals);
    setFamily(familyData);
    if (catalog.plans?.length) setPlans(catalog.plans);
  }, []);

  useEffect(() => {
    tg?.ready?.();
    tg?.expand?.();
    tg?.setHeaderColor?.("#090909");
    tg?.setBackgroundColor?.("#090909");
    const initData = tg?.initData;
    if (!initData) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const auth = await request("/api/auth/telegram", { method: "POST", body: { initData } });
        if (cancelled) return;
        setToken(auth.token);
        setUser(auth.user);
        await loadDashboard(auth.token);
        const startParam = tg?.initDataUnsafe?.start_param || "";
        if (startParam.startsWith("ref_")) {
          try {
            await request("/api/referrals/apply", { token: auth.token, method: "POST", body: { code: startParam.slice(4) } });
            await loadDashboard(auth.token);
          } catch (error) {
            if (!String(error.message).includes("уже применён")) setNotice({ tone: "info", text: error.message });
          }
        } else if (startParam.startsWith("family_")) {
          try {
            await request("/api/family/join", { token: auth.token, method: "POST", body: { code: startParam.slice(7) } });
            await loadDashboard(auth.token);
            setNotice({ tone: "success", text: "Вы присоединились к семейной подписке" });
            setTab(3);
          } catch (error) {
            setNotice({ tone: "error", text: error.message });
          }
        }
      } catch (error) {
        setNotice({ tone: "error", text: error.message });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [tg, loadDashboard]);

  useEffect(() => { localStorage.setItem("shivpn-theme", theme); }, [theme]);
  useEffect(() => { localStorage.setItem("shivpn-language", language); }, [language]);

  const notify = (text, tone = "success") => {
    setNotice({ text, tone });
    window.clearTimeout(notify.timeout);
    notify.timeout = window.setTimeout(() => setNotice(null), 4200);
  };

  const copy = async (value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      notify(t("copied"));
    } catch {
      notify("Не удалось скопировать. Выделите ссылку вручную.", "error");
    }
  };

  const refresh = async () => {
    if (!token) return;
    setBusy(true);
    try { await loadDashboard(token); notify("Данные обновлены"); }
    catch (error) { notify(error.message, "error"); }
    finally { setBusy(false); }
  };

  const activateTrial = async () => {
    setBusy(true);
    try {
      await request("/api/trial/activate", { token, method: "POST", body: {} });
      await loadDashboard(token);
      notify(t("trialSuccess"));
      setTab(3);
    } catch (error) { notify(error.message || t("trialUnavailable"), "error"); }
    finally { setBusy(false); }
  };

  const validatePromo = async () => {
    if (!promoCode.trim()) return;
    setBusy(true);
    try {
      const result = await request("/api/promo/validate", { token, method: "POST", body: { code: promoCode.trim() } });
      setPromo(result);
      notify(t("promoSuccess"));
    } catch (error) {
      setPromo(null);
      notify(error.message || t("promoInvalid"), "error");
    } finally { setBusy(false); }
  };

  const applyReferral = async (raw) => {
    const candidate = String(raw || "").trim();
    const code = candidate.includes("ref_") ? candidate.split("ref_").pop().split(/[?&#]/)[0] : candidate;
    if (!code) return;
    setBusy(true);
    try {
      await request("/api/referrals/apply", { token, method: "POST", body: { code } });
      await loadDashboard(token);
      setRefCode("");
      notify("Реферальный код применён");
    } catch (error) { notify(error.message, "error"); }
    finally { setBusy(false); }
  };

  const createFamilyInvite = async () => {
    setBusy(true);
    try {
      const result = await request("/api/family/invite", { token, method: "POST", body: {} });
      setFamily((old) => ({ ...old, inviteCode: result.code }));
      notify(t("familyInviteCreated"));
    } catch (error) { notify(error.message, "error"); }
    finally { setBusy(false); }
  };

  const joinFamily = async () => {
    if (!familyCode.trim()) return;
    setBusy(true);
    try {
      await request("/api/family/join", { token, method: "POST", body: { code: familyCode.trim() } });
      await loadDashboard(token);
      setFamilyCode("");
      notify(t("joinSuccess"));
      setTab(3);
    } catch (error) { notify(error.message, "error"); }
    finally { setBusy(false); }
  };

  const checkout = async () => {
    setBusy(true);
    try {
      const result = await request("/api/payments/stars/invoice", {
        token, method: "POST",
        body: { plan: selectedPlan, months: period, ...(promo?.code ? { promoCode: promo.code } : {}) }
      });
      const openInvoice = tg?.openInvoice;
      if (typeof openInvoice === "function") {
        openInvoice.call(tg, result.invoiceUrl, async (status) => {
          if (status === "paid") {
            notify("Платёж принят. Обновляем подписку…");
            window.setTimeout(async () => {
              try { await loadDashboard(token); setTab(3); }
              catch (error) { notify(error.message, "error"); }
            }, 1200);
          } else if (status === "failed") notify("Telegram не смог завершить оплату", "error");
        });
      } else {
        window.open(result.invoiceUrl, "_blank", "noopener,noreferrer");
      }
    } catch (error) { notify(error.message || t("paymentError"), "error"); }
    finally { setBusy(false); }
  };

  const shareUrl = referral?.shareUrl || (BOT_USERNAME && referral?.referralCode ? `https://t.me/${BOT_USERNAME}?startapp=ref_${referral.referralCode}` : "");
  const familyInviteCode = family?.inviteCode || family?.owned?.familyInvite?.code || "";
  const familyInviteUrl = familyInviteCode && BOT_USERNAME ? "https://t.me/" + BOT_USERNAME + "?startapp=family_" + familyInviteCode : "";
  const qrValue = shareUrl || (referral?.referralCode ? `SHIVPN:ref_${referral.referralCode}` : "");

  const shareReferral = () => {
    const link = "https://t.me/share/url?url=" + encodeURIComponent(shareUrl) + "&text=" + encodeURIComponent("Подключайся к SHIVPN");
    if (tg?.openTelegramLink) tg.openTelegramLink(link);
    else window.open(link, "_blank", "noopener,noreferrer");
  };

  const startScan = (action) => { setScanAction(action); setScannerOpen(true); };
  const handleScanResult = (value) => {
    setScannerOpen(false);
    if (scanAction === "family") {
      const code = value.includes("family_") ? value.split("family_").pop().split(/[?&#]/)[0] : value;
      setFamilyCode(code);
      notify("Код считан. Нажмите «Вступить по коду».");
    } else {
      applyReferral(value);
    }
  };

  const tabs = [
    { label: t("home"), icon: <House size={19} strokeWidth={2.1} /> },
    { label: t("tariffs"), icon: <WalletCards size={19} strokeWidth={2.1} /> },
    { label: t("friends"), icon: <Users size={19} strokeWidth={2.1} /> },
    { label: t("subscription"), icon: <ShieldCheck size={19} strokeWidth={2.1} /> },
    { label: t("settings"), icon: <Settings2 size={19} strokeWidth={2.1} /> }
  ];

  const promoBlock = (
    <div className="promo-row">
      <div className="promo-input"><TextField label={t("promo")} value={promoCode} onChange={(value) => { setPromoCode(value); setPromo(null); }} /></div>
      <RegularButton variant="outlined" label={t("apply")} disabled={!promoCode.trim() || busy} onClick={validatePromo} />
    </div>
  );

  const openTariffs = () => setTab(1);

  if (loading) {
    return <TmaScope skin="apple" scheme={scheme}><div className="loading-screen"><div className="brand-mark">S</div><span>{t("loading")}</span></div></TmaScope>;
  }

  if (!token) {
    return (
      <TmaScope skin="apple" scheme={scheme}>
        <main className="app-shell auth-shell">
          <div className="brand-lockup"><div className="brand-mark">S</div><div><strong>SHIVPN</strong><small>PRIVATE CONNECTION</small></div></div>
          <div className="auth-card">
            <IconTile><LockKeyhole size={22}/></IconTile>
            <h1>{t("telegramRequired")}</h1>
            <p>{t("telegramRequiredText")}</p>
            <Notice tone="info">API: {API_URL}</Notice>
          </div>
        </main>
      </TmaScope>
    );
  }

  return (
    <TmaScope skin="apple" scheme={scheme} style={{ "--tg-theme-button-color": "#ff6a00", "--tg-theme-accent-text-color": "#ff6a00", "--page-background": scheme === "dark" ? "#090909" : "#f4f4f5" }}>
      <div className="app-shell">
        <header className="topbar">
          <div className="brand-lockup"><div className="brand-mark">S</div><div><strong>SHIVPN</strong><small>PRIVATE CONNECTION</small></div></div>
          <button className="profile-chip" onClick={refresh} aria-label={t("signOut")}><Avatar user={user} /><span>{user?.firstName || user?.username || "SHIVPN"}</span><ChevronRight size={14}/></button>
        </header>

        {notice && <div className={`toast toast--${notice.tone}`} role="status"><span>{notice.text}</span><button onClick={() => setNotice(null)} aria-label="Close"><X size={15}/></button></div>}

        <main className="page-content">
          {tab === 0 && (
            <div className="page-stack">
              <section className="hero-card">
                <div className="hero-orbit hero-orbit--one"/><div className="hero-orbit hero-orbit--two"/>
                <div className="hero-content">
                  <div className="eyebrow"><span className="status-dot"/>{subscription ? t("active") : t("noActive")}</div>
                  <h1>{t("greeting")}</h1>
                  <p>{subscription ? `${subscription.plan} · ${t("expires").toLowerCase()} ${date(subscription.expiresAt)}` : t("noActiveText")}</p>
                  <RegularButton variant="filled" label={subscription ? t("subscriptionTitle") : t("choosePlan")} onClick={() => subscription ? setTab(3) : openTariffs()} />
                </div>
                <div className="hero-shield"><ShieldCheck size={70} strokeWidth={1.15}/><span>SHI</span></div>
              </section>

              <div className="section-heading"><div><span className="eyebrow">SHIVPN / ACCESS</span><h2>{t("choosePlan")}</h2></div><button className="text-action" onClick={openTariffs}>{t("tariffs")} <ArrowRight size={15}/></button></div>
              <div className="mini-plan-grid">
                {CATALOG.map((plan) => <button key={plan.code} className={`mini-plan ${selectedPlan === plan.code ? "is-selected" : ""}`} onClick={() => { setSelectedPlan(plan.code); setTab(1); }}>
                  <IconTile><plan.icon size={19}/></IconTile><strong>{plan.title}</strong><small>{plan.seats} {t("seats")} · {plan.devicesPerSeat ?? plan.devices} {t("devices")}</small>
                </button>)}
              </div>

              <section className="trial-card">
                <div className="trial-icon"><Gift size={22}/></div>
                <div className="trial-copy"><strong>{t("startTrial")}</strong><span>{t("trialNote")}</span></div>
                <button className="round-arrow" disabled={busy || Boolean(dashboard?.user?.trialActivatedAt)} onClick={activateTrial}><ArrowRight size={18}/></button>
              </section>

              <div className="section-heading"><div><span className="eyebrow">SHARE ACCESS</span><h2>{t("family")}</h2></div></div>
              <section className="surface-card family-card">
                <div className="family-card-icon"><Users size={23}/></div>
                <div className="family-card-copy"><strong>{t("familyText")}</strong><span>{isFamilyOwner ? t("familyOwner") : isFamilyMember ? t("familyMember") : "DUO / FAMILY"}</span></div>
                <button className="round-arrow" onClick={() => setTab(3)}><ArrowRight size={18}/></button>
              </section>

              <div className="section-heading"><div><span className="eyebrow">PROMOTIONS</span><h2>{t("promo")}</h2></div></div>
              <section className="surface-card promo-card">{promoBlock}</section>
            </div>
          )}

          {tab === 1 && (
            <div className="page-stack">
              <div className="page-title"><span className="eyebrow">SHIVPN / PLANS</span><h1>{t("tariffs")}</h1><p>Выберите подходящий формат доступа.</p></div>
              <div className="plan-list">
                {CATALOG.map((plan) => {
                  const active = selectedPlan === plan.code;
                  const price = plan.prices[period];
                  const PlanIcon = CATALOG.find((item) => item.code === plan.code)?.icon || ShieldCheck;
                  return <button key={plan.code} className={`plan-card ${active ? "is-selected" : ""}`} onClick={() => setSelectedPlan(plan.code)}>
                    <div className="plan-card-top"><IconTile><PlanIcon size={20}/></IconTile><span className="plan-select">{active && <Check size={14}/>}</span></div>
                    <div className="plan-name-row"><div><h3>{plan.title}</h3><span>{plan.subtitle}</span></div><div className="plan-price"><strong>{money(price)}</strong><small>{t("perMonth")}</small></div></div>
                    <div className="plan-features"><span><Users size={14}/>{plan.seats} {t("seats")}</span><span><Wifi size={14}/>{plan.devicesPerSeat ?? plan.devices} {t("devices")}</span><span><Activity size={14}/>{t("traffic")}</span></div>
                  </button>;
                })}
              </div>
              <section className="surface-card checkout-card">
                <div className="section-heading compact"><div><span className="eyebrow">{t("period")}</span><h2>{currentPlan.title}</h2></div></div>
                <SegmentedControl segments={PERIOD_LABELS} defaultIndex={PERIODS.indexOf(period)} key={selectedPlan} onChange={(index) => { setPeriod(PERIODS[index]); setPromo(null); }} />
                <div className="price-breakdown">
                  <div><span>{t("perMonth")}</span><strong>{money(monthlyPrice)}</strong></div>
                  {discount > 0 && <div><span>Скидка за период</span><strong className="discount">−{discount}%</strong></div>}
                  {promo?.discountPercent > 0 && <div><span>Промокод {promo.code}</span><strong className="discount">−{promo.discountPercent}%</strong></div>}
                  {promo?.bonusDays > 0 && <div><span>Бонус за промокод</span><strong className="discount">+{promo.bonusDays} дн.</strong></div>}
                  <div className="price-total"><span>{t("total")} · {period} {period === 1 ? "месяц" : "месяцев"}</span><strong>{money(payableTotal)}</strong></div>
                </div>
                {promoBlock}
                <RegularButton variant="filled" label={busy ? "…" : t("pay")} isFill disabled={busy} onClick={checkout} />
                <p className="legal-note">{t("offer")} {OFFER_URL && <a href={OFFER_URL} target="_blank" rel="noreferrer">Оферта</a>}</p>
                <p className="legal-note">{t("starsNote")}</p>
              </section>
            </div>
          )}

          {tab === 2 && (
            <div className="page-stack">
              <div className="page-title"><span className="eyebrow">SHIVPN / REFERRALS</span><h1>{t("friendsTitle")}</h1><p>{t("friendsText")}</p></div>
              <section className="referral-hero">
                <div className="referral-hero-copy"><IconTile><Gift size={20}/></IconTile><h2>+15 / +45 / +60 дней</h2><p>Бонус за покупку друга зависит от оплаченного периода.</p></div>
                <div className="referral-glow"/>
              </section>
              <section className="surface-card referral-card">
                <div className="section-heading compact"><div><span className="eyebrow">YOUR INVITE LINK</span><h2>Твоя ссылка</h2></div></div>
                {shareUrl ? <><div className="link-field"><span>{shareUrl}</span><button className="icon-button" onClick={() => copy(shareUrl)}><Copy size={17}/></button></div><div className="qr-box"><QRCodeSVG value={shareUrl} size={156} bgColor="transparent" fgColor={scheme === "dark" ? "#ffffff" : "#171717"} includeMargin/><small>SHIVPN REFERRAL</small></div><div className="button-row"><RegularButton variant="filled" label={t("share")} onClick={shareReferral} /><RegularButton variant="outlined" label={t("copy")} onClick={() => copy(shareUrl)} /></div></> : <Notice>{t("noLink")}</Notice>}
              </section>
              <section className="surface-card">
                <div className="section-heading compact"><div><span className="eyebrow">INVITE CODE</span><h2>{t("referralCode")}</h2></div></div>
                <div className="promo-row"><div className="promo-input"><TextField label={t("enterReferral")} value={refCode} onChange={setRefCode}/></div><RegularButton variant="outlined" label={t("apply")} disabled={!refCode.trim() || busy} onClick={() => applyReferral(refCode)}/></div>
                <div className="button-row scan-row"><RegularButton variant="outlined" label={t("scan")} onClick={() => startScan("referral")} /></div>
              </section>
              <SectionList>
                <SectionList.Item header={t("referrals")} description={t("noReferrals")}>
                  {(referral?.referrals || []).length ? referral.referrals.map((item) => <Cell key={item.id}><Text apple={{variant:"body",weight:"semibold"}} material={{variant:"subheadline1",weight:"medium"}}>{item.invitee?.firstName || item.invitee?.username || "Пользователь"}</Text></Cell>) : <div className="empty-row">{t("noReferrals")}</div>}
                </SectionList.Item>
              </SectionList>
            </div>
          )}

          {tab === 3 && (
            <div className="page-stack">
              <div className="page-title"><span className="eyebrow">SHIVPN / ACCOUNT</span><h1>{t("subscriptionTitle")}</h1></div>
              {subscription ? (
                <section className="subscription-hero">
                  <div className="subscription-hero-top"><span className="eyebrow"><span className="status-dot"/> {t("active")}</span><BadgeCheck size={22}/></div>
                  <h2>{subscription.plan}</h2>
                  <p>{t("expires")} {date(subscription.expiresAt)}</p>
                  <div className="subscription-metrics"><div><strong>{subscription.seats || 1}</strong><span>{t("seats")}</span></div><div><strong>{subscription.devicesPerSeat || 3}</strong><span>{t("devices")}</span></div><div><strong>50 GB</strong><span>/ day</span></div></div>
                </section>
              ) : <section className="surface-card empty-subscription"><IconTile><ShieldCheck size={22}/></IconTile><h2>{t("noActive")}</h2><p>{t("noActiveText")}</p><RegularButton variant="filled" label={t("choosePlan")} onClick={openTariffs}/></section>}

              {subscriptionLink && <section className="surface-card">
                <div className="section-heading compact"><div><span className="eyebrow">VPN CONFIGURATION</span><h2>Ссылка подключения</h2></div></div>
                <div className="link-field"><span>{subscriptionLink}</span><button className="icon-button" onClick={() => copy(subscriptionLink)}><Copy size={17}/></button></div>
                <div className="qr-box"><QRCodeSVG value={subscriptionLink} size={156} bgColor="transparent" fgColor={scheme === "dark" ? "#ffffff" : "#171717"} includeMargin/><small>SCAN TO CONNECT</small></div>
                <RegularButton variant="outlined" label={t("copyLink")} isFill onClick={() => copy(subscriptionLink)}/>
              </section>}

              <section className="surface-card">
                <div className="section-heading compact"><div><span className="eyebrow">QUICK START</span><h2>{t("connect")}</h2></div></div>
                <ol className="connect-steps"><li>{t("connectStep1")}</li><li>{t("connectStep2")}</li><li>{t("connectStep3")}</li></ol>
              </section>

              <section className="surface-card">
                <div className="section-heading compact"><div><span className="eyebrow">FAMILY / SHARING</span><h2>{t("family")}</h2></div></div>
                {isFamilyOwner ? <><p className="muted-copy">{t("familyOwner")}</p>{family?.owned?.members?.map((member) => <div className="member-row" key={member.id}><span className="avatar">{(member.user?.firstName || "U").slice(0,1)}</span><span>{member.user?.firstName || member.user?.username || "Участник"}</span><span className="member-status">Активен</span></div>)}{familyInviteCode && <><div className="link-field"><span>{familyInviteCode}</span><button className="icon-button" onClick={() => copy(familyInviteCode)}><Copy size={17}/></button></div><div className="qr-box"><QRCodeSVG value={familyInviteUrl || "SHIVPN:family_" + familyInviteCode} size={156} bgColor="transparent" fgColor={scheme === "dark" ? "#ffffff" : "#171717"} includeMargin/><small>FAMILY INVITE</small></div><RegularButton variant="outlined" label={t("copy")} isFill onClick={() => copy(familyInviteUrl || familyInviteCode)}/></>}<RegularButton variant="outlined" label={t("inviteFamily")} isFill onClick={createFamilyInvite}/></> : isFamilyMember ? <p className="muted-copy">{t("familyMember")}</p> : <><p className="muted-copy">{t("familyText")}</p><RegularButton variant="outlined" label={t("inviteFamily")} isFill onClick={createFamilyInvite}/></>}
                <div className="family-join"><TextField label={t("enterFamilyCode")} value={familyCode} onChange={setFamilyCode}/><div className="button-row"><RegularButton variant="filled" label={t("joinFamily")} disabled={!familyCode.trim() || busy} onClick={joinFamily}/><RegularButton variant="outlined" label={t("scan")} onClick={() => startScan("family")}/></div></div>
              </section>
            </div>
          )}

          {tab === 4 && (
            <div className="page-stack">
              <div className="page-title"><span className="eyebrow">SHIVPN / PREFERENCES</span><h1>{t("settingsTitle")}</h1></div>
              <section className="surface-card profile-card">
                <Avatar user={user} large />
                <div><strong>{user?.firstName || user?.username || "SHIVPN user"}</strong><span>{user?.username ? `@${user.username}` : "Telegram account"}</span></div>
                <BadgeCheck size={20}/>
              </section>
              <SectionList>
                <SectionList.Item header={t("theme")}>
                  <div className="settings-control"><SegmentedControl segments={[t("system"), t("light"), t("dark")]} defaultIndex={["system","light","dark"].indexOf(theme)} onChange={(index) => setTheme(["system","light","dark"][index])}/></div>
                </SectionList.Item>
                <SectionList.Item header={t("language")}>
                  <div className="settings-control"><SegmentedControl segments={["Русский", "English"]} defaultIndex={language === "ru" ? 0 : 1} onChange={(index) => setLanguage(index === 0 ? "ru" : "en")}/></div>
                </SectionList.Item>
                <SectionList.Item header={t("faq")}>
                  <div className="faq-list">
                    <div className="faq-item"><strong>{t("faqPaymentQuestion")}</strong><p>{t("faqPaymentAnswer")}</p></div>
                    <div className="faq-item"><strong>{t("faqLinkQuestion")}</strong><p>{t("faqLinkAnswer")}</p></div>
                    <div className="faq-item"><strong>{t("faqFamilyQuestion")}</strong><p>{t("faqFamilyAnswer")}</p></div>
                    <div className="faq-item"><strong>{t("faqTrialQuestion")}</strong><p>{t("faqTrialAnswer")}</p></div>
                  </div>
                </SectionList.Item>
                <SectionList.Item header={t("connect")}>
                  <div className="settings-control"><RegularButton variant="outlined" label={t("connect")} isFill onClick={() => setTab(3)} /></div>
                </SectionList.Item>
                <SectionList.Item header="SHIVPN">
                  {SUPPORT_URL && <Cell as="a" href={SUPPORT_URL} target="_blank" rel="noreferrer" end={<ChevronRight size={16}/>}><Text apple={{variant:"body"}} material={{variant:"subheadline1"}}>{t("help")}</Text></Cell>}
                  {OFFER_URL && <Cell as="a" href={OFFER_URL} target="_blank" rel="noreferrer" end={<ChevronRight size={16}/>}><Text apple={{variant:"body"}} material={{variant:"subheadline1"}}>{t("offerLabel")}</Text></Cell>}
                  {PRIVACY_URL && <Cell as="a" href={PRIVACY_URL} target="_blank" rel="noreferrer" end={<ChevronRight size={16}/>}><Text apple={{variant:"body"}} material={{variant:"subheadline1"}}>{t("privacy")}</Text></Cell>}
                  <Cell onClick={refresh} end={<ChevronRight size={16}/>}><Text apple={{variant:"body"}} material={{variant:"subheadline1"}}>{t("signOut")}</Text></Cell>
                </SectionList.Item>
              </SectionList>
              <div className="app-version">SHIVPN MINI APP · 0.1.0</div>
            </div>
          )}
        </main>

        <TabBar tabs={tabs} onChange={setTab} defaultIndex={tab} />
        {scannerOpen && <QrScanner t={t} onClose={() => setScannerOpen(false)} onResult={handleScanResult}/>}
      </div>
    </TmaScope>
  );
}
