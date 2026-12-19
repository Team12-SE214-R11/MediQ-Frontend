import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ShieldCheck } from 'lucide-react'
import { HttpApiError } from '../api/client'
import { ArticleCard, Disclaimer, ReportButton } from '../components/domain'
import { Avatar, Badge, Breadcrumb, Button, Card, ErrorBanner, InfoBox, Modal, SkeletonList, toast } from '../components/ui'
import { useDoctorArticles, useDoctorProfile } from '../hooks/use-doctor-profile'
import { NotFoundPage } from '../layouts'

// ---------- WF-USR-04 ----------
export function DoctorProfilePage() {
  const { userId } = useParams()
  const { viewer, profile: query, user: userQuery, visibility, loading } = useDoctorProfile(userId)
  const [consent, setConsent] = useState(false)
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [consentVersion, setConsentVersion] = useState<string | null>(null)
  const [showCredentials, setShowCredentials] = useState(false)
  const profile = query.data
  const articles = useDoctorArticles(userId, !!profile && !(profile.hidden && profile.user.id !== viewer?.id && viewer?.role !== 'ADMIN'))
  const articleItems = articles.data?.pages.flatMap((page) => page.items) ?? []
  const mine = profile?.user.id === viewer?.id
  const hidden = profile?.hidden && !mine && viewer?.role !== 'ADMIN'
  const error = query.error ?? userQuery.error
  if (hidden || (error instanceof HttpApiError && (error.status === 404 || error.status === 422))) return <NotFoundPage />
  if (error) return <div className="mx-auto max-w-[845px]"><ErrorBanner message={error.message} onRetry={() => { void query.refetch(); if (viewer?.role !== 'ADMIN') void userQuery.refetch() }} /></div>
  if (loading) return <div className="mx-auto max-w-[845px]"><SkeletonList count={2} /></div>
  if (!profile || !userId) return <NotFoundPage />

  const account = userQuery.data ?? profile.user
  const verified = profile.user.verifiedDoctor && account.verifiedDoctor && profile.verificationStatus === 'APPROVED'
  const rows = [
    ['Học vị / Chức danh', profile.professionalTitle],
    ['Chuyên khoa', profile.specialty],
    ['Nơi công tác', profile.workplace],
    ['Kinh nghiệm', `${profile.experienceYears} năm (hành nghề từ ${profile.practiceStartYear})`],
    ['Số giấy phép', profile.licenseNumberMasked],
    ['Bài viết', `${profile.activeArticleCount} bài chuyên môn`],
  ]
  const changeVisibility = async (hidden: boolean, accepted = false) => {
    try {
      await visibility.mutateAsync({ hidden, ...(accepted ? { consentAccepted: true } : {}) })
      setConsent(false)
      setConsentAccepted(false)
      toast.success(hidden ? 'Đã ẩn hồ sơ bác sĩ' : 'Hồ sơ bác sĩ đang hiển thị công khai')
    } catch (failure) {
      if (failure instanceof HttpApiError && failure.code === 'CONSENT_REQUIRED') {
        visibility.reset()
        const version = failure.details?.consentVersion
        setConsentVersion(typeof version === 'string' ? version : null)
        setConsent(true)
      }
    }
  }
  const details = <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 text-left md:grid-cols-2">
    {rows.map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-body-md text-neutral-500">{label}</dt><dd className="break-words text-body-md font-semibold text-neutral-900">{value}</dd></div>)}
  </dl>

  return (
    <div className="mx-auto max-w-[845px]">
      <Breadcrumb items={[{ label: 'Trang chủ', to: '/' }, 'Bác sĩ', account.displayName]} />
      <Card>
        <div className="flex flex-col items-center gap-4 text-center md:flex-row md:items-start md:text-left">
          <Avatar name={account.displayName} src={account.avatarUrl} size={120} ring={verified} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-center gap-3 md:justify-between">
              <div className="flex flex-wrap items-center justify-center gap-3 md:justify-start">
                <h1 className="break-words text-h3 text-neutral-950 md:text-h2">{account.displayName}</h1>
                {verified ? <button type="button" aria-haspopup="dialog" onClick={() => setShowCredentials(true)} className="touch-target inline-flex items-center gap-2 rounded-full border border-badge-cyan bg-badge-cyan-light px-3 text-body-md font-medium text-badge-cyan-dark"><ShieldCheck className="size-5" aria-hidden />Bác sĩ xác minh</button> : <Badge>{profile.revokedLabel || 'Không còn được xác minh'}</Badge>}
                {'status' in account && account.status === 'SUSPENDED' && <Badge tone="danger">Tạm khóa</Badge>}
              </div>
              {viewer && viewer.role !== 'ADMIN' && !mine && (
                <ReportButton targetType="ACCOUNT" targetId={profile.user.id} targetLabel={account.displayName} />
              )}
            </div>
            <p className="mt-1 break-all text-body-md text-neutral-700">@{account.username}</p>
            {details}
          </div>
        </div>
        {!verified && <div className="mt-4"><InfoBox>Hồ sơ chuyên môn được giữ lại để tham khảo; bác sĩ này hiện không còn được MediQ xác minh.</InfoBox></div>}
        {profile.hidden && <div className="mt-4"><InfoBox>Hồ sơ đang ẩn với thành viên khác. Chỉ chủ sở hữu và quản trị viên xem được thông tin này.</InfoBox></div>}
      </Card>

      {mine && <Card className="mt-4 border-primary-200">
        <h2 className="text-h4 font-semibold">Quản lý hồ sơ bác sĩ <span className="text-body-md font-normal text-neutral-700">(chỉ bạn thấy)</span></h2>
        {visibility.error && <div className="mt-3"><ErrorBanner message={visibility.error.message} /></div>}
        <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-between gap-4 text-body-md">
          <span>Hiển thị công khai hồ sơ này</span>
          <input type="checkbox" role="switch" checked={!profile.hidden} disabled={visibility.isPending} onChange={(event) => { void changeVisibility(!event.target.checked) }} className="size-6 accent-primary-700" />
        </label>
        <div className="mt-3 flex flex-col gap-1 md:flex-row md:gap-4">
          <Link to="/profile/edit" className="inline-flex min-h-11 items-center text-body-md font-semibold text-primary-500 underline">Sửa giới thiệu</Link>
          <Link to="/doctor-verification/apply" className="inline-flex min-h-11 items-center text-body-md font-semibold text-primary-500 underline">Nộp hồ sơ cập nhật thông tin chuyên môn</Link>
        </div>
      </Card>}

      <section className="mt-6">
        <h2 className="text-h3">Giới thiệu</h2>
        <p className="mt-2 break-words whitespace-pre-line text-body-lg text-neutral-700">{profile.bio || 'Chưa có giới thiệu.'}</p>
      </section>
      <section className="mt-6" aria-labelledby="doctor-articles-title">
        <h2 id="doctor-articles-title" className="mb-3 text-h3">Bài viết chuyên môn ({profile.activeArticleCount})</h2>
        {articles.error ? <ErrorBanner message={articles.error.message} onRetry={() => { void articles.refetch() }} />
          : articles.isPending ? <SkeletonList count={2} />
          : articleItems.length === 0 ? <Card><p className="text-body-md text-neutral-700">Chưa có bài viết nào.</p></Card>
          : <div className="space-y-4">
            {articleItems.map((item) => <ArticleCard key={item.id} item={item} />)}
            {articles.hasNextPage && <Button variant="outline" loading={articles.isFetchingNextPage} onClick={() => { void articles.fetchNextPage() }}>Tải thêm bài viết</Button>}
          </div>}
        </section>
      <div className="mt-6"><Disclaimer /></div>

      <Modal open={showCredentials && verified} onClose={() => setShowCredentials(false)} title="Thông tin hành nghề đã xác minh" size="sm">{details}</Modal>
      <Modal open={consent} onClose={() => { if (!visibility.isPending) { setConsent(false); setConsentAccepted(false) } }} title="Đồng ý công khai thông tin hành nghề"
        footer={<><Button variant="outline" disabled={visibility.isPending} onClick={() => { setConsent(false); setConsentAccepted(false) }}>Hủy</Button><Button disabled={!consentAccepted} loading={visibility.isPending} onClick={() => { void changeVisibility(false, true) }}>Đồng ý và công khai</Button></>}>
        {consentVersion && <p className="mb-2 text-caption text-neutral-500">Phiên bản điều khoản: {consentVersion}</p>}
        <p className="text-body-md text-neutral-700">Khi công khai, thành viên MediQ có thể xem chức danh, chuyên khoa, nơi công tác, kinh nghiệm và số giấy phép đã che của bạn. Bạn có thể ẩn lại bất cứ lúc nào mà không thay đổi trạng thái xác minh.</p>
        <label className="mt-4 flex items-start gap-3 text-body-md"><input type="checkbox" checked={consentAccepted} onChange={(event) => setConsentAccepted(event.target.checked)} className="mt-1 size-5 accent-primary-700" /><span>Tôi đã đọc và đồng ý công khai các thông tin hành nghề nêu trên.</span></label>
      </Modal>
    </div>
  )
}
