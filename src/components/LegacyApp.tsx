'use client'

import { ChangeEvent, ComponentType, DragEvent, FormEvent, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowDown, ArrowUp, BarChart3, Bell, Box, Building2, Calculator, Car, Check, ChevronDown, ChevronLeft, CircleDollarSign,
  CalendarDays, ClipboardList, Clock, Crown, Download, Droplets, Eye, EyeOff, FileSpreadsheet, FileText, Flame, Fuel, Gift, GlassWater,
  Grid2X2, Heart, Home, Image, KeyRound, Landmark, LayoutDashboard, LockKeyhole, LogOut, MapPin,
  Megaphone, Menu, MessageCircle, Navigation, Package, Pencil, Phone, Pill, Plus, RefreshCw, Search, Settings, Share2, ShieldCheck,
  ShoppingBag, ShoppingCart, SlidersHorizontal, Sparkles, Stethoscope, Store, Tag, Trash2, Truck, Upload,
  UserRound, UsersRound, Utensils, Wifi, WifiOff, Wrench, X, Palette
} from "lucide-react";
import { auth, db, storage, logFirestoreError, OperationType } from "@/lib/firebase";
import { validateImageFileSignature } from "@/lib/upload-security";
import {
  type Role,
  type AdminWorkspaceProps,
  type Product,
  type OwnerProduct,
  type CarouselAd,
  type ExchangeRateData,
  type AdminRecordItem,
  green,
  hero,
  market,
  storeImage,
  carImage,
  carouselStorageKey,
  activityImageStorageKey,
  activityBannerStorageKey,
  exchangeRateStorageKey,
  ownerProductsStorageKey,
  ownerSectionsStorageKey,
  safeStorage,
  safeSession,
  useAppAppearance,
  loadOwnerProducts,
  saveOwnerProducts,
  getApiUrl,
  readApiJson,
  clearServerAndFirebaseSession,
  defaultCarouselAds,
  loadPublishedAds,
  loadActivityImages,
  loadActivityBanners,
  homeActivities,
  DEFAULT_EXCHANGE_RATES,
  normalizeApprovedRateDoc,
  isValidApprovedRateDoc,
  loadExchangeRates,
  normalizeAppPath,
  route,
  toastMessage,
  Button,
  Brand,
  TopBar,
  Stat,
  Modal,
  downloadReport,
  loadAdminCities,
  loadAdminSectionData,
  saveAdminSectionData,
  recordAdminAudit,
  ADMIN_SECTION_KEYS,
} from "@/lib/legacy-shared";
import {
  useAppImages,
  resolveSlotPrimaryImage,
  resolveSlotImages,
  compressImageFileToBlob,
  useHomeActivities,
  verifyFirebaseAdminAuthority,
  syncAdminFirestoreIdentity,
  type AppImageEntry,
} from "@/lib/appImages";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  updatePassword,
  verifyBeforeUpdateEmail,
  updateEmail,
  signOut,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  type User as FirebaseUser,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";

export { normalizeAppPath };

const IS_PUBLIC_APP_ONLY = process.env.NEXT_PUBLIC_PUBLIC_APP_ONLY === "1";

async function optimizeOwnerImage(file: File) {
  const sig = await validateImageFileSignature(file, 8_000_000);
  if (!sig.valid) throw new Error(sig.error);
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL("image/webp", .82);
  } catch {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("تعذرت قراءة الصورة"));
      reader.readAsDataURL(file);
    });
  }
}

async function uploadImageWithFallback(file: File, storagePath: string): Promise<{ url: string; cloud: boolean }> {
  const sig = await validateImageFileSignature(file, 15_000_000);
  if (!sig.valid) {
    throw new Error(sig.error);
  }
  if (auth.currentUser) {
    try {
      const compressedRes = await compressImageFileToBlob(file).catch(() => null);
      const uploadPayload: Blob = compressedRes?.blob || file;
      const safeStoragePath = storagePath.replace(/[^a-zA-Z0-9/_.-]/g, "_");
      const storageRef = ref(storage, safeStoragePath);
      const snap = await uploadBytes(storageRef, uploadPayload, {
        contentType: uploadPayload.type || sig.detectedMime,
        customMetadata: { ownerId: auth.currentUser.uid },
      });
      const url = await getDownloadURL(snap.ref);
      return { url, cloud: true };
    } catch (err) {
      console.warn("Storage upload fallback to local optimized image:", err);
    }
  }
  const optimized = await optimizeOwnerImage(file);
  return { url: optimized, cloud: false };
}

async function shareOrCopy(title: string, text: string, url: string) {
  const safeTarget = (url || (typeof window !== "undefined" ? window.location.href : "")).trim();
  const isHttpUrl = /^https?:\/\//i.test(safeTarget);

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share(isHttpUrl ? { title, text, url: safeTarget } : { title, text: `${text}${safeTarget ? ` — ${safeTarget}` : ""}` });
      return;
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      // Fall back to clipboard if Web Share is unavailable/blocked inside iframe
    }
  }

  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(safeTarget);
      toastMessage("تم نسخ الرابط بنجاح");
      return;
    }
  } catch {
    // Continue to legacy textarea execCommand fallback for sandboxed iframes
  }

  if (typeof document !== "undefined" && safeTarget) {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = safeTarget;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "-9999px";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      if (copied) {
        toastMessage("تم نسخ الرابط بنجاح");
        return;
      }
    } catch {}
  }

  toastMessage(`انسخ الرابط يدوياً: ${safeTarget}`);
}

function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

function getArabicAuthError(err: any): string {
  const code = err?.code || "";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
  }
  if (code === "auth/email-already-in-use") return "هذا البريد الإلكتروني مسجل مسبقاً. يمكنك تسجيل الدخول أو استعادة كلمة المرور.";
  if (code === "auth/weak-password") return "كلمة المرور ضعيفة، استخدم 6 أحرف على الأقل.";
  if (code === "auth/invalid-email") return "صيغة البريد الإلكتروني غير صحيحة.";
  if (code === "auth/requires-recent-login") {
    return "يتطلب تنفيذ هذه العملية إعادة تسجيل الدخول مؤخراً للمتابعة.";
  }
  if (code === "auth/operation-not-allowed") {
    return "خدمة المصادقة في Firebase غير مفعّلة (Email/Password). يرجى تفعيلها من لوحة تحكم Firebase.";
  }
  if (code === "auth/too-many-requests") return "تم تجاوز عدد المحاولات المسموح. يرجى الانتظار قليلاً ثم المحاولة مرة أخرى.";
  if (code === "auth/network-request-failed") return "تعذر الاتصال بخدمة المصادقة. تحقق من اتصالك بالإنترنت.";
  return err?.message || "تعذر إتمام المصادقة.";
}

async function finalizeVerifiedOwnerSession(
  fbUser: FirebaseUser,
  setRole: (role: Role) => void,
  fallbackMeta?: {
    name?: string;
    phone?: string;
    establishmentName?: string;
    district?: string;
    activity?: string;
  },
): Promise<{ establishmentId: string; email: string }> {
  await fbUser.reload().catch(() => {});
  const refreshed = auth.currentUser || fbUser;
  const cleanEmail = (refreshed.email || "").trim().toLowerCase();

  if (!cleanEmail || cleanEmail.endsWith("@phone.yafaone.app")) {
    throw new Error("يرجى ربط الحساب ببريد إلكتروني حقيقي وتأكيده قبل الدخول.");
  }
  if (!refreshed.emailVerified) {
    throw new Error("يجب تأكيد البريد الإلكتروني عبر رابط التفعيل قبل استخدام صلاحيات صاحب المنشأة.");
  }

  const idToken = await refreshed.getIdToken(true);
  const safeNameFallback = (
    fallbackMeta?.name ||
    refreshed.displayName ||
    safeStorage.getItem("yafa-draft-owner-name") ||
    ""
  ).trim();
  const safePhoneFallback = (
    fallbackMeta?.phone ||
    safeStorage.getItem("yafa-owner-phone") ||
    ""
  ).trim();

  const sessionRes = await fetch(getApiUrl("/api/session"), {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
    credentials: "include",
    body: JSON.stringify({
      role: "owner",
      email: cleanEmail,
      firebaseIdToken: idToken,
      name: safeNameFallback || undefined,
      phone: safePhoneFallback || undefined,
    }),
  });
  const sessionJson = await readApiJson(sessionRes);
  if (!sessionRes.ok || !sessionJson?.success) {
    throw new Error(sessionJson?.error || "تعذر التحقق من البريد الإلكتروني المؤكد على الخادم.");
  }

  let userDocData: Record<string, any> = {};
  const userRef = doc(db, "users", refreshed.uid);
  try {
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      userDocData = userSnap.data() as Record<string, any>;
    }
  } catch {}

  const resolvedName = (
    safeNameFallback ||
    userDocData.name ||
    sessionJson.name ||
    "صاحب منشأة"
  ).trim();
  const resolvedPhone = (
    safePhoneFallback ||
    userDocData.phoneNumber ||
    sessionJson.phone ||
    ""
  ).trim();
  const resolvedDistrict = (fallbackMeta?.district || userDocData.district || "لبعوس").trim();
  const resolvedActivity = (fallbackMeta?.activity || userDocData.activity || "متجر تجاري").trim();
  const resolvedEstTitle = (
    fallbackMeta?.establishmentName ||
    userDocData.establishmentName ||
    safeStorage.getItem("yafa-draft-est-name") ||
    `منشأة ${resolvedName}`
  ).trim();

  await setDoc(
    userRef,
    {
      uid: refreshed.uid,
      email: cleanEmail,
      emailVerified: true,
      name: resolvedName,
      ...(resolvedPhone ? { phoneNumber: resolvedPhone } : {}),
      role: "owner",
      status: "active",
      updatedAt: new Date().toISOString(),
      ...(!userDocData.createdAt ? { createdAt: new Date().toISOString() } : {}),
    },
    { merge: true },
  ).catch((err) => logFirestoreError(err, OperationType.WRITE, `users/${refreshed.uid}`));

  let estId = "";
  try {
    const estSnap = await getDocs(query(collection(db, "establishments"), where("ownerId", "==", refreshed.uid)));
    if (!estSnap.empty) {
      const first = estSnap.docs[0];
      const data = first.data() as any;
      estId = first.id;
      const storePhone = (data.phone || resolvedPhone || "").trim();
      safeStorage.setItem("yafa-owner-est-id", estId);
      safeStorage.setItem("yafa-draft-est-name", data.name || resolvedEstTitle);
      if (storePhone) safeStorage.setItem("yafa-owner-phone", storePhone);
      safeStorage.setItem("yafa-owner-profile", JSON.stringify({
        id: first.id,
        name: data.name || resolvedEstTitle,
        ownerName: data.ownerName || resolvedName,
        email: cleanEmail,
        phone: storePhone,
        district: data.district || resolvedDistrict,
        activity: data.activity || data.category || resolvedActivity,
        address: data.address || `يافع · ${data.district || resolvedDistrict}`,
        description: data.description || data.name || resolvedEstTitle,
        logo: data.logo || data.logoUrl || "",
        coverImage: data.coverImage || "",
        gallery: Array.isArray(data.gallery) ? data.gallery : [],
      }));
    }
  } catch {}

  if (!estId) {
    estId = userDocData.establishmentId || `EST-${Date.now().toString().slice(-6)}`;
    const nowIso = new Date().toISOString();
    await setDoc(
      doc(db, "establishments", estId),
      {
        id: estId,
        name: resolvedEstTitle,
        ownerId: refreshed.uid,
        ownerName: resolvedName,
        email: cleanEmail,
        phone: resolvedPhone,
        category: resolvedActivity,
        activity: resolvedActivity,
        district: resolvedDistrict,
        address: `يافع · ${resolvedDistrict}`,
        description: resolvedEstTitle,
        approved: false,
        active: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true },
    ).catch((err) => logFirestoreError(err, OperationType.WRITE, `establishments/${estId}`));

    await setDoc(
      userRef,
      { establishmentId: estId, establishmentName: resolvedEstTitle },
      { merge: true },
    ).catch(() => {});

    const newEst: AdminRecordItem = {
      id: estId,
      title: resolvedEstTitle,
      detail: `${resolvedDistrict} · ${resolvedActivity} · المالك: ${resolvedName}`,
      status: "قيد المراجعة",
      date: new Intl.DateTimeFormat("ar-YE", { dateStyle: "medium" }).format(new Date()),
    };
    const existingList = loadAdminSectionData("establishments");
    if (!existingList.some((item) => item.id === estId)) {
      saveAdminSectionData("establishments", [newEst, ...existingList]);
    }

    safeStorage.setItem("yafa-owner-est-id", estId);
    safeStorage.setItem("yafa-draft-est-name", resolvedEstTitle);
    if (resolvedPhone) safeStorage.setItem("yafa-owner-phone", resolvedPhone);
    safeStorage.setItem("yafa-owner-profile", JSON.stringify({
      id: estId,
      name: resolvedEstTitle,
      ownerName: resolvedName,
      email: cleanEmail,
      district: resolvedDistrict,
      activity: resolvedActivity,
      address: `يافع · ${resolvedDistrict}`,
      description: resolvedEstTitle,
      phone: resolvedPhone,
    }));
  }

  safeStorage.removeItem("yafa-visitor-auth");
  safeStorage.setItem("yafa-role", "owner");
  safeStorage.setItem("yafa-user-email", cleanEmail);
  if (resolvedName) safeStorage.setItem("yafa-draft-owner-name", resolvedName);
  if (resolvedPhone) safeStorage.setItem("yafa-owner-phone", resolvedPhone);
  setRole("owner");
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("yafa-owner-verified", { detail: true }));
  }
  if (typeof document !== "undefined") {
    document.cookie = "yafa-role=owner; path=/; max-age=2592000; SameSite=Lax";
  }

  return { establishmentId: estId, email: cleanEmail };
}

async function syncFirebaseBridgeStrict(
  fbBridgeEmail?: string,
  fbBridgeSecret?: string,
): Promise<{ user: any; error?: string }> {
  if (!fbBridgeEmail || !fbBridgeSecret) {
    return { user: auth.currentUser, error: "بيانات الربط مع Firebase غير مكتملة." };
  }
  try {
    await setPersistence(auth, browserLocalPersistence).catch(() => {});
    const cred = await signInWithEmailAndPassword(auth, fbBridgeEmail, fbBridgeSecret);
    return { user: cred.user };
  } catch (err: any) {
    const code = err?.code || "";
    if (code === "auth/user-not-found" || code === "auth/invalid-credential") {
      try {
        const created = await createUserWithEmailAndPassword(auth, fbBridgeEmail, fbBridgeSecret);
        return { user: created.user };
      } catch (createErr: any) {
        return {
          user: auth.currentUser,
          error: getArabicAuthError(createErr),
        };
      }
    }
    return {
      user: auth.currentUser,
      error: getArabicAuthError(err),
    };
  }
}

async function syncFirebaseBridgeClient(fbBridgeEmail?: string, fbBridgeSecret?: string) {
  const res = await syncFirebaseBridgeStrict(fbBridgeEmail, fbBridgeSecret);
  return res.user;
}



function usePublishedAds() {
  const [ads, setAds] = useState<CarouselAd[]>(defaultCarouselAds);
  useEffect(() => {
    setAds(loadPublishedAds());
    const update = () => setAds(loadPublishedAds());
    window.addEventListener("yafa-carousel-published", update);
    window.addEventListener("storage", update);
    let unsub: (() => void) | null = null;
    try {
      unsub = onSnapshot(
        doc(db, "settings", "carousel"),
        (snap) => {
          if (snap.exists() && Array.isArray(snap.data()?.items) && snap.data().items.length) {
            const items = snap.data().items as CarouselAd[];
            setAds(items);
            safeStorage.setItem(carouselStorageKey, JSON.stringify(items));
          }
        },
        () => {},
      );
    } catch {}
    return () => {
      window.removeEventListener("yafa-carousel-published", update);
      window.removeEventListener("storage", update);
      if (unsub) unsub();
    };
  }, []);
  return ads;
}



function useActivityImages() {
  const [images, setImages] = useState<Record<string, string>>({});
  useEffect(() => {
    setImages(loadActivityImages());
    const update = () => setImages(loadActivityImages());
    window.addEventListener("yafa-activity-images", update);
    window.addEventListener("storage", update);
    let unsub: (() => void) | null = null;
    try {
      unsub = onSnapshot(
        doc(db, "settings", "activityImages"),
        (snap) => {
          if (snap.exists() && snap.data()?.cards) {
            const cards = snap.data().cards as Record<string, string>;
            setImages((prev) => ({ ...prev, ...cards }));
            safeStorage.setItem(activityImageStorageKey, JSON.stringify(cards));
          }
        },
        () => {},
      );
    } catch {}
    return () => {
      window.removeEventListener("yafa-activity-images", update);
      window.removeEventListener("storage", update);
      if (unsub) unsub();
    };
  }, []);
  return images;
}



function useActivityBanners() {
  const [images, setImages] = useState<Record<string, string>>({});
  useEffect(() => {
    setImages(loadActivityBanners());
    const update = () => setImages(loadActivityBanners());
    window.addEventListener("yafa-activity-banners", update);
    window.addEventListener("storage", update);
    let unsub: (() => void) | null = null;
    try {
      unsub = onSnapshot(
        doc(db, "settings", "activityImages"),
        (snap) => {
          if (snap.exists() && snap.data()?.banners) {
            const banners = snap.data().banners as Record<string, string>;
            setImages((prev) => ({ ...prev, ...banners }));
            safeStorage.setItem(activityBannerStorageKey, JSON.stringify(banners));
          }
        },
        () => {},
      );
    } catch {}
    return () => {
      window.removeEventListener("yafa-activity-banners", update);
      window.removeEventListener("storage", update);
      if (unsub) unsub();
    };
  }, []);
  return images;
}



function formatRateTimestamp(updatedAt?: string, dateStyle: "short" | "medium" = "short"): string {
  if (!updatedAt) return "غير متاح";
  try {
    const d = new Date(updatedAt);
    if (Number.isNaN(d.getTime())) return "غير متاح";
    return new Intl.DateTimeFormat("ar-YE", { dateStyle, timeStyle: "short" }).format(d);
  } catch {
    return "غير متاح";
  }
}



function ScenicHero({ title, subtitle, icon, image, activity = false, slotId }: { title: string; subtitle: string; icon?: React.ReactNode; image?: string; activity?: boolean; slotId?: string }) {
  const appearance = useAppAppearance();
  const appImages = useAppImages();
  const fallbackHero = appearance.brand?.scenicLandscapeUrl || hero;
  const effectiveImage =
    image ||
    (slotId
      ? resolveSlotPrimaryImage(appImages, slotId, fallbackHero)
      : resolveSlotPrimaryImage(appImages, "scenic_default_hero", fallbackHero));
  if (activity) {
    return <section className="activity-cover-hero">
      <div className="activity-cover-media">
        <img
          src={effectiveImage}
          alt={title}
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.onerror = null;
            e.currentTarget.src = fallbackHero;
          }}
        />
      </div>
      <div className="activity-cover-header">
        {icon && <span className="activity-cover-icon">{icon}</span>}
        <div className="activity-cover-text">
          <span className="eyebrow">يافع ون · يافع فقط</span>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
      </div>
    </section>;
  }
  const overlay = "linear-gradient(90deg,rgba(255,255,255,.94),rgba(255,255,255,.45))";
  return <section className="scenic-hero" style={{ backgroundImage: `${overlay},url(${effectiveImage})` }}>
    <div>{icon}<span className="eyebrow">يافع ون · يافع فقط</span><h1>{title}</h1><p>{subtitle}</p></div>
  </section>;
}

function Toast() {
  const [text, setText] = useState("");
  useEffect(() => {
    const handler = (event: Event) => {
      setText((event as CustomEvent).detail);
      window.setTimeout(() => setText(""), 2400);
    };
    window.addEventListener("yafa-toast", handler);
    return () => window.removeEventListener("yafa-toast", handler);
  }, []);
  return text ? <div className="toast" role="status"><Check />{text}</div> : null;
}

function Entry() {
  const appearance = useAppAppearance();
  const appImages = useAppImages();
  const welcomeIcon = resolveSlotPrimaryImage(appImages, "entry_welcome_icon", appearance.brand?.appIconUrl || "/icons/icon-512.png");
  return <main className="entry" dir="rtl">
    <div className="entry-clouds" />
    <img className="welcome-official-icon" src={welcomeIcon} alt="يافع ون | YAFA ONE" />
    <Brand />
    <section className="entry-copy"><h1>مرحباً بك في {appearance.brand?.logoText || "يافع ون"}</h1><p>{appearance.brand?.platformTagline || "سوق إلكتروني يجمع منتجات وخدمات يافع من أهلها وإلى أهلها"}</p></section>
    <div className="entry-options">
      <button className="role-card" onClick={() => route("/visitor/home")}><ShoppingBag /><span><strong>دخول زائر</strong><small>تصفح السوق واكتشف المنتجات والخدمات بدون تسجيل دخول</small></span><ChevronLeft /></button>
      <button className="role-card" onClick={() => route("/auth/owner-login")}><Store /><span><strong>دخول صاحب المنشأة</strong><small>إدارة متجرك ومنتجاتك وطلبات متجرك فقط</small></span><ChevronLeft /></button>
    </div>
    <div className="entry-mini">
      <Button kind="outline" onClick={() => route("/visitor/share")}><Share2 /> مشاركة التطبيق</Button>
    </div>
    <p className="prototype-note"><LockKeyhole /> منصة يافع ون · نطاق يافع فقط · عمولة 0%.</p>
    <div className="landscape" />
  </main>;
}

function sanitizeYemeniLocalPhone(raw: string): string {
  const ascii = String(raw || "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  let digits = ascii.replace(/[^\d]/g, "");
  while (digits.startsWith("00") && digits.length > 9) digits = digits.slice(2);
  while (digits.startsWith("967") && digits.length > 9) digits = digits.slice(3);
  if (digits.startsWith("0") && digits.length > 9) digits = digits.slice(1);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits.slice(0, 9);
}

function formatYemeniSubmitPhone(raw: string): string {
  const local = sanitizeYemeniLocalPhone(raw);
  if (!/^7[01378]\d{7}$/.test(local)) return "";
  return `+967${local}`;
}

function YafaAuthScreenFrame({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack: () => void;
  children: React.ReactNode;
}) {
  return (
    <main className="yafa-auth-page" dir="rtl">
      <div className="yafa-auth-card">
        <header className="yafa-auth-header">
          <button type="button" className="yafa-auth-back-btn" aria-label="رجوع" onClick={onBack}>
            <ChevronLeft size={26} strokeWidth={2.4} />
          </button>
          <h1 className="yafa-auth-title">{title}</h1>
        </header>
        <div className="yafa-auth-divider" />
        <div className="yafa-auth-body">{children}</div>
        <div className="yafa-auth-dunes" aria-hidden="true">
          <div className="yafa-auth-dune-back" />
          <div className="yafa-auth-dune-mid" />
          <div className="yafa-auth-dune-accent" />
          <div className="yafa-auth-dune-accent-right" />
          <div className="yafa-auth-dune-front" />
        </div>
      </div>
    </main>
  );
}

function YafaPhonePrefixInput({
  value,
  onChange,
  placeholder = "",
  autoComplete = "tel-national",
  required = true,
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
}) {
  return (
    <div className="yafa-auth-phone-box">
      <span className="yafa-auth-phone-prefix" dir="ltr">+967</span>
      <input
        type="tel"
        inputMode="tel"
        dir="ltr"
        maxLength={14}
        value={value}
        onChange={(e) => onChange(sanitizeYemeniLocalPhone(e.target.value))}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
      />
    </div>
  );
}

function YafaPasswordField({
  value,
  onChange,
  placeholder = "",
  minLength = 6,
  autoComplete = "current-password",
  required = true,
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  minLength?: number;
  autoComplete?: string;
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="yafa-auth-pass-box">
      <input
        type={visible ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        minLength={minLength}
        autoComplete={autoComplete}
        required={required}
      />
      <button
        type="button"
        className="yafa-auth-eye-btn"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
        aria-pressed={visible}
      >
        {visible ? <EyeOff size={20} /> : <Eye size={20} />}
      </button>
    </div>
  );
}

function Auth({ kind, setRole }: { kind: "owner" | "admin"; setRole: (role: Role) => void }) {
  // Admin & Owner shared email state
  const [email, setEmail] = useState("");
  // Owner Firebase Email/Password + Legacy Phone Link state
  const [ownerMode, setOwnerMode] = useState<"login" | "reset" | "verify" | "legacy">("login");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoMsg, setInfoMsg] = useState("");
  const [returnUrl, setReturnUrl] = useState<string | null>(null);
  const [activeOwnerEmail, setActiveOwnerEmail] = useState("");
  const [activeAdminEmail, setActiveAdminEmail] = useState("");
  const [rememberAdmin, setRememberAdmin] = useState(true);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    let cancelled = false;
    if (typeof window !== "undefined") {
      setReturnUrl(new URLSearchParams(window.location.search).get("return"));
      if (kind === "owner") {
        const currentUser = auth.currentUser;
        const currentEmail = (currentUser?.email || "").toLowerCase();
        if (
          currentUser &&
          currentUser.emailVerified &&
          !currentEmail.endsWith("@phone.yafaone.app") &&
          safeStorage.getItem("yafa-role") === "owner"
        ) {
          setActiveOwnerEmail(currentEmail || safeStorage.getItem("yafa-user-email") || "حساب صاحب المنشأة");
        } else if (
          currentUser &&
          !currentUser.emailVerified &&
          currentEmail &&
          !currentEmail.endsWith("@phone.yafaone.app") &&
          safeStorage.getItem("yafa-role") !== "admin"
        ) {
          setOwnerEmail(currentEmail);
          setOwnerMode("verify");
          setInfoMsg("بريدك الإلكتروني بانتظار التفعيل. افتح رابط التفعيل المرسل إلى بريدك ثم اضغط «تحقق الآن».");
        }
      }
      if (kind === "admin") {
        verifyFirebaseAdminAuthority().then((res) => {
          if (!cancelled && res.isAdmin && res.email) {
            setActiveAdminEmail(res.email);
          }
        }).catch(() => {});
      }
    }
    return () => {
      cancelled = true;
    };
  }, [kind]);

  const completeAdminLogin = async (verifiedEmail: string, firebaseIdToken: string) => {
    const res = await fetch(getApiUrl("/api/session"), {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
      credentials: "include",
      body: JSON.stringify({
        role: "admin",
        email: verifiedEmail,
        password,
        firebaseIdToken,
      }),
    });
    const json = await readApiJson(res);
    if (!res.ok || !json?.success) {
      throw new Error(json?.error || "فشل التحقق من صلاحية الإدارة على الخادم.");
    }

    await syncAdminFirestoreIdentity();
    setRole("admin");
    safeStorage.setItem("yafa-role", "admin");
    safeStorage.setItem("yafa-user-email", verifiedEmail);
    if (typeof document !== "undefined") {
      document.cookie = "yafa-role=admin; path=/; max-age=2592000; SameSite=Lax";
    }
    recordAdminAudit("تسجيل دخول إداري", "المصادقة والأمان", `دخول المدير العام: ${verifiedEmail}`);
    toastMessage("مرحباً بالمدير العام: تم تسجيل الدخول بنجاح");
    const destination =
      returnUrl && (returnUrl.startsWith("/admin/") || returnUrl.startsWith("/management/"))
        ? returnUrl
        : "/admin/dashboard";
    route(destination);
  };

  const submitAdmin = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes("@") || password.length < 6) {
      return setError("أدخل البريد الإداري المعتمد وكلمة المرور الصحيحة.");
    }
    setError("");
    setInfoMsg("");
    setLoading(true);
    try {
      if (rememberAdmin) {
        await setPersistence(auth, browserLocalPersistence).catch(() => {});
      }
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      const firebaseIdToken = await cred.user.getIdToken(true);
      const authority = await verifyFirebaseAdminAuthority(true);
      if (!authority.isAdmin) {
        await signOut(auth).catch(() => {});
        throw new Error(authority.reason || "هذا الحساب غير مصرح له بالدخول كمدير نظام.");
      }
      await completeAdminLogin(authority.email || cleanEmail, firebaseIdToken);
    } catch (err: any) {
      setError(getArabicAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAdmin = async () => {
    setError("");
    setInfoMsg("");
    setLoading(true);
    try {
      if (rememberAdmin) {
        await setPersistence(auth, browserLocalPersistence).catch(() => {});
      }
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      const token = await result.user.getIdToken(true);
      const authority = await verifyFirebaseAdminAuthority(true);
      if (!authority.isAdmin) {
        await signOut(auth).catch(() => {});
        throw new Error(authority.reason || "هذا الحساب غير مصرح له بالدخول كمدير نظام.");
      }
      await completeAdminLogin(authority.email || (result.user.email || "").toLowerCase(), token);
    } catch (err: any) {
      setError(getArabicAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleAdminPasswordReset = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return setError("أدخل البريد الإداري المعتمد أولاً لاستعادة كلمة المرور.");
    }
    setError("");
    setResetLoading(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setInfoMsg("تم إرسال رابط استعادة كلمة المرور إلى البريد الإداري عبر Firebase.");
      toastMessage("تم إرسال رابط استعادة كلمة المرور");
    } catch (err: any) {
      setError(getArabicAuthError(err));
    } finally {
      setResetLoading(false);
    }
  };

  const submitOwnerLogin = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = ownerEmail.trim().toLowerCase();
    if (!isValidEmailAddress(cleanEmail)) {
      return setError("أدخل بريداً إلكترونياً صحيحاً.");
    }
    if (password.length < 6) {
      return setError("كلمة المرور يجب أن تتكون من 6 أحرف على الأقل.");
    }
    setError("");
    setInfoMsg("");
    setLoading(true);
    try {
      await setPersistence(auth, browserLocalPersistence).catch(() => {});
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      await cred.user.reload().catch(() => {});
      const currentUser = auth.currentUser || cred.user;

      if (!currentUser.emailVerified) {
        setRole(null);
        safeStorage.removeItem("yafa-role");
        setOwnerMode("verify");
        setError("لم يتم تأكيد بريدك الإلكتروني بعد. يجب فتح رابط التحقق المرسل إلى بريدك قبل الدخول إلى لوحة المنشأة.");
        return;
      }

      await finalizeVerifiedOwnerSession(currentUser, setRole);
      toastMessage("تم تسجيل الدخول بنجاح إلى بوابة المنشأة");
      const destination = returnUrl && returnUrl.startsWith("/owner/") ? returnUrl : "/owner/dashboard";
      route(destination);
    } catch (err: any) {
      setError(getArabicAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleOwnerResendVerification = async () => {
    if (!auth.currentUser) {
      return setError("يرجى تسجيل الدخول بالبريد الإلكتروني وكلمة المرور أولاً لإعادة إرسال رابط التحقق.");
    }
    if (resendCooldown > 0) return;
    setError("");
    setInfoMsg("");
    setResendLoading(true);
    try {
      await sendEmailVerification(auth.currentUser);
      setResendCooldown(60);
      setInfoMsg("تم إعادة إرسال رابط التحقق إلى بريدك الإلكتروني. تحقق من البريد الوارد أو مجلد الرسائل غير المرغوب فيها (Spam).");
      toastMessage("تم إرسال رابط التحقق إلى بريدك الإلكتروني");
    } catch (err: any) {
      setError(getArabicAuthError(err));
    } finally {
      setResendLoading(false);
    }
  };

  const handleOwnerCheckVerification = async () => {
    if (!auth.currentUser) {
      setOwnerMode("login");
      return setError("انتهت الجلسة المؤقتة، يرجى تسجيل الدخول بالبريد الإلكتروني وكلمة المرور.");
    }
    setError("");
    setInfoMsg("");
    setLoading(true);
    try {
      await auth.currentUser.reload();
      if (!auth.currentUser.emailVerified) {
        return setError("لم يتم تأكيد البريد الإلكتروني بعد. افتح رابط التحقق في رسالتك ثم اضغط «تحقق الآن».");
      }
      await finalizeVerifiedOwnerSession(auth.currentUser, setRole);
      toastMessage("تم تأكيد البريد الإلكتروني والدخول بنجاح");
      const destination = returnUrl && returnUrl.startsWith("/owner/") ? returnUrl : "/owner/dashboard";
      route(destination);
    } catch (err: any) {
      setError(getArabicAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const submitOwnerReset = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = ownerEmail.trim().toLowerCase();
    if (!isValidEmailAddress(cleanEmail)) {
      return setError("أدخل البريد الإلكتروني المسجل لاستعادة كلمة المرور.");
    }
    setError("");
    setInfoMsg("");
    setResetLoading(true);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setInfoMsg("تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني. افتح الرابط لتعيين كلمة مرور جديدة ثم سجّل الدخول.");
      toastMessage("تم إرسال رابط استعادة كلمة المرور إلى بريدك");
    } catch (err: any) {
      setError(getArabicAuthError(err));
    } finally {
      setResetLoading(false);
    }
  };

  const submitOwnerLegacyLink = async (e: FormEvent) => {
    e.preventDefault();
    const formattedPhone = formatYemeniSubmitPhone(phone);
    const cleanNewEmail = ownerEmail.trim().toLowerCase();
    if (!formattedPhone) {
      return setError("أدخل رقم الجوال اليمني المسجل سابقاً (9 أرقام يبدأ بـ 7).");
    }
    if (password.length < 6) {
      return setError("أدخل كلمة المرور الحالية للحساب.");
    }
    if (!isValidEmailAddress(cleanNewEmail)) {
      return setError("أدخل بريداً إلكترونياً حقيقياً وصحيحاً لربطه بحسابك.");
    }
    setError("");
    setInfoMsg("");
    setLoading(true);
    try {
      const res = await fetch(getApiUrl("/api/auth/phone-login"), {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
        credentials: "include",
        body: JSON.stringify({ role: "owner", phone: formattedPhone, password }),
      });
      const json = await readApiJson(res);
      if (!res.ok || !json?.success) {
        return setError(json?.error || "تعذر التحقق من بيانات الحساب القديم. تأكد من رقم الجوال وكلمة المرور.");
      }

      const fbSync = await syncFirebaseBridgeStrict(json.fbBridgeEmail, json.fbBridgeSecret);
      const fbUser = fbSync.user;
      if (!fbUser) {
        return setError(fbSync.error || "تعذر الوصول إلى سجل الحساب القديم في Firebase Authentication.");
      }

      try {
        await updatePassword(fbUser, password);
      } catch {}

      try {
        await verifyBeforeUpdateEmail(fbUser, cleanNewEmail);
      } catch (emailErr: any) {
        if (emailErr?.code === "auth/operation-not-allowed") {
          await updateEmail(fbUser, cleanNewEmail);
          await sendEmailVerification(fbUser);
        } else {
          throw emailErr;
        }
      }

      await setDoc(
        doc(db, "users", fbUser.uid),
        {
          uid: fbUser.uid,
          email: cleanNewEmail,
          pendingEmail: cleanNewEmail,
          emailVerified: false,
          name: json.user?.name || "صاحب منشأة",
          phoneNumber: json.user?.phone || formattedPhone,
          ...(json.user?.establishmentId ? { establishmentId: json.user.establishmentId } : {}),
          ...(json.user?.establishmentName ? { establishmentName: json.user.establishmentName } : {}),
          role: "owner",
          status: "pending",
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      ).catch(() => {});

      await clearServerAndFirebaseSession();
      setRole(null);
      safeStorage.removeItem("yafa-role");
      setOwnerMode("login");
      setPassword("");
      setInfoMsg(
        `تم ربط حساب منشأتك وإرسال رابط التأكيد إلى ${cleanNewEmail}. افتح رابط التفعيل في بريدك الإلكتروني ثم سجّل الدخول بالبريد وكلمة المرور مع بقاء كافة بيانات منشأتك محفوظة.`,
      );
      toastMessage("تم إرسال رابط التأكيد لربط حسابك بالبريد الإلكتروني");
    } catch (err: any) {
      setError(getArabicAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleOwnerLogout = async () => {
    await clearServerAndFirebaseSession();
    safeStorage.removeItem("yafa-role");
    safeStorage.removeItem("yafa-user-email");
    safeStorage.removeItem("yafa-owner-phone");
    setRole(null);
    setActiveOwnerEmail("");
    setOwnerMode("login");
    toastMessage("تم تسجيل الخروج من حساب صاحب المنشأة");
  };

  const appImages = useAppImages();
  const authBanner = resolveSlotPrimaryImage(appImages, "auth_login_banner", "");

  if (kind === "admin") {
    const handleAdminLogoutFromGate = async () => {
      await clearServerAndFirebaseSession();
      safeStorage.removeItem("yafa-role");
      setRole(null);
      setActiveAdminEmail("");
      toastMessage("تم تسجيل الخروج من جلسة الإدارة");
    };

    if (activeAdminEmail) {
      return <main className="auth-page">
        <TopBar back="/" />
        <div className="auth-shell">
          <Brand />
          <span className="eyebrow">بوابة الإدارة العليا</span>
          <h1>جلسة المدير العام نشطة</h1>
          <div className="alert success"><Check /><span>الحساب الموثق: <b dir="ltr">{activeAdminEmail}</b></span></div>
          <div style={{ display: "grid", gap: "10px" }}>
            <Button
              type="button"
              kind="gold"
              onClick={async () => {
                if (auth.currentUser) {
                  const idToken = await auth.currentUser.getIdToken(true).catch(() => "");
                  if (idToken) {
                    await fetch(getApiUrl("/api/session"), {
                      method: "POST",
                      headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
                      credentials: "include",
                      body: JSON.stringify({ role: "admin", email: activeAdminEmail, firebaseIdToken: idToken }),
                    }).catch(() => {});
                  }
                }
                setRole("admin");
                safeStorage.setItem("yafa-role", "admin");
                const destination =
                  returnUrl && (returnUrl.startsWith("/admin/") || returnUrl.startsWith("/management/"))
                    ? returnUrl
                    : "/admin/dashboard";
                route(destination);
              }}
            >
              <ShieldCheck /> الدخول مباشرة إلى لوحة الإدارة
            </Button>
            <Button type="button" kind="outline" onClick={handleAdminLogoutFromGate}>
              <LogOut /> تسجيل الخروج وتبديل الحساب
            </Button>
          </div>
        </div>
      </main>;
    }

    return <main className="auth-page">
      <TopBar back="/" />
      <div className="auth-shell">
        {authBanner && authBanner !== hero && (
          <img
            src={authBanner}
            alt="يافع ون"
            style={{ width: "100%", height: "110px", objectFit: "cover", borderRadius: "14px", marginBottom: "10px" }}
            onError={(e) => { e.currentTarget.style.display = "none"; }}
          />
        )}
        <Brand />
        <span className="eyebrow">بوابة الإدارة العليا</span>
        <h1>دخول مدير النظام</h1>
        <p>دخول خاص بالإدارة المعتمدة وموثق بـ Firebase Authentication</p>
        {error && <div className="alert error"><AlertTriangle />{error}</div>}
        {infoMsg && <div className="alert success"><Check />{infoMsg}</div>}
        <form onSubmit={submitAdmin}>
          <label>البريد الإداري<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="أدخل البريد الإداري المعتمد" autoComplete="username" required /></label>
          <label>كلمة المرور<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" required /></label>
          <div className="form-row">
            <label className="check"><input type="checkbox" checked={rememberAdmin} onChange={(e) => setRememberAdmin(e.target.checked)} /> حفظ الجلسة بأمان</label>
            <button type="button" className="text-link" disabled={resetLoading} onClick={handleAdminPasswordReset}>
              {resetLoading ? "جارٍ الإرسال..." : "نسيت كلمة المرور؟"}
            </button>
          </div>
          <Button type="submit" disabled={loading}>{loading ? <><span className="spinner" /> جارٍ التحقق...</> : <><LockKeyhole /> تسجيل دخول الإدارة</>}</Button>
          <Button type="button" kind="outline" disabled={loading} onClick={handleGoogleAdmin}><ShieldCheck /> الدخول بحساب Google المعتمد</Button>
        </form>
      </div>
    </main>;
  }

  if (activeOwnerEmail) {
    return (
      <YafaAuthScreenFrame title="دخول صاحب المنشأة" onBack={() => route("/")}>
        <div className="yafa-auth-form">
          <div className="alert success">
            <Check />
            <span>جلسة صاحب المنشأة نشطة ومؤكدة (<b dir="ltr">{activeOwnerEmail}</b>)</span>
          </div>
          <button
            type="button"
            className="yafa-auth-primary-btn"
            onClick={() => route(returnUrl && returnUrl.startsWith("/owner/") ? returnUrl : "/owner/dashboard")}
          >
            الانتقال إلى لوحة المنشأة
          </button>
          <div className="yafa-auth-links-stack">
            <button type="button" className="yafa-auth-gold-link" onClick={handleOwnerLogout}>
              تسجيل الخروج
            </button>
            <button type="button" className="yafa-auth-gold-link" onClick={() => route("/visitor/home")}>
              متابعة كزائر
            </button>
          </div>
        </div>
      </YafaAuthScreenFrame>
    );
  }

  const screenTitle =
    ownerMode === "reset"
      ? "استعادة كلمة المرور"
      : ownerMode === "verify"
        ? "تأكيد البريد الإلكتروني"
        : ownerMode === "legacy"
          ? "ربط الحساب القديم بالبريد"
          : "دخول صاحب المنشأة";

  return (
    <YafaAuthScreenFrame
      title={screenTitle}
      onBack={() => {
        if (ownerMode !== "login") {
          setError("");
          setInfoMsg("");
          setOwnerMode("login");
        } else {
          route("/");
        }
      }}
    >
      {error && <div className="alert error"><AlertTriangle />{error}</div>}
      {infoMsg && <div className="alert success"><Check />{infoMsg}</div>}

      {ownerMode === "login" && (
        <form className="yafa-auth-form" onSubmit={submitOwnerLogin}>
          <label className="yafa-auth-label">
            البريد الإلكتروني
            <input
              className="yafa-auth-input"
              type="email"
              dir="ltr"
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="name@example.com"
              autoComplete="email"
              required
            />
          </label>
          <label className="yafa-auth-label">
            كلمة المرور
            <YafaPasswordField value={password} onChange={setPassword} minLength={6} autoComplete="current-password" />
          </label>
          <button
            type="button"
            className="yafa-auth-gold-link"
            onClick={() => {
              setError("");
              setInfoMsg("");
              setOwnerMode("reset");
            }}
          >
            نسيت كلمة المرور؟
          </button>
          <button type="submit" className="yafa-auth-primary-btn" disabled={loading}>
            {loading ? <><span className="spinner" /> جارٍ الدخول...</> : "دخول"}
          </button>
          <div className="yafa-auth-links-stack">
            <button type="button" className="yafa-auth-gold-link" onClick={() => route("/owner/signup")}>
              إنشاء حساب
            </button>
            <button
              type="button"
              className="yafa-auth-gold-link"
              onClick={() => {
                setError("");
                setInfoMsg("");
                setOwnerMode("legacy");
              }}
            >
              لديك حساب قديم برقم الجوال؟ اربطه بالبريد الإلكتروني
            </button>
            <button type="button" className="yafa-auth-gold-link" onClick={() => route("/visitor/home")}>
              متابعة كزائر
            </button>
          </div>
        </form>
      )}

      {ownerMode === "verify" && (
        <div className="yafa-auth-form">
          <div className="alert">
            <ShieldCheck />
            <span>
              يرجى تأكيد البريد الإلكتروني <b dir="ltr">{ownerEmail || auth.currentUser?.email}</b> عبر الضغط على رابط التفعيل المرسل إليك، ثم الضغط على «تحقق الآن» للدخول إلى لوحة المنشأة.
            </span>
          </div>
          <button
            type="button"
            className="yafa-auth-primary-btn"
            disabled={loading}
            onClick={handleOwnerCheckVerification}
          >
            {loading ? <><span className="spinner" /> جارٍ التحقق...</> : "لقد قمت بتأكيد البريد الإلكتروني — تحقق الآن"}
          </button>
          <button
            type="button"
            className="yafa-auth-gold-link"
            disabled={resendLoading || resendCooldown > 0}
            onClick={handleOwnerResendVerification}
          >
            {resendLoading
              ? "جارٍ الإرسال..."
              : resendCooldown > 0
                ? `إعادة إرسال رابط التحقق (${resendCooldown} ث)`
                : "إعادة إرسال رابط التحقق"}
          </button>
          <div className="yafa-auth-links-stack">
            <button
              type="button"
              className="yafa-auth-gold-link"
              onClick={async () => {
                await clearServerAndFirebaseSession();
                setError("");
                setInfoMsg("");
                setOwnerMode("login");
              }}
            >
              العودة لتسجيل الدخول ببريد آخر
            </button>
          </div>
        </div>
      )}

      {ownerMode === "reset" && (
        <form className="yafa-auth-form" onSubmit={submitOwnerReset}>
          <label className="yafa-auth-label">
            البريد الإلكتروني المسجل
            <input
              className="yafa-auth-input"
              type="email"
              dir="ltr"
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="name@example.com"
              autoComplete="email"
              required
            />
          </label>
          <button type="submit" className="yafa-auth-primary-btn" disabled={resetLoading}>
            {resetLoading ? <><span className="spinner" /> جارٍ الإرسال...</> : "إرسال رابط استعادة كلمة المرور"}
          </button>
          <div className="yafa-auth-links-stack">
            <button
              type="button"
              className="yafa-auth-gold-link"
              onClick={() => {
                setError("");
                setInfoMsg("");
                setOwnerMode("login");
              }}
            >
              العودة لتسجيل الدخول
            </button>
          </div>
        </form>
      )}

      {ownerMode === "legacy" && (
        <form className="yafa-auth-form" onSubmit={submitOwnerLegacyLink}>
          <p style={{ margin: 0, fontSize: "13px", color: "#4d5e58", lineHeight: 1.6 }}>
            إذا أنشأت حسابك سابقاً برقم الجوال، أدخل بياناتك القديمة مع بريدك الإلكتروني الجديد لربط حسابك مع الاحتفاظ بكامل بيانات منشأتك ومنتجاتك.
          </p>
          <label className="yafa-auth-label">
            رقم الجوال السابق
            <YafaPhonePrefixInput value={phone} onChange={setPhone} />
          </label>
          <label className="yafa-auth-label">
            كلمة المرور الحالية
            <YafaPasswordField value={password} onChange={setPassword} minLength={6} autoComplete="current-password" />
          </label>
          <label className="yafa-auth-label">
            البريد الإلكتروني الجديد
            <input
              className="yafa-auth-input"
              type="email"
              dir="ltr"
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="name@example.com"
              autoComplete="email"
              required
            />
          </label>
          <button type="submit" className="yafa-auth-primary-btn" disabled={loading}>
            {loading ? <><span className="spinner" /> جارٍ ربط الحساب...</> : "ربط الحساب وإرسال رابط التحقق"}
          </button>
          <div className="yafa-auth-links-stack">
            <button
              type="button"
              className="yafa-auth-gold-link"
              onClick={() => {
                setError("");
                setInfoMsg("");
                setOwnerMode("login");
              }}
            >
              العودة لتسجيل الدخول
            </button>
          </div>
        </form>
      )}
    </YafaAuthScreenFrame>
  );
}

function VisitorLoginPrompt({ setRole }: { setRole: (role: Role) => void }) {
  const [mode, setMode] = useState<"login" | "register" | "reset">("login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoMsg, setInfoMsg] = useState("");
  const [loggedPhone, setLoggedPhone] = useState("");
  const [returnTo, setReturnTo] = useState("/visitor/home");

  useEffect(() => {
    setLoggedPhone(safeStorage.getItem("yafa-visitor-auth") || "");
    const params = new URLSearchParams(window.location.search);
    const requestedReturn = params.get("return");
    const requestedMode = params.get("mode");
    if (requestedMode === "register" || requestedMode === "reset") {
      setMode(requestedMode);
    }
    const pathStr = window.location.pathname;
    setReturnTo(pathStr.startsWith("/visitor/") && pathStr !== "/auth/visitor-login" ? pathStr : requestedReturn || "/visitor/home");
  }, []);

  const sendVisitorOtp = async (purpose: "register" | "reset") => {
    const formattedPhone = formatYemeniSubmitPhone(phone);
    if (!formattedPhone) {
      return setError(purpose === "register" ? "أدخل رقم واتساب اليمني أولاً." : "أدخل رقم الجوال اليمني أولاً.");
    }
    setError("");
    setInfoMsg("");
    setOtpLoading(true);
    try {
      const res = await fetch(getApiUrl("/api/auth/otp/send"), {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
        credentials: "include",
        body: JSON.stringify({ role: "visitor", phone: formattedPhone, purpose }),
      });
      const json = await readApiJson(res);
      if (!res.ok || !json?.success) {
        return setError(json?.error || "تعذر إرسال رمز واتساب OTP.");
      }
      setOtpSent(true);
      setInfoMsg("تم إرسال رمز التحقق إلى رقمك عبر واتساب.");
      toastMessage("تم إرسال رمز التحقق عبر واتساب");
    } catch {
      setError("تعذر الاتصال بخادم التحقق.");
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVisitorAuth = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setInfoMsg("");
    const formattedPhone = formatYemeniSubmitPhone(phone);

    if (mode === "reset") {
      if (!formattedPhone || !otp.trim() || newPassword.length < 6) {
        return setError("أدخل رقم الجوال، رمز التحقق، وكلمة مرور جديدة (6 أحرف على الأقل).");
      }
      setLoading(true);
      try {
        const res = await fetch(getApiUrl("/api/auth/password-reset"), {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
          credentials: "include",
          body: JSON.stringify({ role: "visitor", phone: formattedPhone, otpCode: otp.trim(), newPassword }),
        });
        const json = await readApiJson(res);
        if (!res.ok || !json?.success) return setError(json?.error || "تعذر تحديث كلمة المرور.");
        setMode("login");
        setOtp("");
        setOtpSent(false);
        setNewPassword("");
        setInfoMsg("تم تحديث كلمة المرور بنجاح. سجل الدخول برقمك الآن.");
        toastMessage("تم تحديث كلمة المرور بنجاح");
      } catch {
        setError("تعذر الاتصال بالخادم.");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!formattedPhone || password.length < 6) {
      return setError("أدخل رقم الجوال وكلمة مرور من 6 أحرف على الأقل.");
    }
    if (mode === "register" && (!name.trim() || !otp.trim())) {
      return setError("أدخل الاسم الكامل وأكمل التحقق برمز واتساب لإنشاء الحساب.");
    }

    setLoading(true);
    try {
      const endpoint = mode === "register" ? "/api/auth/phone-register" : "/api/auth/phone-login";
      const payload = mode === "register"
        ? { role: "visitor", name: name.trim(), phone: formattedPhone, password, otpCode: otp.trim() }
        : { role: "visitor", phone: formattedPhone, password };
      const res = await fetch(getApiUrl(endpoint), {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = await readApiJson(res);
      if (!res.ok || !json?.success) {
        return setError(json?.error || "تعذر إتمام العملية.");
      }

      const fbUser = await syncFirebaseBridgeClient(json.fbBridgeEmail, json.fbBridgeSecret);
      const userPhone = json.user?.phone || formattedPhone;
      const userName = json.user?.name || name.trim() || userPhone;

      if (fbUser) {
        const userRef = doc(db, "users", fbUser.uid);
        const userSnap = await getDoc(userRef).catch(() => null);
        if (!userSnap || !userSnap.exists()) {
          await setDoc(userRef, {
            uid: fbUser.uid,
            name: userName,
            phoneNumber: userPhone,
            role: "customer",
            status: "active",
            createdAt: new Date().toISOString(),
          }).catch((err) => logFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`));
        } else {
          await setDoc(userRef, {
            name: userName,
            phoneNumber: userPhone,
          }, { merge: true }).catch((err) => logFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`));
        }
      }

      safeStorage.removeItem("yafa-role");
      safeStorage.removeItem("yafa-owner-phone");
      setRole(null);
      safeStorage.setItem("yafa-visitor-auth", userPhone);
      safeStorage.setItem("yafa-customer-phone", userPhone);
      if (userName) safeStorage.setItem("yafa-customer-name", userName);
      setLoggedPhone(userPhone);
      toastMessage(mode === "register" ? "تم إنشاء حسابك وتسجيل الدخول بنجاح" : "تم تسجيل الدخول بنجاح");
      route(returnTo.startsWith("/visitor/") ? returnTo : "/visitor/home");
    } catch (err: any) {
      setError(err?.message || "تعذر الاتصال بالخادم.");
    } finally {
      setLoading(false);
    }
  };

  const handleVisitorLogout = async () => {
    await clearServerAndFirebaseSession();
    safeStorage.removeItem("yafa-visitor-auth");
    safeStorage.removeItem("yafa-customer-phone");
    safeStorage.removeItem("yafa-customer-name");
    setLoggedPhone("");
    toastMessage("تم تسجيل الخروج من حساب الزائر");
  };

  if (loggedPhone) {
    return (
      <YafaAuthScreenFrame title="حساب الزائر" onBack={() => route("/visitor/home")}>
        <div className="yafa-auth-form">
          <div className="alert success">
            <Check />
            <span>حسابك نشط برقم الجوال (<b dir="ltr">{loggedPhone}</b>)</span>
          </div>
          <button type="button" className="yafa-auth-primary-btn" onClick={() => route("/visitor/home")}>
            العودة للرئيسية
          </button>
          <div className="yafa-auth-links-stack">
            <button type="button" className="yafa-auth-gold-link" onClick={() => route("/visitor/orders")}>
              طلباتي
            </button>
            <button type="button" className="yafa-auth-gold-link" onClick={handleVisitorLogout}>
              تسجيل الخروج
            </button>
          </div>
        </div>
      </YafaAuthScreenFrame>
    );
  }

  const title = mode === "login" ? "دخول الزائر" : mode === "register" ? "إنشاء حساب زائر" : "استعادة كلمة المرور";

  return (
    <YafaAuthScreenFrame
      title={title}
      onBack={() => {
        if (mode !== "login") {
          setError("");
          setInfoMsg("");
          setOtpSent(false);
          setMode("login");
        } else {
          route(returnTo.startsWith("/visitor/") ? returnTo : "/visitor/home");
        }
      }}
    >
      {error && <div className="alert error"><AlertTriangle />{error}</div>}
      {infoMsg && <div className="alert success"><Check />{infoMsg}</div>}
      {mode === "login" && (
        <form className="yafa-auth-form" onSubmit={handleVisitorAuth}>
          <label className="yafa-auth-label">
            رقم الجوال
            <YafaPhonePrefixInput value={phone} onChange={setPhone} />
          </label>
          <label className="yafa-auth-label">
            كلمة المرور
            <YafaPasswordField value={password} onChange={setPassword} minLength={6} autoComplete="current-password" />
          </label>
          <button
            type="button"
            className="yafa-auth-gold-link"
            onClick={() => {
              setError("");
              setInfoMsg("");
              setOtp("");
              setOtpSent(false);
              setMode("reset");
            }}
          >
            نسيت كلمة المرور؟
          </button>
          <button type="submit" className="yafa-auth-primary-btn" disabled={loading}>
            {loading ? <><span className="spinner" /> جارٍ الدخول...</> : "دخول"}
          </button>
          <div className="yafa-auth-links-stack">
            <button
              type="button"
              className="yafa-auth-gold-link"
              onClick={() => {
                setError("");
                setInfoMsg("");
                setOtp("");
                setOtpSent(false);
                setMode("register");
              }}
            >
              إنشاء حساب
            </button>
            <button type="button" className="yafa-auth-gold-link" onClick={() => route("/visitor/home")}>
              متابعة كزائر
            </button>
          </div>
        </form>
      )}

      {mode === "register" && (
        <form className="yafa-auth-form" onSubmit={handleVisitorAuth}>
          <label className="yafa-auth-label">
            الاسم الكامل
            <input
              className="yafa-auth-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
              required
            />
          </label>
          <label className="yafa-auth-label">
            رقم واتساب
            <input
              className="yafa-auth-input"
              type="tel"
              inputMode="tel"
              dir="ltr"
              style={{ textAlign: "right" }}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              autoComplete="tel"
              required
            />
          </label>
          <label className="yafa-auth-label">
            كلمة المرور
            <YafaPasswordField value={password} onChange={setPassword} minLength={6} autoComplete="new-password" />
          </label>
          {!otpSent ? (
            <button
              type="button"
              className="yafa-auth-primary-btn"
              disabled={otpLoading}
              onClick={() => sendVisitorOtp("register")}
            >
              {otpLoading ? <><span className="spinner" /> جارٍ الإرسال...</> : "إرسال رمز التحقق"}
            </button>
          ) : (
            <>
              <label className="yafa-auth-label">
                رمز التحقق عبر واتساب
                <input
                  className="yafa-auth-input text-center tracking-[0.35em]"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="••••••"
                  required
                />
              </label>
              <button type="submit" className="yafa-auth-primary-btn" disabled={loading}>
                {loading ? <><span className="spinner" /> جارٍ الإنشاء...</> : "تأكيد وإنشاء الحساب"}
              </button>
              <button
                type="button"
                className="yafa-auth-gold-link"
                disabled={otpLoading}
                onClick={() => sendVisitorOtp("register")}
              >
                {otpLoading ? "جارٍ الإرسال..." : "إعادة إرسال رمز التحقق"}
              </button>
            </>
          )}
          <div className="yafa-auth-links-stack">
            <button
              type="button"
              className="yafa-auth-gold-link"
              onClick={() => {
                setError("");
                setInfoMsg("");
                setOtpSent(false);
                setMode("login");
              }}
            >
              لديك حساب؟ دخول
            </button>
            <button type="button" className="yafa-auth-gold-link" onClick={() => route("/visitor/home")}>
              متابعة كزائر
            </button>
          </div>
        </form>
      )}

      {mode === "reset" && (
        <form className="yafa-auth-form" onSubmit={handleVisitorAuth}>
          <label className="yafa-auth-label">
            رقم الجوال
            <YafaPhonePrefixInput value={phone} onChange={setPhone} />
          </label>
          {!otpSent ? (
            <button
              type="button"
              className="yafa-auth-primary-btn"
              disabled={otpLoading}
              onClick={() => sendVisitorOtp("reset")}
            >
              {otpLoading ? <><span className="spinner" /> جارٍ الإرسال...</> : "إرسال رمز التحقق"}
            </button>
          ) : (
            <>
              <label className="yafa-auth-label">
                رمز التحقق عبر واتساب
                <input
                  className="yafa-auth-input text-center tracking-[0.35em]"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="••••••"
                  required
                />
              </label>
              <label className="yafa-auth-label">
                كلمة المرور الجديدة
                <YafaPasswordField value={newPassword} onChange={setNewPassword} minLength={6} autoComplete="new-password" />
              </label>
              <button type="submit" className="yafa-auth-primary-btn" disabled={loading}>
                {loading ? <><span className="spinner" /> جارٍ التحديث...</> : "تحديث كلمة المرور"}
              </button>
              <button
                type="button"
                className="yafa-auth-gold-link"
                disabled={otpLoading}
                onClick={() => sendVisitorOtp("reset")}
              >
                {otpLoading ? "جارٍ الإرسال..." : "إعادة إرسال رمز التحقق"}
              </button>
            </>
          )}
          <div className="yafa-auth-links-stack">
            <button
              type="button"
              className="yafa-auth-gold-link"
              onClick={() => {
                setError("");
                setInfoMsg("");
                setOtpSent(false);
                setMode("login");
              }}
            >
              العودة لتسجيل الدخول
            </button>
          </div>
        </form>
      )}
    </YafaAuthScreenFrame>
  );
}

const visitorScreens = [
  ["الرئيسية", "/visitor/home", Home], ["المتاجر", "/visitor/stores", Store], ["الغذاء والبقالة", "/visitor/groceries", ShoppingBasketIcon],
  ["المطاعم والمقاهي", "/visitor/restaurants", Utensils], ["الإلكترونيات", "/visitor/electronics", Box], ["الموضة", "/visitor/fashion", ShoppingBag],
  ["الأثاث", "/visitor/furniture", Home], ["مواد البناء", "/visitor/building", Building2], ["الألمنيوم والزجاج", "/visitor/aluminum", GlassWater],
  ["الخدمات", "/visitor/services", Wrench], ["السيارات والعقارات", "/visitor/vehicles", Car], ["معارض السيارات", "/visitor/dealers", Car],
  ["العقارات والأراضي", "/visitor/property", Building2], ["السوق المستعمل", "/visitor/used", Package], ["شارك واربح", "/visitor/share", Gift], ["الوقود والخريطة", "/visitor/fuel", Fuel],
] as const;

function ShoppingBasketIcon() { return <ShoppingCart />; }

const products = [
  { name: "عسل يافع الطبيعي", price: "3,500 ر.ي", image: market },
  { name: "قهوة يافع الأصيلة", price: "4,800 ر.ي", image: storeImage },
  { name: "هاتف ذكي", price: "425,000 ر.ي", image: carImage },
  { name: "منتجات محلية", price: "12,000 ر.ي", image: market },
];

function VisitorBottom() {
  const [more, setMore] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [district, setDistrict] = useState("لبعوس");
  const [notifEnabled, setNotifEnabled] = useState(true);
  const [currentPath, setCurrentPath] = useState("");
  useEffect(() => {
    setDistrict(safeStorage.getItem("yafa-district") || "لبعوس");
    setNotifEnabled(safeStorage.getItem("yafa-visitor-notif") !== "0");
    setCurrentPath(window.location.pathname);
    const onRoute = () => setCurrentPath(window.location.pathname);
    const open = () => setMore(true);
    window.addEventListener("yafa-open-more", open);
    window.addEventListener("popstate", onRoute);
    return () => {
      window.removeEventListener("yafa-open-more", open);
      window.removeEventListener("popstate", onRoute);
    };
  }, []);
  const goAndClose = (path: string) => {
    setMore(false);
    route(path);
  };
  const item = (path: string, label: string, icon: React.ReactNode) => <button className={currentPath === path ? "active" : ""} onClick={() => route(path)}>{icon}<span>{label}</span></button>;
  return <>{more && <div className="more-backdrop" onClick={() => setMore(false)}><section className="more-sheet" onClick={(event) => event.stopPropagation()}><div className="sheet-handle" /><h2>المزيد</h2><div className="more-grid">
    <button onClick={() => goAndClose("/auth/visitor-login")}><UserRound />الحساب</button>
    <button onClick={() => goAndClose("/visitor/used")}><Package />حراج المستعمل</button>
    <button onClick={() => goAndClose("/visitor/share")}><Gift />شارك واربح</button>
    <button onClick={() => { setMore(false); setSettingsOpen(true); }}><Settings />الإعدادات</button>
    <button onClick={() => {
      setMore(false);
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      shareOrCopy("يافع ون", "تطبيق يافع ون — السوق الإلكتروني لأبناء يافع", origin);
    }}><Share2 />مشاركة التطبيق</button>
    <button onClick={() => goAndClose("/visitor/used/new")}><Plus />إضافة إعلان</button>
    <button onClick={() => goAndClose("/auth/owner-login")}><KeyRound />دخول صاحب المنشأة</button>
  </div></section></div>}
  {settingsOpen && <Modal title="إعدادات الزائر" close={() => setSettingsOpen(false)}>
    <div style={{ display: "grid", gap: "12px" }}>
      <label>المديرية الافتراضية في يافع
        <select value={district} onChange={(e) => {
          setDistrict(e.target.value);
          safeStorage.setItem("yafa-district", e.target.value);
          toastMessage(`تم حفظ المديرية: ${e.target.value}`);
        }}>
          {yafaDistricts.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </label>
      <label className="check" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <input type="checkbox" checked={notifEnabled} onChange={(e) => {
          setNotifEnabled(e.target.checked);
          safeStorage.setItem("yafa-visitor-notif", e.target.checked ? "1" : "0");
          toastMessage(e.target.checked ? "تم تفعيل إشعارات العروض" : "تم كتم إشعارات العروض");
        }} />
        <span>تفعيل تنبيهات العروض وأسعار الصرف</span>
      </label>
      <Button kind="outline" onClick={() => { setSettingsOpen(false); route("/visitor/cart"); }}>
        <ShoppingCart /> عرض سلة التسوق
      </Button>
      <Button kind="outline" onClick={() => {
        safeStorage.removeItem("yafa-cart");
        toastMessage("تم تفريغ سلة التسوق");
      }}>
        <Trash2 /> تفريغ السلة
      </Button>
    </div>
  </Modal>}
  <nav className="mobile-nav visitor-bottom" aria-label="تنقل الزائر">
    {item("/visitor/home", "الرئيسية", <Home />)}
    {item("/visitor/favorites", "المفضلة", <Heart />)}
    {item("/visitor/orders", "الطلبات", <ClipboardList />)}
    {item("/visitor/chats", "المحادثات", <MessageCircle />)}
    <button className={more ? "active" : ""} onClick={() => setMore(true)}><Grid2X2 /><span>المزيد</span></button>
  </nav></>;
}

function VisitorHome() {
  const [hydrated, setHydrated] = useState(false);
  const [district, setDistrict] = useState("لبعوس");
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [liveRates, setLiveRates] = useState<ExchangeRateData | null>(null);
  const [ratesLoading, setRatesLoading] = useState(true);
  const [ratesError, setRatesError] = useState(false);
  const activityImages = useActivityImages();
  const appImages = useAppImages();
  const liveActivities = useHomeActivities();
  const appearance = useAppAppearance();
  useEffect(() => {
    setHydrated(true);
    setDistrict(safeStorage.getItem("yafa-district") || "لبعوس");
    setRatesLoading(true);
    setRatesError(false);

    const local = loadExchangeRates();
    if (local) {
      setLiveRates(local);
      setRatesLoading(false);
    }

    // Safety timeout to prevent getting stuck on "جار التحميل..."
    const loadingTimeout = window.setTimeout(() => {
      setRatesLoading((prev) => {
        if (prev) {
          return false;
        }
        return prev;
      });
    }, 1800);

    const syncFromApi = () => {
      const ctrl = new AbortController();
      const tId = setTimeout(() => ctrl.abort(), 3000);
      fetch("/api/exchange-rates", { signal: ctrl.signal })
        .then((res) => {
          clearTimeout(tId);
          const ct = res.headers.get("content-type");
          if (!res.ok || !ct || !ct.includes("application/json")) throw new Error("Failed to fetch");
          return res.json();
        })
        .then((json) => {
          const normalized = json?.success && json?.approved === true ? normalizeApprovedRateDoc(json.data) : null;
          if (normalized) {
            setLiveRates(normalized);
            safeStorage.setItem(exchangeRateStorageKey, JSON.stringify(normalized));
          } else {
            setLiveRates(null);
            safeStorage.removeItem(exchangeRateStorageKey);
          }
          setRatesLoading(false);
          setRatesError(false);
        })
        .catch(() => {
          clearTimeout(tId);
          setRatesError(true);
          setRatesLoading(false);
        });
    };

    const unsubRates = onSnapshot(
      doc(db, "settings", "exchangeRates"),
      (snap) => {
        if (snap.exists()) {
          const normalized = normalizeApprovedRateDoc(snap.data());
          if (normalized) {
            setLiveRates(normalized);
            safeStorage.setItem(exchangeRateStorageKey, JSON.stringify(normalized));
            setRatesLoading(false);
            setRatesError(false);
            return;
          }
        }
        setLiveRates(null);
        safeStorage.removeItem(exchangeRateStorageKey);
        syncFromApi();
      },
      () => {
        setRatesError(true);
        setRatesLoading(false);
        syncFromApi();
      },
    );

    const onRatesUpdated = () => {
      const localApproved = loadExchangeRates();
      if (localApproved) {
        setLiveRates(localApproved);
        setRatesLoading(false);
      } else {
        syncFromApi();
      }
    };

    window.addEventListener("yafa-exchange-rates-updated", onRatesUpdated);
    return () => {
      clearTimeout(loadingTimeout);
      unsubRates();
      window.removeEventListener("yafa-exchange-rates-updated", onRatesUpdated);
    };
  }, []);
  const changeDistrict = (value: string) => {
    setDistrict(value);
    safeStorage.setItem("yafa-district", value);
    toastMessage(`تم تحديث النتائج إلى ${value}`);
  };
  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    route(`/visitor/search?q=${encodeURIComponent(query)}&district=${encodeURIComponent(district)}`);
  };

  const handleOwnerAccess = () => {
    setMenuOpen(false);
    const role = safeStorage.getItem("yafa-role");
    if (role === "owner") {
      route("/owner/dashboard");
    } else {
      route("/auth/owner-login");
    }
  };

  const handleShare = () => {
    setMenuOpen(false);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    shareOrCopy("يافع ون", "تطبيق يافع ون — السوق الإلكتروني لأبناء يافع", origin);
  };

  return <div className="app-shell visitor-shell visitor-home">
    <header className="home-header">
      <div className="home-header-row">
        <button className="icon-button" aria-label="فتح القائمة" onClick={() => setMenuOpen((prev) => !prev)}><Menu /></button>
        <Brand compact />
        <form className="home-smart-search" onSubmit={submitSearch}><Search /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث عن منتجات، متاجر، خدمات..." /><button aria-label="تنفيذ البحث">بحث</button></form>
        <button className="icon-button notification-button" aria-label="الإشعارات" onClick={() => route("/visitor/notifications")}><Bell /><i /></button>
      </div>
      <label className="district-picker"><MapPin /><span>الموقع داخل يافع:</span><select value={district} onChange={(event) => changeDistrict(event.target.value)}>{yafaDistricts.map((name) => <option key={name}>{name}</option>)}</select></label>
    </header>

    {menuOpen && (
      <div className="more-backdrop" onClick={() => setMenuOpen(false)} style={{ zIndex: 9999 }}>
        <section className="more-sheet" onClick={(event) => event.stopPropagation()} style={{ paddingBottom: '32px' }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "15px" }}>
            <h2 style={{ margin: 0, fontSize: "18px", color: "var(--forest)" }}>قائمة يافع ون الرئيسية</h2>
            <button className="icon-button" onClick={() => setMenuOpen(false)} aria-label="إغلاق القائمة" style={{ background: "#f1f5f9", borderRadius: "50%", width: 36, height: 36, display: "grid", placeItems: "center" }}><X style={{ width: 18, height: 18 }} /></button>
          </div>
          <div className="more-grid" style={{ gridTemplateColumns: "repeat(1, 1fr)", gap: "10px" }}>
            <button style={{ display: "flex", alignItems: "center", justifyContent: "start", gap: "12px", padding: "12px 16px", minHeight: "50px", fontSize: "14px", fontWeight: 700 }} onClick={() => { setMenuOpen(false); route("/visitor/home"); }}>
              <Home style={{ width: 20, height: 20, color: "var(--gold)" }} />
              <span>الرئيسية</span>
            </button>
            <button style={{ display: "flex", alignItems: "center", justifyContent: "start", gap: "12px", padding: "12px 16px", minHeight: "50px", fontSize: "14px", fontWeight: 700 }} onClick={() => { setMenuOpen(false); route("/visitor/home"); }}>
              <Store style={{ width: 20, height: 20, color: "var(--gold)" }} />
              <span>بوابة الزائر</span>
            </button>
            <button style={{ display: "flex", alignItems: "center", justifyContent: "start", gap: "12px", padding: "12px 16px", minHeight: "50px", fontSize: "14px", fontWeight: 700 }} onClick={handleOwnerAccess}>
              <KeyRound style={{ width: 20, height: 20, color: "var(--gold)" }} />
              <span>دخول صاحب المنشأة</span>
            </button>
            <button style={{ display: "flex", alignItems: "center", justifyContent: "start", gap: "12px", padding: "12px 16px", minHeight: "50px", fontSize: "14px", fontWeight: 700 }} onClick={handleShare}>
              <Share2 style={{ width: 20, height: 20, color: "var(--gold)" }} />
              <span>مشاركة التطبيق</span>
            </button>
          </div>
        </section>
      </div>
    )}
    <main className="page-content home-content">
      {/* Announcement banner removed per user instructions */}

      {appearance.sections
        .filter((sec) => sec.visible && sec.id !== "featuredStores" && sec.id !== "promotions" && sec.id !== "vehiclesRealEstate")
        .sort((a, b) => a.order - b.order)
        .map((sec) => {
          switch (sec.id) {
            case "heroCarousel":
              return <VisitorCarousel key="heroCarousel" />;
            case "quickActivities": {
              const isApprovedRates = isValidApprovedRateDoc(liveRates);
              const approvedUpdatedText =
                hydrated && isApprovedRates && liveRates?.updatedAt
                  ? formatRateTimestamp(liveRates.updatedAt, "short")
                  : "لا يوجد تحديث معتمد";
              return (
                <div key="quickActivitiesWithRates">
                  <section className="home-section my-3" key="exchangeRatesTop" aria-labelledby="home-exchange-rates-title">
                    <div className="flex items-center justify-between mb-2 px-1">
                      <h3 id="home-exchange-rates-title" className="m-0 font-extrabold text-sm sm:text-base text-[#064B3D] flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#c7942c]" /> أسعار الصرف – جنوب اليمن
                      </h3>
                      <button
                        type="button"
                        onClick={() => route("/visitor/exchange-rates")}
                        className="text-xs font-bold text-[#064B3D] hover:underline flex items-center gap-1 bg-[#e8f2ee] px-3 py-1 rounded-full shadow-xs"
                      >
                        <span>التفاصيل</span>
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3 w-full" dir="rtl">
                      {/* Saudi Riyal Card (Right) */}
                      <div
                        onClick={() => route("/visitor/exchange-rates")}
                        className="bg-white rounded-2xl p-3.5 sm:p-4 border border-[#e2e8f0] shadow-xs cursor-pointer hover:border-[#064b3d]/40 transition-all flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-slate-100">
                          <span className="font-extrabold text-xs sm:text-sm text-[#064B3D]" style={{ color: "#064b3d" }}>
                            الريال السعودي 🇸🇦
                          </span>
                        </div>

                        {ratesLoading ? (
                          <div className="text-center py-4 text-xs text-slate-500">جارِ التحميل...</div>
                        ) : !isApprovedRates || !liveRates ? (
                          <div className="text-center py-4 text-xs text-amber-700 font-bold">السعر غير متوفر</div>
                        ) : (
                          <div className="grid grid-cols-2 text-center divide-x divide-x-reverse divide-slate-100 items-center">
                            {/* Buy (Right) */}
                            <div className="px-1 flex flex-col items-center">
                              <span className="text-[11px] text-slate-400 mb-0.5 font-medium">شراء</span>
                              <strong className="text-base sm:text-xl font-extrabold text-[#16a34a] tabular-nums" dir="ltr">
                                {liveRates.rates.SAR.buy.toLocaleString("en-US")}
                              </strong>
                            </div>
                            {/* Sell (Left) */}
                            <div className="px-1 flex flex-col items-center">
                              <span className="text-[11px] text-slate-400 mb-0.5 font-medium">بيع</span>
                              <strong className="text-base sm:text-xl font-extrabold text-[#0f172a] tabular-nums" dir="ltr">
                                {liveRates.rates.SAR.sell.toLocaleString("en-US")}
                              </strong>
                            </div>
                          </div>
                        )}
                        <span className="text-[11px] text-slate-400 text-center mt-2.5 block font-medium">ريال يمني</span>
                      </div>

                      {/* US Dollar Card (Left) */}
                      <div
                        onClick={() => route("/visitor/exchange-rates")}
                        className="bg-white rounded-2xl p-3.5 sm:p-4 border border-[#e2e8f0] shadow-xs cursor-pointer hover:border-[#064b3d]/40 transition-all flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-slate-100">
                          <span className="font-extrabold text-xs sm:text-sm text-[#064B3D]" style={{ color: "#064b3d" }}>
                            الدولار الأمريكي 🇺🇸
                          </span>
                        </div>

                        {ratesLoading ? (
                          <div className="text-center py-4 text-xs text-slate-500">جارِ التحميل...</div>
                        ) : !isApprovedRates || !liveRates ? (
                          <div className="text-center py-4 text-xs text-amber-700 font-bold">السعر غير متوفر</div>
                        ) : (
                          <div className="grid grid-cols-2 text-center divide-x divide-x-reverse divide-slate-100 items-center">
                            {/* Buy (Right) */}
                            <div className="px-1 flex flex-col items-center">
                              <span className="text-[11px] text-slate-400 mb-0.5 font-medium">شراء</span>
                              <strong className="text-base sm:text-xl font-extrabold text-[#16a34a] tabular-nums" dir="ltr">
                                {liveRates.rates.USD.buy.toLocaleString("en-US")}
                              </strong>
                            </div>
                            {/* Sell (Left) */}
                            <div className="px-1 flex flex-col items-center">
                              <span className="text-[11px] text-slate-400 mb-0.5 font-medium">بيع</span>
                              <strong className="text-base sm:text-xl font-extrabold text-[#0f172a] tabular-nums" dir="ltr">
                                {liveRates.rates.USD.sell.toLocaleString("en-US")}
                              </strong>
                            </div>
                          </div>
                        )}
                        <span className="text-[11px] text-slate-400 text-center mt-2.5 block font-medium">ريال يمني</span>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-500 text-center mt-2 flex items-center justify-center gap-2">
                      <span>آخر تحديث: {hydrated && isApprovedRates && liveRates?.updatedAt ? formatRateTimestamp(liveRates.updatedAt, "short") : "لم يتم التحديث"}</span>
                      <span>·</span>
                      <span>{isApprovedRates && liveRates?.source ? liveRates.source : "سوق عدن المالي"}</span>
                    </div>
                  </section>
                  <section className="home-section" key="quickActivities">
                    <SectionTitle title={sec.title || "دليل الأنشطة والخدمات التجارية"} action={() => route("/visitor/stores")} />
                    <div className="activity-grid">
                      {liveActivities
                        .filter((act) => act.visible !== false)
                        .map((act) => {
                          const Icon = activityIconMap[act.iconKey] || Store;
                          const fallbackImg = act.defaultImage || "/assets/market.jpg";
                          const cardSrc = resolveSlotPrimaryImage(
                            appImages,
                            `activity_card_${act.id}`,
                            activityImages[act.id] || fallbackImg,
                          );
                          return (
                            <button key={act.id} onClick={() => route(act.path || `/visitor/${act.id}`)}>
                              <div className="activity-image">
                                <img
                                  src={cardSrc}
                                  alt={`صورة ${act.name}`}
                                  loading="lazy"
                                  onError={(event) => {
                                    event.currentTarget.onerror = null;
                                    event.currentTarget.src = fallbackImg;
                                  }}
                                />
                              </div>
                              <span className="activity-card-label"><Icon />{act.name}</span>
                            </button>
                          );
                        })}
                    </div>
                    <Button kind="outline" className="all-activities" onClick={() => route("/visitor/stores")}>
                      <Grid2X2 /> عرض جميع الأنشطة
                    </Button>
                  </section>
                </div>
              );
            }
            case "exchangeRemittance":
              return null;
            case "featuredStores":
              return (
                <section className="home-section" key="featuredStores">
                  <SectionTitle title={sec.title || "المتاجر المعتمدة في يافع"} action={() => route("/visitor/stores")} />
                  <div style={{ background: "white", padding: "14px 18px", borderRadius: "16px", border: "1px solid var(--line)", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer" }} onClick={() => route("/visitor/stores")}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <Store style={{ width: 24, height: 24, color: "var(--forest)" }} />
                      <div>
                        <strong style={{ fontSize: "13px", display: "block", color: "var(--forest)" }}>دليل المتاجر والمنشآت في يافع</strong>
                        <small style={{ color: "var(--muted)", fontSize: "11px" }}>استعراض المتاجر المسجلة والمعتمدة حسب المديرية</small>
                      </div>
                    </div>
                    <Button kind="outline" className="text-xs py-1 px-3">دخول المتاجر</Button>
                  </div>
                </section>
              );
            case "promotions":
              return (
                <section className="home-section" key="promotions">
                  <SectionTitle title={sec.title || "أحدث العروض والخصومات"} action={() => route("/visitor/promotions")} />
                  <div style={{ background: "linear-gradient(135deg, #fdfbf7, #f7f2e4)", border: "1px solid #ebd9b7", borderRadius: "16px", padding: "14px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer" }} onClick={() => route("/visitor/promotions")}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <div style={{ width: "38px", height: "38px", borderRadius: "10px", background: "var(--gold)", color: "white", display: "flex", alignItems: "center", justifyContent: "center" }}><Gift style={{ width: 20 }} /></div>
                      <div>
                        <strong style={{ fontSize: "13px", display: "block", color: "var(--forest)" }}>عروض وبونصات متاجر يافع</strong>
                        <small style={{ color: "var(--muted)", fontSize: "11px" }}>خصومات فورية وعروض حصرية لأبناء يافع</small>
                      </div>
                    </div>
                    <Button kind="outline" className="text-xs py-1 px-3">استعراض العروض</Button>
                  </div>
                </section>
              );
            case "vehiclesRealEstate":
              return (
                <section className="home-section" key="vehiclesRealEstate">
                  <SectionTitle title={sec.title || "سوق السيارات والعقارات وحراج المستعمل"} action={() => route("/visitor/vehicles")} />
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px", marginTop: "10px" }}>
                    <button onClick={() => route("/visitor/dealers")} style={{ background: "white", padding: "12px 8px", borderRadius: "12px", border: "1px solid var(--line)", textAlign: "center" }}>
                      <Car style={{ margin: "0 auto 4px", color: "var(--forest)", width: 22 }} />
                      <span style={{ fontSize: "11px", fontWeight: 700, display: "block" }}>معارض السيارات</span>
                    </button>
                    <button onClick={() => route("/visitor/property")} style={{ background: "white", padding: "12px 8px", borderRadius: "12px", border: "1px solid var(--line)", textAlign: "center" }}>
                      <Building2 style={{ margin: "0 auto 4px", color: "var(--forest)", width: 22 }} />
                      <span style={{ fontSize: "11px", fontWeight: 700, display: "block" }}>عقارات يافع</span>
                    </button>
                    <button onClick={() => route("/visitor/used")} style={{ background: "white", padding: "12px 8px", borderRadius: "12px", border: "1px solid var(--line)", textAlign: "center" }}>
                      <Package style={{ margin: "0 auto 4px", color: "var(--forest)", width: 22 }} />
                      <span style={{ fontSize: "11px", fontWeight: 700, display: "block" }}>حراج المستعمل</span>
                    </button>
                  </div>
                </section>
              );
            case "shareAndEarn":
              return (
                <section className="home-section" key="shareAndEarn">
                  <div style={{ background: "linear-gradient(135deg, var(--forest), var(--forest-dark))", color: "white", borderRadius: "16px", padding: "14px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", boxShadow: "0 6px 18px rgba(6,75,61,0.18)" }} onClick={() => route("/visitor/share")}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <div style={{ width: "38px", height: "38px", borderRadius: "50%", background: "var(--gold)", color: "var(--forest-dark)", display: "flex", alignItems: "center", justifyContent: "center" }}><Gift style={{ width: 20 }} /></div>
                      <div>
                        <strong style={{ fontSize: "13px", display: "block", color: "white" }}>شارك واربح 1,000 ريال يمني</strong>
                        <small style={{ color: "var(--gold-pale)", fontSize: "10px" }}>ادعُ منشأة جديدة في يافع واحصل على مكافأة فورية بعد اعتمادها</small>
                      </div>
                    </div>
                    <ChevronLeft style={{ width: 18, color: "var(--gold)" }} />
                  </div>
                </section>
              );
            default:
              return null;
          }
        })}
      </main>
    </div>;
}

const yafaDistricts = ["لبعوس", "رصد", "الحد", "يهر", "المفلحي", "سرار", "سباح"];

const activityIconMap: Record<string, any> = {
  Utensils,
  ShoppingCart,
  ShoppingBag,
  Box,
  Building2,
  GlassWater,
  Home,
  Car,
  Stethoscope,
  Pill,
  Fuel,
  FileText,
  Wrench,
  Package,
  Landmark,
  Store,
};



const categoryActivityIds: Record<string, string> = {
  restaurants: "restaurants", groceries: "groceries", fashion: "fashion", electronics: "electronics",
  building: "building", aluminum: "aluminum", furniture: "furniture", vehicles: "cars", dealers: "cars",
  property: "property", health: "health", pharmacies: "pharmacies", fuel: "fuel", services: "offices",
  offices: "offices", maintenance: "maintenance", exchange: "exchange", professionals: "professionals",
};

const quickVisitorServices = [
  { name: "طلب توصيل", path: "/visitor/services?type=delivery", Icon: Truck },
  { name: "احجز خدمة", path: "/visitor/services?type=booking", Icon: Wrench },
  { name: "احجز موعد", path: "/visitor/health?type=appointment", Icon: CalendarDays },
  { name: "اطلب عرض سعر", path: "/visitor/building?type=quote", Icon: FileText },
  { name: "تواصل مع متجر", path: "/visitor/stores?contact=true", Icon: MessageCircle },
] as const;

const homePreviewStores = [
  { id: 1, name: "متجر يافع النموذجي", district: "لبعوس", activity: "منتجات محلية", image: market, approved: true, active: true },
  { id: 2, name: "خدمات يافع النموذجية", district: "لبعوس", activity: "خدمات", image: storeImage, approved: true, active: true },
  { id: 3, name: "سوق رصد النموذجي", district: "رصد", activity: "تموينات", image: market, approved: true, active: true },
  { id: 4, name: "تقنية الحد النموذجية", district: "الحد", activity: "إلكترونيات", image: storeImage, approved: true, active: true },
  { id: 5, name: "متجر يهر النموذجي", district: "يهر", activity: "تجارة عامة", image: hero, approved: true, active: true },
  { id: 6, name: "خدمات المفلحي النموذجية", district: "المفلحي", activity: "خدمات", image: storeImage, approved: true, active: true },
  { id: 7, name: "سوق سرار النموذجي", district: "سرار", activity: "منتجات محلية", image: market, approved: true, active: true },
  { id: 8, name: "متجر سباح النموذجي", district: "سباح", activity: "تجارة عامة", image: hero, approved: true, active: true },
];

function HomeStoreCard({ store }: { store: typeof homePreviewStores[number] & { phone?: string } }) {
  const [contactOpen, setContactOpen] = useState(false);
  const appImages = useAppImages();
  const resolvedCover = store.image === storeImage
    ? resolveSlotPrimaryImage(appImages, "store_alt_cover", storeImage)
    : (store.image === market || store.image === hero)
      ? resolveSlotPrimaryImage(appImages, "store_default_cover", store.image)
      : store.image;
  const [favorite, setFavorite] = useState(false);
  useEffect(() => {
    try {
      setFavorite((JSON.parse(safeStorage.getItem("yafa-favorites") || "[]") as Array<number | string>).map(String).includes(String(store.id)));
    } catch {}
  }, [store.id]);
  const storePhone = store.phone && store.phone !== "770000000" ? store.phone : "";
  return <article className="nearby-card"><div className="nearby-image"><img src={resolvedCover} alt={`صورة معاينة ${store.name}`} loading="lazy" onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = market; }} /></div><div className="nearby-body"><div className="nearby-body-top"><span className="nearby-tag">متجر معتمد</span><button className={`nearby-fav-btn ${favorite ? "selected" : ""}`} aria-label={favorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"} onClick={() => {
    const next = !favorite;
    setFavorite(next);
    let saved: Array<number | string> = [];
    try { saved = JSON.parse(safeStorage.getItem("yafa-favorites") || "[]"); } catch { saved = []; }
    const filtered = saved.filter((id) => String(id) !== String(store.id));
    safeStorage.setItem("yafa-favorites", JSON.stringify(next ? [...filtered, store.id] : filtered));
    toastMessage(favorite ? "أزيل المتجر من المفضلة" : "أضيف المتجر إلى المفضلة");
  }}><Heart /></button></div><h3>{store.name}</h3><p><MapPin /> {store.district} · {store.activity}</p><small>متاح في يافع ون</small><div className="card-actions"><Button kind="gold" onClick={() => route(`/visitor/store/${store.id}`)}>عرض المتجر</Button><Button kind="outline" onClick={() => setContactOpen(true)}>تواصل</Button></div></div>
  {contactOpen && <Modal title={`التواصل مع ${store.name}`} close={() => setContactOpen(false)}>
    <div style={{ display: "grid", gap: "10px" }}>
      <Button kind="gold" onClick={() => { setContactOpen(false); route(`/visitor/chats?storeId=${encodeURIComponent(String(store.id))}&storeName=${encodeURIComponent(store.name)}`); }}><MessageCircle /> محادثة فورية داخل التطبيق</Button>
      {storePhone && <Button kind="outline" onClick={() => route(`https://wa.me/967${storePhone.replace(/^0+/, "")}?text=${encodeURIComponent(`السلام عليكم، أتواصل معكم عبر يافع ون بخصوص ${store.name}`)}`)}><MessageCircle /> مراسلة عبر واتساب</Button>}
      {storePhone && <Button kind="outline" onClick={() => route(`tel:${storePhone}`)}><Store /> اتصال هاتفي مباشر ({storePhone})</Button>}
    </div>
  </Modal>}
  </article>;
}

function VisitorCarousel() {
  const published = usePublishedAds();
  const appImages = useAppImages();
  const carouselOverride = appImages["home_carousel"];
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
  }, []);
  const baseAds: CarouselAd[] = useMemo(() => {
    if (carouselOverride && Array.isArray(carouselOverride.images) && carouselOverride.images.length > 0) {
      return [...carouselOverride.images]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map((img, idx) => ({
          id: idx + 1,
          title: img.label || defaultCarouselAds[idx]?.title || "يافع ون",
          description: defaultCarouselAds[idx]?.description || "السوق الإلكتروني الشامل في يافع",
          image: img.url,
          route: img.route || defaultCarouselAds[idx]?.route || "/visitor/stores",
          active: img.active !== false,
          order: img.order || idx + 1,
          startsAt: img.startsAt || "",
          endsAt: img.endsAt || "",
        }));
    }
    return published;
  }, [carouselOverride, published]);

  const ads = baseAds
    .filter((ad) => ad.active && (nowMs === null || ((!ad.startsAt || nowMs >= new Date(`${ad.startsAt}T00:00:00`).getTime()) && (!ad.endsAt || nowMs <= new Date(`${ad.endsAt}T23:59:59`).getTime()))))
    .sort((a, b) => a.order - b.order);
  const [current, setCurrent] = useState(0);
  const [touching, setTouching] = useState(false);
  const [touchStart, setTouchStart] = useState(0);
  const didSwipe = useRef(false);

  useEffect(() => {
    if (current >= ads.length) setCurrent(0);
  }, [ads.length, current]);

  useEffect(() => {
    if (touching || ads.length < 2) return;
    const timer = window.setInterval(() => setCurrent((value) => (value + 1) % ads.length), 4000);
    return () => window.clearInterval(timer);
  }, [ads.length, touching]);

  if (!ads.length) return null;
  const next = () => setCurrent((value) => (value + 1) % ads.length);
  const previous = () => setCurrent((value) => (value - 1 + ads.length) % ads.length);
  return <section
    className="visitor-carousel"
    aria-roledescription="carousel"
    aria-label="إعلانات يافع ون"
    onTouchStart={(event) => { didSwipe.current = false; setTouching(true); setTouchStart(event.touches[0].clientX); }}
    onTouchEnd={(event) => {
      const distance = event.changedTouches[0].clientX - touchStart;
      if (Math.abs(distance) > 45) didSwipe.current = true;
      if (distance < -45) next();
      if (distance > 45) previous();
      setTouching(false);
    }}
    onTouchCancel={() => setTouching(false)}
  >
    <div className="carousel-track" style={{ transform: `translateX(-${current * 100}%)` }}>
      {ads.map((ad, index) => {
        const isMainBrandSlide =
          index === 0 ||
          ad.id === 1 ||
          ad.image.includes("welcome.jpg") ||
          ad.image.includes("yafa-banner-clean.jpg");
        const slideImage =
          ad.image.includes("welcome.jpg")
            ? "/assets/yafa-banner-clean.jpg"
            : ad.image;
        return (
          <button
            className="ad-slide relative overflow-hidden"
            key={ad.id}
            onClick={() => {
              if (didSwipe.current) { didSwipe.current = false; return; }
              route(ad.route);
            }}
            aria-label={isMainBrandSlide ? "يافع ون" : `${ad.title}: ${ad.description}`}
            aria-hidden={index !== current}
            tabIndex={index === current ? 0 : -1}
          >
            <img
              src={slideImage}
              alt={isMainBrandSlide ? "يافع ون" : `${ad.title} — ${ad.description}`}
              draggable="false"
              loading={index === 0 ? "eager" : "lazy"}
              fetchPriority={index === 0 ? "high" : "auto"}
              onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = hero; }}
            />
            {isMainBrandSlide && (
              <div
                className="absolute inset-0 flex items-center justify-end px-4 sm:px-10 md:px-14 pointer-events-none bg-gradient-to-r from-[#064B3D]/50 via-transparent to-transparent"
                dir="rtl"
              >
                <div className="flex flex-col items-center gap-1.5 sm:gap-2.5 px-3.5 py-2 sm:px-6 sm:py-4 rounded-2xl bg-[#faf8f0]/90 backdrop-blur-[4px] border border-[#c7942c]/55 shadow-lg">
                  <img
                    src="/assets/yafa-emblem.jpg"
                    alt=""
                    aria-hidden="true"
                    className="w-16 h-16 sm:w-24 sm:h-24 md:w-28 md:h-28 rounded-xl object-cover border-2 border-[#c7942c]/70 shadow-sm shrink-0"
                  />
                  <span className="text-lg sm:text-3xl md:text-4xl font-extrabold text-[#064B3D] leading-none tracking-tight whitespace-nowrap">
                    يافع ون
                  </span>
                </div>
              </div>
            )}
          </button>
        );
      })}
    </div>
    <div className="carousel-dots" aria-label="اختيار الإعلان">
      {ads.map((ad, index) => <button key={ad.id} className={index === current ? "active" : ""} onClick={() => setCurrent(index)} aria-label={`الإعلان ${index + 1}: ${ad.title}`} aria-current={index === current ? "true" : undefined} />)}
    </div>
  </section>;
}

function VisitorShell({ children }: { children: React.ReactNode }) {
  return <div className="app-shell visitor-shell"><TopBar /><main className="page-content">{children}</main><VisitorBottom /></div>;
}

function SearchBar() {
  const [query, setQuery] = useState("");
  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      route(`/visitor/search?q=${encodeURIComponent(query.trim())}`);
    } else {
      route("/visitor/search");
    }
  };
  return <form className="search-row" onSubmit={handleSearch}>
    <Search />
    <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث عن منتج، متجر أو خدمة..." />
    <Button kind="gold" type="submit">بحث</Button>
  </form>;
}

function SectionTitle({ title, action }: { title: string; action?: () => void }) {
  return <div className="section-title"><h2>{title}</h2>{action && <button onClick={action}>عرض الكل <ChevronLeft /></button>}</div>;
}

function StoreCard({ alt = false, store }: { alt?: boolean; store?: { id: string | number; name: string; district: string; activity?: string; image?: string; phone?: string } }) {
  const [contactOpen, setContactOpen] = useState(false);
  const appImages = useAppImages();
  const fallbackCover = resolveSlotPrimaryImage(appImages, alt ? "store_alt_cover" : "store_default_cover", alt ? storeImage : market);
  const resolved = store || {
    id: alt ? 4 : 1,
    name: alt ? "متجر يافع للتقنية" : "سوق القمة",
    district: "لبعوس",
    activity: alt ? "إلكترونيات" : "منتجات محلية",
    image: fallbackCover,
    phone: "",
  };
  const displayCover = !resolved.image || resolved.image === market || resolved.image === storeImage ? fallbackCover : resolved.image;
  const phone = resolved.phone && resolved.phone !== "770000000" ? resolved.phone : "";
  return <article className="store-card"><img src={displayCover} alt={resolved.name} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = fallbackCover; }} /><div><span className="store-card-tag">{alt ? "عرض خاص" : "مميز"}</span><h3>{resolved.name}</h3><p><MapPin /> يافع · {resolved.district}</p><div className="card-actions"><Button kind="outline" onClick={() => setContactOpen(true)}>تواصل</Button><Button kind="gold" onClick={() => route(`/visitor/store/${resolved.id}`)}>عرض المتجر</Button></div></div>
  {contactOpen && <Modal title={`التواصل مع ${resolved.name}`} close={() => setContactOpen(false)}>
    <div style={{ display: "grid", gap: "10px" }}>
      <Button kind="gold" onClick={() => { setContactOpen(false); route(`/visitor/chats?storeId=${encodeURIComponent(String(resolved.id))}&storeName=${encodeURIComponent(resolved.name)}`); }}><MessageCircle /> محادثة فورية داخل التطبيق</Button>
      {phone && <Button kind="outline" onClick={() => route(`https://wa.me/967${phone.replace(/^0+/, "")}?text=${encodeURIComponent(`السلام عليكم، أتواصل معكم عبر يافع ون بخصوص ${resolved.name}`)}`)}><MessageCircle /> واتساب</Button>}
      {phone && <Button kind="outline" onClick={() => route(`tel:${phone}`)}><Store /> اتصال ({phone})</Button>}
    </div>
  </Modal>}
  </article>;
}

function FeatureGrid() {
  return <div className="feature-grid"><div><ShieldCheck /><b>متاجر موثوقة</b></div><div><Package /><b>توصيل سريع</b></div><div><CircleDollarSign /><b>أسعار مناسبة</b></div><div><ShoppingBag /><b>منتجات أصلية</b></div></div>;
}

const categoryCopy: Record<string, { title: string; subtitle: string; icon: React.ReactNode }> = {
  stores: { title: "المتاجر", subtitle: "اكتشف المتاجر والمنشآت الموثوقة في يافع", icon: <Store /> },
  groceries: { title: "الغذاء والبقالة", subtitle: "كل احتياجات منزلك من المواد الغذائية في يافع", icon: <ShoppingCart /> },
  restaurants: { title: "المطاعم والمقاهي", subtitle: "أشهى المأكولات وأجمل الجلسات", icon: <Utensils /> },
  electronics: { title: "الجوالات والإلكترونيات", subtitle: "أحدث التقنيات بين يديك في يافع", icon: <Box /> },
  fashion: { title: "الملابس والأحذية", subtitle: "أناقة تناسب أسلوب حياتك", icon: <ShoppingBag /> },
  furniture: { title: "الأثاث والمفروشات", subtitle: "بيت أجمل في يافع", icon: <Home /> },
  building: { title: "مواد البناء", subtitle: "كل مواد البناء لمشاريعك في يافع", icon: <Building2 /> },
  aluminum: { title: "الألمنيوم والزجاج", subtitle: "حلول عصرية وجودة عالية", icon: <GlassWater /> },
  services: { title: "الخدمات", subtitle: "مقدمو خدمات موثوقون في يافع", icon: <Wrench /> },
  health: { title: "المستشفيات والمراكز الصحية", subtitle: "الخدمات الصحية داخل مديريات يافع", icon: <Stethoscope /> },
  pharmacies: { title: "الصيدليات", subtitle: "البحث عن الصيدليات داخل يافع", icon: <Pill /> },
  offices: { title: "مكاتب الخدمات", subtitle: "مكاتب ومعاملات وخدمات داخل يافع", icon: <FileText /> },
  maintenance: { title: "الورش والصيانة", subtitle: "ورش ومقدمو صيانة داخل يافع", icon: <Wrench /> },
  exchange: { title: "الصرافة والتحويلات", subtitle: "مكاتب صرافة وتحويلات داخل يافع", icon: <Landmark /> },
  vehicles: { title: "السيارات والعقارات", subtitle: "كل ما تحتاجه في يافع بمكان واحد", icon: <Car /> },
  dealers: { title: "معارض السيارات", subtitle: "أفضل معارض السيارات في يافع", icon: <Car /> },
  property: { title: "العقارات والأراضي", subtitle: "عقارات يافع للبيع والإيجار", icon: <Building2 /> },
  offers: { title: "العروض والتخفيضات", subtitle: "عروض وتخفيضات حصرية في متاجر يافع", icon: <Gift /> },
  promotions: { title: "العروض والبونصات", subtitle: "خصومات فورية وعروض حصرية لأبناء يافع", icon: <Gift /> },
  ads: { title: "الإعلانات والمواضع", subtitle: "تصفح الحملات الإعلانية النشطة داخل يافع", icon: <Image /> },
};

function VisitorCategory({ type }: { type: string }) {
  const copy = categoryCopy[type] || categoryCopy.stores;
  const appImages = useAppImages();
  const defaultStoreCover = resolveSlotPrimaryImage(appImages, "store_default_cover", market);
  const defaultProductImg = resolveSlotPrimaryImage(appImages, "product_default_image", market);
  const vehiclesDefaultImg = resolveSlotPrimaryImage(appImages, "vehicles_default_card", carImage);
  const image = ["vehicles", "dealers"].includes(type) ? vehiclesDefaultImg : type === "stores" ? defaultStoreCover : resolveSlotPrimaryImage(appImages, "scenic_default_hero", hero);
  const customBanners = useActivityBanners();
  const activityId = categoryActivityIds[type];
  const defaultBanner = homeActivities.find((activity) => activity.id === activityId)?.banner;
  const resolvedCategoryBanner =
    type === "property"
      ? resolveSlotPrimaryImage(appImages, "property_page_banner", resolveSlotPrimaryImage(appImages, "activity_banner_property", customBanners.property || defaultBanner || hero))
      : activityId
        ? resolveSlotPrimaryImage(appImages, `activity_banner_${activityId}`, customBanners[activityId] || defaultBanner || hero)
        : type === "ads"
          ? resolveSlotPrimaryImage(appImages, "ads_page_banner", hero)
          : type === "promotions" || type === "offers"
            ? resolveSlotPrimaryImage(appImages, "promotions_page_banner", hero)
            : resolveSlotPrimaryImage(appImages, "stores_page_banner", defaultStoreCover);

  const [selectedDistrict, setSelectedDistrict] = useState<string>("الكل");
  const [sortOrder, setSortOrder] = useState<"default" | "price-asc" | "price-desc">("default");
  const [filterOpen, setFilterOpen] = useState(false);
  const [favProdIds, setFavProdIds] = useState<string[]>([]);
  const [cloudStores, setCloudStores] = useState<any[]>([]);
  const [cloudProducts, setCloudProducts] = useState<any[]>([]);

  useEffect(() => {
    try {
      setFavProdIds((JSON.parse(safeStorage.getItem("yafa-favorite-products") || "[]") as Array<string | number>).map(String));
    } catch {}
    getDocs(query(collection(db, "establishments"), where("approved", "==", true)))
      .then((snap) => setCloudStores(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
    getDocs(query(collection(db, "products"), where("approved", "==", true)))
      .then((snap) => setCloudProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
  }, []);

  const toggleFavoriteProd = (id: string | number) => {
    const strId = String(id);
    const exists = favProdIds.includes(strId);
    const next = exists ? favProdIds.filter((x) => x !== strId) : [...favProdIds, strId];
    setFavProdIds(next);
    safeStorage.setItem("yafa-favorite-products", JSON.stringify(next));
    toastMessage(exists ? "أزيل المنتج من المفضلة" : "أضيف إلى المفضلة");
  };

  const matchingStores = useMemo(() => {
    const allCloud = cloudStores.map((s) => ({
      id: s.id,
      name: s.name || "منشأة يافع",
      district: s.district || "لبعوس",
      activity: s.category || s.mainCategory || copy.title,
      image: s.coverImage || s.logoUrl || s.logo || defaultStoreCover,
      phone: s.phone && s.phone !== "770000000" ? s.phone : "",
      category: s.category || "",
      mainCategory: s.mainCategory || "",
    }));

    const filtered = type === "stores" ? allCloud : allCloud.filter((s) => {
      const cat = String(s.activity || s.category || s.mainCategory).toLowerCase();
      const tTitle = copy.title.toLowerCase();
      return cat.includes(tTitle) || tTitle.includes(cat) || cat.includes(type) || (activityId && cat.includes(activityId));
    });

    return selectedDistrict === "الكل" ? filtered : filtered.filter((s) => s.district === selectedDistrict);
  }, [cloudStores, selectedDistrict, type, copy.title, activityId, defaultStoreCover]);

  const baseItems = useMemo(() => {
    const sampleImages = [
      resolveSlotPrimaryImage(appImages, "product_sample_1", market),
      resolveSlotPrimaryImage(appImages, "product_sample_2", storeImage),
      resolveSlotPrimaryImage(appImages, "product_sample_3", carImage),
      defaultProductImg,
    ];
    const ownerPublished = loadOwnerProducts().filter((p) => p.status === "منشور").map((p) => ({
      id: p.id,
      name: p.name,
      numericPrice: Number(p.price) || 0,
      price: `${Number(p.price).toLocaleString()} ${p.currency}`,
      image: p.images[0] || defaultProductImg,
      district: "لبعوس",
    }));
    const fbItems = cloudProducts.filter((p) => p.inStock !== false).map((p) => ({
      id: p.id,
      name: p.name || "منتج",
      numericPrice: Number(p.price) || 0,
      price: `${Number(p.price || 0).toLocaleString()} ${p.currency || "YER"}`,
      image: p.images?.[0] || defaultProductImg,
      district: p.district || "لبعوس",
    }));
    const defaults = products.map((product, i) => ({
      id: i + 1,
      name: type === "property" ? ["أرض سكنية", "فيلا مستقلة", "محل تجاري", "شقة سكنية"][i] : product.name,
      numericPrice: [3500, 4800, 425000, 12000][i] || 5000,
      price: product.price,
      image: i === 0 ? image : sampleImages[i] || product.image,
      district: ["لبعوس", "رصد", "الحد", "يهر"][i] || "لبعوس",
    }));
    const merged = [...fbItems, ...ownerPublished, ...defaults];
    const filtered = selectedDistrict === "الكل" ? merged : merged.filter((it) => it.district === selectedDistrict);
    if (sortOrder === "price-asc") return [...filtered].sort((a, b) => a.numericPrice - b.numericPrice);
    if (sortOrder === "price-desc") return [...filtered].sort((a, b) => b.numericPrice - a.numericPrice);
    return filtered;
  }, [type, image, selectedDistrict, sortOrder, cloudProducts, appImages, defaultProductImg]);

  return <VisitorShell>
    <ScenicHero title={copy.title} subtitle={copy.subtitle} image={resolvedCategoryBanner} activity />
    <SearchBar />
    <div className="filter-row">
      <Button kind="outline" onClick={() => setFilterOpen(true)}><MapPin /> {selectedDistrict === "الكل" ? "كل مديريات يافع" : selectedDistrict}</Button>
      <Button kind="outline" onClick={() => setSortOrder((s) => s === "default" ? "price-asc" : s === "price-asc" ? "price-desc" : "default")}><SlidersHorizontal /> {sortOrder === "default" ? "ترتيب: الافتراضي" : sortOrder === "price-asc" ? "الأقل سعراً" : "الأعلى سعراً"}</Button>
    </div>
    {filterOpen && <Modal title="تصفية حسب المديرية في يافع" close={() => setFilterOpen(false)}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
        {["الكل", ...yafaDistricts].map((d) => (
          <Button key={d} kind={selectedDistrict === d ? "gold" : "outline"} onClick={() => { setSelectedDistrict(d); setFilterOpen(false); toastMessage(`تم التصفية: ${d}`); }}>{d}</Button>
        ))}
      </div>
    </Modal>}
    <section>
      <SectionTitle title={`المنشآت والشركات التابعة لـ ${copy.title}`} />
      {matchingStores.length ? (
        <div className="store-grid">{matchingStores.map((st, idx) => <StoreCard key={String(st.id)} alt={idx % 2 === 1} store={st} />)}</div>
      ) : (
        <Empty title="لا توجد منشآت مضافة حاليًا" action={() => route("/visitor/home")} />
      )}
    </section>
    <section>
      <SectionTitle title={`منتجات وخدمات ${copy.title}`} />
      {baseItems.length ? (
        <div className="product-grid">{baseItems.map((product) => {
          const isFav = favProdIds.includes(String(product.id));
          return <article className="product-card" key={String(product.id)}><img src={product.image} alt={product.name} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = defaultProductImg; }} /><div className="product-card-head"><h3>{product.name}</h3><button className={`product-fav-inline ${isFav ? "selected" : ""}`} aria-label="المفضلة" onClick={() => toggleFavoriteProd(product.id)}><Heart style={{ fill: isFav ? "#dc2626" : "none", color: isFav ? "#dc2626" : undefined }} /></button></div><strong>{product.price}</strong><Button kind="gold" onClick={() => route(`/visitor/product/${product.id}`)}>عرض التفاصيل</Button></article>;
        })}</div>
      ) : (
        <Empty title="لا توجد منتجات مضافة لهذا النشاط حاليًا" action={() => setSelectedDistrict("الكل")} />
      )}
    </section>
  </VisitorShell>;
}

function VisitorDetail({ kind, currentPath }: { kind: "store" | "product"; currentPath?: string }) {
  const [count, setCount] = useState(1);
  const [cloudStore, setCloudStore] = useState<any>(null);
  const [cloudStoreProducts, setCloudStoreProducts] = useState<any[]>([]);
  const [cloudProduct, setCloudProduct] = useState<any>(null);
  const [selectedSection, setSelectedSection] = useState("الكل");
  const [contactSheetOpen, setContactSheetOpen] = useState(false);
  const [clientPath, setClientPath] = useState("");
  useEffect(() => {
    if (typeof window !== "undefined") setClientPath(window.location.pathname);
  }, []);
  const activePath = currentPath || clientPath;
  const param = activePath.split("/").pop() || "1";

  useEffect(() => {
    setSelectedSection("الكل");
    if (kind === "store") {
      getDoc(doc(db, "establishments", param))
        .then((snap) => { if (snap.exists()) setCloudStore({ id: snap.id, ...snap.data() }); })
        .catch(() => {});
      getDocs(query(collection(db, "products"), where("establishmentId", "==", param), where("approved", "==", true)))
        .then((snap) => {
          setCloudStoreProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        })
        .catch(() => {});
    } else {
      getDoc(doc(db, "products", param))
        .then((snap) => { if (snap.exists()) setCloudProduct({ id: snap.id, ...snap.data() }); })
        .catch(() => {});
    }
  }, [kind, param]);

  const appImages = useAppImages();
  const defaultStoreCover = resolveSlotPrimaryImage(appImages, "store_default_cover", market);
  const defaultProductImg = resolveSlotPrimaryImage(appImages, "product_default_image", market);
  const sampleProd1 = resolveSlotPrimaryImage(appImages, "product_sample_1", market);
  const sampleProd2 = resolveSlotPrimaryImage(appImages, "product_sample_2", storeImage);
  const sampleProd3 = resolveSlotPrimaryImage(appImages, "product_sample_3", carImage);

  const ownerProds = loadOwnerProducts();
  const catalogProducts = [
    { id: 1, name: "عسل يافع السدر الطبيعي الدوعني الفاخر", price: 3500, formattedPrice: "3,500 ر.ي", image: sampleProd1, storeName: "سوق القمة التجاري", category: "منتجات محلية", stock: 12, storeId: 1, desc: "عسل سدر طبيعي 100% مستخرج من مناحل أودية يافع الشامخة، غني بالفوائد الصحية ومضمون الجودة." },
    { id: 2, name: "قهوة بن يافع الأصيلة (محمصة درجة أولى)", price: 4800, formattedPrice: "4,800 ر.ي", image: sampleProd2, storeName: "سوق القمة التجاري", category: "بن وبهارات", stock: 25, storeId: 1, desc: "بن يافعي أصيل من مزارع يافع التاريخية، محمص بعناية ونكهة تراثية فاخرة تعبق بالأصالة." },
    { id: 3, name: "هاتف ذكي حديث يدعم شبكات الجيل الخامس", price: 425000, formattedPrice: "425,000 ر.ي", image: sampleProd3, storeName: "متجر يافع للتقنية", category: "إلكترونيات", stock: 6, storeId: 4, desc: "أحدث إصدارات الهواتف الذكية مع شاشة أموليد وبطارية تدوم طويلاً، مع ضمان محلي معتمد." },
    { id: 4, name: "مكسرات وبهارات يافعية مشكلة فاخرة", price: 12000, formattedPrice: "12,000 ر.ي", image: defaultProductImg, storeName: "سوق القمة التجاري", category: "أغذية ومونة", stock: 18, storeId: 1, desc: "تشكيلة مختارة من أجود أنواع المكسرات والبهارات الطازجة، معبأة بعناية ومناسبة لجميع المناسبات." },
    ...ownerProds.map((op) => ({
      id: op.id,
      name: op.name,
      price: op.price,
      formattedPrice: `${op.price.toLocaleString()} ${op.currency}`,
      image: op.images[0] || defaultProductImg,
      storeName: safeStorage.getItem("yafa-draft-est-name") || "متجري في يافع",
      category: op.mainCategory,
      stock: op.stock || 10,
      storeId: safeStorage.getItem("yafa-owner-est-id") || 99,
      desc: op.description || "منتج عالي الجودة معتمد ومتاح للطلب الفوري في منصة يافع ون.",
    })),
  ];

  let ownerLocalProfile: any = null;
  try {
    const raw = safeStorage.getItem("yafa-owner-profile");
    if (raw) ownerLocalProfile = JSON.parse(raw);
  } catch {}
  const ownerEstId = safeStorage.getItem("yafa-owner-est-id");
  const matchesOwnerStore = ownerEstId && (String(ownerEstId) === String(param) || param === "my-store" || param === "draft" || param === "99");

  let store: any = cloudStore
    ? {
        id: cloudStore.id,
        name: cloudStore.name,
        district: cloudStore.district || "لبعوس",
        address: cloudStore.address || "",
        activity: cloudStore.category || "متجر تجاري",
        description: cloudStore.description || "",
        logo: cloudStore.logo || cloudStore.logoUrl || "",
        image: cloudStore.coverImage || cloudStore.logo || cloudStore.logoUrl || defaultStoreCover,
        gallery: Array.isArray(cloudStore.gallery) ? cloudStore.gallery.filter(Boolean) : [],
        phone: cloudStore.phone && cloudStore.phone !== "770000000" ? cloudStore.phone : "",
        approved: cloudStore.approved,
        active: cloudStore.active,
      }
    : homePreviewStores.find((s) => s.id.toString() === param || s.name.includes(param));
  if (!store) {
    if (param === "souq-alqimma" || param === "1") {
      store = { ...homePreviewStores[0], image: defaultStoreCover, gallery: [], phone: "" };
    } else {
      const ownerEstName = ownerLocalProfile?.name || safeStorage.getItem("yafa-draft-est-name");
      if (ownerEstName && matchesOwnerStore) {
        store = {
          id: ownerEstId || 99,
          name: ownerEstName,
          district: ownerLocalProfile?.district || "لبعوس",
          address: ownerLocalProfile?.address || "",
          activity: "منشأة تجارية",
          description: ownerLocalProfile?.description || "",
          logo: ownerLocalProfile?.logo || "",
          image: ownerLocalProfile?.coverImage || ownerLocalProfile?.logo || defaultStoreCover,
          gallery: Array.isArray(ownerLocalProfile?.gallery) ? ownerLocalProfile.gallery.filter(Boolean) : [],
          phone: ownerLocalProfile?.phone && ownerLocalProfile.phone !== "770000000" ? ownerLocalProfile.phone : "",
          approved: true,
          active: true,
        };
      } else {
        const num = parseInt(param, 10);
        const baseStore = (!isNaN(num) && num >= 1 && num <= homePreviewStores.length) ? homePreviewStores[num - 1] : homePreviewStores[0];
        store = { ...baseStore, image: baseStore.image === market ? defaultStoreCover : baseStore.image, gallery: [], phone: "" };
      }
    }
  } else if (matchesOwnerStore && ownerLocalProfile) {
    store = {
      ...store,
      name: ownerLocalProfile.name || store.name,
      district: ownerLocalProfile.district || store.district,
      address: ownerLocalProfile.address || store.address || "",
      description: ownerLocalProfile.description || store.description || "",
      logo: ownerLocalProfile.logo || store.logo || "",
      image: ownerLocalProfile.coverImage || store.image || ownerLocalProfile.logo || defaultStoreCover,
      gallery: Array.isArray(ownerLocalProfile.gallery) && ownerLocalProfile.gallery.length
        ? ownerLocalProfile.gallery.filter(Boolean)
        : (store.gallery || []),
      phone: (ownerLocalProfile.phone && ownerLocalProfile.phone !== "770000000" ? ownerLocalProfile.phone : store.phone) || "",
    };
  }

  let product: any = cloudProduct
    ? {
        id: cloudProduct.id,
        name: cloudProduct.name,
        price: Number(cloudProduct.price) || 0,
        formattedPrice: `${Number(cloudProduct.price || 0).toLocaleString()} ${cloudProduct.currency || "YER"}`,
        image: cloudProduct.images?.[0] || defaultProductImg,
        storeName: cloudProduct.storeName || "متجر يافع",
        category: cloudProduct.category || "منتجات",
        stock: Number(cloudProduct.stock) || 10,
        storeId: cloudProduct.establishmentId || 1,
        desc: cloudProduct.description || "منتج معتمد في يافع ون",
      }
    : catalogProducts.find((p) => p.id.toString() === param);
  if (!product) {
    const num = parseInt(param, 10);
    product = (!isNaN(num) && num >= 1 && num <= catalogProducts.length) ? catalogProducts[num - 1] : catalogProducts[0];
  }

  const [isStoreFav, setIsStoreFav] = useState(false);
  const [isProdFav, setIsProdFav] = useState(false);

  useEffect(() => {
    try {
      const favStores = (JSON.parse(safeStorage.getItem("yafa-favorites") || "[]") as Array<number | string>).map(String);
      setIsStoreFav(favStores.includes(String(store.id)));
      const favProds = (JSON.parse(safeStorage.getItem("yafa-favorite-products") || "[]") as Array<number | string>).map(String);
      setIsProdFav(favProds.includes(String(product.id)));
    } catch {}
  }, [store.id, product.id]);

  const toggleStoreFav = () => {
    const next = !isStoreFav;
    setIsStoreFav(next);
    let favs: Array<number | string> = [];
    try { favs = JSON.parse(safeStorage.getItem("yafa-favorites") || "[]"); } catch {}
    const filtered = favs.filter((id) => String(id) !== String(store.id));
    const updated = next ? [...filtered, store.id] : filtered;
    safeStorage.setItem("yafa-favorites", JSON.stringify(updated));
    toastMessage(next ? "أضيف المتجر إلى المفضلة" : "أزيل المتجر من المفضلة");
  };

  const toggleProdFav = () => {
    const next = !isProdFav;
    setIsProdFav(next);
    let favs: Array<number | string> = [];
    try { favs = JSON.parse(safeStorage.getItem("yafa-favorite-products") || "[]"); } catch {}
    const filtered = favs.filter((id) => String(id) !== String(product.id));
    const updated = next ? [...filtered, product.id] : filtered;
    safeStorage.setItem("yafa-favorite-products", JSON.stringify(updated));
    toastMessage(next ? "أضيف المنتج إلى المفضلة" : "أزيل المنتج من المفضلة");
  };

  const handleAddToCart = () => {
    try {
      const cart: any[] = JSON.parse(safeStorage.getItem("yafa-cart") || "[]");
      const existing = cart.find((item) => String(item.id) === String(product.id));
      if (existing) {
        existing.quantity += count;
      } else {
        cart.push({
          id: product.id,
          name: product.name,
          price: product.price,
          formattedPrice: product.formattedPrice,
          image: product.image,
          quantity: count,
          storeName: product.storeName,
          establishmentId: String(product.storeId || "1"),
        });
      }
      safeStorage.setItem("yafa-cart", JSON.stringify(cart));
      toastMessage(`تمت إضافة ${count} من "${product.name}" إلى السلة`);
      route("/visitor/cart");
    } catch {
      toastMessage("تمت الإضافة إلى السلة");
    }
  };

  if (kind === "store") {
    const cloudMappedProds = cloudStoreProducts
      .filter((p) => p.active !== false)
      .map((p) => ({
        id: p.id,
        name: p.name || "منتج",
        price: Number(p.price) || 0,
        formattedPrice: `${Number(p.price || 0).toLocaleString()} ${p.currency || "YER"}`,
        image: p.images?.[0] || defaultProductImg,
        storeName: store.name,
        category: p.mainCategory || p.subCategory || p.category || "منتجات المتجر",
        stock: Number(p.stock) || 10,
        storeId: store.id,
        desc: p.description || "منتج متاح في المتجر",
      }));
    const localMatched = catalogProducts.filter((p) => String(p.storeId) === String(store.id) || p.storeName === store.name);
    const mergedMap = new Map<string, any>();
    [...cloudMappedProds, ...localMatched].forEach((item) => {
      mergedMap.set(String(item.id), item);
    });
    const baseStoreProds = Array.from(mergedMap.values());
    const storeProds = baseStoreProds.length ? baseStoreProds : catalogProducts.slice(0, 3);

    const storeSections = Array.from(
      new Set([
        "الكل",
        ...storeProds.map((p) => p.category).filter(Boolean),
        ...(Array.isArray(cloudStore?.sections) ? cloudStore.sections : []),
      ])
    );
    const visibleProds = selectedSection === "الكل"
      ? storeProds
      : storeProds.filter((p) => p.category === selectedSection);
    const displayedProds = visibleProds.length ? visibleProds : storeProds;

    const storePhone = store.phone && store.phone !== "770000000" ? store.phone : "";
    const storeLocation = `يافع · ${store.district}${store.address ? ` — ${store.address}` : ""}`;
    const storeDescription =
      store.description?.trim() ||
      "منشأة تجارية معتمدة في منصة يافع ون تقدم منتجات وخدمات موثوقة لأبناء يافع بجودة عالية وتواصل مباشر وسريع.";

    return (
      <VisitorShell>
        <div className="mobile-subbar">
          <button type="button" className="mobile-back-btn" onClick={() => route("/visitor/stores")}>
            <ChevronLeft style={{ transform: "rotate(180deg)", width: 18, height: 18 }} />
            <span>العودة للمتاجر</span>
          </button>
          <button
            type="button"
            className={`store-fav-chip ${isStoreFav ? "active" : ""}`}
            onClick={toggleStoreFav}
            aria-label={isStoreFav ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}
          >
            <Heart style={{ width: 18, height: 18, fill: isStoreFav ? "#b72b38" : "none", color: isStoreFav ? "#b72b38" : "#064b3d" }} />
            <span>{isStoreFav ? "بالمفضلة" : "حفظ"}</span>
          </button>
        </div>

        <article className="store-profile-card">
          <div className="store-profile-media">
            <img
              src={store.image || defaultStoreCover}
              alt={store.name}
              referrerPolicy="no-referrer"
              onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = defaultStoreCover; }}
            />
          </div>

          <div className="store-profile-body">
            <div className="store-profile-head">
              <span className="store-verified-line">
                <ShieldCheck style={{ width: 16, height: 16 }} /> منشأة موثقة في يافع ون
              </span>
              <div className="store-profile-title-row">
                {store.logo && (
                  <img
                    src={store.logo}
                    alt={`شعار ${store.name}`}
                    className="store-profile-logo"
                    onError={(e) => { e.currentTarget.style.display = "none"; }}
                  />
                )}
                <h1>{store.name}</h1>
              </div>
            </div>
            <div className="store-meta-grid">
              <div className="store-meta-item">
                <span className="store-meta-icon"><Store /></span>
                <div>
                  <small>نوع النشاط</small>
                  <b>{store.activity}</b>
                </div>
              </div>
              <div className="store-meta-item">
                <span className="store-meta-icon"><MapPin /></span>
                <div>
                  <small>الموقع</small>
                  <b>{storeLocation}</b>
                </div>
              </div>
            </div>

            <div className="store-desc-box">
              <h2>نبذة عن المنشأة</h2>
              <p>{storeDescription}</p>
            </div>

            {Array.isArray(store.gallery) && store.gallery.length > 0 && (
              <div className="store-desc-box">
                <h2>صور المتجر الداخلية</h2>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: "8px", marginTop: "8px" }}>
                  {store.gallery.map((gUrl: string, gIdx: number) => (
                    <img
                      key={`${gIdx}-${gUrl.slice(-16)}`}
                      src={gUrl}
                      alt={`${store.name} ${gIdx + 1}`}
                      style={{ width: "100%", height: "90px", objectFit: "cover", borderRadius: "10px", border: "1px solid var(--line)" }}
                      onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = defaultStoreCover; }}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="store-primary-actions">
              <Button kind="primary" onClick={() => setContactSheetOpen(true)}>
                <Phone /> تواصل مع المنشأة
              </Button>
              <Button
                kind="gold"
                onClick={() => shareOrCopy(store.name, `تصفح ${store.name} في منصة يافع ون`, typeof window !== "undefined" ? window.location.href : "")}
              >
                <Share2 /> مشاركة
              </Button>
            </div>

            <div className="store-quick-contact-row">
              <button
                type="button"
                className="store-quick-btn"
                onClick={() => route(`/visitor/chats?storeId=${encodeURIComponent(String(store.id))}&storeName=${encodeURIComponent(store.name)}`)}
              >
                <MessageCircle /> محادثة فورية
              </button>
              <button
                type="button"
                className="store-quick-btn"
                onClick={() => route(`https://wa.me/967${String(storePhone).replace(/^0+/, "")}?text=${encodeURIComponent(`السلام عليكم، أتواصل معكم عبر منصة يافع ون بخصوص منشأتكم: ${store.name}`)}`)}
              >
                <MessageCircle /> واتساب مباشر
              </button>
            </div>
          </div>
        </article>

        <section className="store-sections-block">
          <div className="store-block-head">
            <div>
              <h2>أقسام المتجر</h2>
              <p>اختر القسم لعرض المنتجات المتوفرة</p>
            </div>
          </div>
          <div className="store-section-tabs" role="tablist" aria-label="أقسام المتجر">
            {storeSections.map((sec) => (
              <button
                type="button"
                key={sec}
                role="tab"
                aria-selected={selectedSection === sec}
                className={`store-section-tab ${selectedSection === sec ? "active" : ""}`}
                onClick={() => setSelectedSection(sec)}
              >
                <Tag style={{ width: 15, height: 15 }} />
                <span>{sec}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="store-products-block">
          <div className="store-block-head">
            <div>
              <h2>المنتجات المتوفرة</h2>
              <p>{displayedProds.length} صنف معروض</p>
            </div>
          </div>
          <div className="store-products-grid">
            {displayedProds.map((p) => (
              <article className="store-product-card" key={String(p.id)}>
                <div className="store-product-thumb">
                  <img src={p.image} alt={p.name} referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = defaultProductImg; }} />
                </div>
                <div className="store-product-info">
                  <span className="store-product-cat">{p.category}</span>
                  <h3>{p.name}</h3>
                  <strong>{p.formattedPrice}</strong>
                  <Button kind="gold" onClick={() => route(`/visitor/product/${p.id}`)}>
                    عرض التفاصيل
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>

        {contactSheetOpen && (
          <Modal title={`التواصل مع ${store.name}`} close={() => setContactSheetOpen(false)}>
            <div style={{ display: "grid", gap: "10px", marginTop: "8px" }}>
              <Button kind="primary" onClick={() => route(`tel:${storePhone}`)}>
                <Phone /> اتصال هاتفي مباشر ({storePhone})
              </Button>
              <Button
                kind="gold"
                onClick={() => route(`https://wa.me/967${String(storePhone).replace(/^0+/, "")}?text=${encodeURIComponent(`السلام عليكم، أتواصل معكم عبر منصة يافع ون بخصوص: ${store.name}`)}`)}
              >
                <MessageCircle /> مراسلة عبر واتساب
              </Button>
              <Button
                kind="outline"
                onClick={() => {
                  setContactSheetOpen(false);
                  route(`/visitor/chats?storeId=${encodeURIComponent(String(store.id))}&storeName=${encodeURIComponent(store.name)}`);
                }}
              >
                <MessageCircle /> محادثة داخل يافع ون
              </Button>
            </div>
          </Modal>
        )}
      </VisitorShell>
    );
  }

  return (
    <VisitorShell>
      <div style={{ padding: "10px 16px 0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <button
          onClick={() => route("/visitor/stores")}
          style={{ background: "none", border: "none", color: "#064b3d", cursor: "pointer", display: "flex", alignItems: "center", gap: 4, fontWeight: 700, fontSize: 13 }}
        >
          <ChevronLeft style={{ transform: "rotate(180deg)", width: 16, height: 16 }} /> العودة للسوق
        </button>
        <button type="button" onClick={() => route(`/visitor/store/${product.storeId || 1}`)} style={{ background: "none", border: "none", fontSize: 12, color: "#064b3d", fontWeight: 700, cursor: "pointer" }}>{product.storeName}</button>
      </div>
      <div className="detail-hero">
        <img src={product.image} alt={product.name} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = defaultProductImg; }} />
      </div>
      <div className="detail-card">
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
          <span className="badge">منتج موثق</span>
          <span style={{ fontSize: 11, background: "#e8f5e9", color: "#2e7d32", padding: "2px 8px", borderRadius: 4, fontWeight: 600 }}>
            متوفر ({product.stock} قطع)
          </span>
        </div>
        <h1>{product.name}</h1>
        <p><MapPin /> متوفر لدى: {product.storeName} · يافع</p>
        <p style={{ color: "#52605b", lineHeight: 1.6 }}>{product.desc}</p>
        <h2>{product.formattedPrice}</h2>
        <div className="quantity">
          <button type="button" onClick={() => setCount(Math.max(1, count - 1))}>−</button>
          <b>{count}</b>
          <button type="button" onClick={() => setCount(Math.min(Math.max(1, product.stock), count + 1))}>+</button>
        </div>
        <div className="card-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          <Button kind={isProdFav ? "gold" : "outline"} onClick={toggleProdFav}>
            <Heart style={{ fill: isProdFav ? "#064b3d" : "none" }} /> {isProdFav ? "في المفضلة" : "مفضلة"}
          </Button>
          <Button kind="gold" onClick={handleAddToCart}>
            <ShoppingCart /> أضف إلى السلة
          </Button>
          <Button kind="outline" onClick={() => route(`/visitor/chats?storeId=${encodeURIComponent(String(product.storeId || "1"))}&storeName=${encodeURIComponent(product.storeName)}`)}>
            <MessageCircle /> طلب / محادثة المتجر
          </Button>
          {store.phone && (
            <Button kind="outline" onClick={() => route(`https://wa.me/967${String(store.phone).replace(/^0+/, "")}?text=${encodeURIComponent(`السلام عليكم، أرغب في طلب ${count} من منتج: ${product.name} بسعر ${product.formattedPrice} عبر تطبيق يافع ون.`)}`)}>
              <MessageCircle /> طلب عبر واتساب
            </Button>
          )}
        </div>
      </div>
    </VisitorShell>
  );
}

function CartLike({ type }: { type: "cart" | "orders" | "favorites" }) {
  const [, setTick] = useState(0);
  const appImages = useAppImages();
  const defaultProdImg = resolveSlotPrimaryImage(appImages, "product_default_image", market);
  const sampleImgs = [
    resolveSlotPrimaryImage(appImages, "product_sample_1", market),
    resolveSlotPrimaryImage(appImages, "product_sample_2", storeImage),
    resolveSlotPrimaryImage(appImages, "product_sample_3", carImage),
    defaultProdImg,
  ];
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("لبعوس");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "transfer">("cash");
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [savedStoreIds, setSavedStoreIds] = useState<string[]>([]);
  const [savedProdIds, setSavedProdIds] = useState<string[]>([]);
  const [localCart, setLocalCart] = useState<any[]>([]);
  const [localOrders, setLocalOrders] = useState<any[]>([]);
  const [ownerProdsState, setOwnerProdsState] = useState<OwnerProduct[]>([]);

  const hydrateFromStorage = () => {
    setCustomerName(safeStorage.getItem("yafa-customer-name") || "");
    setCustomerPhone(safeStorage.getItem("yafa-customer-phone") || "");
    setCustomerAddress(safeStorage.getItem("yafa-district") || "لبعوس");
    setOwnerProdsState(loadOwnerProducts());
    try { setSavedStoreIds((JSON.parse(safeStorage.getItem("yafa-favorites") || "[]") as Array<string | number>).map(String)); } catch {}
    try { setSavedProdIds((JSON.parse(safeStorage.getItem("yafa-favorite-products") || "[]") as Array<string | number>).map(String)); } catch {}
    try { setLocalCart(JSON.parse(safeStorage.getItem("yafa-cart") || "[]")); } catch {}
    try { setLocalOrders(JSON.parse(safeStorage.getItem("yafa-orders") || "[]")); } catch {}
  };

  useEffect(() => {
    hydrateFromStorage();
    if (type === "orders" && auth.currentUser) {
      getDocs(query(collection(db, "orders"), where("customerId", "==", auth.currentUser.uid)))
        .then((snap) => {
          if (!snap.empty) {
            const cloudOrders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
            setLocalOrders((prev) => {
              const map = new Map(prev.map((o) => [String(o.id), o]));
              cloudOrders.forEach((o) => map.set(String(o.id), o));
              return Array.from(map.values());
            });
          }
        })
        .catch(() => {});
    }
  }, [type]);

  const refresh = () => {
    hydrateFromStorage();
    setTick((t) => t + 1);
  };

  if (type === "favorites") {
    const allProducts = [
      ...products.map((p, idx) => ({ id: String(idx + 1), name: p.name, price: p.price, image: sampleImgs[idx] || p.image })),
      ...ownerProdsState.map((op) => ({ id: String(op.id), name: op.name, price: `${op.price.toLocaleString()} ${op.currency}`, image: op.images[0] || defaultProdImg })),
    ];
    const favStores = homePreviewStores.filter((s) => savedStoreIds.includes(String(s.id)));
    const favProducts = allProducts.filter((p) => savedProdIds.includes(String(p.id)));

    const removeStore = (id: number | string) => {
      const next = savedStoreIds.filter((x) => x !== String(id));
      safeStorage.setItem("yafa-favorites", JSON.stringify(next));
      toastMessage("أزيل المتجر من المفضلة");
      refresh();
    };

    const removeProduct = (id: number | string) => {
      const next = savedProdIds.filter((x) => x !== String(id));
      safeStorage.setItem("yafa-favorite-products", JSON.stringify(next));
      toastMessage("أزيل المنتج من المفضلة");
      refresh();
    };

    const isEmpty = favStores.length === 0 && favProducts.length === 0;

    return (
      <VisitorShell>
        <ScenicHero slotId="visitor_utility_banner" title="المفضلة" subtitle="متاجرك ومنتجاتك المفضلة للوصول السريع" icon={<Heart />} />
        {isEmpty ? (
          <div className="panel" style={{ textAlign: "center", padding: "40px 16px" }}>
            <div style={{ width: 64, height: 64, borderRadius: "50%", background: "rgba(6, 75, 61, 0.08)", color: "#064b3d", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
              <Heart style={{ width: 32, height: 32 }} />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 8px" }}>قائمة المفضلة فارغة</h3>
            <p style={{ color: "#666", fontSize: 14, lineHeight: 1.6, maxWidth: 360, margin: "0 auto 20px" }}>
              لم تقم بإضافة أي متاجر أو منتجات إلى مفضلتك بعد. تصفح سوق يافع وأضف ما يعجبك لتصل إليه بنقرة واحدة.
            </p>
            <Button kind="gold" onClick={() => route("/visitor/home")}>تصفح المتاجر والمنتجات</Button>
          </div>
        ) : (
          <div style={{ padding: "16px 12px" }}>
            {favStores.length > 0 && (
              <section style={{ marginBottom: 24 }}>
                <SectionTitle title="المتاجر المفضلة" />
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {favStores.map((s) => (
                    <div key={s.id} className="list-card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <img src={s.image} alt={s.name} style={{ width: 56, height: 56, borderRadius: 8, objectFit: "cover" }} />
                        <div>
                          <h3 style={{ fontSize: 15, margin: "0 0 4px" }}>{s.name}</h3>
                          <p style={{ margin: 0, fontSize: 12, color: "#666" }}><MapPin style={{ width: 12, height: 12, display: "inline" }} /> {s.district} · {s.activity}</p>
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <Button kind="gold" onClick={() => route(`/visitor/store/${s.id}`)}>زيارة المتجر</Button>
                        <button className="icon-button danger" onClick={() => removeStore(s.id)} title="حذف من المفضلة"><Trash2 /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {favProducts.length > 0 && (
              <section>
                <SectionTitle title="المنتجات المفضلة" />
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {favProducts.map((p) => (
                    <div key={p.id} className="list-card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <img src={p.image} alt={p.name} style={{ width: 56, height: 56, borderRadius: 8, objectFit: "cover" }} />
                        <div>
                          <h3 style={{ fontSize: 15, margin: "0 0 4px" }}>{p.name}</h3>
                          <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#064b3d" }}>{p.price}</p>
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <Button kind="gold" onClick={() => route(`/visitor/product/${p.id}`)}>عرض التفاصيل</Button>
                        <button className="icon-button danger" onClick={() => removeProduct(p.id)} title="حذف من المفضلة"><Trash2 /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </VisitorShell>
    );
  }

  if (type === "cart") {
    const cart = localCart;

    const removeFromCart = (id: number | string) => {
      const updated = cart.filter((item) => String(item.id) !== String(id));
      safeStorage.setItem("yafa-cart", JSON.stringify(updated));
      setLocalCart(updated);
      toastMessage("تم الحذف من السلة");
      refresh();
    };

    const updateQuantity = (id: number | string, delta: number) => {
      const nextCart = cart.map((i) => String(i.id) === String(id) ? { ...i, quantity: Math.max(1, i.quantity + delta) } : i);
      safeStorage.setItem("yafa-cart", JSON.stringify(nextCart));
      setLocalCart(nextCart);
      refresh();
    };

    const total = cart.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1), 0);

    const handleCheckout = async (e: FormEvent) => {
      e.preventDefault();
      if (!cart.length) return;
      if (!customerName.trim() || !customerPhone.trim()) {
        return toastMessage("أدخل الاسم ورقم الجوال لإتمام الطلب");
      }
      setSubmittingOrder(true);
      const orderId = `ORD-${Date.now().toString().slice(-5)}`;
      const firstStore = cart[0]?.storeName || "متجر يافع";
      const estId = String(cart[0]?.establishmentId || "1");
      const order = {
        id: orderId,
        establishmentId: estId,
        storeName: firstStore,
        customerId: auth.currentUser?.uid || safeStorage.getItem("yafa-visitor-auth") || "guest",
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        address: customerAddress.trim(),
        paymentMethod,
        items: [...cart],
        itemsCount: cart.length,
        total,
        date: new Intl.DateTimeFormat("ar-YE", { dateStyle: "medium" }).format(new Date()),
        createdAt: new Date().toISOString(),
        status: "قيد المراجعة والتجهيز",
      };

      safeStorage.setItem("yafa-customer-name", customerName.trim());
      safeStorage.setItem("yafa-customer-phone", customerPhone.trim());

      if (auth.currentUser) {
        try {
          await setDoc(doc(db, "orders", orderId), {
            ...order,
            status: "pending",
          });
        } catch (err) {
          logFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
        }
      }

      let orders: any[] = [];
      try { orders = JSON.parse(safeStorage.getItem("yafa-orders") || "[]"); } catch {}
      safeStorage.setItem("yafa-orders", JSON.stringify([order, ...orders]));
      safeStorage.setItem("yafa-cart", "[]");
      setLocalCart([]);

      const adminOrders = loadAdminSectionData("orders");
      saveAdminSectionData("orders", [
        {
          id: orderId,
          title: `طلب من ${firstStore}`,
          detail: `العميل: ${order.customerName} (${order.customerPhone}) · ${total.toLocaleString()} ر.ي`,
          status: "قيد المراجعة",
          date: order.date,
        },
        ...adminOrders,
      ]);

      setSubmittingOrder(false);
      toastMessage(`تم تأكيد طلبك رقم (${order.id}) بنجاح!`);
      route("/visitor/orders");
    };

    return (
      <VisitorShell>
        <ScenicHero slotId="visitor_utility_banner" title="سلة التسوق" subtitle="مراجعة المنتجات وإتمام الطلب" icon={<ShoppingCart />} />
        {!cart.length ? (
          <div className="panel" style={{ textAlign: "center", padding: "40px 16px" }}>
            <div style={{ width: 64, height: 64, borderRadius: "50%", background: "rgba(6, 75, 61, 0.08)", color: "#064b3d", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
              <ShoppingCart style={{ width: 32, height: 32 }} />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 8px" }}>سلة التسوق فارغة</h3>
            <p style={{ color: "#666", fontSize: 14, margin: "0 auto 20px" }}>أضف منتجات من متاجر يافع لإتمام طلبك.</p>
            <Button kind="gold" onClick={() => route("/visitor/home")}>تسوق الآن</Button>
          </div>
        ) : (
          <div style={{ padding: "16px 12px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {cart.map((item) => (
                <div key={item.id} className="list-card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <img src={item.image} alt={item.name} style={{ width: 56, height: 56, borderRadius: 8, objectFit: "cover" }} />
                    <div>
                      <h3 style={{ fontSize: 15, margin: "0 0 4px" }}>{item.name}</h3>
                      <p style={{ margin: 0, fontSize: 12, color: "#666" }}>
                        السعر: {item.formattedPrice || `${item.price.toLocaleString()} ر.ي`}
                      </p>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                        <button type="button" onClick={() => updateQuantity(item.id, -1)} style={{ width: 24, height: 24, borderRadius: 4, border: "1px solid #ccc", background: "#f5f5f5", cursor: "pointer" }}>−</button>
                        <span style={{ fontWeight: "bold", fontSize: 13 }}>{item.quantity}</span>
                        <button type="button" onClick={() => updateQuantity(item.id, 1)} style={{ width: 24, height: 24, borderRadius: 4, border: "1px solid #ccc", background: "#f5f5f5", cursor: "pointer" }}>+</button>
                      </div>
                    </div>
                  </div>
                  <button type="button" className="icon-button danger" onClick={() => removeFromCart(item.id)} title="حذف من السلة">
                    <Trash2 />
                  </button>
                </div>
              ))}
            </div>
            <form className="checkout-card form-panel" onSubmit={handleCheckout} style={{ marginTop: 20, padding: 16, background: "white", borderRadius: 12, border: "1px solid #e0e0e0", display: "grid", gap: "10px" }}>
              <h3 style={{ margin: 0, fontSize: 15, color: "#064b3d" }}>بيانات التوصيل والدفع</h3>
              <label>الاسم الكامل *<input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="الاسم المستلم" /></label>
              <label>رقم الجوال *<input required type="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="77xxxxxxx" /></label>
              <label>العنوان والمديرية *<input required value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} placeholder="لبعوس، السوق العام..." /></label>
              <label>طريقة الدفع
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as "cash" | "transfer")}>
                  <option value="cash">الدفع نقداً عند الاستلام (عمولة 0%)</option>
                  <option value="transfer">حوالة صرافة مباشرة للمتجر</option>
                </select>
              </label>
              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 8, borderTop: "1px solid #eee", fontSize: 16 }}>
                <span>إجمالي الطلب:</span>
                <b style={{ color: "#064b3d" }}>{total.toLocaleString()} ر.ي</b>
              </div>
              <Button type="submit" kind="gold" disabled={submittingOrder} style={{ width: "100%" }}>
                {submittingOrder ? "جارٍ إرسال الطلب..." : "تأكيد وإرسال الطلب"}
              </Button>
            </form>
          </div>
        )}
      </VisitorShell>
    );
  }

  const orders = localOrders;

  const cancelOrder = async (orderId: string) => {
    const next = orders.map((o) => o.id === orderId ? { ...o, status: "ملغي" } : o);
    safeStorage.setItem("yafa-orders", JSON.stringify(next));
    setLocalOrders(next);
    if (auth.currentUser) {
      await updateDoc(doc(db, "orders", orderId), { status: "cancelled" }).catch(() => {});
    }
    toastMessage(`تم إلغاء الطلب #${orderId}`);
    refresh();
  };

  return (
    <VisitorShell>
      <ScenicHero slotId="orders_page_banner" title="طلباتي" subtitle="سجل الطلبات السابقة وحالتها" icon={<Package />} />
      {!orders.length ? (
        <div className="panel" style={{ textAlign: "center", padding: "40px 16px" }}>
          <div style={{ width: 64, height: 64, borderRadius: "50%", background: "rgba(6, 75, 61, 0.08)", color: "#064b3d", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
            <Package style={{ width: 32, height: 32 }} />
          </div>
          <h3 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 8px" }}>لا توجد طلبات سابقة</h3>
          <p style={{ color: "#666", fontSize: 14, margin: "0 auto 20px" }}>يمكنك تصفح متاجر يافع وإتمام أول طلب لك الآن.</p>
          <Button kind="gold" onClick={() => route("/visitor/home")}>تصفح المتاجر</Button>
        </div>
      ) : (
        <div style={{ padding: "16px 12px", display: "flex", flexDirection: "column", gap: 12 }}>
          {orders.map((order) => (
            <div key={order.id} className="list-card" style={{ padding: 16, background: "white", borderRadius: 12, border: "1px solid #e0e0e0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ fontWeight: "bold", fontSize: 15, color: "#064b3d" }}>طلب #{order.id}</span>
                <span style={{ fontSize: 12, background: order.status === "ملغي" ? "#fdeeed" : "#e8f5e9", color: order.status === "ملغي" ? "#b91c1c" : "#2e7d32", padding: "3px 8px", borderRadius: 4, fontWeight: 600 }}>{order.status}</span>
              </div>
              <p style={{ fontSize: 12, color: "#666", margin: "0 0 4px" }}>المتجر: {order.storeName || "سوق يافع"} · تاريخ الطلب: {order.date}</p>
              {order.address && <p style={{ fontSize: 12, color: "#666", margin: "0 0 8px" }}>التوصيل: {order.address}</p>}
              <div style={{ borderTop: "1px solid #eee", paddingTop: 8, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 13, color: "#444" }}>عدد الأصناف: {order.items?.length || 1}</span>
                <span style={{ fontSize: 15, fontWeight: "bold", color: "#064b3d" }}>الإجمالي: {order.total?.toLocaleString()} ر.ي</span>
              </div>
              {order.status === "قيد المراجعة والتجهيز" && (
                <div style={{ marginTop: 10 }}>
                  <Button kind="outline" onClick={() => cancelOrder(order.id)}>إلغاء الطلب</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </VisitorShell>
  );
}

type ChatThread = {
  id: string;
  storeId: string;
  storeName: string;
  messages: Array<{ id: string; sender: "visitor" | "store"; text: string; time: string }>;
};

function VisitorChats() {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [cloudStoresList, setCloudStoresList] = useState<any[]>([]);

  useEffect(() => {
    let initialThreads: ChatThread[] = [];
    try { initialThreads = JSON.parse(safeStorage.getItem("yafa-chats") || "[]") as ChatThread[]; } catch {}

    const params = new URLSearchParams(window.location.search);
    const targetStoreId = params.get("storeId");
    const targetStoreName = params.get("storeName");

    if (targetStoreId && targetStoreName) {
      const chatId = `store-${targetStoreId}`;
      if (!initialThreads.some((t) => t.id === chatId)) {
        const created: ChatThread = {
          id: chatId,
          storeId: targetStoreId,
          storeName: targetStoreName,
          messages: [{ id: `m-${Date.now()}`, sender: "store", text: `مرحباً بك في ${targetStoreName}! كيف يمكننا مساعدتك اليوم؟`, time: new Intl.DateTimeFormat("ar-YE", { timeStyle: "short" }).format(new Date()) }],
        };
        initialThreads = [created, ...initialThreads];
        safeStorage.setItem("yafa-chats", JSON.stringify(initialThreads));
      }
      setActiveId(chatId);
    }
    setThreads(initialThreads);

    getDocs(query(collection(db, "establishments"), where("approved", "==", true)))
      .then((snap) => setCloudStoresList(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
      .catch(() => {});

    if (auth.currentUser) {
      getDocs(query(collection(db, "chats"), where("visitorId", "==", auth.currentUser.uid)))
        .then((snap) => {
          if (!snap.empty) {
            const cloudThreads: ChatThread[] = snap.docs.map((d) => {
              const data = d.data() as any;
              return {
                id: `store-${data.storeId || data.establishmentId || d.id}`,
                storeId: String(data.storeId || data.establishmentId || d.id),
                storeName: data.storeName || "متجر في يافع",
                messages: Array.isArray(data.messages) ? data.messages : [],
              };
            });
            setThreads((prev) => {
              const map = new Map(prev.map((t) => [t.id, t]));
              cloudThreads.forEach((ct) => map.set(ct.id, ct));
              const merged = Array.from(map.values());
              safeStorage.setItem("yafa-chats", JSON.stringify(merged));
              return merged;
            });
          }
        })
        .catch(() => {});
    }
  }, []);

  const activeThread = threads.find((t) => t.id === activeId) || null;

  const startThread = (store: { id: number | string; name: string }) => {
    const chatId = `store-${store.id}`;
    if (!threads.some((t) => t.id === chatId)) {
      const created: ChatThread = {
        id: chatId,
        storeId: String(store.id),
        storeName: store.name,
        messages: [{ id: `m-${Date.now()}`, sender: "store", text: `مرحباً بك في ${store.name}! تفضل بكتابة استفسارك.`, time: new Intl.DateTimeFormat("ar-YE", { timeStyle: "short" }).format(new Date()) }],
      };
      const next = [created, ...threads];
      setThreads(next);
      safeStorage.setItem("yafa-chats", JSON.stringify(next));
    }
    setActiveId(chatId);
  };

  const sendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeThread || !text.trim()) return;
    const msg = {
      id: `msg-${Date.now()}`,
      sender: "visitor" as const,
      text: text.trim(),
      time: new Intl.DateTimeFormat("ar-YE", { timeStyle: "short" }).format(new Date()),
    };
    const next = threads.map((t) => t.id === activeThread.id ? { ...t, messages: [...t.messages, msg] } : t);
    setThreads(next);
    safeStorage.setItem("yafa-chats", JSON.stringify(next));
    setText("");

    if (auth.currentUser) {
      let resolvedOwnerId = "";
      try {
        const estDoc = await getDoc(doc(db, "establishments", String(activeThread.storeId)));
        if (estDoc.exists()) resolvedOwnerId = (estDoc.data() as any)?.ownerId || "";
      } catch {}
      const visitorName = safeStorage.getItem("yafa-customer-name") || safeStorage.getItem("yafa-visitor-auth") || "زائر يافع ون";
      await setDoc(doc(db, "chats", `${auth.currentUser.uid}_${activeThread.storeId}`), {
        visitorId: auth.currentUser.uid,
        visitorName,
        ownerId: resolvedOwnerId || String(activeThread.storeId),
        storeId: activeThread.storeId,
        establishmentId: activeThread.storeId,
        storeName: activeThread.storeName,
        lastMessage: msg.text,
        updatedAt: new Date().toISOString(),
        messages: next.find((t) => t.id === activeThread.id)?.messages || [msg],
      }, { merge: true }).catch(() => {});
    }
  };

  return <VisitorShell>
    <ScenicHero slotId="visitor_utility_banner" title="المحادثات" subtitle="تواصل مباشرة مع متاجر يافع" icon={<MessageCircle />} />
    {activeThread ? (
      <section className="panel" style={{ display: "grid", gap: "12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #eee", paddingBottom: "8px" }}>
          <button type="button" className="text-link" onClick={() => setActiveId(null)}>← كل المحادثات</button>
          <b>{activeThread.storeName}</b>
          <Button kind="outline" onClick={() => route(`/visitor/store/${activeThread.storeId}`)}>عرض المتجر</Button>
        </div>
        <div style={{ display: "grid", gap: "8px", maxHeight: "340px", overflowY: "auto", padding: "4px" }}>
          {activeThread.messages.map((m) => (
            <div key={m.id} style={{
              justifySelf: m.sender === "visitor" ? "start" : "end",
              background: m.sender === "visitor" ? "#064b3d" : "#f1f5f9",
              color: m.sender === "visitor" ? "white" : "#0f172a",
              padding: "8px 12px",
              borderRadius: "12px",
              maxWidth: "80%",
              fontSize: "13px",
            }}>
              <div>{m.text}</div>
              <small style={{ opacity: 0.7, fontSize: "10px", display: "block", marginTop: "3px" }}>{m.time}</small>
            </div>
          ))}
        </div>
        <form onSubmit={sendMessage} style={{ display: "flex", gap: "8px" }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب رسالتك للمتجر..." style={{ flex: 1 }} required />
          <Button type="submit" kind="gold">إرسال</Button>
        </form>
      </section>
    ) : (
      <div className="panel" style={{ display: "grid", gap: "12px" }}>
        <SectionTitle title="محادثاتك السابقة" />
        {threads.length ? threads.map((t) => (
          <div key={t.id} className="list-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <b>{t.storeName}</b>
              <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#666" }}>{t.messages[t.messages.length - 1]?.text}</p>
            </div>
            <Button kind="gold" onClick={() => setActiveId(t.id)}>فتح</Button>
          </div>
        )) : <p style={{ color: "#666", fontSize: "13px" }}>لا توجد محادثات مفتوحة بعد. اختر متجراً لبدء المحادثة:</p>}
        <SectionTitle title="بدء محادثة جديدة مع متجر" />
        <div style={{ display: "grid", gap: "8px" }}>
          {(cloudStoresList.length ? cloudStoresList : homePreviewStores).slice(0, 6).map((st: any) => (
            <div key={st.id} className="list-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span><b>{st.name}</b> · <small>{st.district || "يافع"}</small></span>
              <Button kind="outline" onClick={() => startThread({ id: st.id, name: st.name })}><MessageCircle /> مراسلة</Button>
            </div>
          ))}
        </div>
      </div>
    )}
  </VisitorShell>;
}

function VisitorServiceShell({ children }: { children: React.ReactNode }) {
  return <div className="app-shell visitor-shell service-shell"><TopBar back="/visitor/home" /><main className="page-content">{children}</main><VisitorBottom /></div>;
}

function ExchangeRatesPage() {
  const [hydrated, setHydrated] = useState(false);
  const [data, setData] = useState<ExchangeRateData | null>(null);
  const [loading, setLoading] = useState(false);
  const [amount, setAmount] = useState("");
  const [fromCurr, setFromCurr] = useState<"YER" | "SAR" | "USD">("SAR");
  const [toCurr, setToCurr] = useState<"YER" | "SAR" | "USD">("YER");

  const fetchRates = async (silent = false) => {
    setLoading(true);
    try {
      const snap = await getDoc(doc(db, "settings", "exchangeRates")).catch(() => null);
      if (snap && snap.exists()) {
        const normalized = normalizeApprovedRateDoc(snap.data());
        if (normalized) {
          setData(normalized);
          safeStorage.setItem(exchangeRateStorageKey, JSON.stringify(normalized));
          if (!silent) toastMessage("تم تحديث أسعار الصرف المعتمدة من Firebase");
          return;
        }
      }

      const res = await fetch(getApiUrl("/api/exchange-rates"));
      const ct = res.headers.get("content-type");
      const json = res.ok && ct && ct.includes("application/json") ? await res.json() : null;
      const normalizedApi = json?.success && json?.approved === true ? normalizeApprovedRateDoc(json.data) : null;
      if (normalizedApi) {
        setData(normalizedApi);
        safeStorage.setItem(exchangeRateStorageKey, JSON.stringify(normalizedApi));
        if (!silent) toastMessage("تم تحديث أسعار الصرف بنجاح من المصدر المعتمد");
      } else {
        const fallback = loadExchangeRates();
        setData(fallback);
        if (!silent) toastMessage("تم استخدام الأسعار المعتمدة المحفوظة");
      }
    } catch {
      const fallback = loadExchangeRates();
      setData(fallback);
      if (!silent) toastMessage(fallback ? "تعذر الاتصال، تم عرض آخر سعر معتمد محفوظ" : "لا توجد أسعار معتمدة حالياً");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setHydrated(true);
    setData(loadExchangeRates());
    fetchRates(true);

    const interval = setInterval(() => {
      fetchRates(true);
    }, 60 * 60 * 1000); // 1 hour auto refresh

    const unsub = onSnapshot(
      doc(db, "settings", "exchangeRates"),
      (snap) => {
        if (snap.exists()) {
          const normalized = normalizeApprovedRateDoc(snap.data());
          if (normalized) {
            setData(normalized);
            safeStorage.setItem(exchangeRateStorageKey, JSON.stringify(normalized));
            return;
          }
        }
      },
      () => {},
    );
    return () => {
      unsub();
      clearInterval(interval);
    };
  }, []);

  const numericAmount = Number(amount);
  
  // Calculate conversion per rule:
  // Foreign to YER uses Buy price (شراء)
  // YER to Foreign uses Sell price (بيع)
  // Cross currency (SAR <-> USD) via YER
  let convertedResult: number | null = null;
  if (data && Number.isFinite(numericAmount) && numericAmount > 0) {
    if (fromCurr === "YER" && toCurr === "SAR") {
      convertedResult = numericAmount / data.rates.SAR.sell;
    } else if (fromCurr === "YER" && toCurr === "USD") {
      convertedResult = numericAmount / data.rates.USD.sell;
    } else if (fromCurr === "SAR" && toCurr === "YER") {
      convertedResult = numericAmount * data.rates.SAR.buy;
    } else if (fromCurr === "USD" && toCurr === "YER") {
      convertedResult = numericAmount * data.rates.USD.buy;
    } else if (fromCurr === "SAR" && toCurr === "USD") {
      const yer = numericAmount * data.rates.SAR.buy;
      convertedResult = yer / data.rates.USD.sell;
    } else if (fromCurr === "USD" && toCurr === "SAR") {
      const yer = numericAmount * data.rates.USD.buy;
      convertedResult = yer / data.rates.SAR.sell;
    } else {
      convertedResult = numericAmount;
    }
  }

  const appImages = useAppImages();
  const exchangeHeroImg = resolveSlotPrimaryImage(appImages, "exchange_rates_banner", "/assets/activity-banners/exchange.jpg");
  const currencies = [
    { code: "SAR", name: "الريال السعودي" },
    { code: "USD", name: "الدولار الأمريكي" },
  ] as const;

  const isApproved = isValidApprovedRateDoc(data);

  return <VisitorServiceShell>
    <section className="finance-hero" style={{ backgroundImage: `linear-gradient(120deg,rgba(2,50,41,.96),rgba(5,94,75,.68)),url(${exchangeHeroImg})` }}><div className="finance-icon"><Landmark /></div><div><span className="eyebrow">الخدمات المالية · سوق عدن وجنوب اليمن</span><h1>أسعار الصرف – جنوب اليمن</h1><p>الريال السعودي والدولار الأمريكي مقابل الريال اليمني</p></div></section>
    {isApproved ? (
      <div className="connection-status online"><Wifi /><span>أسعار معتمدة من الإدارة ({data?.source})</span></div>
    ) : (
      <div className="connection-status offline"><WifiOff /><span>لا توجد أسعار معتمدة حالياً</span></div>
    )}
    
    <section className="rate-panel">
      <div className="rate-meta">
        <div><span>آخر تحديث (توقيت اليمن)</span><b>{hydrated && isApproved && data ? formatRateTimestamp(data.updatedAt, "medium") : "غير متاح"}</b></div>
        <div><span>المصدر المعتمد</span><b>{isApproved && data?.source ? data.source : "بانتظار الاعتماد"}</b></div>
        <div><span>حالة البيانات</span><b style={{ color: isApproved ? "var(--gold)" : "#8b5c1b" }}>{isApproved ? "معتمدة من الإدارة" : "لا توجد أسعار معتمدة حالياً"}</b></div>
      </div>

      {isApproved && data ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:hidden">
            {currencies.map(({ code, name }) => {
              const item = data.rates[code];
              const buy = item?.buy || 0;
              const sell = item?.sell || 0;
              const prevBuy = item?.prevBuy ?? buy;
              const diff = buy - prevBuy;
              const trend = diff > 0 ? "↗ ارتفاع" : diff < 0 ? "↘ انخفاض" : "＝ ثبات";
              const trendColor = diff > 0 ? "#16a34a" : diff < 0 ? "#dc2626" : "#6b7280";
              return (
                <div key={code} className="rounded-xl border border-[#dfe7e3] bg-[#f8fbf9] p-3.5">
                  <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-[#e4ece8]">
                    <div>
                      <span className="text-[11px] font-bold text-[#c7942c] block">{code}</span>
                      <strong className="text-sm font-extrabold text-[#064B3D]">{name}</strong>
                    </div>
                    <span className="text-xs font-bold" style={{ color: trendColor }}>
                      {trend} ({diff > 0 ? `+${diff}` : diff})
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-center">
                    <div className="rounded-lg bg-white border border-[#e3eae6] py-2 px-2">
                      <span className="block text-[11px] text-[#5c6b66] font-semibold">شراء (YER)</span>
                      <strong className="block text-xl font-extrabold text-[#064B3D] tabular-nums" dir="ltr">
                        {buy.toLocaleString("en-US")}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white border border-[#e3eae6] py-2 px-2">
                      <span className="block text-[11px] text-[#5c6b66] font-semibold">بيع (YER)</span>
                      <strong className="block text-xl font-extrabold text-[#064B3D] tabular-nums" dir="ltr">
                        {sell.toLocaleString("en-US")}
                      </strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="rate-table hidden sm:block" role="table" aria-label="أسعار الصرف">
            <div className="rate-head" role="row" style={{ gridTemplateColumns: "1.4fr 1fr 1fr 0.9fr 1fr" }}>
              <b>العملة</b>
              <b>شراء (YER)</b>
              <b>بيع (YER)</b>
              <b>التغير</b>
              <b>الاتجاه</b>
            </div>
            {currencies.map(({ code, name }) => {
              const item = data.rates[code];
              const buy = item?.buy || 0;
              const sell = item?.sell || 0;
              const prevBuy = item?.prevBuy ?? buy;
              const diff = buy - prevBuy;
              const trend = diff > 0 ? "↗ ارتفاع" : diff < 0 ? "↘ انخفاض" : "＝ ثبات";
              const trendColor = diff > 0 ? "#16a34a" : diff < 0 ? "#dc2626" : "#6b7280";
              return (
                <div className="rate-row" role="row" key={code} style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr 0.9fr 1fr", alignItems: "center", padding: "12px 0", borderBottom: "1px solid #eee" }}>
                  <span><i>{code}</i><b>{name}</b></span>
                  <strong>{buy.toLocaleString("en-US")}</strong>
                  <strong>{sell.toLocaleString("en-US")}</strong>
                  <span style={{ color: trendColor, fontWeight: 700 }}>{diff > 0 ? `+${diff}` : diff}</span>
                  <span style={{ color: trendColor, fontWeight: 700 }}>{trend}</span>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div className="unavailable-state"><AlertTriangle /><b>لا توجد أسعار معتمدة حالياً</b><p>ستظهر أسعار الصرف المعتمدة وحاسبة التحويل فور اعتمادها من الإدارة في Firebase.</p></div>
      )}
      <Button onClick={() => fetchRates(false)} disabled={loading}>{loading ? <><span className="spinner" /> جارٍ التحديث...</> : <><RefreshCw /> تحديث الأسعار من الخادم</>}</Button>
    </section>

    <section className={`panel currency-calculator ${!data ? "disabled" : ""}`}>
      <h2>حاسبة تحويل العملات</h2>
      <p>تعتمد النتيجة حصريًا على الأسعار المعتمدة لسوق عدن (الشراء للتحويل إلى يمني، البيع للشراء باليمني).</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 my-3.5">
        <label>المبلغ<input type="number" min="0" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" disabled={!data} /></label>
        <label>من العملة<select value={fromCurr} onChange={(event) => setFromCurr(event.target.value as any)} disabled={!data}><option value="SAR">SAR — ريال سعودي</option><option value="USD">USD — دولار أمريكي</option><option value="YER">YER — ريال يمني</option></select></label>
        <label>إلى العملة<select value={toCurr} onChange={(event) => setToCurr(event.target.value as any)} disabled={!data}><option value="YER">YER — ريال يمني</option><option value="SAR">SAR — ريال سعودي</option><option value="USD">USD — دولار أمريكي</option></select></label>
      </div>
      <div className="conversion-result" style={{ background: "#f8fafc", padding: "14px", borderRadius: "8px", textAlign: "center", marginTop: "10px" }}>
        <span>الناتج المحسوب</span>
        <strong style={{ fontSize: "1.4rem", display: "block", color: "var(--green)" }}>{convertedResult === null ? "—" : convertedResult.toLocaleString("en-US", { maximumFractionDigits: 2 })} {toCurr}</strong>
        <small style={{ color: "#666", display: "block", marginTop: "4px" }}>* الحساب استرشادي وقد يختلف سعر التنفيذ الفعلي بحسب صراف المحافظة.</small>
      </div>
    </section>

    <div className="alert"><ShieldCheck /> الأسعار معتمدة رسمياً لأسواق جنوب اليمن (سوق عدن المالي) ولا تتأثر بالتحديثات التلقائية غير الموثوقة. الإدارة العامة: ماجد التركي.</div>
  </VisitorServiceShell>;
}

function RemittancePage() {
  const officialUrl = "https://www.unmoneye.com/ar/remittance-tracker";
  const [remittanceImage, setRemittanceImage] = useState<string>("/assets/activity-banners/exchange.jpg");
  const appImages = useAppImages();

  useEffect(() => {
    async function fetchRemittanceImage() {
      try {
        const docRef = doc(db, "settings", "remittanceHero");
        const docSnap = await getDoc(docRef);
        if (docSnap.exists() && docSnap.data()?.imageUrl) {
          setRemittanceImage(docSnap.data().imageUrl);
        }
      } catch (err) {
        console.error("Failed to fetch remittance hero image:", err);
      }
    }
    fetchRemittanceImage();
  }, []);

  const effectiveRemittanceImg = resolveSlotPrimaryImage(appImages, "remittance_hero", remittanceImage);

  return <VisitorServiceShell>
    <section className="finance-hero remittance-hero" style={{ backgroundImage: `linear-gradient(120deg,rgba(2,50,41,.96),rgba(5,94,75,.68)),url(${effectiveRemittanceImg})`, backgroundSize: "cover", backgroundPosition: "center", borderRadius: "18px" }}><div className="finance-icon"><FileText /></div><div><span className="eyebrow">خدمة خارجية رسمية</span><h1>الاستعلام عن الحوالات</h1><p>الشبكة الموحدة للأموال (UNMoney)</p></div></section>
    <section className="official-service-card">
      <div className="official-brand"><Landmark /><div><h2>تتبع حوالتك بأمان عبر الموقع الرسمي</h2><p>سيتم توجيهك إلى بوابة الشبكة الموحدة للأموال لإدخال رقم الحوالة ومعرفة حالتها بشكل مباشر وآمن.</p></div></div>
      <Button kind="gold" onClick={() => window.open(officialUrl, "_blank", "noopener,noreferrer")}><Share2 /> الانتقال إلى تتبع الحوالة الرسمي</Button>
      <code>{officialUrl}</code>
    </section>
    <section className="security-list">
      <div><ShieldCheck /><span><b>ربط آمن بالموقع الرسمي</b><small>لا توجد أي نتائج وهمية أو استعلامات داخلية غير مصرح بها.</small></span></div>
      <div><LockKeyhole /><span><b>خصوصية تامة</b><small>لا يطلب التطبيق رقم الحوالة ولا يحفظه أو يرسله لأي طرف.</small></span></div>
      <div><FileText /><span><b>النتائج الفعلية من المصدر</b><small>تظهر حالة الحوالة داخل نظام الشبكة الموحدة للأموال حصراً.</small></span></div>
    </section>
    <div className="alert"><AlertTriangle /> استعلام الحوالات يعتمد على الرابط الرسمي للشبكة الموحدة للأموال التزاماً بالمعايير الأمنية ومنعاً لعرض بيانات غير دقيقة.</div>
  </VisitorServiceShell>;
}

function ShareEarn() {
  type ReferralSummary = {
    link: string; successfulInvites: number; eligibleReferrals: number;
    earned: number; paid: number; history: Array<{ establishment: string; status: string; date: string }>;
  };
  const [visitorEmail, setVisitorEmail] = useState("");
  const [referralData, setReferralData] = useState<ReferralSummary | null>(null);

  useEffect(() => {
    const email = safeStorage.getItem("yafa-visitor-auth") || safeStorage.getItem("yafa-user-email") || auth.currentUser?.email || "";
    setVisitorEmail(email);
    const origin = typeof window !== "undefined" ? window.location.origin : "https://yafaone.app";
    if (!email && !auth.currentUser) {
      setReferralData(null);
      return;
    }
    const uid = auth.currentUser?.uid || email.replace(/[^a-z0-9]/gi, "").slice(0, 10) || "yafa";
    const link = `${origin}/owner/signup?ref=${encodeURIComponent(uid)}`;
    const adminRefs = loadAdminSectionData("referrals");
    const history = adminRefs.map((r) => ({
      establishment: r.title,
      status: r.status,
      date: r.date,
    }));
    const activeCount = adminRefs.filter((r) => r.status === "نشط" || r.status === "معتمدة").length;
    setReferralData({
      link,
      successfulInvites: adminRefs.length,
      eligibleReferrals: activeCount,
      earned: activeCount * 1000,
      paid: 0,
      history,
    });
  }, []);

  const getShareUrl = () => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return referralData?.link || `${origin}/owner/signup`;
  };
  const copyReferral = async () => {
    if (!referralData?.link) return toastMessage("سجّل الدخول أولاً لإنشاء رابط الإحالة الخاص بك");
    await shareOrCopy("يافع ون", "رابط الإحالة الخاص بك", referralData.link);
  };
  const shareReferral = (channel: "whatsapp" | "facebook" | "system") => {
    const link = getShareUrl();
    const text = `انضم إلى منصة يافع ون وسجّل منشأتك عبر رابط دعوتي: ${link}`;
    if (channel === "whatsapp") {
      const popup = window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
      if (!popup) shareOrCopy("يافع ون", text, link);
    }
    if (channel === "facebook") {
      const popup = window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`, "_blank", "noopener,noreferrer");
      if (!popup) shareOrCopy("يافع ون", text, link);
    }
    if (channel === "system") shareOrCopy("يافع ون", text, link);
  };
  const appImages = useAppImages();
  const shareHeroImg = resolveSlotPrimaryImage(appImages, "share_earn_hero", "/assets/carousel/share-rewards.jpg");
  return <VisitorShell>
    <section className="referral-hero" style={{ backgroundImage: `linear-gradient(90deg,rgba(255,255,255,.96),rgba(255,255,255,.12)),url(${shareHeroImg})` }}><div><span className="eyebrow">برنامج الإحالة</span><h1>شارك يافع ون واربح</h1><p>ادعُ أصحاب المنشآت للانضمام إلى يافع ون واستفد من مكافآت الإحالة المستحقة.</p></div></section>
    <div className="referral-stats"><article><UsersRound /><span>الدعوات الناجحة</span><strong>{referralData ? referralData.successfulInvites : "—"}</strong><small>{referralData ? "دعوات مسجلة" : "سجل الدخول للعرض"}</small></article><article><Gift /><span>الإحالات المؤهلة</span><strong>{referralData ? referralData.eligibleReferrals : "—"}</strong><small>بعد اكتمال شروط الاستحقاق</small></article><article><CircleDollarSign /><span>المكافآت المستحقة</span><strong>{referralData ? `${referralData.earned.toLocaleString()} ر.ي` : "—"}</strong><small>1,000 ر.ي لكل منشأة</small></article><article><Check /><span>المكافآت المدفوعة</span><strong>{referralData ? `${referralData.paid.toLocaleString()} ر.ي` : "—"}</strong><small>بعد اعتماد الإدارة</small></article></div>
    <section className="panel referral-link-panel"><div className="panel-heading"><div><Gift /><h2>رابط الإحالة الخاص بك</h2></div><span>{referralData ? "مفعل" : "بانتظار الدخول"}</span></div>{referralData ? <div className="copy-field"><code>{referralData.link}</code><Button onClick={copyReferral}>نسخ</Button></div> : <div className="referral-unavailable"><LockKeyhole /><p>سجّل الدخول الآن للحصول على رابط إحالة فريد ومربوط بحسابك.</p><Button kind="outline" onClick={() => route("/auth/visitor-login?return=/visitor/share")}>تسجيل الدخول</Button></div>}<div className="social-share"><button onClick={() => shareReferral("whatsapp")}><MessageCircle /> مشاركة عبر واتساب</button><button onClick={() => shareReferral("facebook")}><Share2 /> مشاركة عبر فيسبوك</button><button onClick={() => shareReferral("system")}><Share2 /> تطبيقات أخرى</button></div></section>
    <section className="panel"><div className="panel-heading"><div><Settings /><h2>كيف تعمل المكافأة؟</h2></div></div><div className="referral-steps"><article><b>1</b><UserRound /><h3>شارك رابطك</h3><p>أرسل الرابط إلى صاحب منشأة حقيقية في يافع.</p></article><article><b>2</b><ShieldCheck /><h3>اعتماد المنشأة</h3><p>تراجع الإدارة البيانات وتوافق على المنشأة.</p></article><article><b>3</b><Package /><h3>نشر أول منتج</h3><p>يضيف صاحب المنشأة أول منتج صالح ويتم نشره.</p></article><article><b>4</b><Gift /><h3>استحقاق 1,000 ر.ي</h3><p>تُسجل المكافأة مرة واحدة فقط للمنشأة المؤهلة.</p></article></div><div className="alert"><ShieldCheck /> لا تُمنح المكافأة بمجرد التسجيل، ولا يمكن تكرارها لنفس المنشأة أو لإحالة غير حقيقية.</div></section>
    <section className="panel referral-history"><div className="panel-heading"><div><ClipboardList /><h2>سجل الإحالات</h2></div></div>{referralData?.history.length ? referralData.history.map((item) => <div className="referral-history-row" key={`${item.establishment}-${item.date}`}><div><b>{item.establishment}</b><small>{item.date}</small></div><span>{item.status}</span></div>) : <div className="empty compact-empty"><ClipboardList /><h3>لا توجد بيانات إحالات مسجلة بعد</h3><p>شارك رابطك مع أصحاب المتاجر في يافع لبدء احتساب المكافآت.</p></div>}</section>
  </VisitorShell>;
}

function FuelPage() {
  const banners = useActivityBanners();
  const appImages = useAppImages();
  const fuelBannerImg = resolveSlotPrimaryImage(appImages, "fuel_page_banner", banners.fuel || "/assets/activity-banners/fuel.jpg");
  const [activeTab, setActiveTab] = useState<"all" | "stations" | "gas">("all");
  const [gasOrderModal, setGasOrderModal] = useState<{ distributor: any; mode: "order" | "delivery" | "exchange" } | null>(null);
  const [gasContactModal, setGasContactModal] = useState<any | null>(null);
  const [gasQty, setGasQty] = useState(1);
  const [gasDistrict, setGasDistrict] = useState("لبعوس");
  const [gasAddress, setGasAddress] = useState("");
  const [gasPhone, setGasPhone] = useState("");
  const [gasName, setGasName] = useState("");
  const [submittingGas, setSubmittingGas] = useState(false);

  useEffect(() => {
    setGasPhone(safeStorage.getItem("yafa-customer-phone") || "");
    setGasName(safeStorage.getItem("yafa-customer-name") || "");
  }, []);

  const stations = [
    {
      id: "st-1",
      name: "محطة يافع المركزية",
      location: "يافع · لبعوس — الشارع العام",
      status: "متاح الآن · مفتوح 24 ساعة",
      available: true,
      phone: "770112233",
      coords: "13.8608,45.2241",
      image: resolveSlotPrimaryImage(appImages, "fuel_station_1", fuelBannerImg),
      petrol: { available: true, price: "1,150 ر.ي/لتر" },
      diesel: { available: true, price: "1,200 ر.ي/لتر" },
      wash: { available: true, label: "غسيل وتشحيم متاح" },
      oils: { available: true, label: "زيوت أصلية وفلاتر" },
    },
    {
      id: "st-2",
      name: "محطة لبعوس الحديثة",
      location: "يافع · لبعوس — مدخل السوق",
      status: "متاح الآن · خدمة سريعة",
      available: true,
      phone: "771223344",
      coords: "13.8542,45.2189",
      image: resolveSlotPrimaryImage(appImages, "fuel_station_2", "/assets/activities/fuel.jpg"),
      petrol: { available: true, price: "1,160 ر.ي/لتر" },
      diesel: { available: true, price: "1,210 ر.ي/لتر" },
      wash: { available: false, label: "الغسيل متوقف مؤقتاً" },
      oils: { available: true, label: "تغيير زيوت السيارات" },
    },
    {
      id: "st-3",
      name: "محطة رصد النموذجية",
      location: "يافع · رصد — الخط الرئيسي",
      status: "متاح حتى 10:00 مساءً",
      available: true,
      phone: "772334455",
      coords: "13.7395,45.2495",
      image: resolveSlotPrimaryImage(appImages, "fuel_station_3", fuelBannerImg),
      petrol: { available: true, price: "1,170 ر.ي/لتر" },
      diesel: { available: true, price: "1,220 ر.ي/لتر" },
      wash: { available: true, label: "مغسلة سيارات حديثة" },
      oils: { available: true, label: "زيوت محركات مستوردة" },
    },
  ];

  const gasDistributors = [
    {
      id: "gas-1",
      name: "موزع غاز يافع المركزي",
      location: "يافع · لبعوس — جولة لبعوس",
      status: "متاح للتسليم الفوري",
      available: true,
      phone: "773445566",
      cylinderPrice: 7500,
      deliveryFee: 1000,
      deliveryAvailable: true,
      exchangeAvailable: true,
      image: resolveSlotPrimaryImage(appImages, "gas_distributor_1", "/assets/activities/fuel.jpg"),
    },
    {
      id: "gas-2",
      name: "مركز توزيع غاز رصد",
      location: "يافع · رصد — السوق القديم",
      status: "متاح · توصيل وتبديل",
      available: true,
      phone: "774556677",
      cylinderPrice: 7700,
      deliveryFee: 1200,
      deliveryAvailable: true,
      exchangeAvailable: true,
      image: resolveSlotPrimaryImage(appImages, "gas_distributor_2", fuelBannerImg),
    },
    {
      id: "gas-3",
      name: "موزع غاز الحد والمفلحي",
      location: "يافع · الحد — منطقة السعدي",
      status: "متاح بالطلب المسبق",
      available: true,
      phone: "775667788",
      cylinderPrice: 7800,
      deliveryFee: 1500,
      deliveryAvailable: true,
      exchangeAvailable: true,
      image: resolveSlotPrimaryImage(appImages, "gas_distributor_3", "/assets/activities/fuel.jpg"),
    },
  ];

  const openGasAction = (distributor: any, mode: "order" | "delivery" | "exchange") => {
    setGasQty(1);
    setGasOrderModal({ distributor, mode });
  };

  const handleSubmitGasOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!gasOrderModal) return;
    if (!gasName.trim() || !gasPhone.trim()) {
      toastMessage("أدخل الاسم ورقم الجوال لتأكيد طلب الغاز");
      return;
    }
    setSubmittingGas(true);
    const { distributor, mode } = gasOrderModal;
    const modeLabel = mode === "exchange" ? "تبديل أسطوانة غاز" : mode === "delivery" ? "توصيل أسطوانة غاز" : "طلب أسطوانة غاز";
    const total = distributor.cylinderPrice * gasQty + (mode === "delivery" || gasAddress.trim() ? distributor.deliveryFee : 0);
    const orderId = `GAS-${Date.now().toString().slice(-5)}`;
    const orderRecord = {
      id: orderId,
      establishmentId: distributor.id,
      storeName: distributor.name,
      customerId: auth.currentUser?.uid || safeStorage.getItem("yafa-visitor-auth") || "guest",
      customerName: gasName.trim(),
      customerPhone: gasPhone.trim(),
      address: `${gasDistrict}${gasAddress.trim() ? ` - ${gasAddress.trim()}` : ""}`,
      paymentMethod: "cash",
      items: [{ id: distributor.id, name: modeLabel, price: distributor.cylinderPrice, quantity: gasQty }],
      total,
      date: new Intl.DateTimeFormat("ar-YE", { dateStyle: "medium" }).format(new Date()),
      createdAt: new Date().toISOString(),
      status: "قيد التجهيز",
    };

    try {
      safeStorage.setItem("yafa-customer-name", gasName.trim());
      safeStorage.setItem("yafa-customer-phone", gasPhone.trim());
      let orders: any[] = [];
      try { orders = JSON.parse(safeStorage.getItem("yafa-orders") || "[]"); } catch {}
      safeStorage.setItem("yafa-orders", JSON.stringify([orderRecord, ...orders]));

      if (auth.currentUser) {
        await setDoc(doc(db, "orders", orderId), { ...orderRecord, status: "pending" }).catch(() => {});
      }
      toastMessage(`تم إرسال ${modeLabel} بنجاح (#${orderId})`);
      setGasOrderModal(null);
    } finally {
      setSubmittingGas(false);
    }
  };

  return (
    <VisitorShell>
      <ScenicHero
        title="الوقود والغاز المنزلي"
        subtitle="محطات الوقود المعتمدة وموزعو الغاز المنزلي في مديريات يافع"
        icon={<Fuel />}
        image={fuelBannerImg}
        activity
      />

      <div className="fuel-switcher" role="tablist" aria-label="اختر الخدمة">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "all"}
          className={activeTab === "all" ? "active" : ""}
          onClick={() => setActiveTab("all")}
        >
          <Grid2X2 style={{ width: 17, height: 17 }} />
          <span>عرض الكل</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "stations"}
          className={activeTab === "stations" ? "active" : ""}
          onClick={() => setActiveTab("stations")}
        >
          <Fuel style={{ width: 17, height: 17 }} />
          <span>محطات الوقود</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "gas"}
          className={activeTab === "gas" ? "active" : ""}
          onClick={() => setActiveTab("gas")}
        >
          <Flame style={{ width: 17, height: 17 }} />
          <span>الغاز المنزلي</span>
        </button>
      </div>

      {(activeTab === "all" || activeTab === "stations") && (
        <section className="fuel-section">
          <div className="store-block-head">
            <div>
              <h2>محطات الوقود في يافع</h2>
              <p>الوقود والخدمات المتوفرة مع الاتصال والاتجاهات</p>
            </div>
          </div>

          <div className="fuel-cards-list">
            {stations.map((st) => (
              <article className="fuel-mobile-card" key={st.id}>
                <div className="fuel-card-banner">
                  <img src={st.image} alt={st.name} referrerPolicy="no-referrer" />
                </div>

                <div className="fuel-card-body">
                  <div className="fuel-card-head">
                    <span className={`availability-label ${st.available ? "available" : "unavailable"}`}>
                      <Check style={{ width: 14, height: 14 }} />
                      {st.status}
                    </span>
                    <h3>{st.name}</h3>
                    <p><MapPin style={{ width: 15, height: 15 }} /> {st.location}</p>
                  </div>
                  <div className="fuel-services-grid">
                    <div className={`fuel-service-box ${st.petrol.available ? "on" : "off"}`}>
                      <span className="fuel-srv-icon"><Fuel /></span>
                      <div>
                        <b>البنزين</b>
                        <small>{st.petrol.price}</small>
                      </div>
                    </div>
                    <div className={`fuel-service-box ${st.diesel.available ? "on" : "off"}`}>
                      <span className="fuel-srv-icon"><Droplets /></span>
                      <div>
                        <b>الديزل</b>
                        <small>{st.diesel.price}</small>
                      </div>
                    </div>
                    <div className={`fuel-service-box ${st.wash.available ? "on" : "off"}`}>
                      <span className="fuel-srv-icon"><Sparkles /></span>
                      <div>
                        <b>الغسيل</b>
                        <small>{st.wash.label}</small>
                      </div>
                    </div>
                    <div className={`fuel-service-box ${st.oils.available ? "on" : "off"}`}>
                      <span className="fuel-srv-icon"><Wrench /></span>
                      <div>
                        <b>الزيوت</b>
                        <small>{st.oils.label}</small>
                      </div>
                    </div>
                  </div>

                  <div className="fuel-cta-row">
                    <Button kind="primary" onClick={() => route(`tel:${st.phone}`)}>
                      <Phone /> الاتصال
                    </Button>
                    <Button
                      kind="gold"
                      onClick={() => window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(st.coords)}`, "_blank", "noopener,noreferrer")}
                    >
                      <Navigation /> الاتجاهات
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {(activeTab === "all" || activeTab === "gas") && (
        <section className="fuel-section">
          <div className="store-block-head">
            <div>
              <h2>موزعو الغاز المنزلي</h2>
              <p>اطلب أسطوانة غاز أو توصيل أو تبديل مباشرة</p>
            </div>
          </div>

          <div className="fuel-cards-list">
            {gasDistributors.map((dist) => (
              <article className="fuel-mobile-card gas-card" key={dist.id}>
                <div className="fuel-card-banner">
                  <img src={dist.image} alt={dist.name} referrerPolicy="no-referrer" />
                </div>

                <div className="fuel-card-body">
                  <div className="fuel-card-head">
                    <span className="availability-label available">
                      <Check style={{ width: 14, height: 14 }} />
                      {dist.status}
                    </span>
                    <h3>{dist.name}</h3>
                    <p><MapPin style={{ width: 15, height: 15 }} /> {dist.location}</p>
                  </div>
                  <div className="gas-summary-strip">
                    <div>
                      <Flame style={{ width: 18, height: 18, color: "var(--gold)" }} />
                      <span>أسطوانة 20 لتر: <b>{dist.cylinderPrice.toLocaleString()} ر.ي</b></span>
                    </div>
                    <div>
                      <Truck style={{ width: 18, height: 18, color: "var(--forest)" }} />
                      <span>رسوم التوصيل: <b>{dist.deliveryFee.toLocaleString()} ر.ي</b></span>
                    </div>
                  </div>

                  <div className="gas-actions-grid">
                    <Button kind="gold" onClick={() => openGasAction(dist, "order")}>
                      <Flame /> طلب الغاز
                    </Button>
                    <Button kind="primary" onClick={() => openGasAction(dist, "delivery")}>
                      <Truck /> التوصيل
                    </Button>
                    <Button kind="outline" onClick={() => openGasAction(dist, "exchange")}>
                      <RefreshCw /> التبديل
                    </Button>
                    <Button kind="outline" onClick={() => setGasContactModal(dist)}>
                      <Phone /> التواصل
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {gasOrderModal && (
        <Modal
          title={
            gasOrderModal.mode === "exchange"
              ? `تبديل أسطوانة — ${gasOrderModal.distributor.name}`
              : gasOrderModal.mode === "delivery"
                ? `خدمة التوصيل — ${gasOrderModal.distributor.name}`
                : `طلب غاز منزلي — ${gasOrderModal.distributor.name}`
          }
          close={() => setGasOrderModal(null)}
        >
          <form onSubmit={handleSubmitGasOrder} style={{ display: "grid", gap: "12px", marginTop: "8px" }}>
            <div className="gas-mode-tabs">
              <button
                type="button"
                className={gasOrderModal.mode === "order" ? "active" : ""}
                onClick={() => setGasOrderModal({ ...gasOrderModal, mode: "order" })}
              >
                طلب غاز
              </button>
              <button
                type="button"
                className={gasOrderModal.mode === "delivery" ? "active" : ""}
                onClick={() => setGasOrderModal({ ...gasOrderModal, mode: "delivery" })}
              >
                توصيل للمنزل
              </button>
              <button
                type="button"
                className={gasOrderModal.mode === "exchange" ? "active" : ""}
                onClick={() => setGasOrderModal({ ...gasOrderModal, mode: "exchange" })}
              >
                تبديل أسطوانة
              </button>
            </div>

            <div className="form-grid">
              <label>
                عدد الأسطوانات
                <select value={gasQty} onChange={(e) => setGasQty(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>{n} أسطوانة</option>
                  ))}
                </select>
              </label>
              <label>
                المديرية
                <select value={gasDistrict} onChange={(e) => setGasDistrict(e.target.value)}>
                  {yafaDistricts.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
            </div>

            <label>
              اسم العميل *
              <input required value={gasName} onChange={(e) => setGasName(e.target.value)} placeholder="الاسم الكامل" />
            </label>
            <label>
              رقم الجوال *
              <input required type="tel" value={gasPhone} onChange={(e) => setGasPhone(e.target.value)} placeholder="77xxxxxxx" />
            </label>
            <label>
              العنوان التفصيلي
              <input value={gasAddress} onChange={(e) => setGasAddress(e.target.value)} placeholder="القرية أو الحي / أقرب معلم" />
            </label>

            <div className="gas-total-box">
              <span>الإجمالي التقديري</span>
              <strong>
                {(gasOrderModal.distributor.cylinderPrice * gasQty + (gasOrderModal.mode === "delivery" || gasAddress.trim() ? gasOrderModal.distributor.deliveryFee : 0)).toLocaleString()} ر.ي
              </strong>
            </div>

            <div style={{ display: "flex", gap: "8px" }}>
              <Button type="submit" kind="gold" disabled={submittingGas}>
                <Check /> {submittingGas ? "جارٍ التأكيد..." : "تأكيد الطلب"}
              </Button>
              <Button
                type="button"
                kind="outline"
                onClick={() => route(`https://wa.me/967${String(gasOrderModal.distributor.phone).replace(/^0+/, "")}?text=${encodeURIComponent(`السلام عليكم، أرغب في ${gasOrderModal.mode === "exchange" ? "تبديل" : "طلب"} ${gasQty} أسطوانة غاز منزلي (${gasDistrict}${gasAddress ? ` - ${gasAddress}` : ""}) عبر منصة يافع ون.`)}`)}
              >
                <MessageCircle /> واتساب
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {gasContactModal && (
        <Modal title={`التواصل مع ${gasContactModal.name}`} close={() => setGasContactModal(null)}>
          <div style={{ display: "grid", gap: "10px", marginTop: "8px" }}>
            <Button kind="primary" onClick={() => route(`tel:${gasContactModal.phone}`)}>
              <Phone /> اتصال هاتفي مباشر ({gasContactModal.phone})
            </Button>
            <Button
              kind="gold"
              onClick={() => route(`https://wa.me/967${String(gasContactModal.phone).replace(/^0+/, "")}?text=${encodeURIComponent(`السلام عليكم، أتواصل معكم بخصوص الغاز المنزلي عبر تطبيق يافع ون (${gasContactModal.name})`)}`)}
            >
              <MessageCircle /> مراسلة عبر واتساب
            </Button>
          </div>
        </Modal>
      )}
    </VisitorShell>
  );
}

function SearchPage() {
  const searchStr = typeof window !== "undefined" ? window.location.search : "";
  const urlParams = new URLSearchParams(searchStr);
  const initialQ = urlParams.get("q") || "";
  const initialDistrict = urlParams.get("district") || "الكل";

  const [queryText, setQueryText] = useState(initialQ);
  const [districtFilter, setDistrictFilter] = useState(initialDistrict || "الكل");
  const [catFilter, setCatFilter] = useState("الكل");
  const [sortPriceAsc, setSortPriceAsc] = useState<boolean | null>(null);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setQueryText(p.get("q") || "");
    const d = p.get("district");
    if (d) setDistrictFilter(d);
  }, [searchStr]);

  const appImages = useAppImages();
  const s1 = resolveSlotPrimaryImage(appImages, "product_sample_1", market);
  const s2 = resolveSlotPrimaryImage(appImages, "product_sample_2", storeImage);
  const s3 = resolveSlotPrimaryImage(appImages, "product_sample_3", carImage);
  const defaultProdImg = resolveSlotPrimaryImage(appImages, "product_default_image", market);

  const allItems = useMemo(() => {
    const base = [
      { id: 1, name: "عسل يافع الطبيعي", category: "منتجات غذائية", district: "لبعوس", numericPrice: 3500, price: "3,500 ر.ي", image: s1 },
      { id: 2, name: "قهوة يافع الأصيلة", category: "منتجات غذائية", district: "لبعوس", numericPrice: 4800, price: "4,800 ر.ي", image: s2 },
      { id: 3, name: "هاتف ذكي", category: "إلكترونيات", district: "الحد", numericPrice: 425000, price: "425,000 ر.ي", image: s3 },
      { id: 4, name: "منتجات محلية", category: "منتجات غذائية", district: "رصد", numericPrice: 12000, price: "12,000 ر.ي", image: defaultProdImg },
      ...loadOwnerProducts().filter((p) => p.status === "منشور").map((op) => ({
        id: op.id,
        name: op.name,
        category: op.mainCategory || "منتجات",
        district: "لبعوس",
        numericPrice: Number(op.price) || 0,
        price: `${op.price.toLocaleString()} ${op.currency}`,
        image: op.images[0] || defaultProdImg,
      })),
    ];
    let filtered = base.filter((it) => {
      const qOk = !queryText.trim() || it.name.toLowerCase().includes(queryText.toLowerCase()) || it.category.toLowerCase().includes(queryText.toLowerCase());
      const dOk = districtFilter === "الكل" || districtFilter === "يافع" || it.district === districtFilter;
      const cOk = catFilter === "الكل" || it.category === catFilter;
      return qOk && dOk && cOk;
    });
    if (sortPriceAsc !== null) {
      filtered = [...filtered].sort((a, b) => sortPriceAsc ? a.numericPrice - b.numericPrice : b.numericPrice - a.numericPrice);
    }
    return filtered;
  }, [queryText, districtFilter, catFilter, sortPriceAsc, s1, s2, s3, defaultProdImg]);

  return <VisitorShell>
    <ScenicHero slotId="visitor_utility_banner" title="البحث والتصفية" subtitle={`النتائج عن: ${queryText || "كل السوق"} · ${districtFilter}`} />
    <SearchBar />
    <div className="filter-row">
      <Button kind={catFilter !== "الكل" ? "gold" : "outline"} onClick={() => setCatFilter((c) => c === "الكل" ? "منتجات غذائية" : c === "منتجات غذائية" ? "إلكترونيات" : "الكل")}>الفئة: {catFilter}</Button>
      <Button kind={sortPriceAsc !== null ? "gold" : "outline"} onClick={() => setSortPriceAsc((v) => v === null ? true : v ? false : null)}>السعر: {sortPriceAsc === null ? "افتراضي" : sortPriceAsc ? "الأقل" : "الأعلى"}</Button>
      <Button kind={districtFilter !== "الكل" ? "gold" : "outline"} onClick={() => setDistrictFilter((d) => d === "الكل" ? "لبعوس" : "الكل")}>المديرية: {districtFilter}</Button>
    </div>
    {allItems.length ? <div className="product-grid">{allItems.map((p) => <article className="product-card" key={String(p.id)}><img src={p.image} alt={p.name} loading="lazy" /><h3>{p.name}</h3><strong>{p.price}</strong><Button kind="gold" onClick={() => route(`/visitor/product/${p.id}`)}>التفاصيل</Button></article>)}</div> : <Empty title="لا توجد نتائج مطابقة للبحث" action={() => { setQueryText(""); setCatFilter("الكل"); setDistrictFilter("الكل"); }} />}
  </VisitorShell>;
}

function UsedMarketplace({ create = false }: { create?: boolean }) {
  const [preview, setPreview] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("إلكترونيات");
  const [price, setPrice] = useState("");
  const [district, setDistrict] = useState("لبعوس");
  const [phone, setPhone] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [selectedAd, setSelectedAd] = useState<any>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [cloudUsedAds, setCloudUsedAds] = useState<any[]>([]);
  const banners = useActivityBanners();
  const appImages = useAppImages();
  const usedBannerImg = resolveSlotPrimaryImage(appImages, "used_market_banner", banners.used || "/assets/activity-banners/used.jpg");
  const usedDefaultItemImg = resolveSlotPrimaryImage(appImages, "used_default_item", market);

  useEffect(() => {
    getDocs(query(collection(db, "usedAds"), where("approved", "==", true)))
      .then((snap) => setCloudUsedAds(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
  }, []);

  if (create) {
    const handleCreateUsed = async (e: FormEvent) => {
      e.preventDefault();
      if (!title.trim() || !price || Number(price) <= 0 || !description.trim() || !phone.trim()) {
        return toastMessage("أكمل جميع الحقول المطلوبة ورقم التواصل وسعر الإعلان");
      }
      setSubmitting(true);
      try {
        let imageUrl = usedDefaultItemImg;
        if (imageFile) {
          const uploaded = await uploadImageWithFallback(imageFile, `used/used_${Date.now()}_${imageFile.name}`);
          imageUrl = uploaded.url;
        }
        const adId = `USD-${Date.now().toString().slice(-5)}`;
        const newAd = {
          id: adId,
          title: title.trim(),
          category,
          price: Number(price),
          district,
          phone: phone.trim(),
          description: description.trim(),
          image: imageUrl,
          approved: false,
          status: "قيد المراجعة",
          date: new Intl.DateTimeFormat("ar-YE", { dateStyle: "medium" }).format(new Date()),
        };

        if (auth.currentUser) {
          await setDoc(doc(db, "usedAds", adId), {
            ...newAd,
            ownerId: auth.currentUser.uid,
            sellerId: auth.currentUser.uid,
            createdAt: new Date().toISOString(),
          }).catch((err) => logFirestoreError(err, OperationType.CREATE, `usedAds/${adId}`));
        }

        const adminUsed = loadAdminSectionData("used");
        saveAdminSectionData("used", [
          {
            id: adId,
            title: newAd.title,
            detail: `${district} · السعر: ${Number(price).toLocaleString()} ر.ي · ${category}`,
            status: "قيد المراجعة",
            date: newAd.date,
            extra: newAd,
          },
          ...adminUsed,
        ]);

        toastMessage("تم إرسال إعلانك للمراجعة الإدارية بنجاح");
        route("/visitor/used");
      } catch (err: any) {
        toastMessage(err?.message || "تعذر إرسال الإعلان");
      } finally {
        setSubmitting(false);
      }
    };

    return <VisitorShell><TopBar back="/visitor/used" /><ScenicHero title="أضف إعلاناً مستعملاً" subtitle="يُرسل مباشرة لمراجعة الإدارة ثم يظهر للجميع في حراج يافع" image={usedBannerImg} activity />
      <form className="panel form-panel" onSubmit={handleCreateUsed}>
        <label>عنوان الإعلان *<input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: هاتف مستعمل بحالة ممتازة" /></label>
        <div className="form-grid">
          <label>الفئة<select value={category} onChange={(e) => setCategory(e.target.value)}><option>إلكترونيات</option><option>أثاث</option><option>سيارات</option><option>أخرى</option></select></label>
          <label>السعر بالريال اليمني *<input type="number" min="1" required value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        </div>
        <div className="form-grid">
          <label>المديرية<select value={district} onChange={(e) => setDistrict(e.target.value)}>{yafaDistricts.map((d) => <option key={d}>{d}</option>)}</select></label>
          <label>رقم التواصل *<input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="77xxxxxxx" /></label>
        </div>
        <label>الوصف *<textarea required value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <label className="upload"><Upload /><b>إضافة صور</b><input type="file" accept="image/jpeg,image/png,image/webp" onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; const sig = await validateImageFileSignature(file, 15_000_000); if (!sig.valid) return toastMessage(sig.error); setImageFile(file); setPreview(URL.createObjectURL(file)); }} /></label>
        {preview && <img className="upload-preview" src={preview} alt="معاينة صورة الإعلان" />}
        <Button type="submit" disabled={submitting}><Check /> {submitting ? "جارٍ الإرسال..." : "إرسال للمراجعة"}</Button>
      </form>
    </VisitorShell>;
  }

  const localUsed = loadAdminSectionData("used")
    .filter((item) => item.status === "نشط" || item.status === "معتمدة")
    .map((item) => ({
      id: item.id,
      title: item.title,
      detail: item.detail,
      price: item.extra?.price ? `${Number(item.extra.price).toLocaleString()} ر.ي` : "حسب الاتفاق",
      image: item.extra?.image || usedDefaultItemImg,
      phone: item.extra?.phone && item.extra.phone !== "770000000" ? item.extra.phone : "",
      district: item.extra?.district || "يافع",
      description: item.extra?.description || item.detail,
    }));

  const mergedUsed = [
    ...cloudUsedAds.map((c) => ({
      id: c.id,
      title: c.title,
      detail: `${c.district || "يافع"} · ${c.category || "مستعمل"}`,
      price: `${Number(c.price || 0).toLocaleString()} ر.ي`,
      image: c.image || usedDefaultItemImg,
      phone: c.phone && c.phone !== "770000000" ? c.phone : "",
      district: c.district || "يافع",
      description: c.description || "",
    })),
    ...localUsed,
  ].filter((ad) => !searchTerm.trim() || ad.title.toLowerCase().includes(searchTerm.toLowerCase()) || ad.detail.toLowerCase().includes(searchTerm.toLowerCase()));

  return <VisitorShell>
    <ScenicHero title="السوق المستعمل" subtitle="بيع واشترِ المستعمل داخل يافع فقط" icon={<Package />} image={usedBannerImg} activity />
    <Button onClick={() => route("/visitor/used/new")}><Plus /> إنشاء إعلان</Button>
    <div className="search-row"><Search /><input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="ابحث في حراج المستعمل..." /></div>
    <div className="product-grid">
      {mergedUsed.map((ad) => (
        <article className="product-card" key={ad.id}>
          <img src={ad.image} alt={ad.title} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = usedDefaultItemImg; }} />
          <span className="store-card-tag" style={{ marginTop: "8px" }}>مستعمل · {ad.district}</span>
          <h3>{ad.title}</h3>
          <strong>{ad.price}</strong>
          <Button kind="gold" onClick={() => setSelectedAd(ad)}>التفاصيل</Button>
        </article>
      ))}
    </div>
    {selectedAd && <Modal title={selectedAd.title} close={() => setSelectedAd(null)}>
      <div style={{ display: "grid", gap: "10px" }}>
        <img src={selectedAd.image} alt={selectedAd.title} style={{ width: "100%", height: "180px", objectFit: "cover", borderRadius: "10px" }} />
        <p style={{ margin: 0, color: "#444" }}>{selectedAd.description || selectedAd.detail}</p>
        <div><b>السعر:</b> <span style={{ color: "#064b3d", fontWeight: 700 }}>{selectedAd.price}</span> · <b>المديرية:</b> {selectedAd.district}</div>
        <div style={{ display: "flex", gap: "8px" }}>
          {selectedAd.phone && <Button kind="gold" onClick={() => route(`https://wa.me/967${String(selectedAd.phone).replace(/^0+/, "")}?text=${encodeURIComponent(`السلام عليكم، أستفسر عن إعلان حراج المستعمل في يافع ون: ${selectedAd.title}`)}`)}><MessageCircle /> تواصل واتساب</Button>}
          {selectedAd.phone && <Button kind="outline" onClick={() => route(`tel:${selectedAd.phone}`)}>اتصال</Button>}
        </div>
      </div>
    </Modal>}
  </VisitorShell>;
}



const ownerNav = [
  ["الرئيسية", "/owner/dashboard", Home],
  ["المنتجات", "/owner/products", Package],
  ["الطلبات", "/owner/orders", ClipboardList],
  ["المحادثات", "/owner/chats", MessageCircle],
  ["التقارير", "/owner/reports", BarChart3],
  ["المنشأة", "/owner/setup", Settings],
] as const;
function OwnerBottom() {
  const [currentPath, setCurrentPath] = useState("");
  useEffect(() => {
    setCurrentPath(window.location.pathname);
    const onRoute = () => setCurrentPath(window.location.pathname);
    window.addEventListener("popstate", onRoute);
    return () => window.removeEventListener("popstate", onRoute);
  }, []);
  return <nav className="mobile-nav owner-bottom">{ownerNav.map(([n, p, Icon]) => <button className={currentPath === p ? "active" : ""} key={p} onClick={() => route(p)}><Icon /><span>{n}</span></button>)}<button className={currentPath === "/owner/share" ? "active" : ""} onClick={() => route("/owner/share")}><Share2 /><span>مشاركة</span></button></nav>;
}
function OwnerShell({ children, setRole }: { children: React.ReactNode; setRole: (r: Role) => void }) {
  const handleLogout = async () => {
    await clearServerAndFirebaseSession();
    setRole(null);
    safeStorage.removeItem("yafa-role");
    safeStorage.removeItem("yafa-owner-est-id");
    if (typeof document !== "undefined") {
      document.cookie = "yafa-role=; path=/; max-age=0; SameSite=Lax";
    }
    toastMessage("تم تسجيل الخروج بنجاح من بوابة المنشأة");
    route("/entry");
  };
  return <div className="app-shell owner-shell">
    <TopBar back="/owner/dashboard" portal="owner" />
    <main className="page-content">{children}</main>
    <button className="logout-fab" onClick={handleLogout} title="تسجيل الخروج من المنشأة والعودة لمدخل البوابات"><LogOut /> خروج</button>
    <OwnerBottom />
  </div>;
}

function getOwnerOrdersList(): any[] {
  try {
    const estId = safeStorage.getItem("yafa-owner-est-id") || "";
    const raw = JSON.parse(safeStorage.getItem("yafa-orders") || "[]") as any[];
    if (!estId) return raw;
    return raw.filter((o) => !o.establishmentId || String(o.establishmentId) === String(estId) || String(o.establishmentId) === "1");
  } catch {
    return [];
  }
}

function OwnerDashboard({ setRole }: { setRole: (r: Role) => void }) {
  const [hydrated, setHydrated] = useState(false);
  const [products, setProducts] = useState<OwnerProduct[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [period, setPeriod] = useState("30");
  const [ownerEstName, setOwnerEstName] = useState("متجري الحالي في يافع");
  const [estApproved, setEstApproved] = useState<boolean | null>(null);

  useEffect(() => {
    setHydrated(true);
    const refresh = () => {
      setProducts(loadOwnerProducts());
      setOrders(getOwnerOrdersList());
      setOwnerEstName(safeStorage.getItem("yafa-draft-est-name") || "متجري الحالي في يافع");
    };
    refresh();
    window.addEventListener("yafa-owner-products", refresh);
    window.addEventListener("storage", refresh);

    const loadOwnerCloudData = async () => {
      let estId = safeStorage.getItem("yafa-owner-est-id") || "";
      if (auth.currentUser) {
        try {
          const estSnap = estId
            ? await getDoc(doc(db, "establishments", estId))
            : null;
          if (estSnap && estSnap.exists()) {
            const d = estSnap.data() as any;
            setEstApproved(d.approved === true);
            if (d.name) setOwnerEstName(d.name);
          } else {
            const qSnap = await getDocs(query(collection(db, "establishments"), where("ownerId", "==", auth.currentUser.uid)));
            if (!qSnap.empty) {
              const first = qSnap.docs[0];
              const d = first.data() as any;
              estId = first.id;
              safeStorage.setItem("yafa-owner-est-id", estId);
              if (d.name) {
                safeStorage.setItem("yafa-draft-est-name", d.name);
                setOwnerEstName(d.name);
              }
              setEstApproved(d.approved === true);
            }
          }
        } catch {}
      }

      if (estId) {
        getDocs(query(collection(db, "orders"), where("establishmentId", "==", estId)))
          .then((snap) => {
            if (!snap.empty) {
              const cloudOrders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
              setOrders((prev) => {
                const map = new Map(prev.map((o) => [String(o.id), o]));
                cloudOrders.forEach((o) => map.set(String(o.id), o));
                return Array.from(map.values());
              });
            }
          })
          .catch(() => {});
      }
    };

    loadOwnerCloudData();

    return () => {
      window.removeEventListener("yafa-owner-products", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const periodDays = Number(period) || 30;
  const cutoff = hydrated ? Date.now() - periodDays * 86400000 : 0;
  const periodOrders = orders.filter((o) => {
    if (!hydrated || (!o.date && !o.createdAt)) return true;
    const t = new Date(o.createdAt || o.date).getTime();
    return Number.isNaN(t) || t >= cutoff;
  });
  const totalSales = periodOrders.filter((o) => o.status !== "ملغي" && o.status !== "cancelled").reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const published = products.filter((product) => product.status === "منشور").length;

  return (
    <OwnerShell setRole={setRole}>
      <ScenicHero slotId="owner_dashboard_banner" title="لوحة صاحب المنشأة" subtitle="إدارة متجرك ومنتجاتك وأقسامك وطلباتك في مكان واحد" />
      <div className="owner-filters">
        <label>الفترة
          <select value={period} onChange={(event) => setPeriod(event.target.value)}>
            <option value="7">آخر 7 أيام</option>
            <option value="30">آخر 30 يومًا</option>
            <option value="90">آخر 90 يومًا</option>
          </select>
        </label>
        <label>المنشأة
          <select><option>{ownerEstName}</option></select>
        </label>
      </div>

      {estApproved === false && (
        <div className="alert">
          <AlertTriangle /> منشأتك حالياً «قيد المراجعة من الإدارة». يمكنك تجهيز بياناتك ومنتجاتك وستظهر للزوار فور الاعتماد.
        </div>
      )}
      {estApproved === true && (
        <div className="alert success">
          <Check /> منشأتك معتمدة ونشطة للزوار في يافع ون · عمولة المنصة 0%.
        </div>
      )}

      <div className="alert">
        <LockKeyhole /> جميع المؤشرات تخص حساب المنشأة الحالي فقط. لا تظهر بيانات منشآت أخرى أو أرقام الإدارة العامة.
      </div>

      <div className="owner-stats owner-stats-3">
        <article>
          <Package />
          <span>إجمالي منتجاتي</span>
          <strong>{products.length}</strong>
          <small>{published} منشور</small>
        </article>
        <article>
          <ClipboardList />
          <span>طلبات متجري</span>
          <strong>{periodOrders.length}</strong>
          <small>{periodOrders.filter((o) => o.status === "قيد الانتظار" || o.status === "pending").length} قيد الانتظار</small>
        </article>
        <article>
          <CircleDollarSign />
          <span>مبيعات متجري</span>
          <strong>{totalSales.toLocaleString()} ر.ي</strong>
          <small>عمولة المنصة 0%</small>
        </article>
      </div>

      <section className="panel">
        <SectionTitle title="إدارة المتجر السريعة" />
        <div className="quick-grid">
          <Button onClick={() => route("/owner/product/new")}><Plus /> إضافة منتج</Button>
          <Button kind="outline" onClick={() => route("/owner/products")}><Package /> إدارة المنتجات</Button>
          <Button kind="outline" onClick={() => route("/owner/orders")}><ClipboardList /> إدارة الطلبات</Button>
          <Button kind="outline" onClick={() => route("/owner/chats")}><MessageCircle /> محادثات العملاء</Button>
          <Button kind="outline" onClick={() => route("/owner/sections")}><Menu /> إدارة الأقسام</Button>
          <Button kind="outline" onClick={() => route("/owner/setup")}><Store /> بيانات المنشأة</Button>
          <Button kind="outline" onClick={() => route("/owner/reports")}><BarChart3 /> التقارير والأداء</Button>
          <Button kind="outline" onClick={() => route("/owner/share")}><Share2 /> مشاركة المتجر</Button>
          <Button kind="gold" onClick={() => route("/owner/preview")}><Eye /> معاينة متجري</Button>
        </div>
      </section>

      <section className="panel owner-chart-panel">
        <div className="panel-heading">
          <div><BarChart3 /><h2>ملخص الطلبات والمخزون</h2></div>
          <span>آخر {period} يومًا</span>
        </div>
        {periodOrders.length ? (
          <div className="fake-chart">
            {[...Array(6)].map((_, idx) => {
              const c = periodOrders.filter((__, i) => i % 6 === idx).length;
              return <i key={idx} style={{ height: `${Math.max(18, Math.min(100, c * 30 + 20))}%` }} />;
            })}
          </div>
        ) : (
          <div className="owner-empty-chart">
            <BarChart3 />
            <p>لا توجد طلبات مسجلة خلال هذه الفترة بعد.</p>
          </div>
        )}
      </section>

      <section className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
          <h2>أحدث طلبات متجري</h2>
          <Button kind="outline" onClick={() => route("/owner/orders")}>إدارة الطلبات</Button>
        </div>
        {orders.length ? (
          <div style={{ display: "grid", gap: "8px" }}>
            {orders.slice(0, 4).map((o) => (
              <div key={o.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px", background: "#f8faf9", borderRadius: "10px", border: "1px solid #e5ece8" }}>
                <div>
                  <b>طلب #{o.id}</b>
                  <div style={{ fontSize: "12px", color: "#666" }}>{o.customerName || "زائر"} · {o.date}</div>
                </div>
                <div style={{ textAlign: "left" }}>
                  <b>{Number(o.total || 0).toLocaleString()} ر.ي</b>
                  <div><span className="status">{o.status}</span></div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty compact-empty">
            <ClipboardList />
            <h3>لا توجد طلبات بعد</h3>
            <p>ستظهر هنا طلبات الزوار فور إنشائها من المتجر.</p>
          </div>
        )}
      </section>
    </OwnerShell>
  );
}

function OwnerProducts({ setRole }: { setRole: (r: Role) => void }) {
  const [items, setItems] = useState<OwnerProduct[]>([]);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<"الكل" | "منشور" | "مسودة" | "نفد المخزون">("الكل");

  useEffect(() => {
    setItems(loadOwnerProducts());
    const loadFromCloud = async () => {
      let estId = safeStorage.getItem("yafa-owner-est-id");
      if (!estId && auth.currentUser) {
        try {
          const estSnap = await getDocs(query(collection(db, "establishments"), where("ownerId", "==", auth.currentUser.uid)));
          if (!estSnap.empty) {
            estId = estSnap.docs[0].id;
            safeStorage.setItem("yafa-owner-est-id", estId);
          }
        } catch {}
      }
      if (!estId) return;
      getDocs(query(collection(db, "products"), where("establishmentId", "==", estId)))
        .then((snap) => {
          if (!snap.empty) {
            const cloudItems: OwnerProduct[] = snap.docs.map((d) => {
              const data = d.data() as any;
              return {
                id: Number(d.id) || Number(data.id) || Date.now(),
                name: data.name || "منتج",
                mainCategory: data.mainCategory || "منتجات غذائية",
                subCategory: data.subCategory || "منتجات محلية",
                description: data.description || "",
                price: Number(data.price || 0),
                currency: data.currency || "YER",
                stock: Number(data.stock || 0),
                status: data.status || (data.active ? "منشور" : "مسودة"),
                images: Array.isArray(data.images) ? data.images : [],
              };
            });
            setItems((prev) => {
              const map = new Map(prev.map((p) => [p.id, p]));
              cloudItems.forEach((p) => map.set(p.id, p));
              const merged = Array.from(map.values());
              saveOwnerProducts(merged);
              return merged;
            });
          }
        })
        .catch(() => {});
    };
    loadFromCloud();
  }, []);

  const visible = items.filter((item) => item.name.includes(searchQuery) && (filter === "الكل" ? true : filter === "نفد المخزون" ? item.stock === 0 : item.status === filter));
  const remove = async (id: number) => {
    const next = items.filter((item) => item.id !== id);
    if (!saveOwnerProducts(next)) return toastMessage("تعذر تحديث البيانات");
    setItems(next);
    setDeleteId(null);
    if (auth.currentUser) {
      await deleteDoc(doc(db, "products", String(id))).catch((err) => logFirestoreError(err, OperationType.DELETE, `products/${id}`));
    }
    toastMessage("تم حذف المنتج بنجاح");
  };
  return <OwnerShell setRole={setRole}><ScenicHero slotId="owner_dashboard_banner" title="إدارة منتجات المنشأة" subtitle="أضف المنتجات وغيّر الصور والأسعار وتأكد من المخزون" /><div className="owner-stats owner-product-stats"><article><Package /><span>إجمالي المنتجات</span><strong>{items.length}</strong></article><article><Check /><span>المنشورة</span><strong>{items.filter((item) => item.status === "منشور").length}</strong></article><article><FileText /><span>المسودات</span><strong>{items.filter((item) => item.status === "مسودة").length}</strong></article><article><AlertTriangle /><span>نفد المخزون</span><strong>{items.filter((item) => item.stock === 0).length}</strong></article></div><Button className="owner-add-product" onClick={() => route("/owner/product/new")}><Plus /> إضافة منتج جديد</Button><div className="search-row"><Search /><input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="ابحث عن منتج بالاسم" /></div><div className="owner-filter-tabs">{(["الكل", "منشور", "مسودة", "نفد المخزون"] as const).map((name) => <button className={filter === name ? "active" : ""} key={name} onClick={() => setFilter(name)}>{name}</button>)}</div>{visible.length ? visible.map((item) => <div className="product-row owner-product-row" key={item.id}>{item.images[0] ? <img className="owner-product-thumb" src={item.images[0]} alt="" /> : <div className="thumb"><Package /></div>}<div><h3>{item.name}</h3><p>{item.price.toLocaleString()} {item.currency} · مخزون {item.stock}</p><span className={`status ${item.stock === 0 ? "out" : ""}`}>{item.stock === 0 ? "نفد المخزون" : item.status}</span></div><div className="row-actions"><button aria-label="تعديل" onClick={() => route(`/owner/product/new?edit=${item.id}`)}><Pencil /></button><button aria-label="حذف" onClick={() => setDeleteId(item.id)}><Trash2 /></button></div></div>) : <Empty title={items.length ? "لا توجد نتائج مطابقة" : "لا توجد منتجات بعد"} action={() => items.length ? setFilter("الكل") : route("/owner/product/new")} />}{deleteId && <Modal title="تأكيد حذف المنتج" close={() => setDeleteId(null)}><p>سيُحذف المنتج نهائياً من متجرك. لا يمكن التراجع بعد التأكيد.</p><Button kind="danger" onClick={() => remove(deleteId)}>تأكيد الحذف</Button></Modal>}</OwnerShell>;
}

function ProductForm({ setRole }: { setRole: (r: Role) => void }) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [mainCategory, setMainCategory] = useState("");
  const [subCategory, setSubCategory] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState<"YER" | "SAR" | "USD">("YER");
  const [stock, setStock] = useState("1");
  const [status, setStatus] = useState<"منشور" | "مسودة">("منشور");
  const [images, setImages] = useState<string[]>([]);
  const [imageError, setImageError] = useState("");
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [estId, setEstId] = useState("est-local");

  useEffect(() => {
    const idParam = Number(new URLSearchParams(window.location.search).get("edit"));
    const storedEstId = safeStorage.getItem("yafa-owner-est-id") || "est-local";
    setEstId(storedEstId);
    if (idParam) {
      const existing = loadOwnerProducts().find((product) => product.id === idParam);
      if (existing) {
        setEditingId(existing.id);
        setName(existing.name);
        setMainCategory(existing.mainCategory);
        setSubCategory(existing.subCategory);
        setDescription(existing.description);
        setPrice(String(existing.price));
        setCurrency(existing.currency);
        setStock(String(existing.stock));
        setStatus(existing.status);
        setImages(existing.images);
      }
    }
  }, []);

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    if (images.length + files.length > 6) return setImageError("يمكن إضافة 6 صور كحد أقصى للمنتج.");
    setProcessing(true); setImageError("");
    try {
      const uploaded = await Promise.all(
        files.map(async (f, idx) => {
          const res = await uploadImageWithFallback(f, `establishments/${estId}/products/${Date.now()}_${idx}_${f.name}`);
          return res.url;
        })
      );
      setImages((prev) => [...prev, ...uploaded]);
    } catch (error) {
      setImageError(error instanceof Error ? error.message : "فشل رفع أو تجهيز الصور");
    } finally {
      setProcessing(false);
      event.target.value = "";
    }
  };
  const moveImage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= images.length) return;
    const next = [...images]; [next[index], next[target]] = [next[target], next[index]]; setImages(next);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !mainCategory || !subCategory || !description.trim() || !price || Number(price) <= 0) {
      return toastMessage("تحقق من الحقول المطلوبة والسعر الصحيح");
    }
    if (!images.length) return setImageError("أضف صورة واحدة على الأقل.");
    setSaving(true);
    try {
      let targetEstId = estId;
      if (targetEstId === "est-local" && auth.currentUser) {
        try {
          const snap = await getDocs(query(collection(db, "establishments"), where("ownerId", "==", auth.currentUser.uid)));
          if (!snap.empty) {
            targetEstId = snap.docs[0].id;
            setEstId(targetEstId);
            safeStorage.setItem("yafa-owner-est-id", targetEstId);
          }
        } catch {}
      }

      const all = loadOwnerProducts();
      const prodId = editingId || Date.now();
      const product: OwnerProduct = { id: prodId, name: name.trim(), mainCategory, subCategory, description: description.trim(), price: Number(price), currency, stock: Math.max(0, Number(stock)), status, images };
      const stored = saveOwnerProducts(editingId ? all.map((item) => item.id === editingId ? product : item) : [product, ...all]);
      if (!stored) {
        setSaving(false);
        return setImageError("مساحة التخزين لا تكفي. احذف بعض الصور أو استخدم صوراً أصغر.");
      }

      if (auth.currentUser && targetEstId !== "est-local") {
        const docPayload: Record<string, any> = {
          name: product.name,
          mainCategory: product.mainCategory,
          subCategory: product.subCategory,
          category: product.mainCategory,
          description: product.description,
          price: product.price,
          currency: product.currency,
          stock: product.stock,
          inStock: product.stock > 0,
          status: product.status,
          active: product.status === "منشور",
          images: product.images,
          updatedAt: new Date().toISOString(),
        };
        if (!editingId) {
          docPayload.id = String(prodId);
          docPayload.establishmentId = targetEstId;
          docPayload.ownerId = auth.currentUser.uid;
          docPayload.approved = false;
          docPayload.createdAt = new Date().toISOString();
        }
        await setDoc(doc(db, "products", String(prodId)), docPayload, { merge: true }).catch((err) => logFirestoreError(err, OperationType.WRITE, `products/${prodId}`));
      }

      setSaved(true);
      toastMessage(editingId ? "تم تحديث الصنف وحفظه بنجاح" : "تم حفظ الصنف وإرساله لمتجرك بنجاح");
      window.setTimeout(() => route("/owner/products"), 550);
    } finally {
      setSaving(false);
    }
  };
  return <OwnerShell setRole={setRole}><button className="owner-inline-back" onClick={() => route("/owner/products")}><ChevronLeft /> العودة إلى المنتجات</button><ScenicHero slotId="owner_dashboard_banner" title={editingId ? "تعديل الصنف" : "إضافة الأصناف"} subtitle="أضف منتجاتك بسهولة إلى متجرك في يافع ون" /><form className="panel form-panel owner-product-form" onSubmit={submit}>
    {saved && <div className="alert success"><Check /> تم الحفظ بنجاح ومزامنة بيانات الصنف.</div>}
    <label>اسم الصنف *<input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: عسل يافع الطبيعي" /></label>
    <div className="form-grid"><label>التصنيف الرئيسي *<select value={mainCategory} onChange={(event) => setMainCategory(event.target.value)}><option value="">اختر التصنيف</option><option>منتجات غذائية</option><option>ملابس ومنسوجات</option><option>إلكترونيات</option><option>حرف يدوية</option><option>مواد بناء</option><option>خدمات</option></select></label><label>التصنيف الفرعي *<select value={subCategory} onChange={(event) => setSubCategory(event.target.value)}><option value="">اختر التصنيف الفرعي</option><option>منتجات محلية</option><option>عسل وقهوة</option><option>أجهزة وملحقات</option><option>أخرى</option></select></label></div>
    <label>الوصف *<textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="اكتب وصفاً مفصلاً عن المنتج" /></label>
    <div className="form-grid"><label>السعر *<input type="number" min="0" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} placeholder="0.00" /></label><label>العملة<select value={currency} onChange={(event) => setCurrency(event.target.value as "YER" | "SAR" | "USD")}><option value="YER">ريال يمني YER</option><option value="SAR">ريال سعودي SAR</option><option value="USD">دولار USD</option></select></label></div>
    <div className="form-grid"><label>الكمية المتوفرة<input type="number" min="0" value={stock} onChange={(event) => setStock(event.target.value)} /></label><label>الحالة<select value={status} onChange={(event) => setStatus(event.target.value as "منشور" | "مسودة")}><option>منشور</option><option>مسودة</option></select></label></div>
    <label className="upload"><Upload /><b>{processing ? "جارٍ رفع وتجهيز الصور..." : "إضافة عدة صور"}</b><span>JPG أو PNG أو WebP · حتى 6 صور</span><input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={pick} disabled={processing || saving} /></label>
    {imageError && <div className="alert error"><AlertTriangle />{imageError}</div>}
    {images.length > 0 && <div className="owner-image-grid">{images.map((image, index) => <figure key={`${image.slice(-20)}-${index}`}><img src={image} alt={`صورة المنتج ${index + 1}`} /><figcaption>{index === 0 ? "الصورة الرئيسية" : `صورة ${index + 1}`}</figcaption><div><button type="button" onClick={() => setImages(images.filter((_, itemIndex) => itemIndex !== index))}><Trash2 /></button><button type="button" disabled={index === 0} onClick={() => moveImage(index, -1)}>يمين</button><button type="button" disabled={index === images.length - 1} onClick={() => moveImage(index, 1)}>يسار</button></div></figure>)}</div>}
    <Button type="submit" disabled={processing || saving}><Check /> {saving ? "جارٍ الحفظ..." : editingId ? "حفظ التعديلات" : "حفظ الصنف"}</Button>
  </form></OwnerShell>;
}

function OwnerSetup({ setRole }: { setRole: (r: Role) => void }) {
  const [profile, setProfile] = useState({
    name: "",
    phone: "",
    district: "لبعوس",
    address: "",
    description: "",
    logo: "",
    coverImage: "",
    gallery: [] as string[],
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingField, setUploadingField] = useState<"logo" | "cover" | "gallery" | "">("");

  useEffect(() => {
    try {
      const parsed = JSON.parse(safeStorage.getItem("yafa-owner-profile") || "null");
      if (parsed) {
        setProfile({
          name: parsed.name || safeStorage.getItem("yafa-draft-est-name") || "",
          phone: parsed.phone && parsed.phone !== "770000000" ? parsed.phone : (safeStorage.getItem("yafa-owner-phone") || ""),
          district: parsed.district || "لبعوس",
          address: parsed.address || "",
          description: parsed.description || "",
          logo: parsed.logo || "",
          coverImage: parsed.coverImage || "",
          gallery: Array.isArray(parsed.gallery) ? parsed.gallery : [],
        });
      } else {
        setProfile((prev) => ({
          ...prev,
          name: safeStorage.getItem("yafa-draft-est-name") || "",
          phone: safeStorage.getItem("yafa-owner-phone") || "",
        }));
      }
    } catch {}

    const syncEstablishment = async () => {
      let estId = safeStorage.getItem("yafa-owner-est-id");
      if (!estId && auth.currentUser) {
        try {
          const snapQ = await getDocs(query(collection(db, "establishments"), where("ownerId", "==", auth.currentUser.uid)));
          if (!snapQ.empty) {
            estId = snapQ.docs[0].id;
            safeStorage.setItem("yafa-owner-est-id", estId);
          }
        } catch {}
      }
      if (!estId) return;
      getDoc(doc(db, "establishments", estId))
        .then((snap) => {
          if (snap.exists()) {
            const data = snap.data() as any;
            setProfile((prev) => ({
              ...prev,
              name: data.name || prev.name,
              phone: (data.phone && data.phone !== "770000000" ? data.phone : prev.phone),
              district: data.district || prev.district,
              address: data.address || prev.address,
              description: data.description || prev.description,
              logo: data.logo || data.logoUrl || prev.logo,
              coverImage: data.coverImage || prev.coverImage,
              gallery: Array.isArray(data.gallery) ? data.gallery : prev.gallery || [],
            }));
          }
        })
        .catch(() => {});
    };
    syncEstablishment();
  }, []);

  const pickLogo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const estId = safeStorage.getItem("yafa-owner-est-id") || "est-local";
    setUploadingField("logo");
    try {
      const uploaded = await uploadImageWithFallback(file, `establishments/${estId}/logo_${Date.now()}.webp`);
      setProfile((p) => ({ ...p, logo: uploaded.url }));
      toastMessage("تم تحديث شعار المنشأة — اضغط حفظ لاعتماد التعديل");
    } catch (err: any) {
      toastMessage(err?.message || "تعذر رفع الشعار");
    } finally {
      setUploadingField("");
    }
  };

  const pickCover = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const estId = safeStorage.getItem("yafa-owner-est-id") || "est-local";
    setUploadingField("cover");
    try {
      const uploaded = await uploadImageWithFallback(file, `establishments/${estId}/cover_${Date.now()}.webp`);
      setProfile((p) => ({ ...p, coverImage: uploaded.url }));
      toastMessage("تم تحديث صورة غلاف متجرك — اضغط حفظ لاعتماد التعديل");
    } catch (err: any) {
      toastMessage(err?.message || "تعذر رفع صورة الغلاف");
    } finally {
      setUploadingField("");
    }
  };

  const pickGallery = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 6);
    if (!files.length) return;
    const estId = safeStorage.getItem("yafa-owner-est-id") || "est-local";
    setUploadingField("gallery");
    try {
      const urls: string[] = [];
      for (const file of files) {
        const uploaded = await uploadImageWithFallback(file, `establishments/${estId}/gallery_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.webp`);
        urls.push(uploaded.url);
      }
      setProfile((p) => ({
        ...p,
        gallery: [...(Array.isArray(p.gallery) ? p.gallery : []), ...urls].slice(0, 10),
      }));
      toastMessage(`تمت إضافة ${urls.length} صورة لمتجرك — اضغط حفظ لاعتماد التعديل`);
    } catch (err: any) {
      toastMessage(err?.message || "تعذر رفع الصور الداخلية");
    } finally {
      setUploadingField("");
    }
  };

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile.name.trim()) return toastMessage("اسم المنشأة مطلوب");
    setSavingProfile(true);
    try {
      safeStorage.setItem("yafa-owner-profile", JSON.stringify(profile));
      safeStorage.setItem("yafa-draft-est-name", profile.name.trim());
      let estId = safeStorage.getItem("yafa-owner-est-id");
      if (auth.currentUser) {
        if (!estId) {
          estId = `EST-${Date.now().toString().slice(-5)}`;
          safeStorage.setItem("yafa-owner-est-id", estId);
          await setDoc(doc(db, "establishments", estId), {
            id: estId,
            ownerId: auth.currentUser.uid,
            name: profile.name.trim(),
            phone: profile.phone,
            district: profile.district,
            category: "متجر تجاري",
            address: profile.address,
            description: profile.description,
            logo: profile.logo,
            logoUrl: profile.logo,
            coverImage: profile.coverImage || "",
            gallery: Array.isArray(profile.gallery) ? profile.gallery : [],
            approved: false,
            active: true,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }).catch((err) => logFirestoreError(err, OperationType.WRITE, `establishments/${estId}`));
        } else {
          await setDoc(doc(db, "establishments", estId), {
            name: profile.name.trim(),
            phone: profile.phone,
            district: profile.district,
            address: profile.address,
            description: profile.description,
            logo: profile.logo,
            logoUrl: profile.logo,
            coverImage: profile.coverImage || "",
            gallery: Array.isArray(profile.gallery) ? profile.gallery : [],
            updatedAt: new Date().toISOString(),
          }, { merge: true }).catch((err) => logFirestoreError(err, OperationType.WRITE, `establishments/${estId}`));
        }
      }
      toastMessage("تم حفظ بيانات وصور المنشأة بنجاح");
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <OwnerShell setRole={setRole}>
      <ScenicHero slotId="owner_dashboard_banner" title="إدارة بيانات المنشأة" subtitle="تحديث معلومات المتجر والشعار والغلاف والصور الداخلية لمتجرك فقط" />
      <form className="panel form-panel" onSubmit={saveProfile} style={{ marginBottom: "14px" }}>
        <h2 style={{ marginTop: 0 }}>البيانات الأساسية وصور المنشأة</h2>
        <label>اسم المنشأة *<input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} required /></label>
        <div className="form-grid">
          <label>رقم الهاتف / واتساب<input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} placeholder="77xxxxxxx" /></label>
          <label>المديرية<select value={profile.district} onChange={(e) => setProfile({ ...profile, district: e.target.value })}>{yafaDistricts.map((d) => <option key={d}>{d}</option>)}</select></label>
        </div>
        <label>العنوان التفصيلي<input value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} placeholder="الشارع العام..." /></label>
        <label>نبذة عن المتجر<textarea value={profile.description} onChange={(e) => setProfile({ ...profile, description: e.target.value })} /></label>

        <div className="form-grid">
          <div>
            <label className="upload"><Upload /><b>{uploadingField === "logo" ? "جارٍ رفع الشعار..." : "تحديث شعار المتجر"}</b><input type="file" accept="image/*" onChange={pickLogo} disabled={Boolean(uploadingField)} /></label>
            {profile.logo && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "6px" }}>
                <img src={profile.logo} alt="شعار المتجر" style={{ width: "72px", height: "72px", borderRadius: "12px", objectFit: "cover", border: "1px solid var(--line)" }} />
                <Button type="button" kind="outline" onClick={() => setProfile((p) => ({ ...p, logo: "" }))}><Trash2 /> إزالة</Button>
              </div>
            )}
          </div>
          <div>
            <label className="upload"><Upload /><b>{uploadingField === "cover" ? "جارٍ رفع الغلاف..." : "تحديث صورة غلاف المتجر"}</b><input type="file" accept="image/*" onChange={pickCover} disabled={Boolean(uploadingField)} /></label>
            {profile.coverImage && (
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "6px" }}>
                <img src={profile.coverImage} alt="غلاف المتجر" style={{ width: "120px", height: "72px", borderRadius: "12px", objectFit: "cover", border: "1px solid var(--line)" }} />
                <Button type="button" kind="outline" onClick={() => setProfile((p) => ({ ...p, coverImage: "" }))}><Trash2 /> إزالة</Button>
              </div>
            )}
          </div>
        </div>

        <div>
          <label className="upload"><Upload /><b>{uploadingField === "gallery" ? "جارٍ رفع الصور..." : "إضافة صور داخلية للمتجر (حتى 10 صور)"}</b><input type="file" multiple accept="image/*" onChange={pickGallery} disabled={Boolean(uploadingField)} /></label>
          {Array.isArray(profile.gallery) && profile.gallery.length > 0 && (
            <div className="owner-image-grid" style={{ marginTop: "8px" }}>
              {profile.gallery.map((gUrl: string, idx: number) => (
                <figure key={`${idx}-${gUrl.slice(-14)}`}>
                  <img src={gUrl} alt={`صورة داخلية ${idx + 1}`} />
                  <figcaption>صورة {idx + 1}</figcaption>
                  <div>
                    <button type="button" onClick={() => setProfile((p) => ({ ...p, gallery: p.gallery.filter((_: string, i: number) => i !== idx) }))}><Trash2 /></button>
                  </div>
                </figure>
              ))}
            </div>
          )}
        </div>

        <div className="quick-grid">
          <Button type="submit" kind="gold" disabled={savingProfile || Boolean(uploadingField)}><Check /> {savingProfile ? "جارٍ الحفظ..." : "حفظ بيانات المنشأة"}</Button>
          <Button type="button" kind="outline" onClick={() => route("/owner/preview")}><Eye /> معاينة متجري</Button>
        </div>
      </form>
    </OwnerShell>
  );
}

function OwnerSections({ setRole }: { setRole: (r: Role) => void }) {
  const defaults = ["البنرات", "الأقسام", "المنتجات المميزة", "أحدث المنتجات", "معلومات المتجر"];
  const [sections, setSections] = useState<string[]>(defaults);
  const [newSection, setNewSection] = useState("");
  const [drag, setDrag] = useState<number | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(safeStorage.getItem(ownerSectionsStorageKey) || "null");
      if (Array.isArray(saved) && saved.length) setSections(saved);
    } catch {}
  }, []);

  const drop = (e: DragEvent, index: number) => { e.preventDefault(); if (drag === null) return; const next = [...sections]; const [item] = next.splice(drag, 1); next.splice(index, 0, item); setSections(next); setDrag(null); };
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections]; [next[index], next[target]] = [next[target], next[index]]; setSections(next);
  };
  const addCustomSection = (e: FormEvent) => {
    e.preventDefault();
    if (!newSection.trim()) return;
    if (sections.includes(newSection.trim())) return toastMessage("هذا القسم موجود مسبقاً");
    const next = [...sections, newSection.trim()];
    setSections(next);
    setNewSection("");
    toastMessage("تمت إضافة القسم، اضغط حفظ الترتيب لاعتماده");
  };
  const removeSection = (name: string) => {
    if (sections.length <= 1) return toastMessage("يجب الإبقاء على قسم واحد على الأقل");
    setSections(sections.filter((s) => s !== name));
  };
  const save = async () => {
    safeStorage.setItem(ownerSectionsStorageKey, JSON.stringify(sections));
    const estId = safeStorage.getItem("yafa-owner-est-id");
    if (estId && auth.currentUser) {
      await setDoc(doc(db, "establishments", estId), { sections, updatedAt: new Date().toISOString() }, { merge: true }).catch(() => {});
    }
    toastMessage("تم حفظ ترتيب وأقسام المتجر بنجاح");
  };
  return <OwnerShell setRole={setRole}><ScenicHero slotId="owner_dashboard_banner" title="ترتيب المتجر والأقسام" subtitle="اسحب مكونات متجرك أو أضف أقساماً خاصة ثم احفظ" /><div className="panel owner-sections-panel"><Button kind="outline" onClick={() => route("/owner/preview")}><Eye /> معاينة المتجر</Button>
    <form onSubmit={addCustomSection} style={{ display: "flex", gap: "8px", margin: "10px 0" }}>
      <input value={newSection} onChange={(e) => setNewSection(e.target.value)} placeholder="إضافة قسم جديد داخل متجرك..." style={{ flex: 1 }} />
      <Button type="submit" kind="gold"><Plus /> إضافة</Button>
    </form>
    {sections.map((section, index) => <div className="drag-row" draggable onDragStart={() => setDrag(index)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(event, index)} key={section}><Menu /><b>{index + 1}</b><span>{section}</span><div className="drag-actions"><button disabled={index === 0} onClick={() => move(index, -1)} aria-label="تحريك لأعلى">أعلى</button><button disabled={index === sections.length - 1} onClick={() => move(index, 1)} aria-label="تحريك لأسفل">أسفل</button><button onClick={() => removeSection(section)} aria-label="حذف القسم"><Trash2 /></button></div></div>)}<Button onClick={save}><Check /> حفظ الترتيب</Button></div></OwnerShell>;
}

function OwnerShare({ setRole }: { setRole: (r: Role) => void }) {
  const [origin, setOrigin] = useState("");
  const [estId, setEstId] = useState("1");
  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
    setEstId(safeStorage.getItem("yafa-owner-est-id") || "1");
  }, []);
  const publicLink = `${origin}/visitor/store/${estId}`;
  const storeCode = `YAFA-${String(estId).replace(/[^A-Za-z0-9]/g, "").slice(-6).toUpperCase() || "STORE1"}`;
  const copy = async () => { await shareOrCopy("متجري في يافع ون", "تصفح متجري في منصة يافع ون", publicLink); };
  const copyCode = async () => { await shareOrCopy("كود المتجر", `كود متجري في يافع ون: ${storeCode}`, storeCode); };
  const whatsapp = () => route(`https://wa.me/?text=${encodeURIComponent(`تصفح متجري في يافع ون: ${publicLink} (كود المتجر: ${storeCode})`)}`);
  return <OwnerShell setRole={setRole}><ScenicHero slotId="owner_dashboard_banner" title="مشاركة المتجر وكود الدخول" subtitle="شارك رابط متجرك العام وكود الدخول السريع مع عملائك" /><section className="panel owner-share-card"><h2>رابط المتجر المباشر</h2><div className="copy-field"><code>{publicLink}</code><Button onClick={copy}>نسخ الرابط</Button></div><div className="share-actions"><Button kind="outline" onClick={whatsapp}><MessageCircle /> واتساب</Button><Button kind="outline" onClick={copy}><Share2 /> تطبيقات أخرى</Button><Button kind="outline" onClick={() => route("/owner/preview")}><Eye /> معاينة</Button></div></section><section className="panel access-code"><KeyRound /><h2>كود الدخول السريع للمتجر</h2><strong>{storeCode}</strong><p>يمكن للعملاء استخدام هذا الكود للوصول المباشر لمتجرك في يافع ون.</p><Button kind="gold" onClick={copyCode}>نسخ الكود</Button></section></OwnerShell>;
}

function OwnerOrders({ setRole }: { setRole: (r: Role) => void }) {
  const [orders, setOrders] = useState<any[]>([]);
  const [filter, setFilter] = useState("الكل");
  const [estId, setEstId] = useState("");

  useEffect(() => {
    setOrders(getOwnerOrdersList());
    const storedId = safeStorage.getItem("yafa-owner-est-id") || "";
    setEstId(storedId);
    if (!storedId) return;
    getDocs(query(collection(db, "orders"), where("establishmentId", "==", storedId)))
      .then((snap) => {
        if (!snap.empty) {
          const cloudOrders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setOrders((prev) => {
            const map = new Map(prev.map((o) => [String(o.id), o]));
            cloudOrders.forEach((o) => map.set(String(o.id), o));
            return Array.from(map.values());
          });
        }
      })
      .catch(() => {});
  }, []);

  const updateOrderStatus = async (orderId: string, nextStatus: string) => {
    let allLocal: any[] = [];
    try { allLocal = JSON.parse(safeStorage.getItem("yafa-orders") || "[]"); } catch {}
    const updatedAll = allLocal.map((o) => String(o.id) === String(orderId) ? { ...o, status: nextStatus } : o);
    safeStorage.setItem("yafa-orders", JSON.stringify(updatedAll));
    setOrders((prev) => prev.map((o) => String(o.id) === String(orderId) ? { ...o, status: nextStatus } : o));

    const adminOrders = loadAdminSectionData("orders").map((it) => it.id === orderId ? { ...it, status: nextStatus === "مكتمل" ? "نشط" : nextStatus === "ملغي" ? "متوقف" : "قيد المراجعة" as AdminRecordItem["status"] } : it);
    saveAdminSectionData("orders", adminOrders);

    if (auth.currentUser) {
      await setDoc(doc(db, "orders", String(orderId)), { status: nextStatus, updatedAt: new Date().toISOString() }, { merge: true }).catch((err) => logFirestoreError(err, OperationType.WRITE, `orders/${orderId}`));
    }
    toastMessage(`تم تحديث حالة الطلب #${orderId} إلى "${nextStatus}"`);
  };

  const visible = orders.filter((o) => filter === "الكل" || o.status === filter);

  return <OwnerShell setRole={setRole}><ScenicHero slotId="owner_dashboard_banner" title="طلبات متجري" subtitle="تتبع طلبات منشأتك وتحديث حالاتها للعملاء" />
    <div className="owner-filter-tabs" style={{ marginBottom: "12px" }}>
      {["الكل", "قيد الانتظار", "قيد التجهيز", "جاري التوصيل", "مكتمل", "ملغي"].map((st) => (
        <button key={st} className={filter === st ? "active" : ""} onClick={() => setFilter(st)}>{st}</button>
      ))}
    </div>
    <section className="panel">{visible.length ? <div style={{ display: "grid", gap: "12px" }}>{visible.map((o) => (
      <article key={o.id} style={{ padding: "14px", borderRadius: "14px", border: "1px solid #e5ece8", background: "#fff" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px", flexWrap: "wrap" }}>
          <div>
            <b>طلب #{o.id}</b>
            <div style={{ fontSize: "12px", color: "#555", marginTop: "3px" }}>العميل: {o.customerName || "زائر"} {o.customerPhone ? `· ${o.customerPhone}` : ""}</div>
            {o.address && <div style={{ fontSize: "12px", color: "#666" }}>العنوان: {o.address} · الدفع: {o.paymentMethod || "نقدي"}</div>}
            <div style={{ fontSize: "11px", color: "#888" }}>{o.date} · {o.itemsCount || 1} أصناف</div>
          </div>
          <div style={{ textAlign: "left" }}>
            <strong style={{ color: "var(--forest)", fontSize: "15px" }}>{Number(o.total || 0).toLocaleString()} ر.ي</strong>
            <div style={{ marginTop: "4px" }}><span className="status">{o.status}</span></div>
          </div>
        </div>
        {o.status !== "مكتمل" && o.status !== "ملغي" && o.status !== "completed" && o.status !== "cancelled" && (
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "10px", paddingTop: "10px", borderTop: "1px solid #f0f2f1" }}>
            {(o.status === "قيد الانتظار" || o.status === "pending") && <Button kind="gold" onClick={() => updateOrderStatus(o.id, "قيد التجهيز")}>تأكيد وتجهيز</Button>}
            {(o.status === "قيد الانتظار" || o.status === "قيد التجهيز" || o.status === "pending") && <Button kind="outline" onClick={() => updateOrderStatus(o.id, "جاري التوصيل")}>تحويل للتوصيل</Button>}
            <Button kind="outline" onClick={() => updateOrderStatus(o.id, "مكتمل")}>إكمال التسليم</Button>
            <Button kind="danger" onClick={() => updateOrderStatus(o.id, "ملغي")}>إلغاء</Button>
          </div>
        )}
      </article>
    ))}</div> : <div className="empty"><ClipboardList /><h3>لا توجد طلبات مطابقة</h3><p>ستظهر طلبات الزوار لمتجرك هنا فور إتمام الشراء.</p></div>}</section>
  </OwnerShell>;
}


function OwnerReports({ setRole }: { setRole: (r: Role) => void }) {
  const [currency, setCurrency] = useState<"YER" | "SAR" | "USD">("YER");
  const [products, setProducts] = useState<OwnerProduct[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [rates, setRates] = useState<ExchangeRateData | null>(null);

  useEffect(() => {
    setProducts(loadOwnerProducts());
    setOrders(getOwnerOrdersList());
    setRates(loadExchangeRates());
  }, []);

  const activeRates = rates || DEFAULT_EXCHANGE_RATES;
  const convertAmount = (yerAmount: number) => {
    if (currency === "SAR") return Math.round((yerAmount / Math.max(1, activeRates.rates.SAR.sell)) * 100) / 100;
    if (currency === "USD") return Math.round((yerAmount / Math.max(1, activeRates.rates.USD.sell)) * 100) / 100;
    return Math.round(yerAmount);
  };

  const rawInventoryYer = products.reduce((sum, p) => {
    const mult = p.currency === "SAR" ? activeRates.rates.SAR.sell : p.currency === "USD" ? activeRates.rates.USD.sell : 1;
    return sum + p.price * p.stock * mult;
  }, 0);
  const rawSalesYer = orders.filter((o) => o.status !== "ملغي" && o.status !== "cancelled").reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const displayInventory = convertAmount(rawInventoryYer);
  const displaySales = convertAmount(rawSalesYer);

  const exportRows = [
    ["#", "اسم المنتج", "السعر", "العملة", "المخزون", "الحالة"],
    ...products.map((p, idx) => [String(idx + 1), p.name, String(p.price), p.currency, String(p.stock), p.status]),
    ["—", "إجمالي الطلبات", String(orders.length), "طلب", "المبيعات", `${displaySales} ${currency}`],
  ];

  return <OwnerShell setRole={setRole}>
    <ScenicHero slotId="owner_dashboard_banner" title="تقارير متجري ومؤشرات الأداء" subtitle="تحليلات مبيعات ومخزون منشأتك الفعلية في يافع ون" />
    <div className="toolbar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
      <div style={{ display: "flex", gap: "8px" }}>
        <Button kind="gold" onClick={() => downloadReport("pdf", exportRows, "تقرير متجري - يافع ون")}><Download /> تصدير / طباعة PDF</Button>
        <Button kind="outline" onClick={() => downloadReport("excel", exportRows, "yafa-owner-report")}><FileSpreadsheet /> تصدير Excel</Button>
      </div>
      <select value={currency} onChange={(e) => setCurrency(e.target.value as any)}>
        <option value="YER">الريال اليمني YER</option>
        <option value="SAR">الريال السعودي SAR</option>
        <option value="USD">الدولار الأمريكي USD</option>
      </select>
    </div>
    <div className="owner-stats">
      <article><CircleDollarSign /><span>قيمة المخزون التقديرية</span><strong>{displayInventory.toLocaleString()} {currency}</strong></article>
      <article><Package /><span>الأصناف المسجلة</span><strong>{products.length}</strong><small>{products.filter(p => p.status === 'منشور').length} منشور</small></article>
      <article><CircleDollarSign /><span>إجمالي المبيعات</span><strong>{displaySales.toLocaleString()} {currency}</strong><small>عمولة 0%</small></article>
      <article><ClipboardList /><span>الطلبات المستلمة</span><strong>{orders.length}</strong><small>{orders.filter(o => o.status === "مكتمل" || o.status === "completed").length} مكتمل</small></article>
    </div>
    <section className="panel">
      <div className="panel-heading">
        <div><BarChart3 /><h2>أداء الأصناف في المتجر</h2></div>
      </div>
      {products.length ? (
        <div className="data-table">
          <div className="table-head">
            <b>#</b><b>اسم المنتج</b><b>السعر</b><b>المخزون</b><b>الحالة</b>
          </div>
          {products.map((p, idx) => (
            <div className="table-row" key={p.id}>
              <span>{idx + 1}</span>
              <span>{p.name}</span>
              <span>{p.price.toLocaleString()} {p.currency}</span>
              <span>{p.stock}</span>
              <span className="status">{p.status}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty compact-empty"><Package /><h3>لا توجد أصناف مسجلة بعد</h3></div>
      )}
    </section>
  </OwnerShell>;
}

function OwnerChats({ setRole }: { setRole: (r: Role) => void }) {
  const [threads, setThreads] = useState<Array<{ docId: string; visitorName: string; storeId: string; storeName: string; messages: Array<{ id: string; sender: "visitor" | "store"; text: string; time: string }> }>>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const estId = safeStorage.getItem("yafa-owner-est-id") || "";
    const localThreads: typeof threads = [];
    try {
      const cached = JSON.parse(safeStorage.getItem("yafa-chats") || "[]") as ChatThread[];
      cached
        .filter((t) => !estId || String(t.storeId) === String(estId))
        .forEach((t) => localThreads.push({
          docId: t.id,
          visitorName: "عميل في يافع ون",
          storeId: t.storeId,
          storeName: t.storeName,
          messages: t.messages || [],
        }));
    } catch {}
    setThreads(localThreads);

    if (auth.currentUser) {
      getDocs(query(collection(db, "chats"), where("ownerId", "==", auth.currentUser.uid)))
        .then((snap) => {
          if (!snap.empty) {
            const cloud = snap.docs.map((d) => {
              const data = d.data() as any;
              return {
                docId: d.id,
                visitorName: data.visitorName || "عميل في يافع ون",
                storeId: String(data.storeId || data.establishmentId || estId),
                storeName: data.storeName || "متجري",
                messages: Array.isArray(data.messages) ? data.messages : [],
              };
            });
            setThreads(cloud);
          }
        })
        .catch(() => {});
    }
  }, []);

  const activeThread = threads.find((t) => t.docId === activeDocId) || null;

  const sendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    setSending(true);
    const msg = {
      id: `msg-${Date.now()}`,
      sender: "store" as const,
      text: replyText.trim(),
      time: new Intl.DateTimeFormat("ar-YE", { timeStyle: "short" }).format(new Date()),
    };
    const nextMessages = [...activeThread.messages, msg];
    setThreads((prev) => prev.map((t) => t.docId === activeThread.docId ? { ...t, messages: nextMessages } : t));
    setReplyText("");

    try {
      if (auth.currentUser) {
        await setDoc(doc(db, "chats", activeThread.docId), {
          messages: nextMessages,
          lastMessage: msg.text,
          updatedAt: new Date().toISOString(),
        }, { merge: true }).catch(() => {});
      }
      try {
        const localChats = JSON.parse(safeStorage.getItem("yafa-chats") || "[]") as ChatThread[];
        const updatedLocal = localChats.map((t) =>
          t.id === activeThread.docId || String(t.storeId) === String(activeThread.storeId)
            ? { ...t, messages: nextMessages }
            : t
        );
        safeStorage.setItem("yafa-chats", JSON.stringify(updatedLocal));
      } catch {}
    } finally {
      setSending(false);
    }
  };

  return (
    <OwnerShell setRole={setRole}>
      <ScenicHero slotId="owner_dashboard_banner" title="محادثات العملاء" subtitle="استقبل استفسارات وطلبات العملاء ورد عليها مباشرة" />
      {activeThread ? (
        <section className="panel" style={{ display: "grid", gap: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #eee", paddingBottom: "8px" }}>
            <button type="button" className="text-link" onClick={() => setActiveDocId(null)}>← كل المحادثات</button>
            <b>{activeThread.visitorName}</b>
          </div>
          <div style={{ display: "grid", gap: "8px", maxHeight: "340px", overflowY: "auto", padding: "4px" }}>
            {activeThread.messages.map((m) => (
              <div key={m.id} style={{
                justifySelf: m.sender === "store" ? "start" : "end",
                background: m.sender === "store" ? "#064b3d" : "#f1f5f9",
                color: m.sender === "store" ? "white" : "#0f172a",
                padding: "8px 12px",
                borderRadius: "12px",
                maxWidth: "80%",
                fontSize: "13px",
              }}>
                <div>{m.text}</div>
                <small style={{ opacity: 0.7, fontSize: "10px", display: "block", marginTop: "3px" }}>{m.time}</small>
              </div>
            ))}
          </div>
          <form onSubmit={sendReply} style={{ display: "flex", gap: "8px" }}>
            <input value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="اكتب ردك للعميل..." style={{ flex: 1 }} required />
            <Button type="submit" kind="gold" disabled={sending}>{sending ? "جارٍ الإرسال..." : "إرسال"}</Button>
          </form>
        </section>
      ) : (
        <section className="panel" style={{ display: "grid", gap: "10px" }}>
          {threads.length ? threads.map((t) => (
            <div key={t.docId} className="list-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <b>{t.visitorName}</b>
                <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#666" }}>{t.messages[t.messages.length - 1]?.text || "رسالة جديدة"}</p>
              </div>
              <Button kind="gold" onClick={() => setActiveDocId(t.docId)}>فتح الرد</Button>
            </div>
          )) : (
            <div className="empty compact-empty">
              <MessageCircle />
              <h3>لا توجد محادثات عملاء بعد</h3>
              <p>عندما يتواصل الزوار مع متجرك ستظهر محادثاتهم هنا للرد المباشر.</p>
            </div>
          )}
        </section>
      )}
    </OwnerShell>
  );
}

function OwnerPreview() {
  const [products, setProducts] = useState<OwnerProduct[]>([]);
  const [profile, setProfile] = useState<any>(null);
  const [sections, setSections] = useState<string[]>([]);

  useEffect(() => {
    setProducts(loadOwnerProducts().filter((product) => product.status === "منشور"));
    try {
      setProfile(JSON.parse(safeStorage.getItem("yafa-owner-profile") || "null"));
    } catch {}
    try {
      setSections(JSON.parse(safeStorage.getItem(ownerSectionsStorageKey) || "[]"));
    } catch {}
  }, []);

  const storeTitle = profile?.name || "معاينة متجري";
  const storeSubtitle = profile?.district ? `يافع · ${profile.district}${profile.address ? ` — ${profile.address}` : ""}` : "هذه معاينة لمتجرك كما يظهر للزوار في يافع ون";

  return (
    <div className="owner-preview-page">
      <button className="preview-back" onClick={() => route("/owner/dashboard")}><ChevronLeft /> العودة لبوابة المالك</button>
      <TopBar back="/owner/dashboard" portal="owner" />
      <ScenicHero slotId="owner_dashboard_banner" title={storeTitle} subtitle={storeSubtitle} image={profile?.coverImage || undefined} />
      <main className="page-content">
        {profile?.description && <div className="panel" style={{ marginBottom: "12px" }}><p style={{ margin: 0 }}>{profile.description}</p></div>}
        {sections.length > 0 && (
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "12px" }}>
            {sections.map((s) => <span key={s} className="badge">{s}</span>)}
          </div>
        )}
        <SectionTitle title="منتجات المتجر" />
        {products.length ? (
          <div className="product-grid">
            {products.map((product) => (
              <article className="product-card" key={product.id}>
                {product.images[0] ? <img src={product.images[0]} alt={product.name} /> : <div className="thumb"><Package /></div>}
                <h3>{product.name}</h3>
                <strong>{product.price.toLocaleString()} {product.currency}</strong>
                <span className="status">{product.stock > 0 ? "متوفر" : "نفد المخزون"}</span>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty">
            <Package />
            <h3>لا توجد منتجات منشورة</h3>
            <p>أضف منتجًا وانشره ليظهر في هذه المعاينة.</p>
            <Button onClick={() => route("/owner/product/new")}>إضافة منتج</Button>
          </div>
        )}
        <div className="prototype-note"><Eye /> وضع المعاينة السريعة لصاحب المنشأة.</div>
      </main>
    </div>
  );
}

function SignupFlow({ setRole }: { setRole: (r: Role) => void }) {
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [verificationPending, setVerificationPending] = useState(false);
  const [pendingEmail, setPendingEmail] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendLoading, setResendLoading] = useState(false);
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  useEffect(() => {
    setOwnerName(safeStorage.getItem("yafa-draft-owner-name") || "");
    const existing = auth.currentUser;
    const existingEmail = (existing?.email || "").toLowerCase();
    if (
      existing &&
      !existing.emailVerified &&
      existingEmail &&
      !existingEmail.endsWith("@phone.yafaone.app") &&
      safeStorage.getItem("yafa-role") !== "admin"
    ) {
      setPendingEmail(existingEmail);
      setEmail(existingEmail);
      setVerificationPending(true);
      setInfoMsg("تم إنشاء حسابك وإرسال رابط التحقق إلى بريدك الإلكتروني. فعّل البريد ثم اضغط زر المتابعة.");
    }
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleSignupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const oName = ownerName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const formattedPhone = formatYemeniSubmitPhone(phone);

    if (!oName || oName.length < 2) {
      return setError("يرجى إدخال الاسم الكامل (حرفين على الأقل).");
    }
    if (!isValidEmailAddress(cleanEmail)) {
      return setError("يرجى إدخال بريد إلكتروني صحيح.");
    }
    if (!formattedPhone) {
      return setError("أدخل رقم جوال / واتساب يمني صحيحاً للتواصل التجاري (9 أرقام يبدأ بـ 7).");
    }
    if (password.length < 6) {
      return setError("كلمة المرور يجب أن تتكون من 6 أحرف أو أرقام على الأقل.");
    }

    setError("");
    setInfoMsg("");
    setSubmitting(true);
    try {
      const estTitle = safeStorage.getItem("yafa-draft-est-name")?.trim() || `منشأة ${oName}`;
      const district = "لبعوس";
      const activity = "متجر تجاري";

      await setPersistence(auth, browserLocalPersistence).catch(() => {});
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(cred.user, { displayName: oName }).catch(() => {});
      await sendEmailVerification(cred.user);

      await setDoc(
        doc(db, "users", cred.user.uid),
        {
          uid: cred.user.uid,
          email: cleanEmail,
          emailVerified: false,
          name: oName,
          phoneNumber: formattedPhone,
          establishmentName: estTitle,
          district,
          activity,
          role: "owner",
          status: "pending",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      ).catch((err) => logFirestoreError(err, OperationType.WRITE, `users/${cred.user.uid}`));

      // Store non-sensitive commercial metadata only; NEVER store password or grant owner role before email verification
      safeStorage.removeItem("yafa-visitor-auth");
      safeStorage.removeItem("yafa-role");
      setRole(null);
      safeStorage.setItem("yafa-draft-owner-name", oName);
      safeStorage.setItem("yafa-draft-est-name", estTitle);
      safeStorage.setItem("yafa-owner-phone", formattedPhone);

      setPendingEmail(cleanEmail);
      setVerificationPending(true);
      setResendCooldown(60);
      setInfoMsg("تم إنشاء الحساب بنجاح وإرسال رابط التفعيل إلى بريدك الإلكتروني. افتح الرابط في بريدك ثم اضغط «تأكيد التفعيل والدخول الآن».");
      toastMessage("تم إرسال رابط التحقق إلى بريدك الإلكتروني");
    } catch (err: any) {
      setError(getArabicAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendEmailVerification = async () => {
    if (!auth.currentUser) {
      return setError("يرجى تسجيل الدخول بالبريد الإلكتروني وكلمة المرور لإعادة إرسال رابط التحقق.");
    }
    if (resendCooldown > 0) return;
    setError("");
    setInfoMsg("");
    setResendLoading(true);
    try {
      await sendEmailVerification(auth.currentUser);
      setResendCooldown(60);
      setInfoMsg("تم إعادة إرسال رابط التحقق إلى بريدك الإلكتروني. يرجى مراجعة البريد الوارد ومجلد الرسائل غير المرغوب فيها (Spam).");
      toastMessage("تمت إعادة إرسال رابط التحقق");
    } catch (err: any) {
      setError(getArabicAuthError(err));
    } finally {
      setResendLoading(false);
    }
  };

  const handleConfirmEmailAndEnter = async () => {
    if (!auth.currentUser) {
      return route("/auth/owner-login");
    }
    setError("");
    setInfoMsg("");
    setCheckingVerify(true);
    try {
      await auth.currentUser.reload();
      if (!auth.currentUser.emailVerified) {
        return setError("لم يتم تأكيد البريد الإلكتروني بعد. افتح رابط التفعيل المرسل إلى بريدك ثم أعد المحاولة.");
      }
      await finalizeVerifiedOwnerSession(auth.currentUser, setRole, {
        name: ownerName.trim() || undefined,
        phone: formatYemeniSubmitPhone(phone) || safeStorage.getItem("yafa-owner-phone") || undefined,
      });
      toastMessage("تم تأكيد البريد الإلكتروني وإنشاء حساب المنشأة بنجاح");
      route("/owner/dashboard");
    } catch (err: any) {
      setError(getArabicAuthError(err));
    } finally {
      setCheckingVerify(false);
    }
  };

  return (
    <YafaAuthScreenFrame
      title={verificationPending ? "تأكيد البريد الإلكتروني" : "إنشاء حساب صاحب المنشأة"}
      onBack={() => route("/auth/owner-login")}
    >
      {error && <div className="alert error"><AlertTriangle />{error}</div>}
      {infoMsg && <div className="alert success"><Check />{infoMsg}</div>}

      {verificationPending ? (
        <div className="yafa-auth-form">
          <div className="alert">
            <ShieldCheck />
            <span>
              أرسلنا رابط التفعيل إلى <b dir="ltr">{pendingEmail || email}</b>. لن تتفعّل صلاحيات لوحة المنشأة إلا بعد تأكيد البريد الإلكتروني.
            </span>
          </div>
          <button
            type="button"
            className="yafa-auth-primary-btn"
            disabled={checkingVerify}
            onClick={handleConfirmEmailAndEnter}
          >
            {checkingVerify ? <><span className="spinner" /> جارٍ التحقق...</> : "تأكيد التفعيل والدخول الآن"}
          </button>
          <button
            type="button"
            className="yafa-auth-gold-link"
            disabled={resendLoading || resendCooldown > 0}
            onClick={handleResendEmailVerification}
          >
            {resendLoading
              ? "جارٍ الإرسال..."
              : resendCooldown > 0
                ? `إعادة إرسال رابط التحقق (${resendCooldown} ث)`
                : "إعادة إرسال رابط التحقق"}
          </button>
          <div className="yafa-auth-links-stack">
            <button
              type="button"
              className="yafa-auth-gold-link"
              onClick={async () => {
                await clearServerAndFirebaseSession();
                setVerificationPending(false);
                setPendingEmail("");
                setError("");
                setInfoMsg("");
              }}
            >
              تعديل البريد الإلكتروني أو إعادة المحاولة
            </button>
            <button type="button" className="yafa-auth-gold-link" onClick={() => route("/auth/owner-login")}>
              الانتقال لتسجيل الدخول
            </button>
          </div>
        </div>
      ) : (
        <form className="yafa-auth-form" onSubmit={handleSignupSubmit}>
          <label className="yafa-auth-label">
            الاسم الكامل
            <input
              className="yafa-auth-input"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              autoComplete="name"
              required
            />
          </label>
          <label className="yafa-auth-label">
            البريد الإلكتروني
            <input
              className="yafa-auth-input"
              type="email"
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              autoComplete="email"
              required
            />
          </label>
          <label className="yafa-auth-label">
            رقم الجوال / واتساب (للتواصل التجاري)
            <YafaPhonePrefixInput value={phone} onChange={setPhone} placeholder="77xxxxxxx" />
          </label>
          <label className="yafa-auth-label">
            كلمة المرور
            <YafaPasswordField value={password} onChange={setPassword} minLength={6} autoComplete="new-password" />
          </label>
          <button type="submit" className="yafa-auth-primary-btn" disabled={submitting}>
            {submitting ? <><span className="spinner" /> جارٍ إنشاء الحساب...</> : "إنشاء الحساب وإرسال رابط التحقق"}
          </button>
          <div className="yafa-auth-links-stack">
            <button type="button" className="yafa-auth-gold-link" onClick={() => route("/auth/owner-login")}>
              لديك حساب؟ دخول
            </button>
            <button type="button" className="yafa-auth-gold-link" onClick={() => route("/visitor/home")}>
              متابعة كزائر
            </button>
          </div>
        </form>
      )}
    </YafaAuthScreenFrame>
  );
}



function PortalGate({ portal, path }: { portal: "owner" | "admin"; path: string }) {
  const isOwner = portal === "owner";
  const isPublicLockedAdmin = !isOwner && IS_PUBLIC_APP_ONLY;
  const currentEmail = (auth.currentUser?.email || "").toLowerCase();
  const isUnverifiedOwnerUser = Boolean(
    isOwner &&
    auth.currentUser &&
    !auth.currentUser.emailVerified &&
    currentEmail &&
    !currentEmail.endsWith("@phone.yafaone.app") &&
    safeStorage.getItem("yafa-role") !== "admin",
  );
  const loginPath = isOwner ? `/auth/owner-login?return=${encodeURIComponent(path)}` : `/auth/admin-login?return=${encodeURIComponent(path)}`;
  return <main className="state-page" style={{ padding: "40px 20px", maxWidth: "480px", margin: "0 auto", textAlign: "center" }}>
    <div style={{ background: "rgba(199, 148, 44, 0.12)", color: "#c7942c", width: "64px", height: "64px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px auto" }}>
      <ShieldCheck style={{ width: "32px", height: "32px" }} />
    </div>
    <h1 style={{ fontSize: "1.4rem", fontWeight: 700, marginBottom: "8px" }}>
      {isPublicLockedAdmin
        ? "بوابة الإدارة غير متاحة في نسخة التطبيق"
        : isUnverifiedOwnerUser
          ? "يجب تأكيد البريد الإلكتروني أولاً"
          : isOwner
            ? "بوابة صاحب المنشأة محمية"
            : "بوابة الإدارة العامة محمية"}
    </h1>
    <p style={{ color: "#666", lineHeight: 1.6, marginBottom: "24px" }}>
      {isPublicLockedAdmin
        ? "لوحة الإدارة العامة مفصولة تماماً عن التطبيق العام ونسخة الأندرويد ومتاحة حصرياً عبر بوابة الويب الإدارية المحمية."
        : isUnverifiedOwnerUser
          ? `تم تسجيل حسابك (${currentEmail}) ولكن لم يتم تأكيد البريد الإلكتروني بعد. يرجى فتح رابط التحقق المرسل لبريدك قبل استخدام صلاحيات صاحب المنشأة.`
          : isOwner
            ? "للوصول إلى لوحة تحكم المنشأة وإدارة المنتجات والطلبات، يرجى تسجيل الدخول ببريد إلكتروني مؤكد."
            : "منطقة مخصصة للإدارة العامة للمنصة فقط. تتطلب صلاحيات وصول إدارية مؤكدة."}
    </p>
    <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "100%" }}>
      {!isPublicLockedAdmin && (
        <Button kind="gold" onClick={() => route(loginPath)}>
          <LockKeyhole /> {isUnverifiedOwnerUser ? "متابعة تأكيد البريد الإلكتروني" : isOwner ? "تسجيل دخول صاحب منشأة" : "تسجيل دخول الإدارة"}
        </Button>
      )}
      {isOwner && !isUnverifiedOwnerUser && <Button kind="outline" onClick={() => route("/owner/signup")}>
        <Store /> تسجيل حساب منشأة جديدة
      </Button>}
      <Button kind="ghost" onClick={() => route("/")}>
        <ChevronLeft /> العودة لبوابة الزائر الرئيسية
      </Button>
    </div>
  </main>;
}
function Unauthorized() { return <main className="state-page"><LockKeyhole /><h1>غير مصرح</h1><p>هذا المسار محمي بدور مختلف. التوجيه في المعاينة محلي فقط.</p><Button onClick={() => route("/")}>العودة إلى الدخول</Button></main>; }
function Empty({ title, action }: { title: string; action: () => void }) { return <div className="empty"><Box /><h3>{title}</h3><p>هذه حالة فارغة تجريبية.</p><Button kind="outline" onClick={action}>استعادة البيانات</Button></div>; }
function Loading() { return <div className="empty"><span className="spinner dark" /><h3>جارٍ التحميل...</h3></div>; }

function VisitorNotificationsPage() {
  const [notifications, setNotifications] = useState<AdminRecordItem[]>([]);
  const [orders, setOrders] = useState<any[]>([]);

  useEffect(() => {
    setNotifications(
      loadAdminSectionData("notifications").filter((n) => n.status === "نشط" || n.status === "معتمدة"),
    );
    try {
      setOrders(JSON.parse(safeStorage.getItem("yafa-orders") || "[]"));
    } catch {
      setOrders([]);
    }
    getDocs(collection(db, "notifications"))
      .then((snap) => {
        if (!snap.empty) {
          const cloud: AdminRecordItem[] = snap.docs.map((d) => {
            const data = d.data() as any;
            return {
              id: d.id,
              title: data.title || "إشعار",
              detail: data.detail || data.body || "",
              status: data.status || "نشط",
              date: data.date || "اليوم",
            };
          });
          setNotifications((prev) => {
            const map = new Map(prev.map((n) => [n.id, n]));
            cloud.forEach((n) => map.set(n.id, n));
            return Array.from(map.values()).filter((n) => n.status === "نشط" || n.status === "معتمدة");
          });
        }
      })
      .catch(() => {});
  }, []);

  return (
    <VisitorShell>
      <ScenicHero slotId="notifications_banner" title="الإشعارات" subtitle="آخر تحديثات الطلبات والعروض وأسعار الصرف" />
      <div className="panel" style={{ display: "grid", gap: "10px" }}>
        {orders.slice(0, 3).map((o) => (
          <div className="alert" key={o.id} style={{ cursor: "pointer" }} onClick={() => route("/visitor/orders")}>
            <Package />
            <div>
              <b>تحديث طلب #{o.id}</b>
              <div style={{ fontSize: "12px" }}>الحالة الحالية: {o.status} · الإجمالي: {Number(o.total || 0).toLocaleString()} ر.ي</div>
            </div>
          </div>
        ))}
        {notifications.length ? notifications.map((n) => (
          <div className="alert success" key={n.id}>
            <Bell />
            <div>
              <b>{n.title}</b>
              <div style={{ fontSize: "12px" }}>{n.detail}</div>
              <small style={{ fontSize: "11px", opacity: 0.75 }}>{n.date}</small>
            </div>
          </div>
        )) : (
          <div className="empty compact-empty">
            <Bell />
            <h3>لا توجد إشعارات جديدة</h3>
            <p>ستظهر هنا التنبيهات الرسمية والعروض المعتمدة.</p>
          </div>
        )}
      </div>
    </VisitorShell>
  );
}

const DEFAULT_PROFESSIONAL_SPECIALTIES = [
  "كهربائي",
  "سباك",
  "نجار",
  "حداد",
  "ميكانيكي",
  "دهان ومليس",
  "بناء ومقاولات",
  "فني تكييف وتبريد",
  "أخرى",
];

function VisitorProfessionalsPage() {
  const appImages = useAppImages();
  const banners = useActivityBanners();
  const profBanner = resolveSlotPrimaryImage(
    appImages,
    "activity_banner_professionals",
    banners.professionals || "/assets/activity-banners/maintenance.jpg",
  );
  const defaultAvatar = resolveSlotPrimaryImage(
    appImages,
    "professionals_default_avatar",
    resolveSlotPrimaryImage(appImages, "activity_card_professionals", "/assets/aistudio/file_000000009dfc8210a5ae82f9f4fd9107_aff3db0e.png"),
  );

  const [selectedSpecialty, setSelectedSpecialty] = useState<string>("الكل");
  const [selectedDistrict, setSelectedDistrict] = useState<string>("الكل");
  const [searchText, setSearchText] = useState<string>("");
  const [cloudPros, setCloudPros] = useState<any[]>([]);
  const [loadingPros, setLoadingPros] = useState<boolean>(true);
  const [registerOpen, setRegisterOpen] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const [fullName, setFullName] = useState("");
  const [specialty, setSpecialty] = useState(DEFAULT_PROFESSIONAL_SPECIALTIES[0]);
  const [customSpecialty, setCustomSpecialty] = useState("");
  const [phone, setPhone] = useState("");
  const [district, setDistrict] = useState(yafaDistricts[0]);
  const [workLocation, setWorkLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string>("");

  const loadLocalPros = (): any[] => {
    try {
      return JSON.parse(safeStorage.getItem("yafa-professionals-local") || "[]");
    } catch {
      return [];
    }
  };

  useEffect(() => {
    let active = true;
    setLoadingPros(true);
    getDocs(query(collection(db, "professionals"), where("approved", "==", true)))
      .then((snap) => {
        if (!active) return;
        setCloudPros(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingPros(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const allProfessionals = useMemo(() => {
    const localOwn = loadLocalPros();
    const map = new Map<string, any>();
    [...cloudPros, ...localOwn].forEach((p) => {
      if (p && p.id) map.set(String(p.id), p);
    });
    return Array.from(map.values());
  }, [cloudPros]);

  const specialtyOptions = useMemo(() => {
    const dynamic = allProfessionals
      .map((p) => String(p.specialty || "").trim())
      .filter(Boolean);
    return Array.from(new Set([...DEFAULT_PROFESSIONAL_SPECIALTIES, ...dynamic]));
  }, [allProfessionals]);

  const filteredProfessionals = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allProfessionals.filter((pro) => {
      const isVisible = pro.approved === true || pro.localPending === true;
      if (!isVisible) return false;
      const matchesSpecialty =
        selectedSpecialty === "الكل" || String(pro.specialty || "").trim() === selectedSpecialty;
      const matchesDistrict =
        selectedDistrict === "الكل" || String(pro.district || "").trim() === selectedDistrict;
      const matchesSearch =
        !q ||
        String(pro.name || "").toLowerCase().includes(q) ||
        String(pro.specialty || "").toLowerCase().includes(q) ||
        String(pro.workLocation || "").toLowerCase().includes(q);
      return matchesSpecialty && matchesDistrict && matchesSearch;
    });
  }, [allProfessionals, selectedSpecialty, selectedDistrict, searchText]);

  const handleSubmitProfessional = async (e: FormEvent) => {
    e.preventDefault();
    const finalSpecialty = specialty === "أخرى" && customSpecialty.trim() ? customSpecialty.trim() : specialty;
    const cleanPhone = phone.replace(/\s+/g, "");
    if (!fullName.trim() || !finalSpecialty || !cleanPhone || !workLocation.trim()) {
      return toastMessage("يرجى إكمال الاسم والمهنة ورقم الجوال وموقع العمل");
    }
    if (!/^[0-9+]{7,15}$/.test(cleanPhone)) {
      return toastMessage("أدخل رقم جوال صحيحاً");
    }

    setSubmitting(true);
    const profId = `PRO-${Date.now().toString().slice(-6)}`;
    try {
      let avatarUrl = defaultAvatar;
      if (photoFile) {
        const up = await uploadImageWithFallback(photoFile, `professionals/${profId}/avatar_${Date.now()}.webp`);
        avatarUrl = up.url;
      }

      const cloudImageUrl =
        avatarUrl && avatarUrl.length <= 2000 && !avatarUrl.startsWith("data:")
          ? avatarUrl
          : defaultAvatar;

      const record = {
        id: profId,
        name: fullName.trim(),
        specialty: finalSpecialty,
        phone: cleanPhone,
        district,
        workLocation: workLocation.trim(),
        notes: notes.trim(),
        image: cloudImageUrl,
        approved: false,
        active: true,
        status: "قيد المراجعة",
        ownerId: auth.currentUser?.uid || "guest",
        createdAt: new Date().toISOString(),
      };

      await setDoc(doc(db, "professionals", profId), record).catch((err) =>
        logFirestoreError(err, OperationType.CREATE, `professionals/${profId}`),
      );

      const currentLocal = loadLocalPros();
      safeStorage.setItem(
        "yafa-professionals-local",
        JSON.stringify([{ ...record, image: avatarUrl, localPending: true }, ...currentLocal]),
      );

      const adminProfs = loadAdminSectionData("professionals");
      saveAdminSectionData("professionals", [
        {
          id: profId,
          title: `${record.name} — ${record.specialty}`,
          detail: `${record.district} · ${record.workLocation} · جوال: ${record.phone}`,
          status: "قيد المراجعة",
          date: new Intl.DateTimeFormat("ar-YE", { dateStyle: "medium" }).format(new Date()),
        },
        ...adminProfs,
      ]);

      toastMessage("تم تسجيل بياناتك بنجاح! ستظهر للجميع بعد اعتماد الإدارة.");
      setFullName("");
      setCustomSpecialty("");
      setPhone("");
      setWorkLocation("");
      setNotes("");
      setPhotoFile(null);
      setPhotoPreview("");
      setRegisterOpen(false);
    } catch (err: any) {
      toastMessage(err?.message || "تعذر إرسال الطلب");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <VisitorShell>
      <div className="panel" style={{ display: "grid", gap: "10px", marginBottom: "12px", marginTop: "12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <div>
            <b style={{ color: "var(--forest)", fontSize: "14px", display: "block" }}>تصفية حسب التخصص والمديرية</b>
            <small style={{ color: "#666", fontSize: "11px" }}>اختر التخصص لتحديث القائمة تلقائياً، أو سجّل مهنتك مجاناً</small>
          </div>
          <Button kind="gold" onClick={() => setRegisterOpen(true)}>
            <Plus /> سجّل مهنتك مجاناً
          </Button>
        </div>

        <div className="form-grid" style={{ alignItems: "end" }}>
          <label>
            التخصص / المهنة
            <select
              aria-label="تصفية حسب التخصص"
              value={selectedSpecialty}
              onChange={(e) => setSelectedSpecialty(e.target.value)}
            >
              <option value="الكل">جميع التخصصات</option>
              {specialtyOptions.map((spec) => (
                <option key={spec} value={spec}>
                  {spec}
                </option>
              ))}
            </select>
          </label>

          <label>
            المديرية
            <select
              aria-label="تصفية حسب المديرية"
              value={selectedDistrict}
              onChange={(e) => setSelectedDistrict(e.target.value)}
            >
              <option value="الكل">كل مديريات يافع</option>
              {yafaDistricts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="search-row" style={{ margin: 0 }}>
          <Search />
          <input
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="ابحث بالاسم أو المهنة أو موقع العمل..."
          />
        </div>
      </div>

      {loadingPros && filteredProfessionals.length === 0 ? (
        <Loading />
      ) : filteredProfessionals.length > 0 ? (
        <div className="store-grid">
          {filteredProfessionals.map((pro) => (
            <article className="store-card" key={pro.id}>
              <img
                src={pro.image || defaultAvatar}
                alt={pro.name}
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = defaultAvatar;
                }}
              />
              <div>
                <span className="store-card-tag">
                  {pro.localPending && !pro.approved ? "قيد المراجعة" : pro.specialty}
                </span>
                <h3>{pro.name}</h3>
                <p>
                  <Wrench /> {pro.specialty}
                </p>
                <p>
                  <MapPin /> {pro.district} · {pro.workLocation}
                </p>
                {pro.notes && <small style={{ display: "block", color: "#555", marginBottom: "6px" }}>{pro.notes}</small>}
                <div className="card-actions">
                  <Button
                    kind="gold"
                    onClick={() =>
                      route(
                        `https://wa.me/967${String(pro.phone).replace(/^0+/, "")}?text=${encodeURIComponent(
                          `السلام عليكم ${pro.name}، تواصلت معك عبر قسم أصحاب المهن في تطبيق يافع ون بخصوص (${pro.specialty}).`,
                        )}`,
                      )
                    }
                  >
                    <MessageCircle /> واتساب
                  </Button>
                  <Button kind="outline" onClick={() => route(`tel:${pro.phone}`)}>
                    <Phone /> اتصال
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="panel" style={{ textAlign: "center", padding: "32px 16px" }}>
          <Wrench style={{ width: 38, height: 38, color: "var(--gold)", margin: "0 auto 10px" }} />
          <h3 style={{ margin: "0 0 6px", color: "var(--forest)" }}>لا يوجد مسجلون حالياً في هذا التخصص</h3>
          <p style={{ color: "#666", fontSize: "13px", margin: "0 auto 16px" }}>
            كن أول من يضيف مهنته في هذا التخصص أو غيّر معايير التصفية أعلاه.
          </p>
          <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap" }}>
            <Button
              kind="outline"
              onClick={() => {
                setSelectedSpecialty("الكل");
                setSelectedDistrict("الكل");
                setSearchText("");
              }}
            >
              عرض جميع التخصصات
            </Button>
            <Button kind="gold" onClick={() => setRegisterOpen(true)}>
              <Plus /> سجّل مهنتك الآن
            </Button>
          </div>
        </div>
      )}

      {registerOpen && (
        <Modal title="تسجيل صاحب مهنة مجاناً" close={() => setRegisterOpen(false)}>
          <form className="form-panel" onSubmit={handleSubmitProfessional}>
            <label>
              الاسم الكامل *
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: علي أحمد اليافعي"
                required
              />
            </label>
            <div className="form-grid">
              <label>
                المهنة / التخصص *
                <select value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
                  {DEFAULT_PROFESSIONAL_SPECIALTIES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                المديرية *
                <select value={district} onChange={(e) => setDistrict(e.target.value)}>
                  {yafaDistricts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {specialty === "أخرى" && (
              <label>
                اكتب تخصصك *
                <input
                  value={customSpecialty}
                  onChange={(e) => setCustomSpecialty(e.target.value)}
                  placeholder="مثال: فني طاقة شمسية"
                  required
                />
              </label>
            )}
            <div className="form-grid">
              <label>
                رقم الجوال / واتساب *
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="77xxxxxxx"
                  required
                />
              </label>
              <label>
                موقع العمل *
                <input
                  value={workLocation}
                  onChange={(e) => setWorkLocation(e.target.value)}
                  placeholder="مثال: سوق لبعوس العام"
                  required
                />
              </label>
            </div>
            <label>
              وصف مختصر للخدمة والخبرة (اختياري)
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: تركيب وصيانة الأنظمة الشمسية والكهربائية..."
              />
            </label>
            <label className="upload">
              <Upload />
              <b>صورة شخصية أو صورة العمل (اختياري)</b>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  const sig = await validateImageFileSignature(f, 15_000_000);
                  if (!sig.valid) return toastMessage(sig.error);
                  setPhotoFile(f);
                  setPhotoPreview(URL.createObjectURL(f));
                }}
              />
            </label>
            {photoPreview && <img className="upload-preview" src={photoPreview} alt="معاينة الصورة" />}
            <Button type="submit" kind="gold" disabled={submitting}>
              <Check /> {submitting ? "جارٍ الإرسال..." : "إرسال الطلب للاعتماد"}
            </Button>
          </form>
        </Modal>
      )}
    </VisitorShell>
  );
}

export default function App({
  AdminWorkspace,
}: {
  AdminWorkspace?: ComponentType<AdminWorkspaceProps>;
} = {}) {
  const [mounted, setMounted] = useState(false);
  const [path, setPath] = useState("/");
  const [role, setRole] = useState<Role>(null);
  const [showSplash, setShowSplash] = useState(false);
  const [reviewParamsState, setReviewParamsState] = useState<{ isReviewFrame: boolean; reviewRole: Role | null; token: string }>({
    isReviewFrame: false,
    reviewRole: null,
    token: "",
  });

  useEffect(() => {
    setMounted(true);
    const raw = window.location.hash && window.location.hash.startsWith("#/")
      ? window.location.hash.slice(1)
      : window.location.pathname;
    setPath(normalizeAppPath(raw));
    const storedRole = (safeStorage.getItem("yafa-role") as Role) || null;
    setRole(storedRole);

    const searchStr = window.location.search;
    const reviewParams = new URLSearchParams(searchStr);
    const reviewToken = reviewParams.get("reviewToken");
    const isEmbeddedIframe = window.self !== window.top;
    const isReviewFrame = Boolean(reviewToken) && isEmbeddedIframe;
    const reviewRole = isReviewFrame ? (reviewParams.get("reviewRole") as Role) : null;
    setReviewParamsState({ isReviewFrame, reviewRole, token: reviewToken || "" });

    try {
      if (!isReviewFrame && !safeSession.getItem("yafa_splash_shown")) {
        safeSession.setItem("yafa_splash_shown", "1");
        setShowSplash(true);
      }
    } catch {}
  }, []);

  const [sessionVerifiedAdmin, setSessionVerifiedAdmin] = useState(false);
  const [sessionVerifiedOwner, setSessionVerifiedOwner] = useState(false);
  const [fbAuthTick, setFbAuthTick] = useState(0);

  useEffect(() => {
    setPersistence(auth, browserLocalPersistence).catch(() => {});
    const unsub = onAuthStateChanged(auth, () => {
      setFbAuthTick((n) => n + 1);
    });
    const onOwnerVerified = (e: Event) => {
      const verified = Boolean((e as CustomEvent<boolean>).detail);
      setSessionVerifiedOwner(verified);
    };
    window.addEventListener("yafa-owner-verified", onOwnerVerified);
    return () => {
      unsub();
      window.removeEventListener("yafa-owner-verified", onOwnerVerified);
    };
  }, []);

  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;

    const verifySession = async () => {
      try {
        if (typeof auth.authStateReady === "function") {
          await auth.authStateReady();
        }
      } catch {}

      try {
        const res = await fetch(getApiUrl("/api/session"), { credentials: "include" });
        const json = res.ok ? await readApiJson(res) : null;
        if (cancelled) return;

        if (!json || !json.authenticated) {
          // Restore persisted Firebase admin OR email-verified Firebase owner session across server restarts / Android APK launches
          if (auth.currentUser) {
            const fbCheck = await verifyFirebaseAdminAuthority();
            if (fbCheck.isAdmin && fbCheck.email && !IS_PUBLIC_APP_ONLY) {
              const idToken = await auth.currentUser.getIdToken(true).catch(() => "");
              if (idToken) {
                const syncRes = await fetch(getApiUrl("/api/session"), {
                  method: "POST",
                  headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
                  credentials: "include",
                  body: JSON.stringify({
                    role: "admin",
                    email: fbCheck.email,
                    firebaseIdToken: idToken,
                  }),
                });
                const syncJson = await readApiJson(syncRes);
                if (!cancelled && syncRes.ok && syncJson?.success) {
                  await syncAdminFirestoreIdentity();
                  setSessionVerifiedAdmin(true);
                  setSessionVerifiedOwner(false);
                  setRole("admin");
                  safeStorage.setItem("yafa-role", "admin");
                  if (typeof document !== "undefined") {
                    document.cookie = "yafa-role=admin; path=/; max-age=2592000; SameSite=Lax";
                  }
                  return;
                }
              }
            }

            await auth.currentUser.reload().catch(() => {});
            const currentFb = auth.currentUser;
            const fbEmail = (currentFb?.email || "").toLowerCase();
            if (
              currentFb &&
              currentFb.emailVerified &&
              fbEmail &&
              !fbEmail.endsWith("@phone.yafaone.app") &&
              !fbCheck.isAdmin
            ) {
              let userRoleInFirestore = "owner";
              try {
                const uSnap = await getDoc(doc(db, "users", currentFb.uid));
                if (uSnap.exists() && (uSnap.data() as any)?.role) {
                  userRoleInFirestore = String((uSnap.data() as any).role);
                }
              } catch {}

              if (userRoleInFirestore !== "customer") {
                try {
                  await finalizeVerifiedOwnerSession(currentFb, (r) => {
                    if (!cancelled) setRole(r);
                  });
                  if (!cancelled) {
                    setSessionVerifiedAdmin(false);
                    setSessionVerifiedOwner(true);
                  }
                  return;
                } catch {}
              }
            }
          }

          if (!cancelled) {
            setSessionVerifiedAdmin(false);
            setSessionVerifiedOwner(false);
            if (role === "owner" || role === "admin") {
              setRole(null);
              safeStorage.removeItem("yafa-role");
            }
          }
          return;
        }

        const serverRole = json.role;
        if (serverRole === "admin") {
          if (IS_PUBLIC_APP_ONLY) {
            if (!cancelled) {
              setSessionVerifiedAdmin(false);
              setSessionVerifiedOwner(false);
              setRole(null);
              safeStorage.removeItem("yafa-role");
            }
            return;
          }
          let verified = false;
          if (auth.currentUser) {
            const fbCheck = await verifyFirebaseAdminAuthority();
            verified = fbCheck.isAdmin && json.emailVerified !== false;
            if (verified) {
              await syncAdminFirestoreIdentity();
            }
          } else {
            verified =
              json.emailVerified === true &&
              (json.authMethod === "firebase" || json.authMethod === "payload");
          }
          if (!cancelled) {
            setSessionVerifiedAdmin(verified);
            setSessionVerifiedOwner(false);
            if (verified) {
              setRole("admin");
              safeStorage.setItem("yafa-role", "admin");
            } else {
              setRole(null);
              safeStorage.removeItem("yafa-role");
            }
          }
        } else if (serverRole === "owner") {
          const emailVerifiedOnServer = json.emailVerified === true;
          const firebaseMismatchUnverified = Boolean(auth.currentUser && !auth.currentUser.emailVerified);
          if (!emailVerifiedOnServer || firebaseMismatchUnverified) {
            setSessionVerifiedAdmin(false);
            setSessionVerifiedOwner(false);
            setRole(null);
            safeStorage.removeItem("yafa-role");
            await fetch(getApiUrl("/api/session"), { method: "DELETE", credentials: "include" }).catch(() => {});
          } else {
            setSessionVerifiedAdmin(false);
            setSessionVerifiedOwner(true);
            setRole("owner");
            safeStorage.setItem("yafa-role", "owner");
            if (json.email) safeStorage.setItem("yafa-user-email", json.email);
            if (json.phone) safeStorage.setItem("yafa-owner-phone", json.phone);
            if (json.name) safeStorage.setItem("yafa-draft-owner-name", json.name);
          }
        } else if (serverRole === "visitor") {
          setSessionVerifiedAdmin(false);
          setSessionVerifiedOwner(false);
          if (json.phone) {
            safeStorage.setItem("yafa-visitor-auth", json.phone);
            safeStorage.setItem("yafa-customer-phone", json.phone);
          }
          if (json.name) safeStorage.setItem("yafa-customer-name", json.name);
          if (role === "owner" || role === "admin") {
            setRole(null);
            safeStorage.removeItem("yafa-role");
          }
        } else {
          setSessionVerifiedAdmin(false);
          setSessionVerifiedOwner(false);
          if (role === "owner" || role === "admin") {
            setRole(null);
            safeStorage.removeItem("yafa-role");
          }
        }
      } catch {
        if (!cancelled) {
          setSessionVerifiedAdmin(false);
          setSessionVerifiedOwner(false);
        }
      }
    };

    void verifySession();
    return () => {
      cancelled = true;
    };
  }, [mounted, role, fbAuthTick]);

  const effectiveRole = role;

  useEffect(() => {
    const handler = () => {
      if (typeof window !== "undefined") {
        const raw = window.location.hash && window.location.hash.startsWith("#/")
          ? window.location.hash.slice(1)
          : window.location.pathname;
        const current = normalizeAppPath(raw);
        setPath(current);
        const storedRole = (safeStorage.getItem("yafa-role") as Role) || null;
        if (storedRole !== role) setRole(storedRole);
      }
    };
    window.addEventListener("popstate", handler);
    window.addEventListener("hashchange", handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener("popstate", handler);
      window.removeEventListener("hashchange", handler);
      window.removeEventListener("storage", handler);
    };
  }, [role]);

  useEffect(() => {
    if (!showSplash) return;
    const timer = window.setTimeout(() => setShowSplash(false), 900);
    return () => window.clearTimeout(timer);
  }, [showSplash]);

  const content = useMemo(() => {
    const cleanPath = normalizeAppPath(path);

    if (cleanPath === "/" || cleanPath === "/index.html") return <VisitorHome />;
    if (cleanPath === "/visitor/home") return <VisitorHome />;
    if (cleanPath === "/review-board") {
      if (IS_PUBLIC_APP_ONLY || !AdminWorkspace || effectiveRole !== "admin" || !sessionVerifiedAdmin) {
        return <PortalGate portal="admin" path={cleanPath} />;
      }
      return (
        <Suspense fallback={<Loading />}>
          <AdminWorkspace mode="review-board" setRole={setRole} />
        </Suspense>
      );
    }
    if (cleanPath === "/entry") return <Entry />;
    if (cleanPath === "/audit") {
      if (IS_PUBLIC_APP_ONLY || !AdminWorkspace || effectiveRole !== "admin" || !sessionVerifiedAdmin) {
        return <PortalGate portal="admin" path={cleanPath} />;
      }
      return (
        <Suspense fallback={<Loading />}>
          <AdminWorkspace mode="audit" setRole={setRole} />
        </Suspense>
      );
    }
    if (cleanPath === "/auth/visitor-login") return <VisitorLoginPrompt setRole={setRole} />;
    if (cleanPath === "/auth/owner-login") return <Auth kind="owner" setRole={setRole} />;
    if (cleanPath === "/auth/admin-login") {
      if (IS_PUBLIC_APP_ONLY || !AdminWorkspace) return <PortalGate portal="admin" path={cleanPath} />;
      return <Auth kind="admin" setRole={setRole} />;
    }
    if (cleanPath === "/owner/signup") return <SignupFlow setRole={setRole} />;
    if (cleanPath.startsWith("/owner/") && (effectiveRole !== "owner" || !sessionVerifiedOwner)) {
      return <PortalGate portal="owner" path={cleanPath} />;
    }
    if (cleanPath === "/owner/establishment") return <OwnerDashboard setRole={setRole} />;
    if (cleanPath === "/owner/submitted") return <OwnerDashboard setRole={setRole} />;
    if (cleanPath === "/admin" || cleanPath === "/admin/") {
      if (IS_PUBLIC_APP_ONLY || !AdminWorkspace || effectiveRole !== "admin" || !sessionVerifiedAdmin) {
        return <PortalGate portal="admin" path="/admin/dashboard" />;
      }
      return (
        <Suspense fallback={<Loading />}>
          <AdminWorkspace mode="section" adminType="dashboard" setRole={setRole} />
        </Suspense>
      );
    }
    if (cleanPath.startsWith("/admin/") && (IS_PUBLIC_APP_ONLY || !AdminWorkspace || effectiveRole !== "admin" || !sessionVerifiedAdmin)) {
      return <PortalGate portal="admin" path={cleanPath} />;
    }
    if (cleanPath === "/visitor/share") return <ShareEarn />;
    if (cleanPath === "/visitor/fuel") return <FuelPage />;
    if (cleanPath === "/visitor/exchange-rates") return <ExchangeRatesPage />;
    if (cleanPath === "/visitor/remittance") return <RemittancePage />;
    if (cleanPath === "/visitor/professionals") return <VisitorProfessionalsPage />;
    if (cleanPath === "/visitor/used") return <UsedMarketplace />;
    if (cleanPath === "/visitor/used/new") return <UsedMarketplace create />;
    if (cleanPath === "/visitor/search") return <SearchPage />;
    if (cleanPath === "/visitor/chats") return <VisitorChats />;
    if (cleanPath === "/visitor/cart" || cleanPath === "/visitor/orders" || cleanPath === "/visitor/favorites") {
      return <CartLike type={cleanPath.split("/").pop() as "cart" | "orders" | "favorites"} />;
    }
    if (cleanPath.startsWith("/visitor/store/")) return <VisitorDetail kind="store" currentPath={cleanPath} />;
    if (cleanPath.startsWith("/visitor/product/")) return <VisitorDetail kind="product" currentPath={cleanPath} />;
    const visitorType = cleanPath.match(/^\/visitor\/([^/]+)$/)?.[1];
    if (visitorType && categoryCopy[visitorType]) return <VisitorCategory type={visitorType} />;
    if (cleanPath === "/visitor/notifications") return <VisitorNotificationsPage />;
    if (cleanPath === "/owner/dashboard") return <OwnerDashboard setRole={setRole} />;
    if (cleanPath === "/owner/products") return <OwnerProducts setRole={setRole} />;
    if (cleanPath.startsWith("/owner/product/new")) return <ProductForm setRole={setRole} />;
    if (cleanPath === "/owner/setup") return <OwnerSetup setRole={setRole} />;
    if (cleanPath === "/owner/sections") return <OwnerSections setRole={setRole} />;
    if (cleanPath === "/owner/share") return <OwnerShare setRole={setRole} />;
    if (cleanPath === "/owner/orders") return <OwnerOrders setRole={setRole} />;
    if (cleanPath === "/owner/chats") return <OwnerChats setRole={setRole} />;
    if (cleanPath === "/owner/ads") return <OwnerDashboard setRole={setRole} />;
    if (cleanPath === "/owner/reports") return <OwnerReports setRole={setRole} />;
    if (cleanPath === "/owner/preview") return <OwnerPreview />;
    if (cleanPath === "/admin/app-images" && AdminWorkspace && !IS_PUBLIC_APP_ONLY) {
      return (
        <Suspense fallback={<Loading />}>
          <AdminWorkspace mode="app-images" setRole={setRole} />
        </Suspense>
      );
    }
    if (cleanPath === "/admin/appearance" && AdminWorkspace && !IS_PUBLIC_APP_ONLY) {
      return (
        <Suspense fallback={<Loading />}>
          <AdminWorkspace mode="appearance" setRole={setRole} />
        </Suspense>
      );
    }
    const adminType = cleanPath.match(/^\/admin\/([^/]+)$/)?.[1];
    if (adminType && ADMIN_SECTION_KEYS.has(adminType) && AdminWorkspace && !IS_PUBLIC_APP_ONLY) {
      return (
        <Suspense fallback={<Loading />}>
          <AdminWorkspace mode="section" adminType={adminType} setRole={setRole} />
        </Suspense>
      );
    }
    return <main className="state-page" style={{ padding: "40px 20px", maxWidth: "480px", margin: "0 auto", textAlign: "center" }}>
      <div style={{ background: "rgba(199, 148, 44, 0.12)", color: "#c7942c", width: "64px", height: "64px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px auto" }}>
        <AlertTriangle style={{ width: "32px", height: "32px" }} />
      </div>
      <h1 style={{ fontSize: "1.4rem", fontWeight: 700, marginBottom: "8px" }}>الصفحة غير موجودة</h1>
      <p style={{ color: "#666", lineHeight: 1.6, marginBottom: "24px" }}>المسار المطلوب غير متوفر أو ربما تم نقله. يمكنك العودة إلى إحدى البوابات الرئيسية أدناه.</p>
      <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "100%" }}>
        <Button kind="gold" onClick={() => route("/")}>العودة لبوابة الزائر الرئيسية</Button>
        <Button kind="outline" onClick={() => route("/owner/dashboard")}>بوابة صاحب المنشأة</Button>
      </div>
    </main>;
  }, [path, role, effectiveRole, sessionVerifiedAdmin, sessionVerifiedOwner, AdminWorkspace]);

  const appImages = useAppImages();
  const splashIconUrl = resolveSlotPrimaryImage(appImages, "splash_icon", "/icons/icon-512.png");

  return <div dir="rtl" style={{ color: green }}>{showSplash && <div className="web-splash" role="status" aria-label="جاري تشغيل يافع ون"><img src={splashIconUrl} alt="يافع ون | YAFA ONE" /><span>يافع ون | YAFA ONE</span></div>}{content}<Toast />{!IS_PUBLIC_APP_ONLY && effectiveRole === "admin" && sessionVerifiedAdmin && !reviewParamsState.isReviewFrame && path !== "/review-board" && <><button className="audit-link" onClick={() => route("/audit")}>خريطة 40 شاشة</button><button className="review-board-link" onClick={() => route("/review-board")}>لوحة الصفحات</button></>}</div>;
}
