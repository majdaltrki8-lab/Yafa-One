export function normalizeYemeniPhone(raw: unknown): string {
  const str = String(raw || '').trim()
  if (!str) return ''
  // Convert Arabic-Indic / Eastern Arabic digits to Western digits
  const normalizedDigits = str.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
  let digits = normalizedDigits.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('00967')) {
    digits = digits.slice(5)
  } else if (digits.startsWith('967') && digits.length > 9) {
    digits = digits.slice(3)
  }
  digits = digits.replace(/^0+/, '')
  if (!digits || digits === '770000000' || digits.length < 7) return ''
  return digits
}

export function formatYemeniWhatsAppUrl(phone: unknown, text?: string): string {
  const digits = normalizeYemeniPhone(phone)
  if (!digits) return ''
  const base = `https://wa.me/967${digits}`
  return text ? `${base}?text=${encodeURIComponent(text)}` : base
}

export function formatTelUrl(phone: unknown): string {
  const digits = normalizeYemeniPhone(phone)
  if (!digits) return ''
  // Yemeni local numbers typically start with 7 (9 digits) or landline 01/02 etc.
  const localDial = digits.length === 9 && digits.startsWith('7') ? digits : digits
  return `tel:${localDial}`
}

export const ACTIVITY_CATEGORY_KEYWORDS: Record<string, string[]> = {
  restaurants: ['مطعم', 'مطاعم', 'مقهى', 'مقاهي', 'كافيه', 'مأكولات', 'وجبات', 'بوفيه', 'شواية', 'restaurant'],
  groceries: ['بقالة', 'بقالات', 'تموين', 'تموينات', 'غذاء', 'غذائية', 'مواد غذائية', 'سوبرماركت', 'سوبر ماركت', 'مونة', 'عسل', 'قهوة', 'بن', 'بهارات', 'grocery', 'groceries'],
  fashion: ['ملابس', 'أحذية', 'احذية', 'أقمشة', 'اقمشة', 'أزياء', 'ازياء', 'عبايات', 'خياطة', 'fashion'],
  electronics: ['جوال', 'جوالات', 'إلكترونيات', 'الكترونيات', 'تقنية', 'هاتف', 'هواتف', 'كمبيوتر', 'لابتوب', 'طاقة شمسية', 'بطاريات', 'electronics'],
  building: ['بناء', 'مواد البناء', 'مواد بناء', 'اسمنت', 'أسمنت', 'حديد', 'دهانات', 'مقاولات', 'سباكة', 'كهربائيات', 'building'],
  aluminum: ['ألمنيوم', 'المنيوم', 'زجاج', 'واجهات', 'نوافذ', 'أبواب', 'ابواب', 'aluminum'],
  furniture: ['أثاث', 'اثاث', 'مفروشات', 'كنب', 'غرف نوم', 'ستائر', 'سجاد', 'نجارة', 'furniture'],
  vehicles: ['سيارات', 'سيارة', 'معارض السيارات', 'معرض سيارات', 'عقارات', 'أراضي', 'vehicles', 'cars'],
  dealers: ['سيارات', 'سيارة', 'معارض', 'معرض', 'مركبات', 'cars', 'dealers', 'vehicles'],
  cars: ['سيارات', 'سيارة', 'معارض', 'معرض', 'مركبات', 'cars', 'dealers', 'vehicles'],
  property: ['عقار', 'عقارات', 'أرض', 'أراضي', 'اراضي', 'شقة', 'شقق', 'فيلا', 'عمارة', 'إيجار', 'بيع وشراء عقارات', 'property'],
  health: ['مستشفى', 'مستشفيات', 'مركز صحي', 'مراكز صحية', 'عيادة', 'عيادات', 'طبي', 'طبية', 'مختبر', 'health'],
  pharmacies: ['صيدلية', 'صيدليات', 'دواء', 'أدوية', 'مستلزمات طبية', 'pharmacy', 'pharmacies'],
  fuel: ['وقود', 'محطة', 'محطات', 'بترول', 'ديزل', 'غاز', 'غاز منزلي', 'fuel'],
  services: ['خدمة', 'خدمات', 'مكتب', 'مكاتب', 'توصيل', 'شحن', 'سفريات', 'خدمات عامة', 'services'],
  offices: ['مكتب', 'مكاتب', 'خدمات', 'سفريات', 'تخليص', 'معاملات', 'عقود', 'offices'],
  maintenance: ['ورشة', 'ورش', 'صيانة', 'ميكانيك', 'كهربائي', 'سمكرة', 'تصليح', 'فني', 'maintenance'],
  exchange: ['صرافة', 'صراف', 'حوالات', 'تحويل', 'تحويلات', 'مالي', 'exchange'],
  used: ['مستعمل', 'حراج', 'used'],
  professionals: ['مهن', 'حرفي', 'فني', 'أصحاب المهن', 'professionals'],
}

export function normalizeArabicText(value: unknown): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\u064B-\u065F\u0670]/g, '')
}

export function matchesActivityKeywords(haystackRaw: unknown, type: string, title = '', activityId = ''): boolean {
  const haystack = normalizeArabicText(haystackRaw)
  if (!haystack) return false

  const tNorm = normalizeArabicText(type)
  const actNorm = normalizeArabicText(activityId)
  const titleNorm = normalizeArabicText(title)

  if (tNorm && haystack.includes(tNorm)) return true
  if (actNorm && haystack.includes(actNorm)) return true
  if (titleNorm && (haystack.includes(titleNorm) || titleNorm.includes(haystack))) return true

  const keywords = new Set<string>([
    ...(ACTIVITY_CATEGORY_KEYWORDS[type] || []),
    ...(activityId ? ACTIVITY_CATEGORY_KEYWORDS[activityId] || [] : []),
  ])

  for (const kw of keywords) {
    const kwNorm = normalizeArabicText(kw)
    if (kwNorm && haystack.includes(kwNorm)) return true
  }
  return false
}

export function matchesCategoryStore(
  store: { category?: string; mainCategory?: string; activity?: string },
  type: string,
  title: string,
  activityId?: string,
): boolean {
  if (type === 'stores' || type === 'offers' || type === 'promotions' || type === 'ads') {
    return true
  }
  const combined = [store.category, store.mainCategory, store.activity]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(' ')
  if (!combined) return false
  return matchesActivityKeywords(combined, type, title, activityId || '')
}

export function matchesCategoryProduct(
  product: {
    establishmentId?: string | number
    mainCategory?: string
    subCategory?: string
    category?: string
    activity?: string
    name?: string
  },
  type: string,
  title: string,
  activityId: string | undefined,
  matchingStoreIds: Set<string>,
): boolean {
  if (type === 'stores' || type === 'offers' || type === 'promotions' || type === 'ads') {
    return true
  }
  if (product.establishmentId && matchingStoreIds.has(String(product.establishmentId))) {
    return true
  }
  const catText = [product.mainCategory, product.subCategory, product.category, product.activity]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(' ')
  if (catText && matchesActivityKeywords(catText, type, title, activityId || '')) {
    return true
  }
  if (!catText && product.name && matchesActivityKeywords(product.name, type, title, activityId || '')) {
    return true
  }
  return false
}

export function filterOwnerOrdersStrict<T extends { establishmentId?: unknown }>(orders: T[], estId: string): T[] {
  const cleanEstId = String(estId || '').trim()
  if (!cleanEstId || !Array.isArray(orders)) return []
  return orders.filter((o) => o && String(o.establishmentId || '').trim() === cleanEstId)
}

export type SearchStoreItem = {
  id: string | number
  name: string
  district: string
  activity: string
  category?: string
  image: string
  phone?: string
}

export type SearchProductItem = {
  id: string | number
  name: string
  category: string
  district: string
  numericPrice: number
  price: string
  image: string
  storeName?: string
  establishmentId?: string | number
}

export function filterSearchCatalog(
  stores: SearchStoreItem[],
  products: SearchProductItem[],
  opts: {
    queryText: string
    districtFilter: string
    catFilter: string
    sortPriceAsc: boolean | null
  },
): { stores: SearchStoreItem[]; products: SearchProductItem[] } {
  const qNorm = normalizeArabicText(opts.queryText)
  const dClean = String(opts.districtFilter || 'الكل').trim()
  const cNorm = normalizeArabicText(opts.catFilter || 'الكل')
  const anyDistrict = !dClean || dClean === 'الكل' || dClean === 'يافع'
  const anyCat = !opts.catFilter || opts.catFilter === 'الكل'

  const filteredStores = stores.filter((st) => {
    const qOk =
      !qNorm ||
      normalizeArabicText(st.name).includes(qNorm) ||
      normalizeArabicText(st.activity).includes(qNorm) ||
      normalizeArabicText(st.category).includes(qNorm) ||
      normalizeArabicText(st.district).includes(qNorm)
    const dOk = anyDistrict || String(st.district || '').trim() === dClean
    const cOk =
      anyCat ||
      normalizeArabicText(st.activity).includes(cNorm) ||
      normalizeArabicText(st.category).includes(cNorm)
    return qOk && dOk && cOk
  })

  let filteredProducts = products.filter((it) => {
    const qOk =
      !qNorm ||
      normalizeArabicText(it.name).includes(qNorm) ||
      normalizeArabicText(it.category).includes(qNorm) ||
      normalizeArabicText(it.storeName).includes(qNorm) ||
      normalizeArabicText(it.district).includes(qNorm)
    const dOk = anyDistrict || String(it.district || '').trim() === dClean
    const cOk = anyCat || normalizeArabicText(it.category).includes(cNorm) || normalizeArabicText(it.name).includes(cNorm)
    return qOk && dOk && cOk
  })

  if (opts.sortPriceAsc !== null) {
    filteredProducts = [...filteredProducts].sort((a, b) =>
      opts.sortPriceAsc ? a.numericPrice - b.numericPrice : b.numericPrice - a.numericPrice,
    )
  }

  return { stores: filteredStores, products: filteredProducts }
}
