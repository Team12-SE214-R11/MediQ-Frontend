import { ChevronDown, Clock, Lock } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { type DoctorPublicProfile, HttpApiError } from '../../api/client'
import { StatusBadge } from '../../components/domain'
import { Breadcrumb, Button, Card, EmptyState, ErrorBanner, InfoBox, SkeletonCard, TextInput, toast } from '../../components/ui'
import {
  useOwnDoctorProfile,
  useSubmitVerification,
  useVerificationStatus,
} from '../../hooks/useDoctorVerification'
import { LIMITS, cn } from '../../lib/utils'
import { useCurrentUser } from '../../store/auth'
import { CertificateFilePicker } from './CertificateFilePicker'
import { VERIFICATION_GUIDE } from './verification-utils'

function ApplyFormInner({
  mode,
  doctorProfile,
  lastSpecialty,
}: {
  mode: 'NEW' | 'RESUBMISSION' | 'UPDATE'
  doctorProfile?: DoctorPublicProfile
  lastSpecialty?: string | null
}) {
  const navigate = useNavigate()
  const submitVerification = useSubmitVerification()
  const [f, setF] = useState({
    licenseNumber: '',
    specialty: doctorProfile?.specialty ?? lastSpecialty ?? '',
    professionalTitle: doctorProfile?.professionalTitle ?? '',
    workplace: doctorProfile?.workplace ?? '',
    practiceStartYear: doctorProfile ? String(doctorProfile.practiceStartYear) : '',
  })
  const [files, setFiles] = useState<File[]>([])
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [touched, setTouched] = useState(false)
  const [guide, setGuide] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [submitError, setSubmitError] = useState<HttpApiError | null>(null)
  const [year] = useState(() => new Date().getFullYear())

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF((prev) => ({ ...prev, [k]: e.target.value }))
  const req = (v: string) => (v.trim() ? null : 'Trường này là bắt buộc.')

  const errs = {
    licenseNumber:
      req(f.licenseNumber) ??
      (f.licenseNumber.trim().length > LIMITS.license ? `Tối đa ${LIMITS.license} ký tự.` : null),
    specialty:
      req(f.specialty) ??
      (f.specialty.trim().length > LIMITS.specialty ? `Tối đa ${LIMITS.specialty} ký tự.` : null),
    professionalTitle:
      req(f.professionalTitle) ??
      (f.professionalTitle.trim().length > LIMITS.specialty ? `Tối đa ${LIMITS.specialty} ký tự.` : null),
    workplace:
      req(f.workplace) ??
      (f.workplace.trim().length > LIMITS.workplace ? `Tối đa ${LIMITS.workplace} ký tự.` : null),
    practiceStartYear:
      /^\d{4}$/.test(f.practiceStartYear) && +f.practiceStartYear >= 1900 && +f.practiceStartYear <= year
        ? null
        : `Nhập năm từ 1900 đến ${year}.`,
    certificateFiles:
      files.length < 1
        ? 'Cần ít nhất 1 ảnh minh chứng.'
        : files.length > LIMITS.verificationFiles
          ? `Chỉ được tải lên tối đa ${LIMITS.verificationFiles} ảnh minh chứng.`
          : null,
    consentAccepted: consentAccepted ? null : 'Vui lòng xác nhận đồng ý hiển thị thông tin chuyên môn công khai.',
  }

  const show = (k: keyof typeof errs) => (touched ? errs[k] : null) ?? submitError?.fieldError(k) ?? null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    setSubmitError(null)
    if (Object.values(errs).some(Boolean)) {
      toast.error('Vui lòng kiểm tra các trường được đánh dấu.')
      return
    }
    setProgress(0)
    try {
      await submitVerification.mutateAsync({
        mode,
        payload: {
          licenseNumber: f.licenseNumber.trim(),
          specialty: f.specialty.trim(),
          professionalTitle: f.professionalTitle.trim(),
          workplace: f.workplace.trim(),
          practiceStartYear: Number(f.practiceStartYear),
          consentAccepted: true,
          certificateFiles: files,
        },
        onProgress: setProgress,
      })
      toast.success('Hồ sơ đã được gửi và đang chờ duyệt')
      navigate('/doctor-verification/status')
    } catch (err) {
      setProgress(null)
      if (err instanceof HttpApiError) {
        setSubmitError(err)
        toast.error(err.message)
      } else {
        const msg = err instanceof Error ? err.message : 'Không gửi được hồ sơ thẩm định.'
        setSubmitError(new HttpApiError(500, msg))
        toast.error(msg)
      }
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
      <Breadcrumb items={[{ label: 'Trang chủ', to: '/' }, { label: 'Xác minh Bác sĩ', to: '/doctor-verification/status' }, 'Nộp hồ sơ']} />
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-h2 text-primary-900 md:text-h1">Nộp hồ sơ xác minh bác sĩ</h1>
          <StatusBadge status={mode} />
        </div>
        <div className="mt-4">
          <InfoBox icon={<Lock />}>
            Tài liệu chứng chỉ hành nghề được lưu trữ riêng tư, chỉ Quản trị viên thẩm định được xem và tự động xoá sau 30 ngày kể từ khi có kết quả.
          </InfoBox>
        </div>
      </Card>
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="space-y-6 lg:col-span-8">
          {submitError && (
            <ErrorBanner
              message={submitError.message}
              onRetry={
                submitError.code === 'VERIFICATION_ALREADY_PENDING'
                  ? () => navigate('/doctor-verification/status')
                  : undefined
              }
            />
          )}
          <h2 className="text-h3">1. Thông tin hành nghề y khoa</h2>
          <TextInput
            label="Số giấy phép hành nghề (CCHN)"
            required
            value={f.licenseNumber}
            onChange={set('licenseNumber')}
            max={LIMITS.license}
            error={show('licenseNumber')}
            placeholder="012345/HCM-CCHN"
          />
          <TextInput
            label="Chuyên khoa chính"
            required
            value={f.specialty}
            onChange={set('specialty')}
            max={LIMITS.specialty}
            error={show('specialty')}
            placeholder="Nội Tim Mạch"
          />
          <TextInput
            label="Chức danh chuyên môn"
            required
            value={f.professionalTitle}
            onChange={set('professionalTitle')}
            max={LIMITS.specialty}
            error={show('professionalTitle')}
            placeholder="Bác sĩ Chuyên khoa I"
          />
          <TextInput
            label="Nơi công tác (Bệnh viện / Phòng khám)"
            required
            value={f.workplace}
            onChange={set('workplace')}
            max={LIMITS.workplace}
            error={show('workplace')}
            placeholder="Bệnh viện Chợ Rẫy"
          />
          <TextInput
            label="Năm bắt đầu hành nghề"
            required
            inputMode="numeric"
            maxLength={4}
            value={f.practiceStartYear}
            onChange={(e) => setF((prev) => ({ ...prev, practiceStartYear: e.target.value.replace(/\D/g, '') }))}
            error={show('practiceStartYear')}
            hint={`Từ 1900 đến ${year}.`}
            className="md:max-w-40"
          />
          <h2 className="text-h3">
            2. Minh chứng bằng cấp &amp; CCHN <span className="text-danger-600">*</span>
          </h2>
          <CertificateFilePicker
            files={files}
            onChange={setFiles}
            max={LIMITS.verificationFiles}
            disabled={submitVerification.isPending}
            error={show('certificateFiles')}
          />
          {submitVerification.isPending && progress !== null && (
            <div className="space-y-1" aria-live="polite">
              <div className="flex justify-between text-caption text-neutral-700">
                <span>Đang tải minh chứng &amp; gửi hồ sơ…</span>
                <span className="font-semibold tabular-nums">{progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full bg-primary-600 transition-all duration-150" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}
          <div>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 text-body-md">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-1 size-[18px] shrink-0 accent-primary-700"
              />
              <span>
                Tôi đồng ý công khai thông tin chuyên môn (chuyên khoa, chức danh, nơi công tác, số năm kinh nghiệm) trên Doctor Profile sau khi được duyệt.{' '}
                <span className="text-danger-600">*</span>
              </span>
            </label>
            {show('consentAccepted') && (
              <p role="alert" className="mt-1 text-caption text-danger-700">
                {show('consentAccepted')}
              </p>
            )}
          </div>
          {/* Mobile: phần hướng dẫn từ right rail thành accordion */}
          <div className="rounded-md border border-neutral-200 lg:hidden">
            <button
              type="button"
              aria-expanded={guide}
              onClick={() => setGuide((g) => !g)}
              className="flex h-12 w-full items-center justify-between px-3 text-body-md font-semibold"
            >
              Hướng dẫn &amp; quy định hợp lệ
              <ChevronDown className={cn('size-5 transition-transform duration-200', guide && 'rotate-180')} />
            </button>
            {guide && <div className="px-3 pb-3">{guideList}</div>}
          </div>
        </Card>
        <aside className="hidden lg:col-span-4 lg:block">
          <Card className="sticky top-28">
            <h2 className="text-h4 font-semibold">Hướng dẫn &amp; quy định hợp lệ</h2>
            <div className="mt-3">{guideList}</div>
            <Link to="/doctor-verification/status" className="mt-4 inline-block text-body-md font-semibold text-primary-500 underline">
              Xem trạng thái hồ sơ hiện tại
            </Link>
          </Card>
        </aside>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-[100] flex gap-3 border-t border-neutral-200 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:static md:mt-6 md:justify-end md:border-0 md:bg-transparent md:p-0">
        <Button variant="outline" className="hidden md:inline-flex" onClick={() => navigate(-1)}>
          Huỷ bỏ
        </Button>
        <Button
          type="submit"
          size="lg"
          loading={submitVerification.isPending}
          className="flex-1 md:h-10 md:flex-none md:px-4 md:text-body-md"
        >
          {submitVerification.isPending ? 'Đang tải minh chứng & gửi…' : 'Gửi hồ sơ thẩm định'}
        </Button>
      </div>
      <div className="h-20 md:hidden" />
    </form>
  )
}

// ---------- WF-DV-01 ----------
export function ApplyVerificationView() {
  const me = useCurrentUser()!
  const navigate = useNavigate()
  const statusQuery = useVerificationStatus()
  const doctorProfileQuery = useOwnDoctorProfile(me.id, me.role === 'VERIFIED_DOCTOR')

  if (statusQuery.isLoading || (me.role === 'VERIFIED_DOCTOR' && doctorProfileQuery.isLoading)) {
    return (
      <div className="mx-auto max-w-[1063px]">
        <SkeletonCard />
      </div>
    )
  }

  if (statusQuery.isError) {
    return (
      <div className="mx-auto max-w-[845px]">
        <ErrorBanner
          message={statusQuery.error.message || 'Không tải được trạng thái xác minh hiện tại.'}
          onRetry={() => void statusQuery.refetch()}
        />
      </div>
    )
  }

  const statusData = statusQuery.data
  if (statusData?.hasPending || statusData?.latestRequest?.status === 'PENDING') {
    return (
      <EmptyState
        icon={<Clock />}
        title="Bạn đang có một hồ sơ chờ thẩm định"
        description="Vui lòng chờ kết quả trước khi nộp hồ sơ mới."
        action={<Button onClick={() => navigate('/doctor-verification/status')}>Xem trạng thái hồ sơ</Button>}
      />
    )
  }

  const mode: 'NEW' | 'RESUBMISSION' | 'UPDATE' =
    me.role === 'VERIFIED_DOCTOR' ? 'UPDATE' : statusData?.latestRequest ? 'RESUBMISSION' : 'NEW'

  return (
    <ApplyFormInner
      key={`${mode}-${doctorProfileQuery.data?.profileId ?? statusData?.latestRequest?.requestId ?? 'fresh'}`}
      mode={mode}
      doctorProfile={doctorProfileQuery.data}
      lastSpecialty={statusData?.latestRequest?.specialty}
    />
  )
}
