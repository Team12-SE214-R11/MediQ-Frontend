import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router'
import { App } from './App'
import { SessionBootstrap } from './app/SessionBootstrap'
import './styles/index.css'

// Bản cũ lưu dữ liệu prototype (kể cả hồ sơ người dùng thật) vào localStorage; xoá phần còn sót trên trình duyệt.
localStorage.removeItem('mediq-prototype-v3')

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <SessionBootstrap>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </SessionBootstrap>
    </QueryClientProvider>
  </StrictMode>,
)
