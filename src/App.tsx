import { Toaster } from 'sonner'
import AppRoutes from '@/routes/AppRoutes'
import { BrandTitle } from '@/components/brand/BrandTitle'

export default function App() {
  return (
    <>
      <BrandTitle />

      <AppRoutes />

      {/* Global toast notifications */}
      <Toaster
        position="bottom-right"
        theme="light"
        richColors
        closeButton
      />
    </>
  )
}
