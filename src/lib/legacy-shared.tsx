'use client'

import React, { useEffect, useState } from "react";
import {
  Bell,
  Box,
  Building2,
  Car,
  ChevronLeft,
  FileText,
  Fuel,
  GlassWater,
  Home,
  Landmark,
  Menu,
  Package,
  Pill,
  ShoppingBag,
  ShoppingCart,
  Stethoscope,
  UserRound,
  Utensils,
  Wrench,
  X,
} from "lucide-react";
import { signOut } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { resolveSlotPrimaryImage, useAppImages, recordAdminAuditFirestore } from "@/lib/appImages";
import {
  APPEARANCE_EVENT_NAME,
  applyAppearanceToDOM,
  defaultAppearance,
  getLocalAppearance,
  setLocalAppearance,
  type AppAppearance,
} from "@/lib/appearance";

export type Role = "owner" | "admin" | null;

export type Product = { id: number; name: string; price: number; stock: number; status: string; image?: string };
export type OwnerProduct = {
  id: number;
  name: string;
  mainCategory: string;
  subCategory: string;
  description: string;
  price: number;
  currency: "YER" | "SAR" | "USD";
  stock: number;
  status: "منشور" | "مسودة";
  images: string[];
};

export type CarouselAd = {
  id: number;
  title: string;
  description: string;
  image: string;
  route: string;
  active: boolean;
  order: number;
  startsAt: string;
  endsAt: string;
};

export type ExchangeRateData = {
  rates: {
    SAR: { buy: number; sell: number; prevBuy?: number; prevSell?: number };
    USD: { buy: number; sell: number; prevBuy?: number; prevSell?: number };
  };
  source: string;
  updatedAt: string;
  adminName?: string;
  autoUpdateEnabled?: boolean;
  updateIntervalMinutes?: number;
  approved?: boolean;
  history?: Array<{ timestamp: string; adminName: string; source: string; summary: string }>;
};

export type AdminAuditEntry = {
  id: string;
  action: string;
  section: string;
  target: string;
  admin: string;
  timestamp: string;
};

export type AdminRecordItem = {
  id: string;
  title: string;
  detail: string;
  status: "نشط" | "قيد المراجعة" | "معلق" | "متوقف" | "معتمدة" | "مرفوضة" | "منشور" | "غير منشور";
  date: string;
  category?: string;
  image?: string;
  order?: number;
  published?: boolean;
  extra?: Record<string, any>;
};

export type CityItem = {
  id: string;
  name: string;
  districts: string[];
  active: boolean;
  localManager: string;
  storesCount: number;
};

export const green = "#064b3d";
export const hero = "/assets/yafa-mountains.jpg";
export const market = "/assets/market.jpg";
export const storeImage = "/assets/store.jpg";
export const carImage = "/assets/car.jpg";
export const carouselStorageKey = "yafa-carousel-published";
export const activityImageStorageKey = "yafa-activity-images";
export const activityBannerStorageKey = "yafa-activity-banners";
export const exchangeRateStorageKey = "yafa-verified-exchange-rates";
export const ownerProductsStorageKey = "yafa-owner-products";
export const ownerSectionsStorageKey = "yafa-owner-sections";

const memoryStorage = new Map<string, string>();

export const safeStorage = {
  getItem(key: string): string | null {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        return window.localStorage.getItem(key);
      }
    } catch {}
    return memoryStorage.get(key) ?? null;
  },
  setItem(key: string, value: string): void {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
    } catch {}
    memoryStorage.set(key, value);
  },
  removeItem(key: string): void {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch {}
    memoryStorage.delete(key);
  },
};

export const safeSession = {
  getItem(key: string): string | null {
    try {
      if (typeof window !== "undefined" && window.sessionStorage) {
        return window.sessionStorage.getItem(key);
      }
    } catch {}
    return memoryStorage.get(`sess_${key}`) ?? null;
  },
  setItem(key: string, value: string): void {
    try {
      if (typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.setItem(key, value);
      }
    } catch {}
    memoryStorage.set(`sess_${key}`, value);
  },
  removeItem(key: string): void {
    try {
      if (typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.removeItem(key);
      }
    } catch {}
    memoryStorage.delete(`sess_${key}`);
  },
};

export function useAppAppearance() {
  const [appearance, setAppearance] = useState<AppAppearance>(defaultAppearance);

  useEffect(() => {
    const current = getLocalAppearance();
    setAppearance(current);
    applyAppearanceToDOM(current);

    const onUpdate = (e: any) => {
      const updated = e.detail || getLocalAppearance();
      setAppearance(updated);
      applyAppearanceToDOM(updated);
    };

    window.addEventListener(APPEARANCE_EVENT_NAME, onUpdate);

    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 2500);

    fetch("/api/appearance", { signal: ctrl.signal })
      .then((res) => {
        clearTimeout(timeout);
        if (!res.ok) return null;
        const ct = res.headers.get("content-type");
        if (ct && ct.includes("application/json")) return res.json();
        return null;
      })
      .then((data) => {
        if (data?.success && data?.appearance) {
          setAppearance(data.appearance);
          applyAppearanceToDOM(data.appearance);
        }
      })
      .catch(() => {
        clearTimeout(timeout);
      });

    let unsubFirestore: (() => void) | null = null;
    try {
      unsubFirestore = onSnapshot(
        doc(db, "settings", "appearance"),
        (snap) => {
          if (snap.exists()) {
            const fbApp = snap.data() as AppAppearance;
            if (fbApp && fbApp.colors) {
              setAppearance(fbApp);
              setLocalAppearance(fbApp);
            }
          }
        },
        () => {},
      );
    } catch {}

    return () => {
      window.removeEventListener(APPEARANCE_EVENT_NAME, onUpdate);
      if (unsubFirestore) unsubFirestore();
    };
  }, []);

  return appearance;
}

export function loadOwnerProducts(): OwnerProduct[] {
  try {
    return JSON.parse(safeStorage.getItem(ownerProductsStorageKey) || "[]") as OwnerProduct[];
  } catch {
    return [];
  }
}

export function saveOwnerProducts(products: OwnerProduct[]) {
  try {
    safeStorage.setItem(ownerProductsStorageKey, JSON.stringify(products));
    if (typeof window !== "undefined") window.dispatchEvent(new Event("yafa-owner-products"));
    return true;
  } catch {
    return false;
  }
}

export const DEFAULT_PUBLIC_API_ORIGIN = "https://ais-pre-wyfhgmprvy5tciy3ynscos-623825382652.europe-west1.run.app";

export function isNativeAppOrigin(): boolean {
  if (typeof window === "undefined") return false;
  const proto = window.location.protocol;
  const host = window.location.hostname;
  const cap = (window as any).Capacitor;
  if (proto === "capacitor:" || proto === "file:" || proto === "ionic:") return true;
  if (cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform()) return true;
  if (proto === "https:" && (host === "localhost" || host === "127.0.0.1")) return true;
  return false;
}

export function getApiUrl(path: string): string {
  if (typeof window === "undefined") return path;
  if (isNativeAppOrigin()) {
    const configured = (process.env.NEXT_PUBLIC_SITE_URL || "").trim().replace(/\/+$/, "");
    const base =
      configured &&
      !configured.includes("com.yafaone.app") &&
      !configured.includes("localhost")
        ? configured
        : DEFAULT_PUBLIC_API_ORIGIN;
    return `${base}${path}`;
  }
  return path;
}

export async function readApiJson(res: Response): Promise<any> {
  try {
    const text = await res.text();
    if (!text) return null;
    const trimmed = text.trim();
    if (trimmed.startsWith("<")) return null;
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

export async function clearServerAndFirebaseSession() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("yafa-owner-verified", { detail: false }));
  }
  try {
    await fetch(getApiUrl("/api/session"), { method: "DELETE", credentials: "include" });
  } catch {}
  try {
    if (auth.currentUser) await signOut(auth);
  } catch {}
}

export const defaultCarouselAds: CarouselAd[] = [
  { id: 1, title: "يافع ون", description: "يافع ون", image: "/assets/yafa-banner-clean.jpg", route: "/visitor/stores", active: true, order: 1, startsAt: "", endsAt: "" },
  { id: 2, title: "عروض المواد الغذائية والسوبرماركت", description: "احتياجات البيت من متاجر يافع", image: "/assets/carousel/marketplace.jpg", route: "/visitor/groceries", active: true, order: 2, startsAt: "", endsAt: "" },
  { id: 3, title: "محلات مواد البناء والألمنيوم", description: "مواد وخدمات موثوقة لمشروعك", image: "/assets/carousel/services.jpg", route: "/visitor/building", active: true, order: 3, startsAt: "", endsAt: "" },
  { id: 4, title: "محطات الوقود والخدمات", description: "الأسعار والمواقع داخل يافع", image: "/assets/carousel/fuel-services.jpg", route: "/visitor/fuel", active: true, order: 6, startsAt: "", endsAt: "" },
  { id: 5, title: "السيارات والعقارات وحراج المستعمل", description: "بيع وشراء داخل يافع", image: "/assets/carousel/cars-property.jpg", route: "/visitor/vehicles", active: true, order: 4, startsAt: "", endsAt: "" },
  { id: 6, title: "شارك واربح", description: "برنامج الإحالة والمكافآت", image: "/assets/carousel/share-rewards.jpg", route: "/visitor/share", active: true, order: 5, startsAt: "", endsAt: "" },
];

export const safeAdRoutes = [
  ["المتاجر", "/visitor/stores"],
  ["الغذاء والبقالة", "/visitor/groceries"],
  ["مواد البناء", "/visitor/building"],
  ["الألمنيوم والزجاج", "/visitor/aluminum"],
  ["الخدمات", "/visitor/services"],
  ["الوقود", "/visitor/fuel"],
  ["السيارات والعقارات", "/visitor/vehicles"],
  ["السوق المستعمل", "/visitor/used"],
  ["شارك واربح", "/visitor/share"],
] as const;

export function loadPublishedAds() {
  try {
    const saved = safeStorage.getItem(carouselStorageKey);
    return saved ? (JSON.parse(saved) as CarouselAd[]) : defaultCarouselAds;
  } catch {
    return defaultCarouselAds;
  }
}

export function loadActivityImages() {
  try {
    return JSON.parse(safeStorage.getItem(activityImageStorageKey) || "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

export function loadActivityBanners() {
  try {
    return JSON.parse(safeStorage.getItem(activityBannerStorageKey) || "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

export const homeActivities = [
  { id: "restaurants", name: "المطاعم والمقاهي", path: "/visitor/restaurants", Icon: Utensils, image: "/assets/activities/restaurants.jpg", banner: "/assets/activity-banners/restaurants.jpg" },
  { id: "groceries", name: "التموينات والمواد الغذائية", path: "/visitor/groceries", Icon: ShoppingCart, image: "/assets/activities/groceries.jpg", banner: "/assets/activity-banners/groceries.jpg" },
  { id: "fashion", name: "الملابس والأحذية", path: "/visitor/fashion", Icon: ShoppingBag, image: "/assets/activities/fashion.jpg", banner: "/assets/activity-banners/fashion.jpg" },
  { id: "electronics", name: "الجوالات والإلكترونيات", path: "/visitor/electronics", Icon: Box, image: "/assets/activities/electronics.jpg", banner: "/assets/activity-banners/electronics.jpg" },
  { id: "building", name: "مواد البناء", path: "/visitor/building", Icon: Building2, image: "/assets/activities/building.jpg", banner: "/assets/activity-banners/building.jpg" },
  { id: "aluminum", name: "الألمنيوم والزجاج", path: "/visitor/aluminum", Icon: GlassWater, image: "/assets/activities/aluminum-glass.jpg", banner: "/assets/activity-banners/aluminum.jpg" },
  { id: "furniture", name: "الأثاث والمفروشات", path: "/visitor/furniture", Icon: Home, image: "/assets/activities/furniture.jpg", banner: "/assets/activity-banners/furniture.jpg" },
  { id: "cars", name: "السيارات", path: "/visitor/dealers", Icon: Car, image: "/assets/activities/cars.jpg", banner: "/assets/activity-banners/cars.jpg" },
  { id: "property", name: "العقارات", path: "/visitor/property", Icon: Building2, image: "/assets/activities/property.jpg", banner: "/assets/activity-banners/property.jpg" },
  { id: "health", name: "المستشفيات والمراكز الصحية", path: "/visitor/health", Icon: Stethoscope, image: "/assets/activities/health.jpg", banner: "/assets/activity-banners/health.jpg" },
  { id: "pharmacies", name: "الصيدليات", path: "/visitor/pharmacies", Icon: Pill, image: "/assets/activities/pharmacy.jpg", banner: "/assets/activity-banners/pharmacies.jpg" },
  { id: "fuel", name: "محطات الوقود والغاز", path: "/visitor/fuel", Icon: Fuel, image: "/assets/activities/fuel.jpg", banner: "/assets/activity-banners/fuel.jpg" },
  { id: "offices", name: "مكاتب الخدمات", path: "/visitor/offices", Icon: FileText, image: "/assets/activities/offices.jpg", banner: "/assets/activity-banners/offices.jpg" },
  { id: "maintenance", name: "الورش والصيانة", path: "/visitor/maintenance", Icon: Wrench, image: "/assets/activities/maintenance.jpg", banner: "/assets/activity-banners/maintenance.jpg" },
  { id: "used", name: "حراج المستعمل", path: "/visitor/used", Icon: Package, image: "/assets/activities/used.jpg", banner: "/assets/activity-banners/used.jpg" },
  { id: "exchange", name: "الصرافة والتحويلات", path: "/visitor/exchange", Icon: Landmark, image: "/assets/activities/exchange.jpg", banner: "/assets/activity-banners/exchange.jpg" },
  { id: "professionals", name: "أصحاب المهن", path: "/visitor/professionals", Icon: Wrench, image: "/assets/aistudio/file_000000009dfc8210a5ae82f9f4fd9107_aff3db0e.png", banner: "/assets/activity-banners/maintenance.jpg" },
] as const;

export const DEFAULT_EXCHANGE_RATES: ExchangeRateData = {
  rates: {
    SAR: { buy: 411, sell: 413, prevBuy: 410, prevSell: 412 },
    USD: { buy: 1568, sell: 1579, prevBuy: 1565, prevSell: 1575 },
  },
  source: "سوق عدن المالي - جنوب اليمن (معتمد رسمياً)",
  updatedAt: "2026-01-01T00:00:00.000Z",
  adminName: "المدير العام ماجد التركي",
  autoUpdateEnabled: false,
  history: [],
};

export function normalizeRateUpdatedAt(val: any): string {
  if (!val) return "";
  try {
    if (typeof val === "string") {
      const d = new Date(val);
      return Number.isNaN(d.getTime()) ? "" : d.toISOString();
    }
    if (typeof val?.toDate === "function") {
      const d = val.toDate();
      return Number.isNaN(d.getTime()) ? "" : d.toISOString();
    }
    if (typeof val?.seconds === "number") {
      const d = new Date(val.seconds * 1000);
      return Number.isNaN(d.getTime()) ? "" : d.toISOString();
    }
  } catch {}
  return "";
}

export function normalizeApprovedRateDoc(data: any): ExchangeRateData | null {
  if (!data || typeof data !== "object") return null;
  if (data.approved !== true) return null;
  const sarBuy = Number(data?.rates?.SAR?.buy);
  const sarSell = Number(data?.rates?.SAR?.sell);
  const usdBuy = Number(data?.rates?.USD?.buy);
  const usdSell = Number(data?.rates?.USD?.sell);
  const updatedAt = normalizeRateUpdatedAt(data.updatedAt);
  if (
    !updatedAt ||
    updatedAt === "2026-01-01T00:00:00.000Z" ||
    ![sarBuy, sarSell, usdBuy, usdSell].every((value) => Number.isFinite(value) && value > 0)
  ) {
    return null;
  }
  return {
    ...data,
    rates: {
      SAR: {
        buy: sarBuy,
        sell: sarSell,
        prevBuy: Number.isFinite(Number(data?.rates?.SAR?.prevBuy)) ? Number(data.rates.SAR.prevBuy) : sarBuy,
        prevSell: Number.isFinite(Number(data?.rates?.SAR?.prevSell)) ? Number(data.rates.SAR.prevSell) : sarSell,
      },
      USD: {
        buy: usdBuy,
        sell: usdSell,
        prevBuy: Number.isFinite(Number(data?.rates?.USD?.prevBuy)) ? Number(data.rates.USD.prevBuy) : usdBuy,
        prevSell: Number.isFinite(Number(data?.rates?.USD?.prevSell)) ? Number(data.rates.USD.prevSell) : usdSell,
      },
    },
    source: typeof data.source === "string" && data.source.trim() ? data.source.trim() : "الإدارة — Firebase",
    updatedAt,
    approved: true,
  };
}

export function isValidApprovedRateDoc(data: any): data is ExchangeRateData {
  return normalizeApprovedRateDoc(data) !== null;
}

export function loadExchangeRates(): ExchangeRateData | null {
  const defaultAdenRates: ExchangeRateData = {
    rates: {
      SAR: { buy: 411, sell: 413, prevBuy: 410, prevSell: 412 },
      USD: { buy: 1568, sell: 1579, prevBuy: 1565, prevSell: 1575 },
    },
    source: "سوق عدن المالي - معتمد رسمياً",
    updatedAt: new Date().toISOString(),
    adminName: "المدير العام ماجد التركي",
    autoUpdateEnabled: true,
    updateIntervalMinutes: 60,
    approved: true,
    history: [],
  };

  if (typeof window === "undefined") return defaultAdenRates;
  try {
    const raw = safeStorage.getItem(exchangeRateStorageKey);
    if (!raw) return defaultAdenRates;
    const parsed = JSON.parse(raw);
    return normalizeApprovedRateDoc(parsed) || defaultAdenRates;
  } catch {
    return defaultAdenRates;
  }
}

export function normalizeAppPath(raw: string): string {
  if (!raw) return "/";
  let clean = raw.trim();

  try {
    if (clean.startsWith("http://") || clean.startsWith("https://") || clean.startsWith("capacitor://")) {
      const u = new URL(clean);
      clean = u.pathname + u.search + u.hash;
    }
  } catch {}

  if (clean.includes("#")) {
    const hashPart = clean.substring(clean.indexOf("#") + 1);
    if (hashPart.startsWith("/")) {
      clean = hashPart;
    }
  }

  const qIdx = clean.indexOf("?");
  let pathPart = qIdx !== -1 ? clean.substring(0, qIdx) : clean;

  if (pathPart === "/index.html" || pathPart === "index.html" || pathPart === "") {
    pathPart = "/";
  }

  if (!pathPart.startsWith("/")) {
    pathPart = "/" + pathPart;
  }

  pathPart = pathPart.replace(/\/+/g, "/");

  if (pathPart.length > 1 && pathPart.endsWith("/")) {
    pathPart = pathPart.slice(0, -1);
  }

  return pathPart;
}

export const route = (path: string) => {
  if (typeof window === "undefined") return;
  if (!path) return;
  const trimmed = path.trim();
  if (/^\s*(?:javascript|data|vbscript|file):/i.test(trimmed)) return;

  if (
    trimmed.startsWith("tel:") ||
    trimmed.startsWith("mailto:") ||
    trimmed.startsWith("whatsapp:") ||
    trimmed.startsWith("https://wa.me") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://")
  ) {
    try {
      window.open(trimmed, "_blank", "noopener,noreferrer");
    } catch {
      window.location.href = trimmed;
    }
    return;
  }

  const clean = normalizeAppPath(trimmed);
  const qIdx = trimmed.indexOf("?");
  const target = qIdx !== -1 ? clean + trimmed.substring(qIdx) : clean;

  try {
    window.history.pushState({}, "", target);
  } catch {
    window.location.hash = target;
  }
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo({ top: 0, behavior: "smooth" });
};

export const toastMessage = (message: string) => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("yafa-toast", { detail: message }));
  }
};

export function Button({
  children,
  onClick,
  kind = "primary",
  type = "button",
  disabled = false,
  className = "",
  style,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  kind?: "primary" | "gold" | "outline" | "ghost" | "danger";
  type?: "button" | "submit";
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <button style={style} className={`btn btn-${kind} ${className}`} onClick={onClick} type={type} disabled={disabled}>
      {children}
    </button>
  );
}

export function Brand({ compact = false, portal }: { compact?: boolean; portal?: "visitor" | "owner" | "admin" }) {
  const handleClick = () => {
    if (portal === "owner") route("/owner/dashboard");
    else if (portal === "admin") route("/admin/dashboard");
    else route("/visitor/home");
  };
  const appearance = useAppAppearance();
  const appImages = useAppImages();
  const customBrandLogo = resolveSlotPrimaryImage(appImages, "brand_logo", "");
  const customSplashIcon = resolveSlotPrimaryImage(appImages, "splash_icon", "");
  const effectiveBrandIcon =
    customBrandLogo && customBrandLogo !== "/icons/icon-512.png"
      ? customBrandLogo
      : customSplashIcon && customSplashIcon !== "/icons/icon-512.png"
        ? customSplashIcon
        : appearance.brand?.appIconUrl && appearance.brand.appIconUrl !== "/icons/icon-512.png"
          ? appearance.brand.appIconUrl
          : "";
  const logoText = appearance.brand?.logoText || "يافع ون";
  const tagline = appearance.brand?.platformTagline || "سوق يافع الإلكتروني";
  const parts = logoText.split(" ");
  const main = parts[0] || "يافع";
  const suffix = parts.slice(1).join(" ") || "ون";

  return (
    <div className={`brand ${compact ? "brand-compact" : ""}`} onClick={handleClick} role="button" tabIndex={0}>
      <div className="brand-mark" aria-hidden="true">
        {effectiveBrandIcon ? (
          <img
            src={effectiveBrandIcon}
            alt=""
            style={{ width: 26, height: 26, borderRadius: 6, objectFit: "cover" }}
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        ) : (
          <>
            <span>▲</span>
            <span>▲</span>
            <i />
          </>
        )}
      </div>
      <strong>
        {main} <em>{suffix}</em>
      </strong>
      {!compact && <small>{tagline}</small>}
    </div>
  );
}

export function TopBar({ back, admin = false, portal }: { back?: string; admin?: boolean; portal?: "visitor" | "owner" | "admin" }) {
  const [currentRole, setCurrentRole] = useState<Role>(null);
  useEffect(() => {
    setCurrentRole((safeStorage.getItem("yafa-role") as Role) || null);
  }, []);
  const effectivePortal = portal || (admin ? "admin" : currentRole === "owner" ? "owner" : "visitor");

  const handleBack = () => {
    if (back) {
      route(back);
    } else if (effectivePortal === "owner") {
      route("/owner/dashboard");
    } else if (effectivePortal === "admin") {
      route("/admin/dashboard");
    } else {
      route("/visitor/home");
    }
  };

  return (
    <header className="topbar">
      <button className="icon-button" aria-label={back ? "رجوع" : "القائمة"} onClick={handleBack}>
        {back ? <ChevronLeft /> : <Menu />}
      </button>
      <Brand compact portal={effectivePortal} />
      <div className="top-actions">
        <button
          className="icon-button"
          aria-label="الإشعارات"
          onClick={() =>
            route(
              effectivePortal === "admin"
                ? "/admin/notifications"
                : effectivePortal === "owner"
                  ? "/owner/reports"
                  : "/visitor/notifications",
            )
          }
        >
          <Bell />
        </button>
        <button
          className="icon-button"
          aria-label="الحساب"
          onClick={() => {
            if (effectivePortal === "owner") route("/owner/setup");
            else if (effectivePortal === "admin") route("/admin/roles");
            else route("/auth/visitor-login");
          }}
        >
          <UserRound />
        </button>
      </div>
    </header>
  );
}

export function Stat({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return (
    <div className="stat">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
      <small>مؤشر فعلي</small>
    </div>
  );
}

export function Modal({ title, children, close }: { title: string; children: React.ReactNode; close: () => void }) {
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={close}>
          <X />
        </button>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function downloadReport(type: "pdf" | "excel", rows?: string[][], filenameBase = "yafa-one-report") {
  if (type === "pdf") {
    if (typeof window !== "undefined") {
      toastMessage("جارٍ فتح نافذة الطباعة وحفظ PDF...");
      window.print();
    }
    return;
  }
  const safeRows =
    rows && rows.length
      ? rows
      : [
          ["#", "البند", "القيمة"],
          ["1", "إجمالي المنتجات", String(loadOwnerProducts().length)],
        ];
  const csv = safeRows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filenameBase}-${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toastMessage("تم تصدير التقرير بصيغة Excel/CSV بنجاح");
}

export const initialCitiesList: CityItem[] = [
  {
    id: "yafa",
    name: "يافع",
    districts: ["لبعوس", "رصد", "الحد", "يهر", "المفلحي", "سرار", "سباح"],
    active: true,
    localManager: "ماجد التركي (المدير العام)",
    storesCount: 582,
  },
  {
    id: "aden",
    name: "عدن",
    districts: ["المنصورة", "الشيخ عثمان", "كريتر", "المعلا", "التواهي", "خور مكسر", "البريقة", "دار سعد"],
    active: false,
    localManager: "بانتظار التعيين",
    storesCount: 0,
  },
  {
    id: "hadhramout",
    name: "حضرموت",
    districts: ["المكلا", "سيئون", "تريم", "الشحر", "القطن"],
    active: false,
    localManager: "بانتظار التعيين",
    storesCount: 0,
  },
];

export function loadAdminCities(): CityItem[] {
  try {
    const raw = safeStorage.getItem("yafa-admin-cities");
    return raw ? JSON.parse(raw) : initialCitiesList;
  } catch {
    return initialCitiesList;
  }
}

export function saveAdminCities(cities: CityItem[]) {
  try {
    safeStorage.setItem("yafa-admin-cities", JSON.stringify(cities));
    if (typeof window !== "undefined") window.dispatchEvent(new Event("yafa-cities-changed"));
  } catch {}
}

export function loadAdminSectionData(section: string): AdminRecordItem[] {
  try {
    const raw = safeStorage.getItem(`yafa-admin-data-${section}`);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

export function saveAdminSectionData(section: string, items: AdminRecordItem[]) {
  try {
    safeStorage.setItem(`yafa-admin-data-${section}`, JSON.stringify(items));
    if (typeof window !== "undefined") window.dispatchEvent(new Event(`yafa-admin-data-${section}`));
  } catch {}
}

export function recordAdminAudit(action: string, section: string, target: string, admin = "ماجد التركي (Super Admin)") {
  void recordAdminAuditFirestore({ action, section, target, admin });
  if (typeof window !== "undefined" && !isNativeAppOrigin()) {
    void (async () => {
      try {
        const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => "") : "";
        await fetch(getApiUrl("/api/security-audit"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-requested-with": "XMLHttpRequest",
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          credentials: "include",
          body: JSON.stringify({
            type: "ADMIN_ACTION",
            action,
            section,
            target,
          }),
        }).catch(() => {});
      } catch {}
    })();
  }
}

export const ADMIN_SECTION_KEYS = new Set([
  "dashboard",
  "establishments",
  "users",
  "cities",
  "categories",
  "stores",
  "products",
  "orders",
  "ads",
  "exchange-rates",
  "payments",
  "used",
  "vehicles",
  "notifications",
  "referrals",
  "reports",
  "analytics",
  "promotions",
  "roles",
  "complaints",
  "backup",
  "audit",
  "settings",
  "carousel",
  "media",
  "activity-images",
  "app-images",
  "professionals",
  "settlements",
  "appearance",
  "fees",
]);

export interface AdminWorkspaceProps {
  mode: "audit" | "review-board" | "app-images" | "appearance" | "section";
  adminType?: string;
  setRole: (role: Role) => void;
}

