import { ChevronDown, Clock, Lock } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ImageUploader, StatusBadge } from '../../components/domain'
import { Breadcrumb, Button, Card, EmptyState, ErrorBanner, InfoBox, TextInput, toast, useAction } from '../../components/ui'
import { LIMITS, cn } from '../../lib/utils'
import { api, call, latestVerification, useCurrentUser, useDb } from '../../mock/store'
import { VERIFICATION_GUIDE } from './verification-utils'

// ---------- WF-DV-01 ----------
export function ApplyVerificationView() {
  const db = useDb()
  const me = useCurrentUser()!
  const navigate = useNavigate()
  const last = latestVerification(db, me.id)
  const type = me.role === 'VERIFIED_DOCTOR' ? 'UPDATE' : last ? 'RESUBMISSION' : 'NEW'
  const [f, setF] = useState({
    license: last?.license ?? '',
    specialty: last?.specialty ?? '',
    title: last?.title ?? '',
    workplace: last?.workplace ?? '',
    startYear: last ? String(last.startYear) : '',
  })
  const [files, setFiles] = useState<string[]>([])
  const [consent, setConsent] = useState(false)
  const [touched, setTouched] = useState(false)
  const [guide, setGuide] = useState(false)
  const { run, loading, error } = useAction()
  const [year] = useState(() => new Date().getFullYear())
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const req = (v: string) => (v.trim() ? null : 'Trường này là bắt buộc.')
  const errs = {
    license: req(f.license),
    specialty: req(f.specialty),
    title: req(f.title),
    workplace: req(f.workplace),
    startYear: /^\d{4}$/.test(f.startYear) && +f.startYear >= 1900 && +f.startYear <= year ? null : `Nhập năm từ 1900 đến ${year}.`,
    files: files.length >= 1 ? null : 'Cần ít nhất 1 ảnh minh chứng.',
    consent: consent ? null : 'Bạn cần đồng ý công khai thông tin chuyên môn.',
  }
  const show = (k: keyof typeof errs) => (touched ? errs[k] : null)

  if (last?.status === 'PENDING') {
    return (
      <EmptyState
        icon={<Clock />}
        title="Bạn đang có một hồ sơ chờ thẩm định"
        description="Vui lòng chờ kết quả trước khi nộp hồ sơ mới."
        action={<Button onClick={() => navigate('/doctor-verification/status')}>Xem trạng thái hồ sơ</Button>}
      />
    )
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (Object.values(errs).some(Boolean)) {
      toast.error('Vui lòng kiểm tra các trường được đánh dấu.')
      return
    }
    const ok = await run(() => call(() => { api.submitVerification({ ...f, startYear: +f.startYear, files }); return true }, 700), { silent: true })
    if (ok) {
      toast.success('Gửi hồ sơ thẩm định bác sĩ thành công')
      navigate('/doctor-verification/status')
    }
  }

  const guideList = (
    <ul className="list-disc space-y-2 pl-5 text-body-md text-neutral-700">
      {VERIFICATION_GUIDE.map((g) => (
        <li key={g}>{g}</li>
      ))}
    </ul>
  )

  return (
    <form onSubmit={submit} noValidate>
      <Breadcrumb items={['Trang chủ', 'Xác minh Bác sĩ', 'Nộp hồ sơ']} />
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-h2 text-primary-900 md:text-h1">Nộp hồ sơ xác minh bác sĩ</h1>
          <StatusBadge status={type} />
        </div>
        <div className="mt-4">
          <InfoBox icon={<Lock />}>
            Tài liệu chứng chỉ hành nghề được lưu trữ riêng tư, chỉ Quản trị viên thẩm định được xem và tự động xoá sau 30 ngày kể từ khi có kết quả.
          </InfoBox>
        </div>
      </Card>
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="space-y-6 lg:col-span-8">
          {error && <ErrorBanner message={error.message} />}
          <h2 className="text-h3">1. Thông tin hành nghề y khoa</h2>
          <TextInput label="Số giấy phép hành nghề (CCHN)" required value={f.license} onChange={set('license')} max={LIMITS.license} error={show('license')} placeholder="012345/HCM-CCHN" />
          <TextInput label="Chuyên khoa chính" required value={f.specialty} onChange={set('specialty')} max={LIMITS.specialty} error={show('specialty')} placeholder="Nội Tim Mạch" />
          <TextInput label="Chức danh chuyên môn" required value={f.title} onChange={set('title')} max={LIMITS.specialty} error={show('title')} placeholder="Bác sĩ Chuyên khoa I" />
          <TextInput label="Nơi công tác (Bệnh viện / Phòng khám)" required value={f.workplace} onChange={set('workplace')} max={LIMITS.workplace} error={show('workplace')} placeholder="Bệnh viện Chợ Rẫy" />
          <TextInput label="Năm bắt đầu hành nghề" required inputMode="numeric" maxLength={4} value={f.startYear} onChange={(e) => setF({ ...f, startYear: e.target.value.replace(/\D/g, '') })} error={show('startYear')} hint={`Từ 1900 đến ${year}.`} className="md:max-w-40" />
          <h2 className="text-h3">2. Minh chứng bằng cấp &amp; CCHN <span className="text-danger-600">*</span></h2>
          <div>
            <ImageUploader images={files} onChange={setFiles} max={LIMITS.verificationFiles} label="Ảnh chứng chỉ hành nghề" />
            {show('files') && <p role="alert" className="mt-2 text-caption text-danger-700">{errs.files}</p>}
          </div>
          <div>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 text-body-md">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 size-[18px] shrink-0 accent-primary-700" />
              <span>Tôi đồng ý công khai thông tin chuyên môn (chuyên khoa, chức danh, nơi công tác, số năm kinh nghiệm) trên Doctor Profile sau khi được duyệt. <span className="text-danger-600">*</span></span>
            </label>
            {show('consent') && <p role="alert" className="mt-1 text-caption text-danger-700">{errs.consent}</p>}
          </div>
          {/* Mobile: phần hướng dẫn từ right rail thành accordion */}
          <div className="rounded-md border border-neutral-200 lg:hidden">
            <button type="button" aria-expanded={guide} onClick={() => setGuide((g) => !g)} className="flex h-12 w-full items-center justify-between px-3 text-body-md font-semibold">
              Hướng dẫn &amp; quy định hợp lệ<ChevronDown className={cn('size-5 transition-transform duration-200', guide && 'rotate-180')} />
            </button>
            {guide && <div className="px-3 pb-3">{guideList}</div>}
          </div>
        </Card>
        <aside className="hidden lg:col-span-4 lg:block">
          <Card className="sticky top-28">
            <h2 className="text-h4 font-semibold">Hướng dẫn &amp; quy định hợp lệ</h2>
            <div className="mt-3">{guideList}</div>
            <Link to="/doctor-verification/status" className="mt-4 inline-block text-body-md font-semibold text-primary-500 underline">Xem trạng thái hồ sơ hiện tại</Link>
          </Card>
        </aside>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-[100] flex gap-3 border-t border-neutral-200 bg-white p-3 md:static md:mt-6 md:justify-end md:border-0 md:bg-transparent md:p-0">
        <Button variant="outline" className="hidden md:inline-flex" onClick={() => navigate(-1)}>Huỷ bỏ</Button>
        <Button type="submit" size="lg" loading={loading} className="flex-1 md:h-10 md:flex-none md:px-4 md:text-body-md">Gửi hồ sơ thẩm định</Button>
      </div>
      <div className="h-20 md:hidden" />
    </form>
  )
}
