import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ThemeProvider } from '@/components/theme-provider'
import { StoreProvider } from '@/lib/store'
import { Toaster } from '@/components/ui/sonner'
import { AppShell } from '@/components/layout/AppShell'
import { ProjectsHome } from '@/screens/ProjectsHome'
import { ProjectSetup } from '@/screens/ProjectSetup'
import { Discovery } from '@/screens/Discovery'
import { Board } from '@/screens/Board'
import { Report } from '@/screens/Report'

export default function App() {
  return (
    <ThemeProvider>
      <StoreProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<ProjectsHome />} />
              <Route path="/p/:id/setup" element={<ProjectSetup />} />
              <Route path="/p/:id/discovery" element={<Discovery />} />
              <Route path="/p/:id/board" element={<Board />} />
              <Route path="/p/:id/report" element={<Report />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster />
      </StoreProvider>
    </ThemeProvider>
  )
}
