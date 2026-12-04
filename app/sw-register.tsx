'use client'

import { useEffect } from 'react'

// Registers the service worker (public/sw.js) in production, so Zome can be
// installed and opens with a weak connection.
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {})
  }, [])
  return null
}
