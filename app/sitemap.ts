import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/utils'

export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/privacidad.html', '/terminos.html'].map((p) => ({ url: SITE_URL + p }))
}
