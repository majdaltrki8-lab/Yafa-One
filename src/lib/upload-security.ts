const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
])

export type ValidatedImageResult =
  | {
      valid: true
      detectedMime: 'image/jpeg' | 'image/png' | 'image/webp'
      detectedExt: 'jpg' | 'png' | 'webp'
    }
  | {
      valid: false
      error: string
    }

/**
 * Verifies uploaded image files by inspecting both declared MIME type / size
 * AND binary magic-byte file signatures (JPEG, PNG, WebP).
 * Explicitly blocks SVG, HTML, scripts, and disguised executables.
 */
export async function validateImageFileSignature(
  file: File | Blob,
  maxBytes = 15 * 1024 * 1024,
): Promise<ValidatedImageResult> {
  if (!file || typeof file.size !== 'number' || file.size <= 0) {
    return { valid: false, error: 'الملف فارغ أو غير صالح.' }
  }

  if (file.size > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10
    return { valid: false, error: `حجم الصورة يتجاوز الحد المسموح (${maxMb}MB).` }
  }

  const declaredType = (file.type || '').toLowerCase().trim()
  if (declaredType === 'image/svg+xml' || (declaredType && !ALLOWED_IMAGE_MIME_TYPES.has(declaredType))) {
    return { valid: false, error: 'نوع الصورة غير مدعوم. المسموح فقط: JPG, PNG, WebP.' }
  }

  if (file instanceof File) {
    const ext = file.name.split('.').pop()?.toLowerCase() || ''
    if (ext && ['svg', 'svgz', 'html', 'htm', 'js', 'mjs', 'php', 'exe', 'sh', 'apk'].includes(ext)) {
      return { valid: false, error: 'امتداد الملف غير مسموح به لأسباب أمنية.' }
    }
  }

  try {
    const headerBuffer = await file.slice(0, 16).arrayBuffer()
    const bytes = new Uint8Array(headerBuffer)

    // JPEG: FF D8 FF
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return { valid: true, detectedMime: 'image/jpeg', detectedExt: 'jpg' }
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    ) {
      return { valid: true, detectedMime: 'image/png', detectedExt: 'png' }
    }

    // WebP: RIFF....WEBP
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return { valid: true, detectedMime: 'image/webp', detectedExt: 'webp' }
    }

    return {
      valid: false,
      error: 'محتوى الملف الفعلي لا يطابق صيغة صورة صالحة (JPEG / PNG / WebP).',
    }
  } catch {
    return { valid: false, error: 'تعذر فحص بصمة ملف الصورة.' }
  }
}

export function sanitizeUploadSegment(raw: string, fallback = 'item'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 64)
  return cleaned || fallback
}

export function isSafePublicUrl(
  rawUrl: string,
  options: { allowDataImage?: boolean; allowRelative?: boolean } = { allowDataImage: true, allowRelative: true },
): boolean {
  if (typeof rawUrl !== 'string') return false
  const trimmed = rawUrl.trim()
  if (!trimmed || trimmed.length > 4096) return false

  // Block dangerous schemes and embedded script payloads
  const lower = trimmed.toLowerCase().replace(/[\u0000-\u0020]+/g, '')
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:') ||
    lower.startsWith('data:text/') ||
    lower.startsWith('data:application/') ||
    lower.startsWith('data:image/svg')
  ) {
    return false
  }

  if (options.allowRelative !== false && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true
  }

  if (options.allowDataImage !== false && /^data:image\/(jpeg|jpg|png|webp);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 2_000_000
  }

  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))
  } catch {
    return false
  }
}

export function sanitizePlainText(input: unknown, maxLength = 500): string {
  if (typeof input !== 'string') return ''
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength)
}
