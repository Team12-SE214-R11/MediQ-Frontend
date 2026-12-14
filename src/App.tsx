import { Outlet, Route, Routes, useLocation } from 'react-router'
import type { ReactNode } from 'react'
import { ErrorBoundary } from 'react-error-boundary'
import { Button, Toaster } from './components/ui'
import { AdminLayout, AppLayout, AuthLayout, ForbiddenPage, GuestOnly, NotFoundPage, RequireAuth, RequireRole, SuspendedPage } from './layouts'
import { AccountsPage, AdminDashboardPage, AdminSecurityPage, AdminTagsPage, AuditLogPage, ReportsQueuePage, VerificationDetailPage, VerificationQueuePage } from './pages/admin'
import { ForgotPasswordPage, LoginPage, RegisterPage, TwoFactorPage, VerifyPendingPage, VerifySuccessPage } from './pages/auth'
import { ApplyVerificationPage, VerificationStatusPage } from './pages/dv'
import { ArticlesFeedPage, FeedPage, SearchPage, TagsPage } from './pages/feed'
import { NotificationsPage } from './pages/notifications'
import { PostDetailPage, PostFormPage } from './pages/posts'
import { DoctorProfilePage, EditProfilePage, SavedPage, SecurityPage, UserProfilePage } from './pages/profile'

function Member() {
  return (
    <RequireAuth memberOnly>
      <Outlet />
    </RequireAuth>
  )
}

function AdminRouteBoundary({ children }: { children: ReactNode }) {
  const location = useLocation()
  return <ErrorBoundary resetKeys={[location.pathname]} fallbackRender={({ resetErrorBoundary }) => (
    <main className="mx-auto flex min-h-[60dvh] max-w-xl flex-col items-center justify-center px-4 text-center" role="alert">
      <h1 className="text-h2 text-danger-700">Không thể hiển thị cổng quản trị</h1>
      <p className="mt-3 text-body-md text-neutral-700">Đã xảy ra lỗi khi tải giao diện này. Thử tải lại màn hình.</p>
      <Button className="mt-5" onClick={resetErrorBoundary}>Thử lại</Button>
    </main>
  )}>{children}</ErrorBoundary>
}

function Authed() {
  return (
    <RequireAuth>
      <Outlet />
    </RequireAuth>
  )
}

// Route theo bảng URL của Sitemap (mục IV) và Screen Inventory.
export function App() {
  return (
    <>
      <Routes>
        {/* Nhóm xác thực: phần duy nhất Guest truy cập được */}
        <Route element={<GuestOnly><AuthLayout /></GuestOnly>}>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email-pending" element={<VerifyPendingPage />} />
          <Route path="/verify-email" element={<VerifyPendingPage />} />
          <Route path="/verify-email-success" element={<VerifySuccessPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/login/2fa" element={<TwoFactorPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        </Route>
        <Route path="/suspended" element={<SuspendedPage />} />

        <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
          {/* Normal User và Verified Doctor; Admin bị chuyển về cổng quản trị (BR-03) */}
          <Route element={<Member />}>
            <Route path="/" element={<FeedPage />} />
            <Route path="/articles" element={<ArticlesFeedPage />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/tags" element={<TagsPage />} />
            <Route path="/questions/new" element={<PostFormPage kind="question" mode="create" />} />
            <Route path="/questions/:id/edit" element={<PostFormPage kind="question" mode="edit" />} />
            <Route path="/articles/:id/edit" element={<PostFormPage kind="article" mode="edit" />} />
            <Route path="/profile" element={<UserProfilePage />} />
            <Route path="/profile/edit" element={<EditProfilePage />} />
            <Route path="/profile/saved" element={<SavedPage />} />
            <Route path="/settings/security" element={<SecurityPage />} />
            <Route path="/doctor-verification/apply" element={<ApplyVerificationPage />} />
            <Route path="/doctor-verification/status" element={<VerificationStatusPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
          </Route>
          <Route path="/articles/new" element={<RequireRole roles={['VERIFIED_DOCTOR']}><PostFormPage kind="article" mode="create" /></RequireRole>} />
          {/* Trang chi tiết: Admin mở được ở chế độ chỉ đọc qua liên kết kiểm duyệt */}
          <Route element={<Authed />}>
            <Route path="/questions/:id" element={<PostDetailPage kind="question" />} />
            <Route path="/articles/:id" element={<PostDetailPage kind="article" />} />
            <Route path="/users/:username" element={<UserProfilePage />} />
            <Route path="/doctor/:userId" element={<DoctorProfilePage />} />
            <Route path="/doctors/:userId" element={<DoctorProfilePage />} />
            <Route path="/403" element={<ForbiddenPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>

        <Route path="/admin" element={<AdminRouteBoundary><RequireRole roles={['ADMIN']}><AdminLayout /></RequireRole></AdminRouteBoundary>}>
          <Route index element={<AdminDashboardPage />} />
          <Route path="verifications" element={<VerificationQueuePage />} />
          <Route path="verifications/:id" element={<VerificationDetailPage />} />
          <Route path="reports" element={<ReportsQueuePage />} />
          <Route path="accounts" element={<AccountsPage />} />
          <Route path="tags" element={<AdminTagsPage />} />
          <Route path="audit-logs" element={<AuditLogPage />} />
          <Route path="security" element={<AdminSecurityPage />} />
        </Route>
      </Routes>
      <Toaster />
    </>
  )
}
