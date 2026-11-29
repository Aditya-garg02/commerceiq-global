import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource/rajdhani/latin-700.css'
import './styles/app.css'
import './styles/global.css'
import './styles/obsidian.css'
import './styles/command-center.css'
import './styles/intelligence.css'
import './styles/lineage.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { router } from './router'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
document.documentElement.dataset.theme =
  localStorage.getItem('commerceiq.theme') === 'light' ? 'light' : 'dark'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </MotionConfig>
  </StrictMode>,
)
