import { useSyncExternalStore } from 'react'

const preferencesEvent = 'commerceiq-theme'

function subscribe(onChange: () => void) {
  document.addEventListener(preferencesEvent, onChange)
  return () => document.removeEventListener(preferencesEvent, onChange)
}

function getTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getTheme)
  function setTheme(value: 'light' | 'dark') {
    localStorage.setItem('commerceiq.theme', value)
    document.documentElement.dataset.theme = value
    document.dispatchEvent(new Event(preferencesEvent))
  }
  return { theme, setTheme }
}
