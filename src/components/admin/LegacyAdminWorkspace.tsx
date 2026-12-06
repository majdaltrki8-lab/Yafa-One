'use client'

import React, { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bell,
  Box,
  Car,
  Check,
  ChevronDown,
  ChevronLeft,
  CircleDollarSign,
  ClipboardList,
  Crown,
  Download,
  Eye,
  EyeOff,
  FileText,
  Gift,
  Grid2X2,
  Home,
  Image,
  Landmark,
  LockKeyhole,
  LogOut,
  MapPin,
  Megaphone,
  MessageCircle,
  Package,
  Palette,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Store,
  Trash2,
  Upload,
  UserRound,
  UsersRound,
  Wrench,
  X,
} from "lucide-react";
import { onAuthStateChanged } from "firebase/auth";
import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, setDoc } from "firebase/firestore";
import AppearanceManager from "@/components/admin/AppearanceManager";
import AppImageManager from "@/components/admin/AppImageManager";
import {
  compressImageFileToBlob,
  persistAppImageSlot,
  resolveSlotPrimaryImage,
  safeDeleteStorageObjectIfUnused,
  uploadAdminStorageFile,
  useAppImages,
  verifyFirebaseAdminAuthority,
  type AppImageEntry,
} from "@/lib/appImages";
import { auth, db, logFirestoreError, OperationType } from "@/lib/firebase";
import { validateImageFileSignature } from "@/lib/upload-security";
import {
  activityBannerStorageKey,
  activityImageStorageKey,
  Button,
  carouselStorageKey,
  clearServerAndFirebaseSession,
  DEFAULT_EXCHANGE_RATES,
  defaultCarouselAds,
  exchangeRateStorageKey,
  getApiUrl,
  hero,
  homeActivities,
  initialCitiesList,
  isValidApprovedRateDoc,
  loadActivityBanners,
  loadActivityImages,
  loadAdminCities,
  loadAdminSectionData,
  loadExchangeRates,
  loadPublishedAds,
  Modal,
  readApiJson,
  recordAdminAudit,
  route,
  safeAdRoutes,
  safeStorage,
  saveAdminCities,
  saveAdminSectionData,
  Stat,
  toastMessage,
  TopBar,
  type AdminAuditEntry,
  type AdminRecordItem,
  type CarouselAd,
  type CityItem,
  type ExchangeRateData,
  type Role,
} from "@/lib/legacy-shared";

interface SecurityAuditItem {
  id: string;
  timestamp: string;
  eventType?: string;
  type?: string;
  severity?: string;
  method?: string;
  status?: number;
  ip: string;
  path: string;
  actor?: string;
  actorEmail?: string;
  role?: string;
  detail: string;
}

const defaultAdminSectionsData: Record<string, AdminRecordItem[]> = {
  establishments: [
    { id: "EST-101", title: "عسل يافع الطبيعي", detail: "لبعوس · منتجات غذائية وعسل", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "EST-102", title: "مطعم القمة السياحي", detail: "رصد · مأكولات ومقاهي", status: "قيد المراجعة", date: "23 أكتوبر 2026" },
    { id: "EST-103", title: "تقنية يافع للإلكترونيات", detail: "الحد · جوالات وأجهزة", status: "نشط", date: "22 أكتوبر 2026" },
    { id: "EST-104", title: "أناقة يافع للملابس", detail: "يهر · ملابس وأقمشة", status: "نشط", date: "20 أكتوبر 2026" },
    { id: "EST-105", title: "مواد بناء السعدي", detail: "المفلحي · مواد بناء وأدوات", status: "متوقف", date: "18 أكتوبر 2026" },
  ],
  users: [
    { id: "USR-01", title: "ماجد التركي", detail: "مدير عام النظام · Super Admin", status: "نشط", date: "دائم" },
    { id: "USR-02", title: "أحمد صالح اليافعي", detail: "صاحب متجر", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "USR-03", title: "منى علي القعيطي", detail: "زائر معتمد", status: "نشط", date: "23 أكتوبر 2026" },
    { id: "USR-04", title: "خالد سالم النقيب", detail: "طلب منشأة جديد", status: "معلق", date: "21 أكتوبر 2026" },
    { id: "USR-05", title: "ياسر فضل المشوشي", detail: "مشرف محتوى محلي", status: "نشط", date: "19 أكتوبر 2026" },
  ],
  categories: [
    { id: "CAT-01", title: "المطاعم والمقاهي", detail: "16 منشأة · ترتيب: 1", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "CAT-02", title: "التموينات والمواد الغذائية", detail: "32 منشأة · ترتيب: 2", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "CAT-03", title: "الملابس والأحذية", detail: "24 منشأة · ترتيب: 3", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "CAT-04", title: "الجوالات والإلكترونيات", detail: "18 منشأة · ترتيب: 4", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "CAT-05", title: "مواد البناء والألمنيوم", detail: "21 منشأة · ترتيب: 5", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "CAT-06", title: "السيارات والعقارات", detail: "45 إعلاناً · ترتيب: 6", status: "نشط", date: "24 أكتوبر 2026" },
  ],
  products: [
    { id: "PRD-201", title: "عسل سدر دوعني يافعي فاخر", detail: "عسل يافع · 12,000 ر.ي · مخزون 45", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "PRD-202", title: "بن يافعي قمة أصيل محمص", detail: "قهوة يافع · 6,500 ر.ي · مخزون 80", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "PRD-203", title: "هاتف ذكي بضمان سنة", detail: "تقنية يافع · 425,000 ر.ي · مخزون 12", status: "نشط", date: "23 أكتوبر 2026" },
    { id: "PRD-204", title: "طقم ألمنيوم دبل جلاس", detail: "ورشة الأمل · 85,000 ر.ي · مخزون 10", status: "نشط", date: "22 أكتوبر 2026" },
  ],
  orders: [
    { id: "ORD-1068", title: "طلب تموينات وسلة منزلية", detail: "متجر القمة · العميل: منى علي · 97,000 ر.ي", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "ORD-1067", title: "طلب عسل سدر ملكي", detail: "عسل يافع · العميل: عبد الرحمن · 24,000 ر.ي", status: "قيد المراجعة", date: "24 أكتوبر 2026" },
    { id: "ORD-1066", title: "طلب أجهزة وملحقات", detail: "تقنية يافع · العميل: طارق · 15,000 ر.ي", status: "متوقف", date: "23 أكتوبر 2026" },
  ],
  ads: [
    { id: "AD-01", title: "حملة موسم عسل السدر الطبيعي", detail: "الرئيسية · مدة 24 ساعة · بنر ذهبي", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "AD-02", title: "عروض البن اليافعي الفاخر", detail: "قسم الغذاء · مدة 7 أيام", status: "نشط", date: "23 أكتوبر 2026" },
    { id: "AD-03", title: "تخفيضات مواد البناء والدهانات", detail: "قسم مواد البناء · ينتهي قريباً", status: "متوقف", date: "21 أكتوبر 2026" },
  ],
  notifications: [
    { id: "NOTIF-01", title: "تحديث أسعار الصرف الرسمية", detail: "تم اعتماد أسعار سوق عدن: SAR 411/413, USD 1568/1579", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "NOTIF-02", title: "اعتماد 3 متاجر جديدة في لبعوس ورصد", detail: "تمت مراجعة المنشآت وتفعيل ظهورها للزوار", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "NOTIF-03", title: "تذكير: عمولة المنصة 0% لجميع الطلبات", detail: "إشعار عام لجميع أصحاب المنشآت في يافع ون", status: "نشط", date: "22 أكتوبر 2026" },
  ],
  payments: [
    { id: "PAY-01", title: "سياسة عمولة المنصة", detail: "النسبة: 0% · استقطاع: 0 ريال يمني", status: "نشط", date: "دائم" },
    { id: "PAY-02", title: "الدفع عند الاستلام (نقدي)", detail: "متاح لجميع المتاجر والطلبات في يافع", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "PAY-03", title: "التحويل المالي المباشر عبر الصرافة", detail: "الكريمي / النجم / العمقي / بنك القطيبي", status: "نشط", date: "24 أكتوبر 2026" },
  ],
  used: [
    { id: "USD-01", title: "هاتف آيفون 13 برو مستعمل نظيف", detail: "لبعوس · السعر: 290,000 ر.ي · معتمد", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "USD-02", title: "طقم كنب مجلس عربي فاخر", detail: "رصد · السعر: 180,000 ر.ي · قيد الفحص", status: "قيد المراجعة", date: "24 أكتوبر 2026" },
    { id: "USD-03", title: "ماكينة لحام كهربائية مستعملة", detail: "الحد · السعر: 50,000 ر.ي · معتمد", status: "نشط", date: "23 أكتوبر 2026" },
  ],
  vehicles: [
    { id: "VEH-01", title: "تويوتا لاندكروزر شاص 2022", detail: "معرض يافع للسيارات · وارد بازرعة · نظيف", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "VEH-02", title: "أرض سكنية تجارية على الشارع العام", detail: "لبعوس · مساحة 6 قصب · بصيرة شرعية", status: "نشط", date: "23 أكتوبر 2026" },
    { id: "VEH-03", title: "هايلوكس غمارتين دبل 2020", detail: "معرض رصد · فحص كامل", status: "نشط", date: "22 أكتوبر 2026" },
  ],
  referrals: [
    { id: "REF-01", title: "مكافأة إحالة متجر عسل يافع", detail: "المستفيد: صالح اليافعي · 1,000 ر.ي مستحقة", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "REF-02", title: "مكافأة إحالة ورشة الأمل", detail: "المستفيد: عمر فضل · قيد المراجعة والتحقق", status: "قيد المراجعة", date: "23 أكتوبر 2026" },
  ],
  roles: [
    { id: "ROL-01", title: "مدير عام النظام (Super Admin)", detail: "ماجد التركي · جميع الصلاحيات التشغيلية والخادم", status: "نشط", date: "دائم" },
    { id: "ROL-02", title: "مدير فرع / مدينة محلي", detail: "إدارة منشآت وطلبات مدينة معينة", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "ROL-03", title: "مشرف مراجعة الإعلانات والمحتوى", detail: "مراجعة المنشورات والشكاوى", status: "نشط", date: "24 أكتوبر 2026" },
  ],
  complaints: [
    { id: "CMP-01", title: "استفسار بخصوص توقيت التوصيل في لبعوس", detail: "العميل: منى علي · تم الرد والتنسيق مع المتجر", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "CMP-02", title: "بلاغ عن خطأ في رقم هاتف منشأة", detail: "المتجر: تقنية الحد · جاري التحديث", status: "قيد المراجعة", date: "23 أكتوبر 2026" },
  ],
  backup: [
    { id: "BKP-01", title: "نسخة سحابية تلقائية كاملة", detail: "قواعد البيانات وسجلات التدقيق وملفات النظام", status: "نشط", date: "اليوم 04:00 ص" },
    { id: "BKP-02", title: "تصدير محلي لبيانات المنشآت والأسعار", detail: "ملف مشفر بصيغة JSON/CSV", status: "نشط", date: "أمس 11:30 م" },
  ],
  settings: [
    { id: "SET-01", title: "نسبة عمولة المنصة", detail: "0% (صفر ريال يمني) · لا استقطاع على المبيعات", status: "نشط", date: "دائم" },
    { id: "SET-02", title: "المدينة التشغيلية الحالية", detail: "يافع (مفعلة) · جاهزية التوسع لعدن وحضرموت", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "SET-03", title: "مرجعية أسعار الصرف", detail: "سوق عدن المالي الرسمي (جنوب اليمن)", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "SET-04", title: "حالة تسجيل المنشآت والمستخدمين", detail: "مفتوح ومتاح للجميع مع مراجعة الإدارة", status: "نشط", date: "24 أكتوبر 2026" },
  ],
  stores: [
    { id: "STR-01", title: "سوق القمة للمواد الغذائية والتموينات", detail: "لبعوس · تموينات ومواد غذائية واستهلاكية", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "STR-02", title: "متجر يافع للتقنية والجوالات", detail: "رصد · جوالات وإلكترونيات وصيانة", status: "نشط", date: "23 أكتوبر 2026" },
    { id: "STR-03", title: "معرض الأناقة للملابس والأقمشة اليافعية", detail: "الحد · أزياء رجالية ونسائية وأقمشة", status: "نشط", date: "22 أكتوبر 2026" },
    { id: "STR-04", title: "ورشة الأمل للألمنيوم والزجاج", detail: "يهر · أبواب ونوافذ وواجهات", status: "نشط", date: "20 أكتوبر 2026" },
    { id: "STR-05", title: "صيدلية يافع النموذجية", detail: "المفلحي · أدوية ومستلزمات طبية", status: "نشط", date: "19 أكتوبر 2026" },
  ],
  media: [
    { id: "MED-01", title: "شعار وهوية يافع ون الرسمية", detail: "أصول الشعار عالية النقاء (PNG/WebP) للتطبيق", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "MED-02", title: "بنرات عروض موسم قطاف البن اليافعي", detail: "بنر رئيسي 16:9 مخصص للحملات والصفحة الرئيسية", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "MED-03", title: "خلفيات الأنشطة التجارية لمديريات يافع", detail: "صور عالية الجودة لكافة أقسام السوق", status: "نشط", date: "23 أكتوبر 2026" },
  ],
  settlements: [
    { id: "SETTL-01", title: "تسوية مبيعات متجر عسل يافع (عمولة 0%)", detail: "إجمالي المبيعات: 185,000 ر.ي · عمولة المنصة: 0 ر.ي", status: "نشط", date: "24 أكتوبر 2026" },
    { id: "SETTL-02", title: "تسوية متجر القمة السياحي (عمولة 0%)", detail: "إجمالي المبيعات: 112,000 ر.ي · عمولة المنصة: 0 ر.ي", status: "نشط", date: "23 أكتوبر 2026" },
  ],
};

function loadAdminSectionRows(section: string): AdminRecordItem[] {
  if (section === "audit") {
    try {
      const rawLogs = safeStorage.getItem("yafa-audit-logs");
      const logs: AdminAuditEntry[] = rawLogs ? JSON.parse(rawLogs) : [];
      return logs.map((l) => ({
        id: l.id,
        title: `${l.action} — ${l.section}`,
        detail: `${l.target} · بواسطة: ${l.admin}`,
        status: "نشط",
        date: l.timestamp
          ? new Intl.DateTimeFormat("ar-YE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(l.timestamp))
          : "الآن",
      }));
    } catch {
      return [];
    }
  }
  const saved = loadAdminSectionData(section);
  if (saved.length > 0) return saved;
  if (section === "analytics") return defaultAdminSectionsData.reports || [];
  if (section === "promotions") return defaultAdminSectionsData.ads || [];
  return defaultAdminSectionsData[section] || [];
}

const adminMeta: Record<string, [string, string]> = {
  dashboard: ["الإدارة العامة", "لوحة تحكم شاملة لإدارة المنصة"],
  establishments: ["إدارة المنشآت والمتاجر", "مراجعة المنشآت والموافقة عليها وإدارة بياناتها وفروعها"],
  users: ["إدارة المستخدمين والحسابات", "البحث والتصفية وإدارة حالات حسابات العملاء وأصحاب المنشآت"],
  cities: ["إدارة المدن والمناطق", "نظام إدارة التوسع للمحافظات والمديريات وتعيين المديرين المحليين"],
  categories: ["إدارة الأقسام والأنشطة", "تنظيم الأنشطة وترتيبها وتفعيلها والصور الخاصة بها"],
  stores: ["إدارة المتاجر والفئات التجارية", "دليل المتاجر وتصنيف الأنشطة وحالات التوثيق في يافع"],
  products: ["إدارة المنتجات والأسعار", "إدارة قوائم السلع والأسعار والمخزون وحالات النشر"],
  orders: ["إدارة الطلبات وحالاتها", "متابعة الطلبات وحالات التنفيذ والتسليم والعمولة"],
  ads: ["إدارة الإعلانات والبنرات", "الإعلانات المدفوعة وإعلانات 24 ساعة وتثبيت المتاجر"],
  "exchange-rates": ["إدارة أسعار الصرف", "نشر أسعار موثقة لسوق عدن المالي مع المصدر ووقت التحديث"],
  payments: ["إدارة طرق الدفع والعمولة", "عمولة المنصة 0 ريال (0%) وبوابات الدفع والتسويات"],
  used: ["إدارة حراج المستعمل", "مراجعة إعلانات المستعمل والتأكد من ملاءمتها واعتمادها"],
  vehicles: ["إدارة السيارات والعقارات", "إعلانات معارض السيارات والأراضي والعقارات في يافع"],
  notifications: ["إدارة الإشعارات", "إنشاء الإشعارات وجدولتها ومراجعة سجل الإرسال"],
  referrals: ["برنامج شارك واربح", "متابعة الإحالات المؤهلة وصرف المكافآت المعتمدة"],
  reports: ["التقارير والإحصائيات", "مؤشرات الأداء الفعلية والعمليات المالية والتصدير"],
  analytics: ["الإحصائيات والتحليلات", "مؤشرات الأداء الحية لمنصة يافع ون"],
  promotions: ["العروض والبونصات", "إدارة الحملات الترويجية والعروض الخاصة"],
  roles: ["الموظفون والصلاحيات", "تحديد صلاحيات العرض والإضافة والتعديل والحذف والتصدير"],
  complaints: ["إدارة الشكاوى والبلاغات", "متابعة بلاغات المستخدمين والمتاجر ومعالجتها فوراً"],
  backup: ["النسخ الاحتياطي والأمان", "تصدير نسخ احتياطية لقاعدة البيانات وسجلات التدقيق والحماية"],
  audit: ["سجل التدقيق والأمان", "متابعة جميع العمليات الإدارية ومحاولات الوصول الحساسة المسجلة على الخادم"],
  settings: ["إعدادات التطبيق العامة", "العمولة 0%، العملات المعتمدة، سياسات التوسع ونطاق الخدمة"],
  carousel: ["إدارة الإعلانات المتحركة", "تحرير الصور الست وترتيبها وجدولة ظهورها للزوار"],
  media: ["مكتبة صور المنصة", "رفع الصور والبنرات وترتيبها ونشرها وإيقافها"],
  "activity-images": ["صور الأنشطة التجارية", "تغيير صورة كل نشاط في الصفحة الرئيسية للزائر"],
  "app-images": ["إدارة صور التطبيق", "إضافة وتعديل وحذف وقص وتحسين وترتيب جميع صور صفحات التطبيق من مكان واحد"],
  professionals: ["إدارة أصحاب المهن", "مراجعة طلبات الحرفيين والمهنيين واعتمادها ونشرها للزوار"],
  settlements: ["التسويات والتتبع المالي", "متابعة المبيعات وعمولة المنصة 0%"],
  appearance: ["إدارة المظهر والمحتوى الحي", "تخصيص الألوان والسمات، الشعار، البنرات، وترتيب أقسام التطبيق دون إعادة بناء"],
  fees: ["إدارة رسوم المنصة", "التحكم في رسوم التسجيل، الاشتراكات، الإعلانات، وعمولة المنصة (0%)"],
};

function ServerSecurityAuditPanel() {
  const [events, setEvents] = useState<SecurityAuditItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const fetchEvents = async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => "") : "";
      const res = await fetch(getApiUrl("/api/security-audit?limit=40"), {
        headers: {
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        credentials: "include",
      });
      const json = await readApiJson(res);
      if (res.ok && json?.success && Array.isArray(json.events)) {
        setEvents(json.events);
      } else {
        setErrorMsg(json?.error || "تعذر تحميل سجل الأمان من الخادم");
      }
    } catch {
      setErrorMsg("تعذر الاتصال بالخادم");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchEvents();
  }, []);

  return (
    <section className="bg-white p-3 rounded-2xl border border-emerald-200 shadow-xs space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-[#0c3829]" />
          <strong className="text-xs text-[#0c3829]">سجل أحداث الأمان على الخادم (Security Audit Log)</strong>
        </div>
        <button
          type="button"
          onClick={() => void fetchEvents()}
          className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200"
        >
          تحديث
        </button>
      </div>
      {loading && <p className="text-[11px] text-slate-500">جارٍ تحميل السجل الأمني...</p>}
      {errorMsg && <p className="text-[11px] text-rose-700">{errorMsg}</p>}
      {!loading && !errorMsg && events.length === 0 && (
        <p className="text-[11px] text-slate-500">لا توجد أحداث أمنية مسجلة حتى الآن.</p>
      )}
      {!loading && events.length > 0 && (
        <div className="space-y-1.5 max-h-60 overflow-y-auto">
          {events.slice(0, 20).map((ev) => (
            <div key={ev.id} className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-[10.5px]">
              <div className="flex items-center justify-between gap-1">
                <span className="font-bold text-[#0c3829]">{ev.eventType || ev.type || "SECURITY_EVENT"}</span>
                <span className="text-[9.5px] text-slate-500" dir="ltr">
                  {new Date(ev.timestamp).toLocaleString("en-GB")}
                </span>
              </div>
              <p className="text-slate-700 mt-0.5">{ev.detail}</p>
              <div className="text-[9.5px] text-slate-500 mt-0.5" dir="ltr">
                {ev.method ? `${ev.method} ` : ""}{ev.path}{ev.status ? ` (${ev.status})` : ""} · IP: {ev.ip} {(ev.actor || ev.actorEmail) ? `· ${ev.actor || ev.actorEmail}` : ""}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function AdminBottomNav({ setRole }: { setRole?: (r: Role) => void }) {
  const currentPath = typeof window !== "undefined" ? window.location.pathname : "";
  const handleAdminLogout = async () => {
    await clearServerAndFirebaseSession();
    if (setRole) setRole(null);
    safeStorage.removeItem("yafa-role");
    if (typeof document !== "undefined") {
      document.cookie = "yafa-role=; path=/; max-age=0; SameSite=Lax";
    }
    toastMessage("تم تسجيل الخروج بنجاح من بوابة الإدارة");
    route("/entry");
  };

  return (
    <nav className="absolute bottom-0 inset-x-0 bg-[#072b20] text-white/70 py-2 px-3 border-t border-[#0c3829]/30 rounded-t-[26px] shadow-2xl z-50 flex items-center justify-around select-none">
      <button
        type="button"
        className={`flex flex-col items-center justify-center gap-1 flex-1 text-center ${currentPath === "/admin/dashboard" ? "text-[#eedab0]" : "text-white/70 hover:text-white"}`}
        onClick={() => route("/admin/dashboard")}
      >
        <Home className="w-4 h-4" />
        <span className="text-[10px] font-semibold">الرئيسية</span>
      </button>

      <button
        type="button"
        className={`flex flex-col items-center justify-center gap-1 flex-1 text-center ${currentPath === "/admin/establishments" ? "text-[#eedab0]" : "text-white/70 hover:text-white"}`}
        onClick={() => route("/admin/establishments")}
      >
        <Store className="w-4 h-4" />
        <span className="text-[10px] font-semibold">المنشآت</span>
      </button>

      <button type="button" className="flex flex-col items-center flex-1" onClick={() => route("/admin/dashboard")}>
        <div className="bg-[#eedab0] text-[#0e3b2b] w-16 py-1.5 rounded-2xl flex flex-col items-center justify-center shadow-md">
          <Grid2X2 className="w-4 h-4 text-[#0e3b2b]" />
          <span className="text-[10.5px] font-black text-[#0e3b2b] mt-0.5">الإدارة العامة</span>
        </div>
      </button>

      <button
        type="button"
        className={`flex flex-col items-center justify-center gap-1 flex-1 text-center ${currentPath === "/admin/reports" ? "text-[#eedab0]" : "text-white/70 hover:text-white"}`}
        onClick={() => route("/admin/reports")}
      >
        <BarChart3 className="w-4 h-4" />
        <span className="text-[10px] font-semibold">التقارير</span>
      </button>

      <button
        type="button"
        className="flex flex-col items-center justify-center gap-1 text-rose-300 hover:text-rose-100 transition-colors flex-1 text-center"
        onClick={handleAdminLogout}
        title="تسجيل الخروج والعودة لمدخل البوابات"
      >
        <LogOut className="w-4 h-4" />
        <span className="text-[10px] font-semibold">خروج</span>
      </button>
    </nav>
  );
}

function AdminGeneralPortal({ setRole }: { setRole: (r: Role) => void }) {
  const appImages = useAppImages();
  const adminHeroImg = resolveSlotPrimaryImage(appImages, "admin_header_banner", hero);
  const [cities, setCities] = useState<CityItem[]>(initialCitiesList);
  const [activeCityId, setActiveCityId] = useState("yafa");
  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [adminProfileOpen, setAdminProfileOpen] = useState(false);
  const [showMoreModules, setShowMoreModules] = useState(false);
  const [newCityName, setNewCityName] = useState("");
  const [newDistricts, setNewDistricts] = useState("");
  const [newManager, setNewManager] = useState("");
  const [cityBusy, setCityBusy] = useState(false);
  const cityBusyRef = useRef(false);

  useEffect(() => {
    setCities(loadAdminCities());
    setActiveCityId(safeStorage.getItem("yafa-active-city") || "yafa");

    let unsubCities: (() => void) | null = null;
    let unsubActive: (() => void) | null = null;
    try {
      unsubCities = onSnapshot(
        collection(db, "cities"),
        (snap) => {
          if (!snap.empty) {
            const cloudCities: CityItem[] = snap.docs.map((d) => {
              const data = d.data() as any;
              return {
                id: d.id,
                name: String(data.name || d.id),
                districts: Array.isArray(data.districts) ? data.districts : ["المركز الرئيسي"],
                active: data.active !== false,
                localManager: String(data.localManager || "بانتظار التعيين"),
                storesCount: Number(data.storesCount || 0),
              };
            });
            setCities(cloudCities);
            saveAdminCities(cloudCities);
          }
        },
        () => {},
      );
      unsubActive = onSnapshot(
        doc(db, "settings", "activeCity"),
        (snap) => {
          if (snap.exists() && snap.data()?.cityId) {
            const cid = String(snap.data().cityId);
            setActiveCityId(cid);
            safeStorage.setItem("yafa-active-city", cid);
          }
        },
        () => {},
      );
    } catch {}

    return () => {
      if (unsubCities) unsubCities();
      if (unsubActive) unsubActive();
    };
  }, []);

  const activeCity = useMemo(() => {
    return cities.find((c) => c.id === activeCityId)?.name || "يافع";
  }, [cities, activeCityId]);

  const switchActiveCity = async (cityId: string) => {
    if (cityBusyRef.current || cityBusy) return;
    const authority = await verifyFirebaseAdminAuthority();
    if (!authority.isAdmin) {
      toastMessage(authority.reason || "يرجى تسجيل الدخول بحساب المدير العام لتغيير المدينة الحالية");
      return;
    }
    const target = cities.find((c) => c.id === cityId);
    cityBusyRef.current = true;
    setCityBusy(true);
    try {
      await setDoc(
        doc(db, "settings", "activeCity"),
        { cityId, cityName: target?.name || cityId, updatedAt: new Date().toISOString() },
        { merge: true },
      );
      setActiveCityId(cityId);
      safeStorage.setItem("yafa-active-city", cityId);
      toastMessage(`تم تغيير المدينة الحالية إلى ${target?.name || cityId}`);
      recordAdminAudit("تغيير المدينة الحالية", "إدارة المدن", `تعيين ${target?.name || cityId} كمدينة تشغيلية`);
      setCityModalOpen(false);
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, "settings/activeCity");
      toastMessage("تعذر حفظ المدينة النشطة في Firestore — تحقق من الصلاحيات");
    } finally {
      cityBusyRef.current = false;
      setCityBusy(false);
    }
  };

  const handleAddCity = async (e: FormEvent) => {
    e.preventDefault();
    if (cityBusyRef.current || cityBusy) return;
    if (!newCityName.trim()) return toastMessage("يرجى إدخال اسم المدينة");
    const authority = await verifyFirebaseAdminAuthority();
    if (!authority.isAdmin) {
      toastMessage(authority.reason || "يرجى تسجيل الدخول بحساب المدير العام لإضافة مدينة");
      return;
    }
    const dList = newDistricts.split(/[,،\n]+/).map((s) => s.trim()).filter(Boolean);
    const newCity: CityItem = {
      id: `city-${Date.now()}`,
      name: newCityName.trim(),
      districts: dList.length ? dList : ["المركز الرئيسي"],
      active: true,
      localManager: newManager.trim() || "بانتظار التعيين",
      storesCount: 0,
    };
    cityBusyRef.current = true;
    setCityBusy(true);
    try {
      await setDoc(doc(db, "cities", newCity.id), { ...newCity, updatedAt: new Date().toISOString() }, { merge: true });
      const next = [...cities, newCity];
      setCities(next);
      saveAdminCities(next);
      recordAdminAudit("إضافة مدينة جديدة", "إدارة المدن", `إضافة مدينة ${newCity.name} مع ${newCity.districts.length} مديرية`);
      toastMessage(`تمت إضافة مدينة ${newCity.name} بنجاح إلى نظام المناطق`);
      setNewCityName("");
      setNewDistricts("");
      setNewManager("");
    } catch (err) {
      logFirestoreError(err, OperationType.CREATE, `cities/${newCity.id}`);
      toastMessage("تعذر حفظ المدينة الجديدة في Firestore — تحقق من الصلاحيات");
    } finally {
      cityBusyRef.current = false;
      setCityBusy(false);
    }
  };

  const toggleCityActive = async (cityId: string) => {
    if (cityBusyRef.current || cityBusy) return;
    if (cityId === "yafa") return toastMessage("لا يمكن تعطيل مدينة يافع (المركز الرئيسي)");
    const authority = await verifyFirebaseAdminAuthority();
    if (!authority.isAdmin) {
      toastMessage(authority.reason || "يرجى تسجيل الدخول بحساب المدير العام لتحديث حالة المدينة");
      return;
    }
    const next = cities.map((c) => (c.id === cityId ? { ...c, active: !c.active } : c));
    const cObj = next.find((c) => c.id === cityId);
    if (!cObj) return;
    cityBusyRef.current = true;
    setCityBusy(true);
    try {
      await setDoc(doc(db, "cities", cityId), { ...cObj, updatedAt: new Date().toISOString() }, { merge: true });
      setCities(next);
      saveAdminCities(next);
      recordAdminAudit(cObj.active ? "تفعيل مدينة" : "تعطيل مدينة", "إدارة المدن", `تعديل حالة مدينة ${cObj.name}`);
      toastMessage(`تم تحديث حالة مدينة ${cObj.name}`);
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, `cities/${cityId}`);
      toastMessage("تعذر تحديث حالة المدينة في Firestore — تحقق من الصلاحيات");
    } finally {
      cityBusyRef.current = false;
      setCityBusy(false);
    }
  };

  const handlePillClick = (sectionPath: string, actionType: string, e: React.MouseEvent) => {
    e.stopPropagation();
    route(`/admin/${sectionPath}?action=${actionType}`);
  };

  return (
    <div className="min-h-screen bg-[#121615] flex items-center justify-center p-0 md:p-6 text-slate-800 antialiased font-sans select-none" dir="rtl">
      <div className="relative w-full max-w-[420px] min-h-screen md:min-h-[915px] md:h-[915px] bg-[#f5f8f5] overflow-y-auto overflow-x-hidden md:rounded-[52px] shadow-2xl flex flex-col justify-between border-4 border-black/40">
        <header className="relative z-40 pt-3 px-7 flex items-center justify-between text-white text-xs font-semibold select-none shrink-0 bg-[#0c3829]">
          <span className="w-12 text-center text-sm font-bold tracking-tight">9:41</span>
          <div className="w-28 h-6 bg-black rounded-full mx-auto flex items-center justify-end px-2 space-x-1 space-x-reverse">
            <div className="w-2.5 h-2.5 rounded-full bg-[#101c26] border border-blue-900/40" />
          </div>
          <div className="w-14 flex items-center justify-end gap-1.5" style={{ direction: "ltr" }}>
            <span className="text-[10px] font-bold">100%</span>
            <div className="w-4 h-2.5 border border-white/80 rounded-xs p-0.5 flex items-center">
              <div className="w-full h-full bg-white rounded-xs" />
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden pb-28 relative">
          <section className="bg-[#14283F] text-white px-4 py-3.5 shadow-md flex items-center justify-between border-b border-[#D4AF37]/30">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-[#D4AF37] text-[#14283F] flex items-center justify-center font-black shadow-xs">
                <span>يافع</span>
              </div>
              <div>
                <h1 className="text-[14.5px] font-black text-white tracking-tight">يافع ون | الإدارة العامة</h1>
                <p className="text-[11px] text-[#D4AF37] font-bold">المدير العام: ماجد التركي</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 bg-white/10 px-2.5 py-1 rounded-xl border border-[#D4AF37]/30 text-white text-[10px] font-bold">
                <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>ماجد التركي</span>
              </div>
              <button
                type="button"
                className="w-8 h-8 rounded-xl bg-rose-500/20 text-rose-300 flex items-center justify-center hover:bg-rose-500/30 transition-colors"
                title="تسجيل الخروج"
                onClick={async () => {
                  await clearServerAndFirebaseSession();
                  setRole(null);
                  safeStorage.removeItem("yafa-role");
                  route("/auth/admin-login");
                }}
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </section>

          <div className="px-3.5 pt-3.5 space-y-3.5">
            <section className="flex items-center justify-between px-1.5">
              <div className="flex flex-col">
                <h1 className="text-[20px] font-extrabold text-[#0c3829] tracking-tight leading-tight">الإدارة العامة</h1>
                <p className="text-[11.5px] text-slate-500 font-medium">لوحة تحكم شاملة لإدارة المنصة</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#fbf3de] border border-[#cfa45b]/25 flex items-center justify-center text-[#0c3829] shadow-sm">
                <ShieldCheck className="w-5 h-5 text-[#0c3829]" />
              </div>
            </section>

            <section className="grid grid-cols-2 gap-2.5">
              <div className="bg-[#fbf4e5] border border-[#f1dfba] rounded-2xl p-2.5 flex items-center justify-between shadow-xs">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-[#fae8c6] text-amber-800 flex items-center justify-center shrink-0">
                    <CircleDollarSign className="w-5 h-5 text-amber-800" />
                  </div>
                  <div>
                    <p className="text-[12px] font-bold text-slate-800">العمولة: 0 ريال</p>
                    <p className="text-[10px] text-slate-500 font-medium">لا يتم استقطاع أي عمولة</p>
                  </div>
                </div>
              </div>

              <div className="bg-[#f2f7f4] border border-[#d9e7df] rounded-2xl p-2.5 flex items-center justify-between shadow-xs cursor-pointer hover:bg-[#ebf4ee] transition-colors" onClick={() => setCityModalOpen(true)}>
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-[#e0eee6] text-[#0c3829] flex items-center justify-center shrink-0">
                    <MapPin className="w-5 h-5 text-[#0c3829]" />
                  </div>
                  <div>
                    <p className="text-[12px] font-bold text-[#0c3829] leading-tight">
                      المدينة الحالية: <span className="text-emerald-700 font-extrabold">{activeCity}</span>
                    </p>
                    <p className="text-[10px] text-slate-500 font-medium">قابل للتوسع لمدن أخرى</p>
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 pl-0.5" />
              </div>
            </section>

            <section className="grid grid-cols-2 gap-2.5">
              {[
                { name: "إدارة المنشآت", path: "establishments", Icon: Store, tone: "amber" },
                { name: "إدارة المستخدمين", path: "users", Icon: UsersRound, tone: "emerald" },
                { name: "إدارة المدن والمناطق", path: "cities", Icon: MapPin, tone: "amber" },
                { name: "إدارة الأقسام", path: "categories", Icon: Grid2X2, tone: "emerald" },
                { name: "الإعلانات", path: "ads", Icon: Megaphone, tone: "amber" },
                { name: "أسعار الصرف", path: "exchange-rates", Icon: Landmark, tone: "emerald" },
                { name: "الإشعارات", path: "notifications", Icon: Bell, tone: "amber" },
                { name: "التقارير", path: "reports", Icon: FileText, tone: "emerald" },
              ].map(({ name, path, Icon, tone }) => (
                <div key={path} className="bg-white rounded-2xl p-2.5 border border-[#e8ece7] shadow-sm flex flex-col justify-between cursor-pointer hover:border-amber-300 transition-colors" onClick={() => route(`/admin/${path}`)}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <div className={`w-8 h-8 rounded-xl ${tone === "amber" ? "bg-[#fdf5e8] text-amber-800 border-amber-100" : "bg-[#edf6f2] text-[#0c3829] border-emerald-100"} flex items-center justify-center text-sm font-semibold border`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <h3 className="text-[11.5px] font-bold text-slate-800">{name}</h3>
                    </div>
                    <ChevronLeft className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="grid grid-cols-4 gap-1 text-[9px] text-center font-bold">
                    <span className="bg-[#edf6f0] text-emerald-800 py-0.5 rounded-md hover:bg-emerald-100" onClick={(e) => handlePillClick(path, "add", e)}>إضافة</span>
                    <span className="bg-[#eaf3f8] text-sky-800 py-0.5 rounded-md hover:bg-sky-100" onClick={(e) => handlePillClick(path, "edit", e)}>تعديل</span>
                    <span className="bg-[#fdeeed] text-rose-700 py-0.5 rounded-md hover:bg-rose-100" onClick={(e) => handlePillClick(path, "delete", e)}>حذف</span>
                    <span className="bg-[#fcf5e5] text-amber-800 py-0.5 rounded-md hover:bg-amber-100" onClick={(e) => handlePillClick(path, "toggle", e)}>تفعيل</span>
                  </div>
                </div>
              ))}
            </section>

            <section className="bg-gradient-to-l from-[#0c3829] to-[#064b3d] text-white rounded-2xl p-3 border border-[#cfa45b]/50 shadow-md flex items-center justify-between gap-2 cursor-pointer hover:brightness-105 transition-all" onClick={() => route("/admin/app-images")}>
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#eedab0] text-[#0c3829] flex items-center justify-center shrink-0 shadow-xs">
                  <Image className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-[13px] font-black text-white">إدارة صور التطبيق</h3>
                  <p className="text-[10.5px] text-[#e4c485] font-medium">تغيير، إضافة، حذف، قص وتحسين صور جميع صفحات التطبيق من مكان واحد</p>
                </div>
              </div>
              <div className="bg-[#eedab0] text-[#0c3829] text-[10px] font-black px-2.5 py-1 rounded-lg shrink-0 flex items-center gap-1">
                <span>فتح</span>
                <ChevronLeft className="w-3.5 h-3.5" />
              </div>
            </section>

            <section className="bg-gradient-to-l from-[#1b4d3e] to-[#0e3b2b] text-white rounded-2xl p-3 border border-[#cfa45b]/50 shadow-md flex items-center justify-between gap-2 cursor-pointer hover:brightness-105 transition-all" onClick={() => route("/admin/fees")}>
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#eedab0] text-[#0c3829] flex items-center justify-center shrink-0 shadow-xs">
                  <CircleDollarSign className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-[13px] font-black text-white">إدارة رسوم المنصة والعمولة</h3>
                  <p className="text-[10.5px] text-[#e4c485] font-medium">العمولة 0%، رسوم التسجيل، الاشتراكات والإعلانات</p>
                </div>
              </div>
              <div className="bg-[#eedab0] text-[#0c3829] text-[10px] font-black px-2.5 py-1 rounded-lg shrink-0 flex items-center gap-1">
                <span>فتح</span>
                <ChevronLeft className="w-3.5 h-3.5" />
              </div>
            </section>

            <section className="bg-white rounded-2xl p-2.5 border border-[#e8ece7] shadow-sm flex flex-col gap-2 cursor-pointer hover:border-amber-300 transition-colors" onClick={() => route("/admin/settings")}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#fdf5e8] text-amber-800 flex items-center justify-center text-sm font-semibold border border-amber-100">
                    <Settings className="w-4 h-4 text-amber-800" />
                  </div>
                  <h3 className="text-[12.5px] font-bold text-slate-800">إعدادات التطبيق العامة</h3>
                </div>
                <ChevronLeft className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="flex items-center justify-end gap-1 text-[9px] font-bold">
                <span className="bg-[#edf6f0] text-emerald-800 px-3 py-0.5 rounded-md hover:bg-emerald-100" onClick={(e) => handlePillClick("settings", "add", e)}>إضافة</span>
                <span className="bg-[#eaf3f8] text-sky-800 px-3 py-0.5 rounded-md hover:bg-sky-100" onClick={(e) => handlePillClick("settings", "edit", e)}>تعديل</span>
                <span className="bg-[#fdeeed] text-rose-700 px-3 py-0.5 rounded-md hover:bg-rose-100" onClick={(e) => handlePillClick("settings", "delete", e)}>حذف</span>
                <span className="bg-[#fcf5e5] text-amber-800 px-3 py-0.5 rounded-md hover:bg-amber-100" onClick={(e) => handlePillClick("settings", "toggle", e)}>تفعيل</span>
              </div>
            </section>

            <div className="pt-1">
              <button type="button" className="w-full py-2 px-3 rounded-xl bg-[#eaf3ee] hover:bg-[#dfebe3] text-[#0c3829] text-[11px] font-bold flex items-center justify-center gap-2 border border-[#cee2d7] transition-colors" onClick={() => setShowMoreModules(!showMoreModules)}>
                <span>{showMoreModules ? "إخفاء الأقسام الإضافية ▲" : "عرض باقي الأقسام الإدارية (12 قسماً إضافياً) ▼"}</span>
              </button>
            </div>

            {showMoreModules && (
              <section className="grid grid-cols-2 gap-2.5 pt-1 animate-fadeIn">
                {[
                  { name: "إدارة المنتجات والأسعار", path: "products", Icon: Package, tone: "amber" },
                  { name: "إدارة الطلبات وحالاتها", path: "orders", Icon: ShoppingCart, tone: "emerald" },
                  { name: "إدارة أصحاب المهن", path: "professionals", Icon: Wrench, tone: "amber" },
                  { name: "طرق الدفع والعمولة 0%", path: "payments", Icon: CircleDollarSign, tone: "emerald" },
                  { name: "إدارة حراج المستعمل", path: "used", Icon: Box, tone: "amber" },
                  { name: "السيارات والعقارات", path: "vehicles", Icon: Car, tone: "emerald" },
                  { name: "برنامج شارك واربح", path: "referrals", Icon: Gift, tone: "amber" },
                  { name: "الموظفون والصلاحيات", path: "roles", Icon: ShieldCheck, tone: "emerald" },
                  { name: "الشكاوى والبلاغات", path: "complaints", Icon: MessageCircle, tone: "amber" },
                  { name: "النسخ الاحتياطي والأمان", path: "backup", Icon: ClipboardList, tone: "emerald" },
                  { name: "إدارة صور التطبيق", path: "app-images", Icon: Image, tone: "amber" },
                  { name: "إدارة المظهر والمحتوى الحي", path: "appearance", Icon: Palette, tone: "emerald" },
                ].map(({ name, path, Icon, tone }) => (
                  <div key={path} className="bg-white rounded-2xl p-2.5 border border-[#e8ece7] shadow-sm flex flex-col justify-between cursor-pointer hover:border-slate-300" onClick={() => route(`/admin/${path}`)}>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <div className={`w-8 h-8 rounded-xl ${tone === "amber" ? "bg-[#fdf5e8] text-amber-800 border-amber-100" : "bg-[#edf6f2] text-[#0c3829] border-emerald-100"} flex items-center justify-center text-sm font-semibold border`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <h3 className="text-[11px] font-bold text-slate-800 leading-tight">{name}</h3>
                      </div>
                      <ChevronLeft className="w-3.5 h-3.5 text-slate-400" />
                    </div>
                    <div className="grid grid-cols-4 gap-1 text-[9px] text-center font-bold">
                      <span className="bg-[#edf6f0] text-emerald-800 py-0.5 rounded-md hover:bg-emerald-100" onClick={(e) => handlePillClick(path, "add", e)}>إضافة</span>
                      <span className="bg-[#eaf3f8] text-sky-800 py-0.5 rounded-md hover:bg-sky-100" onClick={(e) => handlePillClick(path, "edit", e)}>تعديل</span>
                      <span className="bg-[#fdeeed] text-rose-700 py-0.5 rounded-md hover:bg-rose-100" onClick={(e) => handlePillClick(path, "delete", e)}>حذف</span>
                      <span className="bg-[#fcf5e5] text-amber-800 py-0.5 rounded-md hover:bg-amber-100" onClick={(e) => handlePillClick(path, "toggle", e)}>تفعيل</span>
                    </div>
                  </div>
                ))}
              </section>
            )}

            <div className="p-3 bg-emerald-50/70 border border-emerald-200/60 rounded-2xl text-[10.5px] text-emerald-950 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <strong>نظام محمي برتبة Super Admin:</strong>
                <p className="mt-0.5 text-emerald-800 leading-relaxed">
                  الحساب موثق باسم المدير العام <b>ماجد التركي</b>. جميع عمليات الإضافة والتعديل والحذف والتفعيل تسجل بالكامل في سجل التدقيق والأمان على الخادم وFirestore.
                </p>
              </div>
            </div>
          </div>
        </main>

        <AdminBottomNav setRole={setRole} />

        {cityModalOpen && (
          <Modal title="نظام إدارة المدن والتوسع (محافظات ومديريات)" close={() => setCityModalOpen(false)}>
            <div className="space-y-3.5 text-right" dir="rtl">
              <div className="p-2.5 bg-[#f0f7f3] border border-[#d2e5da] rounded-xl text-[11px] text-[#0c3829]">
                <strong>المدينة الحالية النشطة في التطبيق:</strong>
                <span className="block font-black text-[13px] text-emerald-800 mt-0.5">{activeCity}</span>
                <small className="text-slate-500">يافع هي المنطقة الافتراضية المفعلة مع جاهزية التوسع لكافة المدن والمناطق دون إعادة بناء التطبيق.</small>
              </div>

              <div className="space-y-2">
                <b className="text-[12px] text-slate-800 block">قائمة المدن المسجلة:</b>
                {cities.map((city) => (
                  <div key={city.id} className={`p-2.5 rounded-xl border flex items-center justify-between text-[11px] ${city.id === activeCityId ? "bg-emerald-50 border-emerald-300" : "bg-white border-slate-200"}`}>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <strong className="text-[12px]">{city.name}</strong>
                        {city.id === activeCityId && <span className="bg-emerald-600 text-white text-[9px] px-1.5 py-0.2 rounded-md">المدينة الحالية</span>}
                        <span className={`text-[9px] px-1.5 py-0.2 rounded-md ${city.active ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                          {city.active ? "نشطة" : "متوقفة"}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">المديريات: {city.districts.join("، ")}</p>
                      <p className="text-[9.5px] text-slate-400">المدير المحلي: {city.localManager}</p>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      {city.id !== activeCityId && city.active && (
                        <button type="button" disabled={cityBusy} className="bg-[#0c3829] text-white text-[10px] px-2 py-1 rounded-lg font-bold disabled:opacity-50" onClick={() => switchActiveCity(city.id)}>
                          تعيين كحالية
                        </button>
                      )}
                      {city.id !== "yafa" && (
                        <button
                          type="button"
                          disabled={cityBusy}
                          className={`text-[9.5px] px-2 py-0.5 rounded-lg border font-bold disabled:opacity-50 ${city.active ? "border-rose-300 text-rose-700 bg-rose-50" : "border-emerald-300 text-emerald-700 bg-emerald-50"}`}
                          onClick={() => toggleCityActive(city.id)}
                        >
                          {city.active ? "تعطيل" : "تفعيل"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddCity} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2 mt-3">
                <b className="text-[11.5px] text-slate-800 block">إضافة مدينة / محافظة جديدة:</b>
                <input value={newCityName} onChange={(e) => setNewCityName(e.target.value)} placeholder="اسم المدينة (مثال: شبوة، المهرة، تعز)" className="w-full text-xs p-2 rounded-lg border border-slate-300" required />
                <textarea value={newDistricts} onChange={(e) => setNewDistricts(e.target.value)} placeholder="المديريات التابعة (افصل بينها بفواصل أو أسطر)" className="w-full text-xs p-2 rounded-lg border border-slate-300 h-14" />
                <input value={newManager} onChange={(e) => setNewManager(e.target.value)} placeholder="المدير المحلي المعين (اختياري)" className="w-full text-xs p-2 rounded-lg border border-slate-300" />
                <Button type="submit" kind="gold" className="w-full text-xs py-1.5" disabled={cityBusy}>
                  <Plus className="w-4 h-4" /> {cityBusy ? "جارٍ الحفظ..." : "حفظ وإضافة المدينة"}
                </Button>
              </form>
            </div>
          </Modal>
        )}

        {adminProfileOpen && (
          <Modal title="معلومات مدير عام النظام (Super Admin)" close={() => setAdminProfileOpen(false)}>
            <div className="space-y-3 text-right" dir="rtl">
              <div className="text-center p-3 bg-emerald-50 rounded-2xl border border-emerald-200">
                <div className="w-14 h-14 rounded-full bg-[#eedab0] mx-auto flex items-center justify-center text-[#0e3b2b] mb-2 shadow-sm">
                  <Crown className="w-7 h-7 text-[#0e3b2b]" />
                </div>
                <h3 className="text-base font-bold text-[#0c3829]">المدير: ماجد التركي</h3>
                <p className="text-xs text-emerald-800 font-semibold mt-0.5">الصلاحية: مدير عام النظام (Super Admin)</p>
                <span className="inline-block bg-emerald-200 text-emerald-900 text-[10px] px-2.5 py-0.5 rounded-full font-bold mt-1.5">
                  موثق في Firebase Authentication
                </span>
              </div>

              <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
                <div><b>البريد المعتمد:</b> <span className="font-mono text-slate-700">majdaltrki8@gmail.com</span></div>
                <div><b>معرّف الخادم (UID):</b> <span className="font-mono text-[10px] text-slate-500">{auth.currentUser?.uid || "جلسة إدارية موثقة"}</span></div>
                <div><b>العمولة المعتمدة:</b> <span className="text-emerald-700 font-bold">0 ريال يمني (0%)</span></div>
                <div><b>المدينة التشغيلية:</b> <span className="text-[#0c3829] font-bold">{activeCity}</span></div>
              </div>

              <div className="flex gap-2 pt-2">
                <Button kind="outline" className="flex-1 text-xs" onClick={() => { setAdminProfileOpen(false); route("/admin/audit"); }}>
                  <ClipboardList className="w-4 h-4" /> سجل التدقيق
                </Button>
                <Button
                  kind="danger"
                  className="flex-1 text-xs"
                  onClick={async () => {
                    await clearServerAndFirebaseSession();
                    setRole(null);
                    safeStorage.removeItem("yafa-role");
                    if (typeof document !== "undefined") {
                      document.cookie = "yafa-role=; path=/; max-age=0; SameSite=Lax";
                    }
                    toastMessage("تم تسجيل الخروج بنجاح");
                    setAdminProfileOpen(false);
                    route("/entry");
                  }}
                >
                  <LogOut className="w-4 h-4" /> تسجيل الخروج
                </Button>
              </div>
            </div>
          </Modal>
        )}
      </div>
    </div>
  );
}

const sectionFirestoreMap: Record<string, string> = {
  establishments: "establishments",
  stores: "establishments",
  users: "users",
  products: "products",
  orders: "orders",
  ads: "advertisements",
  used: "usedAds",
  vehicles: "usedAds",
  notifications: "notifications",
  categories: "categories",
  cities: "cities",
  roles: "roles",
  complaints: "complaints",
  referrals: "referrals",
  professionals: "professionals",
  audit: "auditLogs",
};

const sectionDocStorageMap: Record<string, { collection: "settings" | "admins"; docId: string; isProtected?: boolean }> = {
  promotions: { collection: "settings", docId: "section_promotions" },
  media: { collection: "settings", docId: "section_media" },
  settings: { collection: "settings", docId: "section_settings" },
  payments: { collection: "admins", docId: "section_payments", isProtected: true },
  settlements: { collection: "admins", docId: "section_settlements", isProtected: true },
  backup: { collection: "admins", docId: "section_backup", isProtected: true },
  reports: { collection: "admins", docId: "section_reports", isProtected: true },
  analytics: { collection: "admins", docId: "section_analytics", isProtected: true },
};

const PROTECTED_ADMIN_COLLECTIONS = new Set(["users", "orders", "complaints", "roles", "referrals", "auditLogs"]);
const IMAGE_CAPABLE_SECTIONS = new Set(["establishments", "stores", "products", "categories", "ads", "used", "vehicles", "professionals", "promotions", "media"]);
const ORDERABLE_SECTIONS = new Set(["establishments", "stores", "categories", "ads", "products", "promotions", "media"]);
const PUBLISHABLE_SECTIONS = new Set(["establishments", "stores", "products", "categories", "ads", "used", "vehicles", "professionals", "notifications", "promotions", "media"]);

function isItemPublishedOrActive(item: AdminRecordItem): boolean {
  if (typeof item.published === "boolean") return item.published;
  return item.status === "نشط" || item.status === "معتمدة" || item.status === "منشور";
}

function getSectionUploadPath(fsCollection: string | undefined, section: string, recordId: string, ext: string): string {
  const safeId = recordId.replace(/[^a-zA-Z0-9_-]/g, "_") || "item";
  const ts = Date.now();
  if (fsCollection === "establishments") return `establishments/${safeId}/${ts}.${ext}`;
  if (fsCollection === "products") return `products/${safeId}/${ts}.${ext}`;
  if (fsCollection === "categories") return `categories/${safeId}/${ts}.${ext}`;
  if (fsCollection === "advertisements") return `advertisements/${safeId}/${ts}.${ext}`;
  if (fsCollection === "usedAds") return `used/${safeId}_${ts}.${ext}`;
  return `app-images/section_${section.replace(/[^a-zA-Z0-9_-]/g, "_")}/${safeId}_${ts}.${ext}`;
}

function AdminSectionDetailView({ section, setRole }: { section: string; setRole: (r: Role) => void }) {
  const [items, setItems] = useState<AdminRecordItem[]>([]);
  const [queryText, setQueryText] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("الكل");
  const [sortBy, setSortBy] = useState<"name" | "date" | "status" | "order">(ORDERABLE_SECTIONS.has(section) ? "order" : "date");
  const [activeModal, setActiveModal] = useState<"add" | "edit" | "delete" | null>(null);
  const [selectedItem, setSelectedItem] = useState<AdminRecordItem | null>(null);
  const [actionHint, setActionHint] = useState("");
  const [savingRecord, setSavingRecord] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const actionLockRef = useRef<boolean>(false);
  const hadCloudRowsRef = useRef<boolean>(false);

  const [formTitle, setFormTitle] = useState("");
  const [formDetail, setFormDetail] = useState("");
  const [formStatus, setFormStatus] = useState<AdminRecordItem["status"]>("نشط");
  const [formImage, setFormImage] = useState("");
  const [formFile, setFormFile] = useState<File | null>(null);
  const [formPreviewUrl, setFormPreviewUrl] = useState("");

  const [metaTitle, metaSubtitle] = adminMeta[section] || [section, "إدارة سجلات المنصة"];
  const fsCollection = sectionFirestoreMap[section];
  const fsSectionDoc = sectionDocStorageMap[section];
  const isReadOnlyAudit = section === "audit";
  const supportsImages = IMAGE_CAPABLE_SECTIONS.has(section);
  const supportsOrdering = ORDERABLE_SECTIONS.has(section);
  const supportsPublishToggle = PUBLISHABLE_SECTIONS.has(section);

  const clearPendingImage = () => {
    if (formPreviewUrl && formPreviewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(formPreviewUrl);
    }
    setFormFile(null);
    setFormPreviewUrl("");
  };

  const handlePickRecordImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const validation = await validateImageFileSignature(file, 15_000_000);
    if (!validation.valid) return toastMessage(validation.error || "ملف الصورة غير صالح");
    if (formPreviewUrl && formPreviewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(formPreviewUrl);
    }
    setFormFile(file);
    setFormPreviewUrl(URL.createObjectURL(file));
  };

  useEffect(() => {
    hadCloudRowsRef.current = false;
    setItems(loadAdminSectionRows(section));
    if (!fsCollection && !fsSectionDoc) return;
    let active = true;
    let unsub: (() => void) | null = null;
    let authUnsub: (() => void) | null = null;

    const attachListener = () => {
      if (!active || unsub) return;
      if (fsSectionDoc) {
        unsub = onSnapshot(
          doc(db, fsSectionDoc.collection, fsSectionDoc.docId),
          (snap) => {
            if (!active) return;
            if (snap.exists() && Array.isArray(snap.data()?.items)) {
              const cloudItems = snap.data().items as AdminRecordItem[];
              hadCloudRowsRef.current = true;
              setItems(cloudItems);
              saveAdminSectionData(section, cloudItems);
            }
          },
          (err) => {
            logFirestoreError(err, OperationType.GET, `${fsSectionDoc.collection}/${fsSectionDoc.docId}`);
          },
        );
        return;
      }

      if (!fsCollection) return;
      unsub = onSnapshot(
        collection(db, fsCollection),
        (snap) => {
          if (!active) return;
          if (snap.empty) {
            if (hadCloudRowsRef.current) {
              setItems([]);
              if (section !== "audit") saveAdminSectionData(section, []);
            }
            return;
          }
          hadCloudRowsRef.current = true;
          const cloudRows: AdminRecordItem[] = snap.docs.map((d, idx) => {
            const data = d.data() as any;
            const statusVal: AdminRecordItem["status"] =
              data.published === false
                ? "غير منشور"
                : data.status === "متوقف" || data.status === "مرفوضة" || data.status === "غير منشور" || data.approved === false
                  ? data.approved === false && !data.status
                    ? "قيد المراجعة"
                    : data.status || "قيد المراجعة"
                  : data.approved === true && (!data.status || data.status === "قيد المراجعة")
                    ? "معتمدة"
                    : data.status || "نشط";
            const imgVal = data.image || data.imageUrl || data.logo || data.coverImage || (Array.isArray(data.images) && data.images[0]) || "";
            return {
              id: d.id,
              title: section === "audit" ? `${data.action || "إجراء"} — ${data.section || ""}` : data.title || data.name || data.customerName || d.id,
              detail:
                section === "audit"
                  ? `${data.target || ""} · بواسطة: ${data.admin || data.adminEmail || "الإدارة"}`
                  : data.detail ||
                    [data.specialty, data.district, data.activity, data.phone, data.email, data.price ? `${data.price} ر.ي` : ""]
                      .filter(Boolean)
                      .join(" · ") ||
                    "سجل متزامن مع Firestore",
              status: statusVal,
              published: typeof data.published === "boolean" ? data.published : statusVal !== "غير منشور" && statusVal !== "متوقف" && statusVal !== "مرفوضة",
              image: typeof imgVal === "string" ? imgVal : undefined,
              order: typeof data.order === "number" ? data.order : idx + 1,
              date:
                data.date ||
                (data.timestamp || data.createdAt
                  ? new Intl.DateTimeFormat("ar-YE", { dateStyle: "medium" }).format(new Date(data.timestamp || data.createdAt))
                  : "اليوم"),
            };
          });
          setItems(cloudRows);
          if (section !== "audit") saveAdminSectionData(section, cloudRows);
        },
        (err) => {
          logFirestoreError(err, OperationType.LIST, fsCollection);
        },
      );
    };

    const initListener = async () => {
      try {
        if (typeof auth.authStateReady === "function") {
          await auth.authStateReady();
        }
        if (!active) return;
        const requiresAdminAuth = (fsCollection && PROTECTED_ADMIN_COLLECTIONS.has(fsCollection)) || Boolean(fsSectionDoc?.isProtected);
        if (requiresAdminAuth) {
          if (auth.currentUser) {
            const check = await verifyFirebaseAdminAuthority();
            if (active && check.isAdmin) attachListener();
          } else {
            authUnsub = onAuthStateChanged(auth, async (fbUser) => {
              if (!active || !fbUser) return;
              const check = await verifyFirebaseAdminAuthority();
              if (active && check.isAdmin) attachListener();
            });
          }
        } else {
          attachListener();
        }
      } catch (err) {
        logFirestoreError(err, OperationType.LIST, fsCollection || section);
      }
    };

    void initListener();

    return () => {
      active = false;
      if (unsub) unsub();
      if (authUnsub) authUnsub();
    };
  }, [section, fsCollection, fsSectionDoc]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const search = new URLSearchParams(window.location.search);
      const action = search.get("action");
      setActionHint("");
      if (isReadOnlyAudit) return;
      if (action === "add") {
        setFormTitle("");
        setFormDetail("");
        setFormStatus("نشط");
        setFormImage("");
        clearPendingImage();
        setActiveModal("add");
      } else if (action === "edit") {
        setActionHint("اختر أي سجل أدناه ثم اضغط زر «تعديل» لحفظ التعديلات.");
      } else if (action === "delete") {
        setActionHint("اختر أي سجل أدناه ثم اضغط زر «حذف» لإزالته بشكل آمن.");
      } else if (action === "toggle") {
        setActionHint("اختر أي سجل أدناه ثم اضغط «تفعيل / نشر» أو «تعطيل / إلغاء النشر».");
      }
    }
  }, [section, isReadOnlyAudit]);

  const filteredAndSortedItems = useMemo(() => {
    return items
      .filter((item) => {
        const matchesQuery =
          !queryText.trim() ||
          item.title.toLowerCase().includes(queryText.toLowerCase()) ||
          item.detail.toLowerCase().includes(queryText.toLowerCase()) ||
          item.id.toLowerCase().includes(queryText.toLowerCase());
        const matchesStatus = statusFilter === "الكل" || item.status === statusFilter;
        return matchesQuery && matchesStatus;
      })
      .sort((a, b) => {
        if (sortBy === "order") return (a.order ?? 9999) - (b.order ?? 9999);
        if (sortBy === "name") return a.title.localeCompare(b.title);
        if (sortBy === "status") return a.status.localeCompare(b.status);
        return b.id.localeCompare(a.id);
      });
  }, [items, queryText, statusFilter, sortBy]);

  const syncSectionArrayDocToFirestore = async (nextList: AdminRecordItem[]): Promise<boolean> => {
    if (!fsSectionDoc) return false;
    const authority = await verifyFirebaseAdminAuthority();
    if (!authority.isAdmin) {
      toastMessage(authority.reason || "يتطلب الحفظ السحابي جلسة مدير موثقة في Firebase");
      return false;
    }
    try {
      await setDoc(
        doc(db, fsSectionDoc.collection, fsSectionDoc.docId),
        { section, items: nextList, updatedAt: new Date().toISOString(), updatedBy: authority.email || authority.uid || "admin" },
        { merge: true },
      );
      return true;
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `${fsSectionDoc.collection}/${fsSectionDoc.docId}`);
      toastMessage("تعذر حفظ القائمة في قاعدة بيانات Firestore — تحقق من الصلاحيات");
      return false;
    }
  };

  const syncRecordToFirestore = async (
    item: AdminRecordItem,
    op: "save" | "delete",
    approvedFlag?: boolean,
    isNew = false,
    nextFullList?: AdminRecordItem[],
  ): Promise<boolean> => {
    if (isReadOnlyAudit) return true;
    if (fsSectionDoc) {
      if (!nextFullList) return false;
      return syncSectionArrayDocToFirestore(nextFullList);
    }
    if (!fsCollection) return true;

    const authority = await verifyFirebaseAdminAuthority();
    if (!authority.isAdmin) {
      toastMessage(authority.reason || "يتطلب الحفظ السحابي جلسة مدير موثقة في Firebase");
      return false;
    }

    try {
      if (op === "delete") {
        await deleteDoc(doc(db, fsCollection, item.id));
        return true;
      }

      const nowIso = new Date().toISOString();
      const isPublished = typeof approvedFlag === "boolean" ? approvedFlag : isItemPublishedOrActive(item);

      const payload: Record<string, any> = {
        id: item.id,
        title: item.title,
        name: item.title,
        detail: item.detail,
        status: item.status,
        published: isPublished,
        active: isPublished,
        updatedAt: nowIso,
      };
      if (typeof item.order === "number") payload.order = item.order;
      if (typeof approvedFlag === "boolean") payload.approved = approvedFlag;
      if (item.image !== undefined) {
        payload.image = item.image;
        payload.imageUrl = item.image;
        if (fsCollection === "establishments") payload.logo = item.image;
        if (fsCollection === "products") payload.images = item.image ? [item.image] : [];
      }

      if (fsCollection === "establishments") {
        payload.approved = isPublished;
        if (isNew) {
          payload.ownerId = authority.uid || "admin";
          payload.district = "لبعوس";
          payload.activity = item.detail || "متجر تجاري";
          payload.createdAt = nowIso;
        }
      } else if (fsCollection === "products") {
        payload.approved = isPublished;
        if (isNew) {
          payload.ownerId = authority.uid || "admin";
          payload.establishmentId = "yafa-official";
          payload.price = 0;
          payload.createdAt = nowIso;
        }
      } else if (fsCollection === "usedAds") {
        payload.approved = isPublished;
        if (isNew) {
          payload.ownerId = authority.uid || "admin";
          payload.sellerId = authority.uid || "admin";
          payload.createdAt = nowIso;
        }
      } else if (fsCollection === "professionals" && isNew) {
        payload.specialty = item.detail && item.detail.trim().length >= 2 ? item.detail.trim() : "خدمات فنية";
        payload.phone = "770000000";
        payload.district = "لبعوس";
        payload.workLocation = "يافع";
        payload.approved = isPublished;
        payload.createdAt = nowIso;
      } else if (fsCollection === "cities" && isNew) {
        payload.districts = ["المركز الرئيسي"];
        payload.localManager = "بانتظار التعيين";
        payload.storesCount = 0;
      }

      await setDoc(doc(db, fsCollection, item.id), payload, { merge: true });
      return true;
    } catch (err) {
      logFirestoreError(err, op === "delete" ? OperationType.DELETE : OperationType.WRITE, `${fsCollection}/${item.id}`);
      toastMessage("تعذر حفظ التغيير في قاعدة بيانات Firestore — تحقق من الصلاحيات");
      return false;
    }
  };

  const resolveEditedImageUrl = async (recordId: string, existingUrl: string): Promise<string> => {
    if (!formFile) return existingUrl;
    setUploadProgress(0);
    const compressed = await compressImageFileToBlob(formFile);
    const storagePath = getSectionUploadPath(fsCollection, section, recordId, compressed.ext);
    const uploaded = await uploadAdminStorageFile(compressed.blob, storagePath, (pct) => setUploadProgress(pct), { section, recordId });
    return uploaded.url;
  };

  const handleSaveAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (isReadOnlyAudit || savingRecord || actionLockRef.current) return;
    if (!formTitle.trim()) return toastMessage("يرجى إدخال العنوان");
    const newId = `${section.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`;
    actionLockRef.current = true;
    setSavingRecord(true);
    try {
      const uploadedImage = supportsImages && formFile ? await resolveEditedImageUrl(newId, formImage.trim()) : formImage.trim();
      const isPub = formStatus === "نشط" || formStatus === "معتمدة" || formStatus === "منشور";
      const newItem: AdminRecordItem = {
        id: newId,
        title: formTitle.trim(),
        detail: formDetail.trim() || "بيانات معتمدة من الإدارة العامة",
        status: formStatus,
        published: isPub,
        image: uploadedImage || undefined,
        order: items.length + 1,
        date: new Intl.DateTimeFormat("ar-YE", { dateStyle: "medium" }).format(new Date()),
      };
      const next = [newItem, ...items];
      const synced = await syncRecordToFirestore(newItem, "save", isPub, true, next);
      if (!synced) return;
      setItems(next);
      saveAdminSectionData(section, next);
      recordAdminAudit("إضافة سجل جديد", metaTitle, `إضافة: ${newItem.title} (${newItem.id})`);
      toastMessage(`تمت إضافة ${newItem.title} وحفظه بنجاح`);
      clearPendingImage();
      setActiveModal(null);
    } catch (err: any) {
      toastMessage(err?.message || "تعذر رفع الصورة أو حفظ السجل");
    } finally {
      actionLockRef.current = false;
      setSavingRecord(false);
      setUploadProgress(null);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (isReadOnlyAudit || !selectedItem || !formTitle.trim() || savingRecord || actionLockRef.current) return;
    actionLockRef.current = true;
    setSavingRecord(true);
    try {
      const oldImageUrl = selectedItem.image;
      const uploadedImage = supportsImages && formFile ? await resolveEditedImageUrl(selectedItem.id, formImage) : formImage;
      const isPub = formStatus === "نشط" || formStatus === "معتمدة" || formStatus === "منشور";
      const updatedItem: AdminRecordItem = {
        ...selectedItem,
        title: formTitle.trim(),
        detail: formDetail.trim() || selectedItem.detail,
        status: formStatus,
        published: isPub,
        image: uploadedImage || "",
        date: new Intl.DateTimeFormat("ar-YE", { dateStyle: "medium" }).format(new Date()),
      };
      const next = items.map((it) => (it.id === selectedItem.id ? updatedItem : it));
      const synced = await syncRecordToFirestore(updatedItem, "save", isPub, false, next);
      if (!synced) return;
      if (oldImageUrl && oldImageUrl !== updatedItem.image) {
        void safeDeleteStorageObjectIfUnused(oldImageUrl, fsCollection ? { collection: fsCollection, docId: selectedItem.id } : undefined);
      }
      setItems(next);
      saveAdminSectionData(section, next);
      recordAdminAudit("تعديل سجل", metaTitle, `تعديل: ${formTitle.trim()} (${selectedItem.id})`);
      toastMessage(`تم حفظ تعديلات ${formTitle.trim()} بنجاح`);
      clearPendingImage();
      setActiveModal(null);
      setSelectedItem(null);
    } catch (err: any) {
      toastMessage(err?.message || "تعذر حفظ التعديلات");
    } finally {
      actionLockRef.current = false;
      setSavingRecord(false);
      setUploadProgress(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (isReadOnlyAudit || !selectedItem || savingRecord || actionLockRef.current) return;
    actionLockRef.current = true;
    setSavingRecord(true);
    try {
      const targetImage = selectedItem.image;
      const next = items.filter((it) => it.id !== selectedItem.id);
      const synced = await syncRecordToFirestore(selectedItem, "delete", undefined, false, next);
      if (!synced) return;
      if (targetImage) {
        void safeDeleteStorageObjectIfUnused(targetImage, fsCollection ? { collection: fsCollection, docId: selectedItem.id } : undefined);
      }
      setItems(next);
      saveAdminSectionData(section, next);
      recordAdminAudit("حذف آمن لسجل", metaTitle, `حذف: ${selectedItem.title} (${selectedItem.id})`);
      toastMessage(`تم حذف ${selectedItem.title} بشكل آمن`);
      setActiveModal(null);
      setSelectedItem(null);
    } catch (err: any) {
      toastMessage(err?.message || "تعذر حذف السجل");
    } finally {
      actionLockRef.current = false;
      setSavingRecord(false);
    }
  };

  const handleToggleStatus = async (item: AdminRecordItem) => {
    if (isReadOnlyAudit || savingRecord || actionLockRef.current) return;
    actionLockRef.current = true;
    setSavingRecord(true);
    try {
      const currentlyActive = isItemPublishedOrActive(item);
      const nextStatus: AdminRecordItem["status"] = currentlyActive ? "متوقف" : "نشط";
      const nextPub = nextStatus === "نشط";
      const updatedItem = { ...item, status: nextStatus, published: nextPub };
      const next = items.map((it) => (it.id === item.id ? updatedItem : it));
      const synced = await syncRecordToFirestore(updatedItem, "save", nextPub, false, next);
      if (!synced) return;
      setItems(next);
      saveAdminSectionData(section, next);
      recordAdminAudit(nextPub ? "تفعيل سجل" : "تعطيل سجل", metaTitle, `تغيير حالة: ${item.title} إلى ${nextStatus}`);
      toastMessage(`تم ${nextPub ? "تفعيل" : "تعطيل"} ${item.title}`);
    } catch (err: any) {
      toastMessage(err?.message || "تعذر تحديث الحالة");
    } finally {
      actionLockRef.current = false;
      setSavingRecord(false);
    }
  };

  const handleTogglePublish = async (item: AdminRecordItem) => {
    if (isReadOnlyAudit || savingRecord || actionLockRef.current) return;
    actionLockRef.current = true;
    setSavingRecord(true);
    try {
      const nextPublished = !isItemPublishedOrActive(item);
      const nextStatus: AdminRecordItem["status"] = nextPublished ? "منشور" : "غير منشور";
      const updatedItem = { ...item, status: nextStatus, published: nextPublished };
      const next = items.map((it) => (it.id === item.id ? updatedItem : it));
      const synced = await syncRecordToFirestore(updatedItem, "save", nextPublished, false, next);
      if (!synced) return;
      setItems(next);
      saveAdminSectionData(section, next);
      recordAdminAudit(nextPublished ? "نشر سجل" : "إلغاء نشر سجل", metaTitle, `${nextPublished ? "نشر" : "إلغاء نشر"}: ${item.title}`);
      toastMessage(nextPublished ? `تم نشر ${item.title} للجميع بنجاح` : `تم إلغاء نشر ${item.title} وإخفاؤه مؤقتاً`);
    } catch (err: any) {
      toastMessage(err?.message || "تعذر تحديث حالة النشر");
    } finally {
      actionLockRef.current = false;
      setSavingRecord(false);
    }
  };

  const handleApproveReject = async (item: AdminRecordItem, approve: boolean) => {
    if (isReadOnlyAudit || savingRecord || actionLockRef.current) return;
    actionLockRef.current = true;
    setSavingRecord(true);
    try {
      const nextStatus: AdminRecordItem["status"] = approve ? "معتمدة" : "مرفوضة";
      const updatedItem = { ...item, status: nextStatus, published: approve };
      const next = items.map((it) => (it.id === item.id ? updatedItem : it));
      const synced = await syncRecordToFirestore(updatedItem, "save", approve, false, next);
      if (!synced) return;
      setItems(next);
      saveAdminSectionData(section, next);
      recordAdminAudit(approve ? "اعتماد رسمي" : "رفض طلب", metaTitle, `${approve ? "اعتماد" : "رفض"}: ${item.title} (${item.id})`);
      toastMessage(approve ? `تم اعتماد ${item.title} ونشره` : `تم رفض ${item.title}`);
    } catch (err: any) {
      toastMessage(err?.message || "تعذر اعتماد أو رفض الطلب");
    } finally {
      actionLockRef.current = false;
      setSavingRecord(false);
    }
  };

  const handleMoveOrder = async (item: AdminRecordItem, direction: -1 | 1) => {
    if (!supportsOrdering || isReadOnlyAudit || savingRecord || actionLockRef.current) return;
    const ordered = [...items].sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999));
    const idx = ordered.findIndex((it) => it.id === item.id);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= ordered.length) return;
    [ordered[idx], ordered[targetIdx]] = [ordered[targetIdx], ordered[idx]];
    const normalized = ordered.map((it, i) => ({ ...it, order: i + 1 }));
    actionLockRef.current = true;
    setSavingRecord(true);
    try {
      if (fsSectionDoc) {
        const ok = await syncSectionArrayDocToFirestore(normalized);
        if (!ok) return;
      } else {
        const okA = await syncRecordToFirestore(normalized[idx], "save");
        const okB = await syncRecordToFirestore(normalized[targetIdx], "save");
        if (!okA || !okB) return;
      }
      setItems(normalized);
      saveAdminSectionData(section, normalized);
      setSortBy("order");
      recordAdminAudit("تعديل ترتيب السجلات", metaTitle, `تغيير ترتيب: ${item.title}`);
      toastMessage(`تم تحديث ترتيب ${item.title}`);
    } catch (err: any) {
      toastMessage(err?.message || "تعذر تحديث الترتيب");
    } finally {
      actionLockRef.current = false;
      setSavingRecord(false);
    }
  };

  const openEdit = (item: AdminRecordItem) => {
    clearPendingImage();
    setSelectedItem(item);
    setFormTitle(item.title);
    setFormDetail(item.detail);
    setFormStatus(item.status);
    setFormImage(item.image || "");
    setActiveModal("edit");
  };

  const openDelete = (item: AdminRecordItem) => {
    setSelectedItem(item);
    setActiveModal("delete");
  };

  const exportSectionCSV = () => {
    const header = ["المعرف", "العنوان", "التفاصيل", "الحالة", "التاريخ"];
    const rows = items.map((it) => [it.id, it.title, it.detail, it.status, it.date]);
    const csvContent = [header, ...rows].map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([`\uFEFF${csvContent}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `yafaone-${section}-${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toastMessage(`تم تصدير سجلات ${metaTitle} بنجاح`);
  };

  return (
    <div className="min-h-screen bg-[#121615] flex items-center justify-center p-0 md:p-6 text-slate-800 antialiased font-sans select-none" dir="rtl">
      <div className="relative w-full max-w-[430px] min-h-screen md:min-h-[915px] md:h-[915px] bg-[#f5f8f5] overflow-y-auto overflow-x-hidden md:rounded-[52px] shadow-2xl flex flex-col justify-between border-4 border-black/40">
        <header className="sticky top-0 z-40 bg-[#0c3829] text-white p-3.5 shadow-md flex items-center justify-between">
          <button type="button" className="flex items-center gap-1 text-[#e4c485] font-bold text-xs hover:text-white" onClick={() => route("/admin/dashboard")}>
            <ChevronLeft className="w-4 h-4 transform rotate-180" />
            <span>لوحة الإدارة</span>
          </button>
          <div className="text-center">
            <h1 className="text-sm font-extrabold text-white">{metaTitle}</h1>
            <span className="text-[10px] text-[#e4c485]">المدير: ماجد التركي</span>
          </div>
          <button type="button" className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white" onClick={() => route("/admin/dashboard")}>
            <X className="w-4 h-4" />
          </button>
        </header>

        <main className="flex-1 p-3.5 pb-28 space-y-3">
          {(section === "audit" || section === "backup") && <ServerSecurityAuditPanel />}

          <div className="flex items-center justify-between px-1">
            <p className="text-[11px] text-slate-500 font-medium max-w-[70%]">{metaSubtitle}</p>
            <span className="bg-[#fcf5e5] text-amber-800 border border-amber-200 text-[10px] font-bold px-2 py-0.5 rounded-lg">
              {filteredAndSortedItems.length} سجل
            </span>
          </div>

          {actionHint && (
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 font-semibold flex items-center justify-between gap-2">
              <span>{actionHint}</span>
              <button type="button" onClick={() => setActionHint("")}><X className="w-3.5 h-3.5" /></button>
            </div>
          )}

          <div className="relative">
            <Search className="w-4 h-4 absolute right-3 top-3 text-slate-400" />
            <input value={queryText} onChange={(e) => setQueryText(e.target.value)} placeholder={`البحث في ${metaTitle}...`} className="w-full text-xs pr-9 pl-3 py-2 bg-white rounded-xl border border-slate-200 shadow-xs focus:border-[#0c3829] outline-none" />
          </div>

          <div className="flex items-center justify-between gap-2">
            {!isReadOnlyAudit ? (
              <Button kind="gold" className="flex-1 text-xs py-1.5 h-9" disabled={savingRecord} onClick={() => { setFormTitle(""); setFormDetail(""); setFormStatus("نشط"); setFormImage(""); clearPendingImage(); setActiveModal("add"); }}>
                <Plus className="w-4 h-4" /> إضافة جديد
              </Button>
            ) : (
              <div className="flex-1 text-[11px] font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                سجل تدقيق محمي (للقراءة فقط)
              </div>
            )}
            <div className="flex gap-1.5">
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="text-[10.5px] font-bold p-1.5 rounded-xl border border-slate-200 bg-white">
                {supportsOrdering && <option value="order">الترتيب</option>}
                <option value="date">الأحدث</option>
                <option value="name">الاسم</option>
                <option value="status">الحالة</option>
              </select>
              <button type="button" className="p-2 bg-white border border-slate-200 rounded-xl text-slate-700 hover:bg-slate-50 text-[10px]" onClick={exportSectionCSV} title="تصدير CSV">
                <Download className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex gap-1 overflow-x-auto pb-1 text-[10px] font-bold">
            {["الكل", "نشط", "منشور", "معتمدة", "قيد المراجعة", "معلق", "غير منشور", "متوقف", "مرفوضة"].map((st) => (
              <button
                key={st}
                type="button"
                className={`px-2.5 py-1 rounded-lg border shrink-0 transition-colors ${statusFilter === st ? "bg-[#0c3829] text-white border-[#0c3829]" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}
                onClick={() => setStatusFilter(st)}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            {filteredAndSortedItems.length ? (
              filteredAndSortedItems.map((item) => {
                const isPub = isItemPublishedOrActive(item);
                return (
                  <article key={item.id} className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {supportsImages && item.image && (
                          <img src={item.image} alt={item.title} className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-100" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <strong className="text-xs text-slate-900">{item.title}</strong>
                            <span className="text-[9px] font-mono text-slate-400">({item.id})</span>
                          </div>
                          <p className="text-[10.5px] text-slate-500 mt-0.5">{item.detail}</p>
                          <small className="text-[9px] text-slate-400 block mt-1">تاريخ: {item.date}</small>
                        </div>
                      </div>
                      <span
                        className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          item.status === "نشط" || item.status === "معتمدة" || item.status === "منشور"
                            ? "bg-emerald-100 text-emerald-800"
                            : item.status === "قيد المراجعة" || item.status === "معلق" || item.status === "غير منشور"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>

                    {!isReadOnlyAudit && (
                      <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-slate-100">
                        {supportsOrdering && (
                          <>
                            <button type="button" disabled={savingRecord} onClick={() => handleMoveOrder(item, -1)} title="تقديم للأعلى" className="p-1 rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-50">
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button type="button" disabled={savingRecord} onClick={() => handleMoveOrder(item, 1)} title="تأخير للأسفل" className="p-1 rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-50">
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </>
                        )}
                        {supportsImages && (
                          <button type="button" disabled={savingRecord} className="px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold hover:bg-amber-100 flex items-center gap-1 disabled:opacity-50" onClick={() => openEdit(item)}>
                            <Image className="w-3 h-3" />
                            <span>تغيير الصورة</span>
                          </button>
                        )}
                        {(section === "establishments" || section === "stores" || section === "used" || section === "vehicles" || section === "referrals" || section === "professionals") && item.status !== "معتمدة" && (
                          <button type="button" disabled={savingRecord} className="px-2.5 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold hover:bg-emerald-700 flex items-center gap-1 disabled:opacity-50" onClick={() => handleApproveReject(item, true)}>
                            <Check className="w-3 h-3" />
                            <span>اعتماد</span>
                          </button>
                        )}
                        {(section === "establishments" || section === "stores" || section === "used" || section === "vehicles" || section === "referrals" || section === "professionals") && item.status !== "مرفوضة" && (
                          <button type="button" disabled={savingRecord} className="px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold hover:bg-amber-100 flex items-center gap-1 disabled:opacity-50" onClick={() => handleApproveReject(item, false)}>
                            <X className="w-3 h-3" />
                            <span>رفض</span>
                          </button>
                        )}
                        {supportsPublishToggle && (
                          <button
                            type="button"
                            disabled={savingRecord}
                            className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 border disabled:opacity-50 ${
                              isPub ? "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100" : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                            }`}
                            onClick={() => handleTogglePublish(item)}
                          >
                            {isPub ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            <span>{isPub ? "إلغاء النشر" : "نشر"}</span>
                          </button>
                        )}
                        <button type="button" disabled={savingRecord} className="px-2.5 py-0.5 rounded-md bg-[#edf6f0] text-emerald-800 text-[10px] font-bold hover:bg-emerald-100 flex items-center gap-1 disabled:opacity-50" onClick={() => handleToggleStatus(item)}>
                          <Check className="w-3 h-3" />
                          <span>{isPub ? "تعطيل" : "تفعيل"}</span>
                        </button>
                        <button type="button" disabled={savingRecord} className="px-2.5 py-0.5 rounded-md bg-[#eaf3f8] text-sky-800 text-[10px] font-bold hover:bg-sky-100 flex items-center gap-1 disabled:opacity-50" onClick={() => openEdit(item)}>
                          <Pencil className="w-3 h-3" />
                          <span>تعديل</span>
                        </button>
                        <button type="button" disabled={savingRecord} className="px-2.5 py-0.5 rounded-md bg-[#fdeeed] text-rose-700 text-[10px] font-bold hover:bg-rose-100 flex items-center gap-1 disabled:opacity-50" onClick={() => openDelete(item)}>
                          <Trash2 className="w-3 h-3" />
                          <span>حذف</span>
                        </button>
                      </div>
                    )}
                  </article>
                );
              })
            ) : (
              <div className="p-8 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 space-y-2">
                <Box className="w-8 h-8 text-amber-600 mx-auto" />
                <h4 className="text-xs font-bold">لا توجد سجلات مطابقة</h4>
                <p className="text-[10px]">يمكنك إضافة سجل جديد أو مسح معايير البحث.</p>
                <Button kind="outline" className="text-xs mx-auto" onClick={() => { setQueryText(""); setStatusFilter("الكل"); }}>
                  عرض جميع السجلات
                </Button>
              </div>
            )}
          </div>
        </main>

        <AdminBottomNav setRole={setRole} />

        {activeModal === "add" && (
          <Modal title={`إضافة سجل جديد في ${metaTitle}`} close={() => { if (!savingRecord) { clearPendingImage(); setActiveModal(null); } }}>
            <form onSubmit={handleSaveAdd} className="space-y-3 text-right" dir="rtl">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">الاسم أو العنوان *</label>
                <input value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="مثال: منشأة جديدة / صنف جديد" className="w-full text-xs p-2 rounded-xl border border-slate-300" required />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">التفاصيل أو الوصف *</label>
                <textarea value={formDetail} onChange={(e) => setFormDetail(e.target.value)} placeholder="أدخل التفاصيل والمنطقة والبيانات التوضيحية" className="w-full text-xs p-2 rounded-xl border border-slate-300 h-16" required />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">الحالة الإدارية</label>
                <select value={formStatus} onChange={(e) => setFormStatus(e.target.value as any)} className="w-full text-xs p-2 rounded-xl border border-slate-300">
                  <option value="نشط">نشط (مفعل ومنشور للجميع)</option>
                  <option value="منشور">منشور</option>
                  <option value="قيد المراجعة">قيد المراجعة</option>
                  <option value="غير منشور">غير منشور</option>
                  <option value="معلق">معلق</option>
                  <option value="متوقف">متوقف</option>
                </select>
              </div>
              {supportsImages && (
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">صورة السجل (اختياري — تُفحص وتُضغط وتُرفع تلقائياً)</label>
                  <div className="flex items-center gap-2 flex-wrap">
                    {(formPreviewUrl || formImage) && (
                      <img src={formPreviewUrl || formImage} alt="معاينة الصورة" className="w-12 h-12 rounded-xl object-cover border border-slate-300" />
                    )}
                    <label className="btn btn-outline text-xs cursor-pointer">
                      <Upload className="w-3.5 h-3.5" /> اختيار صورة من المعرض
                      <input hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePickRecordImage} disabled={savingRecord} />
                    </label>
                  </div>
                  {uploadProgress !== null && (
                    <div className="mt-2 p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900">
                      جارٍ ضغط ورفع الصورة... {uploadProgress}%
                    </div>
                  )}
                </div>
              )}
              <div className="flex gap-2 pt-2">
                <Button type="submit" kind="gold" className="flex-1 text-xs" disabled={savingRecord}>
                  <Check className="w-4 h-4" />
                  {savingRecord ? (uploadProgress !== null ? `جارٍ الرفع (${uploadProgress}%)...` : "جارٍ الحفظ...") : "حفظ وإضافة السجل"}
                </Button>
                <Button type="button" kind="outline" className="text-xs" onClick={() => { clearPendingImage(); setActiveModal(null); }} disabled={savingRecord}>
                  إلغاء
                </Button>
              </div>
            </form>
          </Modal>
        )}

        {activeModal === "edit" && selectedItem && (
          <Modal title={`تعديل السجل (${selectedItem.id})`} close={() => { if (!savingRecord) { clearPendingImage(); setActiveModal(null); } }}>
            <form onSubmit={handleSaveEdit} className="space-y-3 text-right" dir="rtl">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">الاسم أو العنوان *</label>
                <input value={formTitle} onChange={(e) => setFormTitle(e.target.value)} className="w-full text-xs p-2 rounded-xl border border-slate-300" required />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">التفاصيل أو الوصف *</label>
                <textarea value={formDetail} onChange={(e) => setFormDetail(e.target.value)} className="w-full text-xs p-2 rounded-xl border border-slate-300 h-16" required />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">الحالة الإدارية</label>
                <select value={formStatus} onChange={(e) => setFormStatus(e.target.value as any)} className="w-full text-xs p-2 rounded-xl border border-slate-300">
                  <option value="نشط">نشط</option>
                  <option value="منشور">منشور</option>
                  <option value="قيد المراجعة">قيد المراجعة</option>
                  <option value="غير منشور">غير منشور</option>
                  <option value="معلق">معلق</option>
                  <option value="متوقف">متوقف</option>
                </select>
              </div>
              {supportsImages && (
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">تغيير صورة السجل</label>
                  <div className="flex items-center gap-2 flex-wrap">
                    {(formPreviewUrl || formImage) && (
                      <img src={formPreviewUrl || formImage} alt="معاينة الصورة" className="w-14 h-14 rounded-xl object-cover border border-slate-300" />
                    )}
                    <label className="btn btn-outline text-xs cursor-pointer">
                      <Upload className="w-3.5 h-3.5" /> اختيار من المعرض
                      <input hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePickRecordImage} disabled={savingRecord} />
                    </label>
                    {(formPreviewUrl || formImage) && (
                      <button type="button" disabled={savingRecord} className="text-[11px] text-rose-700 font-bold px-2 py-1 rounded-lg bg-rose-50 disabled:opacity-50" onClick={() => { clearPendingImage(); setFormImage(""); }}>
                        إزالة الصورة
                      </button>
                    )}
                  </div>
                  {uploadProgress !== null && (
                    <div className="mt-2 p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900">
                      جارٍ ضغط ورفع الصورة... {uploadProgress}%
                    </div>
                  )}
                </div>
              )}
              <div className="flex gap-2 pt-2">
                <Button type="submit" kind="gold" className="flex-1 text-xs" disabled={savingRecord}>
                  <Check className="w-4 h-4" />
                  {savingRecord ? (uploadProgress !== null ? `جارٍ الرفع (${uploadProgress}%)...` : "جارٍ الحفظ...") : "حفظ التعديلات"}
                </Button>
                <Button type="button" kind="outline" className="text-xs" onClick={() => { clearPendingImage(); setActiveModal(null); }} disabled={savingRecord}>
                  إلغاء
                </Button>
              </div>
            </form>
          </Modal>
        )}

        {activeModal === "delete" && selectedItem && (
          <Modal title="تأكيد الحذف الآمن" close={() => { if (!savingRecord) setActiveModal(null); }}>
            <div className="space-y-3 text-right" dir="rtl">
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 text-xs">
                <AlertTriangle className="w-5 h-5 text-rose-600 mb-1" />
                <p>هل أنت متأكد من حذف هذا السجل بشكل دائم؟</p>
                <strong className="block mt-1 font-bold">{selectedItem.title} ({selectedItem.id})</strong>
                <p className="text-[10px] text-rose-700 mt-1">سيتم توثيق عملية الحذف في سجل التدقيق وتنظيف ملفات الصور غير المستخدمة بأمان.</p>
              </div>
              <div className="flex gap-2 pt-2">
                <Button type="button" kind="danger" className="flex-1 text-xs" onClick={handleConfirmDelete} disabled={savingRecord}>
                  <Trash2 className="w-4 h-4" /> {savingRecord ? "جارٍ الحذف..." : "نعم، احذف السجل"}
                </Button>
                <Button type="button" kind="outline" className="text-xs" onClick={() => setActiveModal(null)} disabled={savingRecord}>
                  إلغاء
                </Button>
              </div>
            </div>
          </Modal>
        )}
      </div>
    </div>
  );
}

function ExchangeRateAdmin() {
  const [current, setCurrent] = useState<ExchangeRateData | null>(null);
  const [source, setSource] = useState(DEFAULT_EXCHANGE_RATES.source || "سوق عدن المالي - جنوب اليمن (معتمد رسمياً)");
  const [adminName, setAdminName] = useState(DEFAULT_EXCHANGE_RATES.adminName || "المدير العام ماجد التركي");
  const [autoUpdateEnabled, setAutoUpdateEnabled] = useState(DEFAULT_EXCHANGE_RATES.autoUpdateEnabled ?? false);
  const [values, setValues] = useState({ sarBuy: "", sarSell: "", usdBuy: "", usdSell: "" });
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<Array<{ timestamp: string; adminName: string; source: string; summary: string }>>([]);

  useEffect(() => {
    const applyLoaded = (d: ExchangeRateData) => {
      setCurrent(d);
      setSource(d.source);
      setAdminName(d.adminName || "المدير العام ماجد التركي");
      setAutoUpdateEnabled(Boolean(d.autoUpdateEnabled));
      setValues({
        sarBuy: String(d.rates.SAR.buy),
        sarSell: String(d.rates.SAR.sell),
        usdBuy: String(d.rates.USD.buy),
        usdSell: String(d.rates.USD.sell),
      });
      setHistory(d.history || []);
    };

    const localRates = loadExchangeRates();
    if (localRates) applyLoaded(localRates);

    getDoc(doc(db, "settings", "exchangeRates"))
      .then((snap) => {
        if (snap.exists() && isValidApprovedRateDoc(snap.data())) {
          const d = snap.data() as ExchangeRateData;
          applyLoaded(d);
          safeStorage.setItem(exchangeRateStorageKey, JSON.stringify(d));
        }
      })
      .catch(() => {});

    fetch("/api/exchange-rates")
      .then((res) => {
        const ct = res.headers.get("content-type");
        return res.ok && ct && ct.includes("application/json") ? res.json() : null;
      })
      .then((json) => {
        if (json?.success && json?.approved === true && isValidApprovedRateDoc(json?.data)) {
          const d = json.data as ExchangeRateData;
          applyLoaded(d);
          safeStorage.setItem(exchangeRateStorageKey, JSON.stringify(d));
        }
      })
      .catch(() => {});
  }, []);

  const publish = async (event: FormEvent) => {
    event.preventDefault();
    const numeric = Object.values(values).map(Number);
    if (!source.trim()) return toastMessage("يجب اختيار أو كتابة اسم المصدر الموثوق");
    if (!adminName.trim()) return toastMessage("يجب إدخال اسم المسؤول");
    if (!numeric.every((value) => Number.isFinite(value) && value > 0)) return toastMessage("جميع أسعار الشراء والبيع مطلوبة ويجب أن تكون أكبر من صفر");
    setSaving(true);
    try {
      const payloadData = {
        rates: { SAR: { buy: numeric[0], sell: numeric[1] }, USD: { buy: numeric[2], sell: numeric[3] } },
        source: source.trim(),
        adminName: adminName.trim(),
        autoUpdateEnabled,
        approved: true,
        updatedAt: new Date().toISOString(),
      };

      const idToken = auth.currentUser ? await auth.currentUser.getIdToken().catch(() => "") : "";
      const res = await fetch("/api/exchange-rates", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-requested-with": "XMLHttpRequest",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        credentials: "include",
        body: JSON.stringify(payloadData),
      });
      const ct = res.headers.get("content-type");
      const json = ct && ct.includes("application/json") ? await res.json() : null;
      if (res.ok && json && json.success && json.data) {
        const approvedDoc: ExchangeRateData = { ...json.data, approved: true };
        const authority = await verifyFirebaseAdminAuthority();
        if (authority.isAdmin) {
          await setDoc(doc(db, "settings", "exchangeRates"), approvedDoc, { merge: true }).catch((err) => {
            logFirestoreError(err, OperationType.WRITE, "settings/exchangeRates");
          });
        }
        setCurrent(approvedDoc);
        safeStorage.setItem(exchangeRateStorageKey, JSON.stringify(approvedDoc));
        setHistory(approvedDoc.history || []);
        window.dispatchEvent(new Event("yafa-exchange-rates-updated"));
        recordAdminAudit("نشر أسعار الصرف", "إدارة أسعار الصرف", `SAR ${numeric[0]}/${numeric[1]} · USD ${numeric[2]}/${numeric[3]}`);
        toastMessage("تم اعتماد ونشر أسعار الصرف رسمياً لجميع المستخدمين بنجاح");
      } else {
        toastMessage(json?.error || "فشل نشر الأسعار في الخادم: غير مصرح");
      }
    } catch {
      toastMessage("حدث خطأ في الاتصال بالخادم");
    } finally {
      setSaving(false);
    }
  };

  const approvedSources = [
    "سوق عدن المالي - جنوب اليمن (معتمد رسمياً)",
    "موقع بوقش (Boqash)",
    "موقع يمن إيس (Yeces)",
    "موقع اليمن الغد (Alyemenalghad)",
    "مصدر مصرفي محلي خاص",
  ];

  return (
    <div className="admin-card exchange-admin-shell" style={{ display: "grid", gap: "20px" }}>
      <form className="exchange-admin-form" onSubmit={publish} style={{ display: "grid", gap: "14px" }}>
        <div className="alert"><LockKeyhole /> قسم إدارة أسعار الصرف حصرياً للمدير العام (<b>المدير العام ماجد التركي</b>). يتم حفظ السجل والمسؤول والمصدر وتوقيت التعديل في النظام.</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
          <label>اسم المسؤول (المدير العام)<input value={adminName} onChange={(event) => setAdminName(event.target.value)} required /></label>
          <label>المصدر المعتمد
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              {approvedSources.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        </div>

        <div style={{ background: "#f8fafc", padding: "12px", borderRadius: "8px", border: "1px solid #e2e8f0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <b>التحديث التلقائي (كل 15 دقيقة)</b>
            <p style={{ fontSize: "12px", color: "#666", margin: "2px 0 0 0" }}>جلب التحديثات من المصدر المعتمد تلقائياً أو الاعتماد على التحديث اليدوي</p>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
            <input type="checkbox" checked={autoUpdateEnabled} onChange={(e) => setAutoUpdateEnabled(e.target.checked)} style={{ width: "18px", height: "18px" }} />
            <span>{autoUpdateEnabled ? "مفعل (تلقائي)" : "معطل (يدوي معتمد)"}</span>
          </label>
        </div>

        <div className="admin-rate-grid">
          <fieldset><legend>الريال السعودي SAR</legend><label>شراء مقابل YER<input type="number" inputMode="decimal" min="1" step="any" value={values.sarBuy} onChange={(event) => setValues({ ...values, sarBuy: event.target.value })} required /></label><label>بيع مقابل YER<input type="number" inputMode="decimal" min="1" step="any" value={values.sarSell} onChange={(event) => setValues({ ...values, sarSell: event.target.value })} required /></label></fieldset>
          <fieldset><legend>الدولار الأمريكي USD</legend><label>شراء مقابل YER<input type="number" inputMode="decimal" min="1" step="any" value={values.usdBuy} onChange={(event) => setValues({ ...values, usdBuy: event.target.value })} required /></label><label>بيع مقابل YER<input type="number" inputMode="decimal" min="1" step="any" value={values.usdSell} onChange={(event) => setValues({ ...values, usdSell: event.target.value })} required /></label></fieldset>
        </div>

        {current && <div className="alert success"><Check /> آخر اعتماد: {new Intl.DateTimeFormat("ar-YE", { dateStyle: "medium", timeStyle: "medium" }).format(new Date(current.updatedAt))} — بواسطة: {current.adminName || "المدير العام ماجد التركي"}</div>}
        <Button type="submit" disabled={saving}>{saving ? <><span className="spinner" /> جارٍ النشر...</> : <><Check /> حفظ ونشر الأسعار رسمياً لجميع المستخدمين</>}</Button>
      </form>

      <section className="panel" style={{ marginTop: "10px" }}>
        <div className="panel-heading"><div><ClipboardList /><h2>سجل تغيرات أسعار الصرف (Audit Log)</h2></div></div>
        <div className="data-table" style={{ marginTop: "10px" }}>
          <div className="table-head" style={{ display: "grid", gridTemplateColumns: "1fr 1.5fr 2fr", background: "#f1f5f9", padding: "8px 12px", borderRadius: "6px", fontWeight: 700 }}>
            <span>التاريخ والوقت</span><span>المسؤول</span><span>ملخص التعديل والمصدر</span>
          </div>
          {history.length ? history.map((item: any, idx: number) => (
            <div className="table-row" key={`${item.timestamp}-${idx}`} style={{ display: "grid", gridTemplateColumns: "1fr 1.5fr 2fr", padding: "10px 12px", borderBottom: "1px solid #eee", fontSize: "13px" }}>
              <span>{new Intl.DateTimeFormat("ar-YE", { dateStyle: "short", timeStyle: "medium" }).format(new Date(item.timestamp))}</span>
              <b>{item.adminName}</b>
              <span>{item.summary} ({item.source})</span>
            </div>
          )) : <div style={{ padding: "16px", textAlign: "center", color: "#666" }}>لا توجد سجلات تعديل سابقة مسجلة.</div>}
        </div>
      </section>
    </div>
  );
}

function ActivityImageAdmin() {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [bannerDrafts, setBannerDrafts] = useState<Record<string, string>>({});
  const [remittanceImageUrl, setRemittanceImageUrl] = useState<string>("/assets/activity-banners/exchange.jpg");
  const [uploadingRemittance, setUploadingRemittance] = useState(false);
  const [remittanceProgress, setRemittanceProgress] = useState<number | null>(null);
  const [uploadingActivity, setUploadingActivity] = useState<string>("");
  const [activityProgress, setActivityProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const remittanceLockRef = useRef(false);
  const activityLockRef = useRef(false);
  const saveLockRef = useRef(false);
  const savedRemittanceUrlRef = useRef<string>("");
  const savedCardsRef = useRef<Record<string, string>>({});
  const savedBannersRef = useRef<Record<string, string>>({});

  useEffect(() => {
    setDrafts(loadActivityImages());
    setBannerDrafts(loadActivityBanners());
    let active = true;
    async function loadImagesFromFirestore() {
      try {
        const [remSnap, actSnap, appImagesSnap] = await Promise.all([
          getDoc(doc(db, "settings", "remittanceHero")),
          getDoc(doc(db, "settings", "activityImages")),
          getDocs(collection(db, "appImages")).catch(() => null),
        ]);
        if (!active) return;

        let cloudRemUrl = remSnap.exists() && remSnap.data()?.imageUrl ? String(remSnap.data().imageUrl) : "";
        const appCards: Record<string, string> = {};
        const appBanners: Record<string, string> = {};

        if (appImagesSnap) {
          appImagesSnap.forEach((d) => {
            const data = d.data() as any;
            const imgs = Array.isArray(data?.images) ? (data.images as AppImageEntry[]) : [];
            const primary = imgs.find((i) => i.isPrimary) || imgs[0];
            if (!primary?.url) return;
            if (d.id === "remittance_hero" && !cloudRemUrl) {
              cloudRemUrl = primary.url;
            } else if (d.id.startsWith("activity_card_")) {
              appCards[d.id.replace("activity_card_", "")] = primary.url;
            } else if (d.id.startsWith("activity_banner_")) {
              appBanners[d.id.replace("activity_banner_", "")] = primary.url;
            }
          });
        }

        if (cloudRemUrl) {
          setRemittanceImageUrl(cloudRemUrl);
          savedRemittanceUrlRef.current = cloudRemUrl;
        }

        const actData = actSnap.exists() ? (actSnap.data() as any) : {};
        const nextCards = { ...(actData?.cards && typeof actData.cards === "object" ? actData.cards : {}), ...appCards };
        const nextBanners = { ...(actData?.banners && typeof actData.banners === "object" ? actData.banners : {}), ...appBanners };

        if (Object.keys(nextCards).length > 0) {
          setDrafts(nextCards);
          savedCardsRef.current = nextCards;
          safeStorage.setItem(activityImageStorageKey, JSON.stringify(nextCards));
        }
        if (Object.keys(nextBanners).length > 0) {
          setBannerDrafts(nextBanners);
          savedBannersRef.current = nextBanners;
          safeStorage.setItem(activityBannerStorageKey, JSON.stringify(nextBanners));
        }
      } catch {}
    }
    void loadImagesFromFirestore();
    return () => { active = false; };
  }, []);

  const handleRemittanceImagePick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || remittanceLockRef.current || uploadingRemittance) return;
    const sig = await validateImageFileSignature(file, 15_000_000);
    if (!sig.valid) return toastMessage(sig.error || "اختر ملف صورة صالحًا");

    remittanceLockRef.current = true;
    setUploadingRemittance(true);
    setRemittanceProgress(0);
    try {
      const authority = await verifyFirebaseAdminAuthority();
      if (!authority.isAdmin || !authority.uid) {
        return toastMessage(authority.reason || "يرجى تسجيل الدخول بحساب المدير العام لتغيير الصورة");
      }

      const prevUrl = savedRemittanceUrlRef.current || remittanceImageUrl;
      const compressed = await compressImageFileToBlob(file);
      const { url, storagePath } = await uploadAdminStorageFile(compressed.blob, `remittance/hero_${Date.now()}.${compressed.ext}`, (pct) => setRemittanceProgress(pct));

      await setDoc(doc(db, "settings", "remittanceHero"), { imageUrl: url, storagePath, updatedAt: new Date().toISOString(), adminEmail: authority.email || "majdaltrki8@gmail.com" }, { merge: true });

      const newEntry: AppImageEntry = { id: `remit-${Date.now()}`, url, storagePath, label: "الصورة الرئيسية للحوالات", active: true, isPrimary: true, order: 1, updatedAt: new Date().toISOString() };
      await persistAppImageSlot("remittance_hero", [newEntry], []).catch(() => {});

      savedRemittanceUrlRef.current = url;
      setRemittanceImageUrl(url);
      if (prevUrl && prevUrl !== url) {
        void safeDeleteStorageObjectIfUnused(prevUrl, { collection: "settings", docId: "remittanceHero" });
      }
      toastMessage("تم ضغط ورفع الصورة الرئيسية لقسم الاستعلام عن الحوالات وحفظها في Firebase بنجاح");
    } catch (err: any) {
      logFirestoreError(err, OperationType.WRITE, "settings/remittanceHero");
      toastMessage("فشل رفع أو حفظ الصورة — تحقق من صلاحيات المدير");
    } finally {
      setUploadingRemittance(false);
      setRemittanceProgress(null);
      remittanceLockRef.current = false;
    }
  };

  const pick = async (id: string, target: "card" | "banner", event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || activityLockRef.current || uploadingActivity) return;
    const sig = await validateImageFileSignature(file, 15_000_000);
    if (!sig.valid) return toastMessage(sig.error || "اختر ملف صورة صالحًا");

    activityLockRef.current = true;
    setUploadingActivity(`${target}-${id}`);
    setActivityProgress(0);
    try {
      const authority = await verifyFirebaseAdminAuthority();
      if (!authority.isAdmin) {
        return toastMessage(authority.reason || "يرجى تسجيل الدخول بحساب المدير العام لرفع الصور");
      }
      const compressed = await compressImageFileToBlob(file);
      const { url } = await uploadAdminStorageFile(compressed.blob, `brand/activities/${target}_${id}_${Date.now()}.${compressed.ext}`, (pct) => setActivityProgress(pct));
      if (target === "card") setDrafts((current) => ({ ...current, [id]: url }));
      else setBannerDrafts((current) => ({ ...current, [id]: url }));
      toastMessage("تم ضغط ورفع الصورة على Firebase Storage. اضغط «حفظ ونشر الصور» لاعتمادها للزوار.");
    } catch (err: any) {
      toastMessage(err?.message || "تعذر ضغط أو رفع الصورة");
    } finally {
      setUploadingActivity("");
      setActivityProgress(null);
      activityLockRef.current = false;
    }
  };

  const save = async () => {
    if (saveLockRef.current || saving) return;
    saveLockRef.current = true;
    setSaving(true);
    try {
      const authority = await verifyFirebaseAdminAuthority();
      if (!authority.isAdmin) {
        toastMessage(authority.reason || "يرجى تسجيل الدخول بحساب المدير العام لحفظ التعديلات في Firebase");
        return;
      }

      const prevCards = { ...savedCardsRef.current };
      const prevBanners = { ...savedBannersRef.current };

      await setDoc(doc(db, "settings", "activityImages"), { cards: drafts, banners: bannerDrafts, updatedAt: new Date().toISOString() }, { merge: true });

      const syncPromises: Array<Promise<any>> = [];
      for (const act of homeActivities) {
        const cardUrl = drafts[act.id];
        if (cardUrl && cardUrl !== prevCards[act.id]) {
          syncPromises.push(persistAppImageSlot(`activity_card_${act.id}`, [{ id: `card-${act.id}-${Date.now()}`, url: cardUrl, label: `بطاقة ${act.name}`, active: true, isPrimary: true, order: 1, updatedAt: new Date().toISOString() }], []).catch(() => {}));
        }
        const bannerUrl = bannerDrafts[act.id];
        if (bannerUrl && bannerUrl !== prevBanners[act.id]) {
          syncPromises.push(persistAppImageSlot(`activity_banner_${act.id}`, [{ id: `banner-${act.id}-${Date.now()}`, url: bannerUrl, label: `بنر ${act.name}`, active: true, isPrimary: true, order: 1, updatedAt: new Date().toISOString() }], []).catch(() => {}));
        }
      }
      if (syncPromises.length > 0) await Promise.all(syncPromises);

      savedCardsRef.current = { ...drafts };
      savedBannersRef.current = { ...bannerDrafts };
      safeStorage.setItem(activityImageStorageKey, JSON.stringify(drafts));
      safeStorage.setItem(activityBannerStorageKey, JSON.stringify(bannerDrafts));
      window.dispatchEvent(new Event("yafa-activity-images"));
      window.dispatchEvent(new Event("yafa-activity-banners"));

      for (const [actId, oldUrl] of Object.entries(prevCards)) {
        if (oldUrl && drafts[actId] && oldUrl !== drafts[actId]) {
          void safeDeleteStorageObjectIfUnused(oldUrl, { collection: "settings", docId: "activityImages" });
        }
      }
      for (const [actId, oldUrl] of Object.entries(prevBanners)) {
        if (oldUrl && bannerDrafts[actId] && oldUrl !== bannerDrafts[actId]) {
          void safeDeleteStorageObjectIfUnused(oldUrl, { collection: "settings", docId: "activityImages" });
        }
      }

      recordAdminAudit("تحديث صور الأنشطة", "إدارة الصور", "نشر صور بطاقات وبنرات الأنشطة للزوار");
      toastMessage("تم نشر صور البطاقات والبنرات لجميع الزوار بنجاح");
    } catch (err: any) {
      logFirestoreError(err, OperationType.WRITE, "settings/activityImages");
      toastMessage("فشل الحفظ: تعذر الحفظ في Firestore");
    } finally {
      setSaving(false);
      saveLockRef.current = false;
    }
  };

  return (
    <div className="activity-admin">
      <div className="alert success"><ShieldCheck /> لوحة إدارة صور الأنشطة وقسم الحوالات متصلة بـ Firebase Storage & Firestore.</div>

      <article style={{ background: "white", border: "2px solid var(--gold)", borderRadius: "18px", padding: "18px", marginBottom: "20px", boxShadow: "0 8px 24px rgba(6,75,61,0.08)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "10px" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "17px", color: "var(--forest)", fontWeight: 800 }}>قسم الاستعلام عن الحوالات (الصورة الرئيسية)</h2>
            <p style={{ margin: "4px 0 0", color: "#666", fontSize: "11px" }}>ارفع صورة جديدة بجودة عالية (تظهر بزوايا دائرية وبعرض القسم بالكامل دون قص مشوه)</p>
          </div>
          <label className="btn btn-gold" style={{ cursor: uploadingRemittance ? "wait" : "pointer", opacity: uploadingRemittance ? 0.75 : 1 }}>
            <Upload /> {uploadingRemittance ? `جارٍ الرفع${remittanceProgress !== null ? ` (${remittanceProgress}%)` : "..."}` : "تغيير الصورة"}
            <input hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={handleRemittanceImagePick} disabled={uploadingRemittance || saving} />
          </label>
        </div>
        <div style={{ width: "100%", height: "180px", borderRadius: "14px", overflow: "hidden", position: "relative", border: "1px solid #ddd", background: "#f2f5f3" }}>
          <img src={remittanceImageUrl} alt="معاينة قسم الاستعلام عن الحوالات" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
      </article>

      <div className="carousel-admin-toolbar">
        <div><b>صور بطاقات وبنرات الأنشطة</b><p>صورة البطاقة وصورة البنر مستقلتان، وتُنشر للزوار فور الضغط على حفظ.</p></div>
        <Button onClick={save} disabled={saving || Boolean(uploadingActivity) || uploadingRemittance}>
          {saving ? <><span className="spinner" /> جارٍ الحفظ...</> : <><Check /> حفظ ونشر الصور</>}
        </Button>
      </div>
      <div className="activity-admin-grid">
        {homeActivities.map((activity) => (
          <article key={activity.id}>
            <div className="activity-admin-previews">
              <figure>
                <img src={drafts[activity.id] || activity.image} alt={`معاينة بطاقة ${activity.name}`} />
                <figcaption>صورة البطاقة</figcaption>
                <label className="btn btn-outline">
                  <Upload /> {uploadingActivity === `card-${activity.id}` ? `جارٍ الرفع${activityProgress !== null ? ` (${activityProgress}%)` : "..."}` : "تغيير"}
                  <input hidden type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(uploadingActivity) || saving} onChange={(event) => pick(activity.id, "card", event)} />
                </label>
              </figure>
              <figure className="banner-preview">
                <img src={bannerDrafts[activity.id] || activity.banner} alt={`معاينة بنر ${activity.name}`} />
                <figcaption>بنر 16:9</figcaption>
                <label className="btn btn-outline">
                  <Upload /> {uploadingActivity === `banner-${activity.id}` ? `جارٍ الرفع${activityProgress !== null ? ` (${activityProgress}%)` : "..."}` : "تغيير البنر"}
                  <input hidden type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(uploadingActivity) || saving} onChange={(event) => pick(activity.id, "banner", event)} />
                </label>
              </figure>
            </div>
            <div><b>{activity.name}</b><code>{activity.path}</code></div>
          </article>
        ))}
      </div>
    </div>
  );
}

function CarouselAdmin() {
  const [drafts, setDrafts] = useState<CarouselAd[]>(() => [...defaultCarouselAds].sort((a, b) => a.order - b.order));
  const [publishing, setPublishing] = useState(false);
  const [uploadingId, setUploadingId] = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const publishLockRef = useRef(false);
  const uploadLockRef = useRef(false);
  const savedSlideUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    setDrafts(loadPublishedAds().sort((a, b) => a.order - b.order));
    let active = true;
    async function loadCloudCarousel() {
      try {
        const [appCarouselSnap, legacySnap] = await Promise.all([
          getDoc(doc(db, "appImages", "home_carousel")),
          getDoc(doc(db, "settings", "carousel")),
        ]);
        if (!active) return;

        if (appCarouselSnap.exists() && Array.isArray(appCarouselSnap.data()?.images) && appCarouselSnap.data().images.length > 0) {
          const entries = appCarouselSnap.data().images as AppImageEntry[];
          const mapped: CarouselAd[] = entries
            .map((img, idx) => ({
              id: Number(String(img.id).replace(/\D/g, "").slice(-9)) || idx + 1,
              title: img.label || "يافع ون",
              description: img.label || "السوق الإلكتروني الشامل في يافع",
              image: img.url,
              route: img.route || "/visitor/stores",
              active: img.active !== false,
              order: img.order ?? idx + 1,
              startsAt: img.startsAt || "",
              endsAt: img.endsAt || "",
            }))
            .sort((a, b) => a.order - b.order);
          savedSlideUrlsRef.current = mapped.map((m) => m.image).filter(Boolean);
          setDrafts(mapped);
          safeStorage.setItem(carouselStorageKey, JSON.stringify(mapped));
          return;
        }

        if (legacySnap.exists() && Array.isArray(legacySnap.data()?.items) && legacySnap.data().items.length > 0) {
          const items = [...(legacySnap.data().items as CarouselAd[])].sort((a, b) => a.order - b.order);
          savedSlideUrlsRef.current = items.map((m) => m.image).filter(Boolean);
          setDrafts(items);
          safeStorage.setItem(carouselStorageKey, JSON.stringify(items));
        }
      } catch {}
    }
    void loadCloudCarousel();
    return () => { active = false; };
  }, []);

  const update = (id: number, patch: Partial<CarouselAd>) => setDrafts((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  const move = (index: number, direction: -1 | 1) => {
    const destination = index + direction;
    if (destination < 0 || destination >= drafts.length) return;
    const next = [...drafts];
    [next[index], next[destination]] = [next[destination], next[index]];
    setDrafts(next.map((item, itemIndex) => ({ ...item, order: itemIndex + 1 })));
  };
  const addAd = () => {
    const newId = Date.now();
    const newAd: CarouselAd = { id: newId, title: `إعلان جديد ${drafts.length + 1}`, description: "عروض ومنتجات حصرية في يافع ون", image: hero, route: "/visitor/stores", active: true, order: drafts.length + 1, startsAt: "", endsAt: "" };
    setDrafts([...drafts, newAd]);
    toastMessage("تمت إضافة موضع إعلان جديد، يمكنك الآن تعديل بياناته ونشره");
  };
  const removeAd = (id: number) => {
    if (drafts.length <= 1) return toastMessage("يجب الإبقاء على إعلان واحد على الأقل");
    setDrafts(drafts.filter((item) => item.id !== id).map((item, idx) => ({ ...item, order: idx + 1 })));
    toastMessage("تم حذف موضع الإعلان من المسودة. اضغط «حفظ ونشر التغييرات» لتطبيق الحذف.");
  };
  const upload = async (id: number, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploadLockRef.current || uploadingId !== null) return;
    const sig = await validateImageFileSignature(file, 15_000_000);
    if (!sig.valid) return toastMessage(sig.error || "فشل الرفع: اختر ملف صورة صالحاً");

    uploadLockRef.current = true;
    setUploadingId(id);
    setUploadProgress(0);
    try {
      const authority = await verifyFirebaseAdminAuthority();
      if (!authority.isAdmin) {
        return toastMessage(authority.reason || "يرجى تسجيل الدخول بحساب المدير العام لرفع الصور");
      }
      const compressed = await compressImageFileToBlob(file);
      const { url } = await uploadAdminStorageFile(compressed.blob, `brand/carousel/ad_${id}_${Date.now()}.${compressed.ext}`, (pct) => setUploadProgress(pct));
      update(id, { image: url });
      toastMessage("تم ضغط ورفع صورة الإعلان بنجاح. اضغط «حفظ ونشر التغييرات» لاعتماده للزوار");
    } catch (err: any) {
      toastMessage(err?.message || "تعذرت قراءة أو رفع الصورة");
    } finally {
      setUploadingId(null);
      setUploadProgress(null);
      uploadLockRef.current = false;
    }
  };
  const publish = async () => {
    if (publishLockRef.current || publishing || uploadingId !== null) return;
    if (drafts.some((ad) => !safeAdRoutes.some(([, path]) => path === ad.route))) return toastMessage("فشل النشر: يوجد رابط غير آمن للزائر");
    if (drafts.some((ad) => ad.startsAt && ad.endsAt && ad.startsAt > ad.endsAt)) return toastMessage("فشل النشر: تاريخ النهاية يسبق تاريخ البداية");

    publishLockRef.current = true;
    setPublishing(true);
    try {
      const authority = await verifyFirebaseAdminAuthority();
      if (!authority.isAdmin) {
        toastMessage(authority.reason || "يرجى تسجيل الدخول بحساب المدير العام لحفظ الإعلانات في Firebase");
        return;
      }

      const prevSavedUrls = [...savedSlideUrlsRef.current];
      const normalizedDrafts = drafts.map((ad, idx) => ({ ...ad, order: idx + 1 }));

      await setDoc(doc(db, "settings", "carousel"), { items: normalizedDrafts, updatedAt: new Date().toISOString() }, { merge: true });

      const mappedEntries: AppImageEntry[] = normalizedDrafts.map((ad, idx) => ({
        id: `carousel-${ad.id}`,
        url: ad.image,
        label: ad.title,
        route: ad.route,
        startsAt: ad.startsAt || "",
        endsAt: ad.endsAt || "",
        active: ad.active !== false,
        isPrimary: idx === 0,
        order: idx + 1,
        updatedAt: new Date().toISOString(),
      }));
      await persistAppImageSlot("home_carousel", mappedEntries, []).catch(() => {});

      const nextUrls = new Set(normalizedDrafts.map((d) => d.image).filter(Boolean));
      savedSlideUrlsRef.current = Array.from(nextUrls);
      setDrafts(normalizedDrafts);
      safeStorage.setItem(carouselStorageKey, JSON.stringify(normalizedDrafts));
      window.dispatchEvent(new Event("yafa-carousel-published"));

      for (const oldUrl of prevSavedUrls) {
        if (oldUrl && !nextUrls.has(oldUrl)) {
          void safeDeleteStorageObjectIfUnused(oldUrl, { collection: "settings", docId: "carousel" });
        }
      }

      recordAdminAudit("نشر الإعلانات المتحركة", "الإعلانات المتحركة", `نشر ${normalizedDrafts.length} إعلانات على الصفحة الرئيسية`);
      toastMessage("تم نشر الإعلانات وإظهارها للزوار بنجاح");
    } catch (err: any) {
      logFirestoreError(err, OperationType.WRITE, "settings/carousel");
      toastMessage("فشل النشر: تعذر الحفظ في Firestore");
    } finally {
      setPublishing(false);
      publishLockRef.current = false;
    }
  };
  return (
    <div className="carousel-admin">
      <div className="alert success"><ShieldCheck /> النشر يحفظ السلايدر في Firebase Firestore والتخزين المحلي ليظهر فوراً لجميع الزوار.</div>
      <div className="carousel-admin-toolbar">
        <div><b>{drafts.length} مواضع إعلانية</b><p>لن تُطبق المسودات على واجهة الزائر حتى الضغط على نشر.</p></div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <Button kind="gold" onClick={addAd} disabled={publishing || uploadingId !== null}><Plus /> إضافة موضع إعلان</Button>
          <Button onClick={publish} disabled={publishing || uploadingId !== null}>{publishing ? <><span className="spinner" /> جارٍ النشر...</> : <><Check /> حفظ ونشر التغييرات</>}</Button>
        </div>
      </div>
      {drafts.map((ad, index) => (
        <article className="carousel-editor" key={ad.id}>
          <div className="carousel-editor-preview">
            <img src={ad.image} alt={`معاينة ${ad.title}`} />
            <label className="btn btn-outline">
              <Upload /> {uploadingId === ad.id ? `جارٍ الرفع${uploadProgress !== null ? ` (${uploadProgress}%)` : "..."}` : "تغيير الصورة"}
              <input hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => upload(ad.id, event)} disabled={uploadingId !== null || publishing} />
            </label>
          </div>
          <div className="carousel-editor-fields">
            <div className="editor-title"><b>الإعلان {index + 1}</b><label className="toggle"><input type="checkbox" checked={ad.active} onChange={(event) => update(ad.id, { active: event.target.checked })} disabled={publishing} /><span />{ad.active ? "منشور للزوار" : "غير منشور"}</label></div>
            <label>العنوان<input value={ad.title} onChange={(event) => update(ad.id, { title: event.target.value })} /></label>
            <label>الوصف<input value={ad.description} onChange={(event) => update(ad.id, { description: event.target.value })} /></label>
            <label>القسم المرتبط<select value={ad.route} onChange={(event) => update(ad.id, { route: event.target.value })}>{safeAdRoutes.map(([name, path]) => <option key={path} value={path}>{name} — {path}</option>)}</select></label>
            <div className="form-grid"><label>تاريخ البداية<input type="date" value={ad.startsAt} onChange={(event) => update(ad.id, { startsAt: event.target.value })} /></label><label>تاريخ النهاية<input type="date" value={ad.endsAt} onChange={(event) => update(ad.id, { endsAt: event.target.value })} /></label></div>
            <div className="reorder-actions" style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <Button kind="outline" onClick={() => move(index, -1)} disabled={index === 0 || publishing}>تحريك للأعلى</Button>
              <Button kind="outline" onClick={() => move(index, 1)} disabled={index === drafts.length - 1 || publishing}>تحريك للأسفل</Button>
              <Button kind="outline" onClick={() => removeAd(ad.id)} disabled={drafts.length <= 1 || publishing}><Trash2 /> حذف</Button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

function AdminHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="admin-header"><span className="eyebrow">لوحة الإدارة العامة · يافع ون</span><h1>{title}</h1><p>{subtitle}</p></div>;
}

const crosswalk = [
  ["01", "1", "مدخل الأدوار", "/entry", "مكتمل"], ["01", "2", "تسجيل الدخول العام", "/auth/owner-login", "بريد إلكتروني مؤكد + Firebase Auth"], ["01", "3", "دخول صاحب المنشأة", "/auth/owner-login", "مكتمل"], ["01", "4", "إنشاء حساب مالك", "/owner/signup", "مكتمل"], ["01", "5", "بيانات المنشأة", "/owner/establishment", "مكتمل"], ["01", "6", "تم إرسال الطلب", "/owner/submitted", "مكتمل"],
  ["02", "1", "لوحة المالك", "/owner/dashboard", "مكيّف لبيانات متجره"], ["02", "2", "منتجات المنشأة", "/owner/products", "مكتمل"], ["02", "3", "إضافة صنف", "/owner/product/new", "مكتمل"], ["02", "4", "بيانات المنشأة", "/owner/setup", "مكتمل"], ["02", "5", "ترتيب المتجر", "/owner/sections", "مكتمل"], ["02", "6", "مشاركة المتجر", "/owner/share", "مكتمل"],
  ["03", "1", "لوحة الإدارة", "/admin/dashboard", "مكتمل"], ["03", "2", "المستخدمون", "/admin/users", "مكتمل"], ["03", "3", "المتاجر والأقسام", "/admin/stores", "مكتمل"], ["03", "4", "الطلبات - جوال", "/admin/orders", "مكتمل"], ["03", "5", "إحصائيات الإدارة", "/admin/reports", "مكتمل"], ["03", "6", "المستخدمون - واسع", "/admin/users", "متجاوب"], ["03", "7", "المنشآت - واسع", "/admin/establishments", "متجاوب"], ["03", "8", "الأدوار والإعدادات", "/admin/roles", "مكتمل"], ["03", "9", "مكتبة صور التطبيق", "/admin/media", "مكتمل"], ["03", "10", "الطلبات - واسع", "/admin/orders", "متجاوب"], ["03", "11", "الصرف والتسويات", "/admin/settlements", "مكتمل"], ["03", "12", "التقارير والتصدير", "/admin/reports", "مكتمل"], ["03", "13", "الإعلانات", "/admin/ads", "مكتمل"],
  ["04", "1", "الرئيسية", "/visitor/home", "مكتمل"], ["04", "2", "دليل المتاجر", "/visitor/stores", "مكتمل"], ["04", "3", "الغذاء والبقالة", "/visitor/groceries", "مكتمل"], ["04", "4", "المطاعم", "/visitor/restaurants", "مكتمل"], ["04", "5", "الإلكترونيات", "/visitor/electronics", "مكتمل"], ["04", "6", "الموضة", "/visitor/fashion", "مكتمل"], ["04", "7", "الأثاث", "/visitor/furniture", "مكتمل"], ["04", "8", "مواد البناء", "/visitor/building", "مكتمل"], ["04", "9", "الألمنيوم والزجاج", "/visitor/aluminum", "مكتمل"], ["04", "10", "الخدمات", "/visitor/services", "مكتمل"], ["04", "11", "السيارات والعقارات", "/visitor/vehicles", "مكتمل"], ["04", "12", "معارض السيارات", "/visitor/dealers", "مكتمل"], ["04", "13", "العقارات والأراضي", "/visitor/property", "مكتمل"], ["04", "14", "شارك واربح", "/visitor/share", "مكيّف لقاعدة 1,000 ر.ي"], ["04", "15", "الوقود والخريطة", "/visitor/fuel", "مكتمل"],
] as const;

function Audit() {
  return (
    <main className="audit-page">
      <TopBar back="/" />
      <AdminHeader title="خريطة الشاشات والمسارات وسجل الأمان" subtitle="تدقيق شاشات المنصة وسجل الأحداث الأمنية على الخادم" />
      <div style={{ margin: "12px 0" }}>
        <ServerSecurityAuditPanel />
      </div>
      <div className="alert success"><Check /> جميع المسارات الحساسة محمية بتحقق الجلسة على الخادم وقواعد Firebase.</div>
      <div className="audit-grid">
        {crosswalk.map(([pdf, page, name, path, status]) => (
          <button key={`${pdf}-${page}`} onClick={() => route(path)}>
            <b>PDF {pdf} · صفحة {page}</b>
            <strong>{name}</strong>
            <code>{path}</code>
            <span>{status}</span>
          </button>
        ))}
      </div>
    </main>
  );
}

const reviewGroups = [
  {
    title: "تسجيل الدخول والتهيئة",
    role: null,
    screens: [
      ["01", "مدخل البوابات", "/entry"],
      ["02", "دخول الزائر الاختياري", "/auth/visitor-login"],
      ["03", "دخول صاحب المنشأة", "/auth/owner-login"],
      ["04", "دخول الإدارة", "/auth/admin-login"],
      ["05", "إنشاء حساب منشأة", "/owner/signup"],
      ["06", "بيانات المنشأة", "/owner/establishment"],
      ["07", "مراجعة الطلب", "/owner/submitted"],
    ],
  },
  {
    title: "بوابة الزائر",
    role: null,
    screens: [
      ["08", "الرئيسية", "/visitor/home"],
      ["09", "دليل المتاجر", "/visitor/stores"],
      ["10", "الغذاء والبقالة", "/visitor/groceries"],
      ["11", "المطاعم والمقاهي", "/visitor/restaurants"],
      ["12", "الإلكترونيات", "/visitor/electronics"],
      ["13", "الملابس والأحذية", "/visitor/fashion"],
      ["14", "الأثاث والمفروشات", "/visitor/furniture"],
      ["15", "مواد البناء", "/visitor/building"],
      ["16", "الألمنيوم والزجاج", "/visitor/aluminum"],
      ["17", "الخدمات", "/visitor/services"],
      ["18", "الصحة", "/visitor/health"],
      ["19", "الصيدليات", "/visitor/pharmacies"],
      ["20", "مكاتب الخدمات", "/visitor/offices"],
      ["21", "الورش والصيانة", "/visitor/maintenance"],
      ["22", "الصرافة والتحويلات", "/visitor/exchange"],
      ["23", "السيارات والعقارات", "/visitor/vehicles"],
      ["24", "معارض السيارات", "/visitor/dealers"],
      ["25", "العقارات والأراضي", "/visitor/property"],
      ["26", "السوق المستعمل", "/visitor/used"],
      ["27", "إنشاء إعلان مستعمل", "/visitor/used/new"],
      ["28", "أسعار الصرف", "/visitor/exchange-rates"],
      ["29", "الاستعلام عن الحوالات", "/visitor/remittance"],
      ["30", "الوقود والخريطة", "/visitor/fuel"],
      ["31", "شارك واربح", "/visitor/share"],
      ["32", "البحث والتصفية", "/visitor/search?q=يافع"],
      ["33", "السلة", "/visitor/cart"],
      ["34", "الطلبات", "/visitor/orders"],
      ["35", "المفضلة", "/visitor/favorites"],
      ["36", "المحادثات", "/visitor/chats"],
      ["37", "الإشعارات", "/visitor/notifications"],
      ["38", "تفاصيل متجر", "/visitor/store/1"],
      ["39", "تفاصيل منتج", "/visitor/product/1"],
    ],
  },
  {
    title: "بوابة الإدارة",
    role: "admin",
    screens: [
      ["50", "لوحة الإدارة", "/admin/dashboard"],
      ["51", "المستخدمون", "/admin/users"],
      ["52", "المنشآت", "/admin/establishments"],
      ["53", "المتاجر والفئات", "/admin/stores"],
      ["54", "الطلبات", "/admin/orders"],
      ["55", "الإعلانات", "/admin/ads"],
      ["56", "الإعلانات المتحركة", "/admin/carousel"],
      ["57", "مكتبة الصور", "/admin/media"],
      ["58", "صور الأنشطة", "/admin/activity-images"],
      ["59", "الأدوار والصلاحيات", "/admin/roles"],
      ["60", "التسويات المالية", "/admin/settlements"],
      ["61", "إدارة أسعار الصرف", "/admin/exchange-rates"],
      ["62", "التقارير والتحليلات", "/admin/reports"],
      ["63", "الإشعارات", "/admin/notifications"],
      ["64", "الإحالات والمكافآت", "/admin/referrals"],
      ["65", "الإعدادات العامة للسياسات والعمولة", "/admin/settings"],
      ["66", "النسخ الاحتياطي وسجلات الأمان", "/admin/backup"],
      ["67", "إدارة صور التطبيق", "/admin/app-images"],
    ],
  },
] as const;

function ReviewBoard() {
  const [selectedGroup, setSelectedGroup] = useState<string>("all");
  const [query, setQuery] = useState("");

  const filteredGroups = useMemo(() => {
    return reviewGroups
      .filter((g) => selectedGroup === "all" || g.title === selectedGroup)
      .map((g) => {
        const screens = g.screens.filter(
          ([num, name, screenPath]) =>
            !query.trim() ||
            num.includes(query) ||
            name.toLowerCase().includes(query.toLowerCase()) ||
            screenPath.toLowerCase().includes(query.toLowerCase()),
        );
        return { ...g, screens };
      })
      .filter((g) => g.screens.length > 0);
  }, [selectedGroup, query]);

  return (
    <main className="review-board" dir="rtl">
      <header className="review-board-header">
        <div>
          <span className="eyebrow">وضع المراجعة الشاملة</span>
          <h1>لوحة مراجعة شاشات يافع ون</h1>
          <p>معاينة شاشات المنصة لإدارة النظام الموثقة بالخادم فقط.</p>
        </div>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
          <Button kind="gold" onClick={() => route("/")}>
            <ChevronLeft /> العودة لتطبيق الزائر
          </Button>
        </div>
      </header>

      <div style={{ margin: "16px 0", display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          <button className={`btn ${selectedGroup === "all" ? "btn-gold" : "btn-outline"}`} onClick={() => setSelectedGroup("all")} style={{ padding: "6px 14px", fontSize: "12px" }}>
            الكل
          </button>
          {reviewGroups.map((g) => (
            <button key={g.title} className={`btn ${selectedGroup === g.title ? "btn-gold" : "btn-outline"}`} onClick={() => setSelectedGroup(g.title)} style={{ padding: "6px 14px", fontSize: "12px" }}>
              {g.title} ({g.screens.length})
            </button>
          ))}
        </div>
        <div style={{ minWidth: "240px", flex: 1, maxWidth: "380px" }}>
          <div className="search-row" style={{ margin: 0 }}>
            <Search />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث برقم الشاشة أو الاسم أو المسار..." />
          </div>
        </div>
      </div>

      {filteredGroups.length ? (
        filteredGroups.map((group) => (
          <section className="review-group" key={group.title}>
            <div className="review-group-title">
              <h2>{group.title}</h2>
              <span>{group.screens.length} شاشات</span>
            </div>
            <div className="review-phone-grid">
              {group.screens.map(([number, name, screenPath]) => (
                <article className="review-card" key={number}>
                  <div className="review-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
                    <div>
                      <b>{number}</b>
                      <span>{name}</span>
                      <code>{screenPath}</code>
                    </div>
                    <button className="btn btn-outline" style={{ padding: "4px 8px", fontSize: "11px", display: "inline-flex", alignItems: "center", gap: "4px" }} onClick={() => route(screenPath)}>
                      <Eye style={{ width: "13px", height: "13px" }} /> فتح
                    </button>
                  </div>
                  <div className="review-phone">
                    <div className="review-speaker" />
                    <iframe title={`${number} — ${name}`} src={screenPath} loading="lazy" tabIndex={-1} sandbox="allow-scripts allow-same-origin allow-forms" />
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))
      ) : (
        <div className="empty" style={{ margin: "40px auto", maxWidth: "400px" }}>
          <Box />
          <h3>لا توجد شاشات مطابقة لبحثك</h3>
          <Button kind="outline" onClick={() => { setQuery(""); setSelectedGroup("all"); }}>عرض جميع الشاشات</Button>
        </div>
      )}
    </main>
  );
}

export default function LegacyAdminWorkspace({
  mode,
  adminType,
  setRole,
}: {
  mode: "audit" | "review-board" | "app-images" | "appearance" | "section";
  adminType?: string;
  setRole: (r: Role) => void;
}) {
  if (mode === "audit") return <Audit />;
  if (mode === "review-board") return <ReviewBoard />;

  if (mode === "app-images") {
    return (
      <div className="min-h-screen bg-[#f4f7f5] pb-24 relative" dir="rtl">
        <header className="bg-[#064b3d] text-white p-3.5 flex items-center justify-between sticky top-0 z-30 shadow-md">
          <div className="flex items-center gap-2.5">
            <button type="button" className="flex items-center gap-1 text-[#eedab0] font-bold text-xs hover:text-white" onClick={() => route("/admin/dashboard")}>
              <ChevronLeft className="w-4 h-4 transform rotate-180" />
              <span>لوحة الإدارة</span>
            </button>
            <span className="text-white/30">|</span>
            <div className="flex items-center gap-2">
              <Image className="w-5 h-5 text-[#eedab0]" />
              <div>
                <h1 className="text-sm font-bold">إدارة صور التطبيق</h1>
                <p className="text-[10px] text-emerald-200">تحكم شامل لجميع صور وبنرات وأيقونات التطبيق مع القص والتحسين</p>
              </div>
            </div>
          </div>
          <button type="button" className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white" onClick={() => route("/admin/dashboard")} aria-label="العودة للوحة الإدارة">
            <X className="w-4 h-4" />
          </button>
        </header>
        <main className="max-w-5xl mx-auto p-3.5 pb-28">
          <AppImageManager onAudit={(action, target) => recordAdminAudit(action, "إدارة صور التطبيق", target)} onNavigate={(p) => route(p)} />
        </main>
        <AdminBottomNav setRole={setRole} />
      </div>
    );
  }

  if (mode === "appearance") {
    return (
      <div className="min-h-screen bg-[#f4f7f5] pb-24" dir="rtl">
        <header className="bg-[#064b3d] text-white p-3.5 flex items-center justify-between sticky top-0 z-30 shadow-md">
          <div className="flex items-center gap-2">
            <Palette className="w-5 h-5 text-[#eedab0]" />
            <div>
              <h1 className="text-sm font-bold">إدارة المظهر والمحتوى الحي</h1>
              <p className="text-[10px] text-emerald-200">تخصيص الألوان والهوية وترتيب الأقسام لحظياً</p>
            </div>
          </div>
          <button type="button" className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white" onClick={() => route("/admin/dashboard")}>
            <X className="w-4 h-4" />
          </button>
        </header>
        <main className="max-w-4xl mx-auto p-3">
          <AppearanceManager />
        </main>
        <AdminBottomNav setRole={setRole} />
      </div>
    );
  }

  const section = adminType || "dashboard";
  if (section === "dashboard") return <AdminGeneralPortal setRole={setRole} />;
  if (section === "exchange-rates") {
    return (
      <div className="min-h-screen bg-[#121615] flex items-center justify-center p-0 md:p-6 text-slate-800 antialiased font-sans" dir="rtl">
        <div className="relative w-full max-w-[430px] min-h-screen md:min-h-[915px] md:h-[915px] bg-[#f5f8f5] overflow-y-auto overflow-x-hidden md:rounded-[52px] shadow-2xl flex flex-col justify-between border-4 border-black/40">
          <header className="sticky top-0 z-40 bg-[#0c3829] text-white p-3.5 shadow-md flex items-center justify-between">
            <button type="button" className="flex items-center gap-1 text-[#e4c485] font-bold text-xs" onClick={() => route("/admin/dashboard")}>
              <ChevronLeft className="w-4 h-4 transform rotate-180" />
              <span>لوحة الإدارة</span>
            </button>
            <h1 className="text-sm font-extrabold text-white">إدارة أسعار الصرف (سوق عدن)</h1>
            <button type="button" className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white" onClick={() => route("/admin/dashboard")}>
              <X className="w-4 h-4" />
            </button>
          </header>
          <main className="flex-1 p-3 pb-28">
            <ExchangeRateAdmin />
          </main>
          <AdminBottomNav setRole={setRole} />
        </div>
      </div>
    );
  }
  if (section === "carousel") {
    return (
      <div className="min-h-screen bg-[#121615] flex items-center justify-center p-0 md:p-6 text-slate-800 antialiased font-sans" dir="rtl">
        <div className="relative w-full max-w-[430px] min-h-screen md:min-h-[915px] md:h-[915px] bg-[#f5f8f5] overflow-y-auto overflow-x-hidden md:rounded-[52px] shadow-2xl flex flex-col justify-between border-4 border-black/40">
          <header className="sticky top-0 z-40 bg-[#0c3829] text-white p-3.5 shadow-md flex items-center justify-between">
            <button type="button" className="flex items-center gap-1 text-[#e4c485] font-bold text-xs" onClick={() => route("/admin/dashboard")}>
              <ChevronLeft className="w-4 h-4 transform rotate-180" />
              <span>لوحة الإدارة</span>
            </button>
            <h1 className="text-sm font-extrabold text-white">إدارة الإعلانات المتحركة</h1>
            <button type="button" className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white" onClick={() => route("/admin/dashboard")}>
              <X className="w-4 h-4" />
            </button>
          </header>
          <main className="flex-1 p-3 pb-28">
            <CarouselAdmin />
          </main>
          <AdminBottomNav setRole={setRole} />
        </div>
      </div>
    );
  }
  if (section === "activity-images") {
    return (
      <div className="min-h-screen bg-[#121615] flex items-center justify-center p-0 md:p-6 text-slate-800 antialiased font-sans" dir="rtl">
        <div className="relative w-full max-w-[430px] min-h-screen md:min-h-[915px] md:h-[915px] bg-[#f5f8f5] overflow-y-auto overflow-x-hidden md:rounded-[52px] shadow-2xl flex flex-col justify-between border-4 border-black/40">
          <header className="sticky top-0 z-40 bg-[#0c3829] text-white p-3.5 shadow-md flex items-center justify-between">
            <button type="button" className="flex items-center gap-1 text-[#e4c485] font-bold text-xs" onClick={() => route("/admin/dashboard")}>
              <ChevronLeft className="w-4 h-4 transform rotate-180" />
              <span>لوحة الإدارة</span>
            </button>
            <h1 className="text-sm font-extrabold text-white">صور وبنرات الأنشطة</h1>
            <button type="button" className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white" onClick={() => route("/admin/dashboard")}>
              <X className="w-4 h-4" />
            </button>
          </header>
          <main className="flex-1 p-3 pb-28">
            <ActivityImageAdmin />
          </main>
          <AdminBottomNav setRole={setRole} />
        </div>
      </div>
    );
  }
  if (section === "fees") {
    return (
      <div className="min-h-screen bg-[#121615] flex items-center justify-center p-0 md:p-6 text-slate-800 antialiased font-sans" dir="rtl">
        <div className="relative w-full max-w-[430px] min-h-screen md:min-h-[915px] md:h-[915px] bg-[#f5f8f5] overflow-y-auto overflow-x-hidden md:rounded-[52px] shadow-2xl flex flex-col justify-between border-4 border-black/40">
          <header className="sticky top-0 z-40 bg-[#0c3829] text-white p-3.5 shadow-md flex items-center justify-between">
            <button type="button" className="flex items-center gap-1 text-[#e4c485] font-bold text-xs" onClick={() => route("/admin/dashboard")}>
              <ChevronLeft className="w-4 h-4 transform rotate-180" />
              <span>لوحة الإدارة</span>
            </button>
            <h1 className="text-sm font-extrabold text-white">إدارة رسوم المنصة والعمولة</h1>
            <button type="button" className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white" onClick={() => route("/admin/dashboard")}>
              <X className="w-4 h-4" />
            </button>
          </header>
          <main className="flex-1 p-3 pb-28">
            <PlatformFeesAdmin />
          </main>
          <AdminBottomNav setRole={setRole} />
        </div>
      </div>
    );
  }
  return <AdminSectionDetailView key={section} section={section} setRole={setRole} />;
}

function PlatformFeesAdmin() {
  const [commissionPercent, setCommissionPercent] = useState("0");
  const [regFee, setRegFee] = useState("0");
  const [monthlySubFee, setMonthlySubFee] = useState("0");
  const [annualSubFee, setAnnualSubFee] = useState("0");
  const [adFee24h, setAdFee24h] = useState("5000");
  const [freeTrialDays, setFreeTrialDays] = useState("30");
  const [feesEnabled, setFeesEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    getDoc(doc(db, "settings", "platformFees"))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data.commissionPercent !== undefined) setCommissionPercent(String(data.commissionPercent));
          if (data.regFee !== undefined) setRegFee(String(data.regFee));
          if (data.monthlySubFee !== undefined) setMonthlySubFee(String(data.monthlySubFee));
          if (data.annualSubFee !== undefined) setAnnualSubFee(String(data.annualSubFee));
          if (data.adFee24h !== undefined) setAdFee24h(String(data.adFee24h));
          if (data.freeTrialDays !== undefined) setFreeTrialDays(String(data.freeTrialDays));
          if (data.feesEnabled !== undefined) setFeesEnabled(Boolean(data.feesEnabled));
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveFees = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");
    setSaving(true);
    try {
      const authority = await verifyFirebaseAdminAuthority();
      if (!authority.isAdmin) {
        throw new Error(authority.reason || "غير مصرح: يتطلب حساب المدير العام ماجد التركي");
      }

      const payload = {
        commissionPercent: Number(commissionPercent) || 0,
        regFee: Number(regFee) || 0,
        monthlySubFee: Number(monthlySubFee) || 0,
        annualSubFee: Number(annualSubFee) || 0,
        adFee24h: Number(adFee24h) || 0,
        freeTrialDays: Number(freeTrialDays) || 30,
        feesEnabled: Boolean(feesEnabled),
        updatedAt: new Date().toISOString(),
        adminName: "المدير العام ماجد التركي",
      };

      await setDoc(doc(db, "settings", "platformFees"), payload, { merge: true });
      recordAdminAudit("تحديث رسوم المنصة والعمولة", "إدارة رسوم المنصة", `عمولة: ${commissionPercent}% · اشتراك: ${monthlySubFee} ر.ي`);
      setSuccessMsg("تم حفظ ونشر رسوم المنصة والعمولة بنجاح في Firebase وتطبيقها على جميع المستخدمين");
      toastMessage("تم حفظ ونشر رسوم المنصة بنجاح");
    } catch (err: any) {
      setErrorMsg(err?.message || "تعذر حفظ إعدادات الرسوم");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl p-4 shadow-sm border border-emerald-900/15 space-y-4" dir="rtl">
      <div>
        <h2 className="text-base font-extrabold text-[#0c3829]">إدارة رسوم المنصة وعمولة المبيعات</h2>
        <p className="text-xs text-slate-500">تحكم شامل في رسوم التسجيل، الاشتراكات، الإعلانات، وعمولة المنصة (افتراضياً 0 ريال / 0%)</p>
      </div>

      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
        المدير المسؤول: <b>ماجد التركي (Super Admin)</b>. جميع التعديلات تُحفظ في Firebase وتُطبق فوراً على مستوى النظام.
      </div>

      {errorMsg && <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold">{errorMsg}</div>}
      {successMsg && <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-bold">{successMsg}</div>}

      <form onSubmit={handleSaveFees} className="space-y-3">
        <label className="block text-xs font-bold text-slate-700">
          عمولة المنصة من المبيعات (%)
          <input
            type="number"
            min="0"
            max="100"
            step="0.1"
            className="w-full mt-1 p-2.5 rounded-xl border border-slate-200 text-sm font-bold bg-slate-50 focus:bg-white"
            value={commissionPercent}
            onChange={(e) => setCommissionPercent(e.target.value)}
          />
          <small className="text-[10px] text-emerald-700 block mt-0.5">الافتراضي والمعتمد حالياً: 0% (صفر ريال عمولة للمبيعات)</small>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs font-bold text-slate-700">
            رسوم تسجيل المنشأة (ر.ي)
            <input
              type="number"
              min="0"
              className="w-full mt-1 p-2.5 rounded-xl border border-slate-200 text-sm font-bold"
              value={regFee}
              onChange={(e) => setRegFee(e.target.value)}
            />
          </label>
          <label className="block text-xs font-bold text-slate-700">
            مدة التجربة المجانية (أيام)
            <input
              type="number"
              min="0"
              className="w-full mt-1 p-2.5 rounded-xl border border-slate-200 text-sm font-bold"
              value={freeTrialDays}
              onChange={(e) => setFreeTrialDays(e.target.value)}
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs font-bold text-slate-700">
            الاشتراك الشهري (ر.ي)
            <input
              type="number"
              min="0"
              className="w-full mt-1 p-2.5 rounded-xl border border-slate-200 text-sm font-bold"
              value={monthlySubFee}
              onChange={(e) => setMonthlySubFee(e.target.value)}
            />
          </label>
          <label className="block text-xs font-bold text-slate-700">
            الاشتراك السنوي (ر.ي)
            <input
              type="number"
              min="0"
              className="w-full mt-1 p-2.5 rounded-xl border border-slate-200 text-sm font-bold"
              value={annualSubFee}
              onChange={(e) => setAnnualSubFee(e.target.value)}
            />
          </label>
        </div>

        <label className="block text-xs font-bold text-slate-700">
          رسوم الإعلان المدفوع / 24 ساعة (ر.ي)
          <input
            type="number"
            min="0"
            className="w-full mt-1 p-2.5 rounded-xl border border-slate-200 text-sm font-bold"
            value={adFee24h}
            onChange={(e) => setAdFee24h(e.target.value)}
          />
        </label>

        <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50 border border-emerald-200">
          <div>
            <b className="text-xs text-[#0c3829] block">تفعيل الرسوم والاشتراكات</b>
            <span className="text-[10px] text-slate-600">عند التعطيل، تبقى جميع خدمات المنصة مجانية بالكامل</span>
          </div>
          <input
            type="checkbox"
            className="w-5 h-5 accent-[#0c3829]"
            checked={feesEnabled}
            onChange={(e) => setFeesEnabled(e.target.checked)}
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 rounded-xl bg-[#0c3829] hover:bg-[#08291e] text-white text-xs font-extrabold shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          {saving ? <span className="spinner" /> : <Check className="w-4 h-4" />}
          <span>حفظ ونشر التغييرات للجميع في Firebase</span>
        </button>
      </form>
    </div>
  );
}
