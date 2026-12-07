import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Dominio público (canonical, sitemap, robots). Si cambia, actualizar también next.config.mjs y los .html de public/.
export const SITE_URL = 'https://gestion-universitaria-fikx.vercel.app'
