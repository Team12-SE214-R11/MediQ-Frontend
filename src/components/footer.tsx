import { AlertTriangle, Phone, Stethoscope } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { cn } from '../lib/utils'
import { Modal } from './ui'

type Doc = 'terms' | 'privacy' | 'disclaimer'

const EMERGENCY_NOTICE =
  'Trong trường hợp khẩn cấp, vui lòng gọi 115 hoặc đến cơ sở y tế gần nhất.'

const DISCLAIMER =
  'Thông tin tư vấn trên MediQ chỉ mang tính chất tham khảo, không thay thế cho việc thăm khám, chẩn đoán và phác đồ điều trị trực tiếp tại các cơ sở y tế chuyên khoa.'

const DOCS: Record<Doc, { title: string; body: string }> = {
  disclaimer: {
    title: 'Miễn trừ trách nhiệm y tế',
    body: `${DISCLAIMER} ${EMERGENCY_NOTICE}`,
  },
  terms: {
    title: 'Điều khoản dịch vụ',
    body: 'Điều khoản dịch vụ của MediQ đang được hoàn thiện theo quy định bảo mật và quy chuẩn cộng đồng y khoa của dự án. Vui lòng không chia sẻ thông tin định danh cá nhân (họ tên đầy đủ, số điện thoại, mã hồ sơ bệnh án) khi đăng câu hỏi công khai.',
  },
  privacy: {
    title: 'Chính sách quyền riêng tư',
    body: 'MediQ bảo vệ thông tin tài khoản, dữ liệu xác minh chứng chỉ hành nghề của bác sĩ và nhật ký truy cập theo chuẩn bảo mật của hệ thống. Dữ liệu phiên đăng nhập chỉ được lưu an toàn theo cơ chế xác thực của trình duyệt.',
  },
}

const LEGAL: Array<[Doc, string]> = [
  ['terms', 'Điều khoản dịch vụ'],
  ['privacy', 'Chính sách quyền riêng tư'],
  ['disclaimer', 'Miễn trừ trách nhiệm y tế'],
]

/** Ba liên kết pháp lý y tế mở modal; dùng chung cho footer của trang người dùng và trang xác thực. */
function LegalLinks({ className, linkClass }: { className?: string; linkClass: string }) {
  const [open, setOpen] = useState<Doc | null>(null)
  return (
    <>
      <ul className={className}>
        {LEGAL.map(([key, label]) => (
          <li key={key}>
            <button
              type="button"
              onClick={() => setOpen(key)}
              aria-haspopup="dialog"
              className={cn(
                'touch-target inline-flex min-h-11 items-center text-left underline-offset-4 hover:underline',
                linkClass,
              )}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
      <Modal open={open !== null} onClose={() => setOpen(null)} title={open ? DOCS[open].title : ''} size="sm">
        {open && <p className="text-body-lg text-neutral-700">{DOCS[open].body}</p>}
      </Modal>
    </>
  )
}

const YEAR = new Date().getFullYear()

/** variant="auth": thanh chân trang nhẹ cho các màn xác thực. variant="app": chân trang đầy đủ 3 cột cho khu vực đã đăng nhập. */
export function Footer({
  variant,
  admin,
  clearBottomNav = true,
}: {
  variant: 'auth' | 'app'
  admin?: boolean
  clearBottomNav?: boolean
}) {
  if (variant === 'auth') {
    return (
      <footer className="border-t border-neutral-200 bg-white px-4 py-4 text-body-md text-neutral-700">
        <LegalLinks className="flex flex-wrap justify-center gap-x-6" linkClass="text-neutral-700" />
        <p className="mt-1 text-center text-caption text-neutral-700">
          © {YEAR} MediQ · Nội dung chỉ mang tính tham khảo, không thay thế chẩn đoán y khoa trực tiếp.{' '}
          <span className="font-semibold text-danger-700">{EMERGENCY_NOTICE}</span>
        </p>
      </footer>
    )
  }

  const heading = 'text-body-sb font-semibold text-white'
  const link =
    'touch-target inline-flex min-h-11 items-center text-primary-200 underline-offset-4 hover:text-white hover:underline'
  return (
    <footer
      className={cn(
        'bg-primary-950 px-4 pt-10 text-body-md text-primary-200 md:px-8 2xl:px-20',
        clearBottomNav ? 'pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-8' : 'pb-8',
      )}
    >
      <div className="mx-auto max-w-[1280px]">
        <div className={cn('grid grid-cols-1 gap-8 md:grid-cols-2', admin ? 'lg:grid-cols-2' : 'lg:grid-cols-4')}>
          <div>
            <span className="inline-flex items-center gap-2 text-h3 font-bold text-white">
              <Stethoscope className="size-7" aria-hidden />
              MediQ
            </span>
            <p className="mt-3 max-w-xs text-primary-200">
              Mạng xã hội Hỏi &amp; Đáp Y tế: người dùng đặt câu hỏi sức khoẻ, bác sĩ đã xác minh chia sẻ kiến thức chuẩn y khoa.
            </p>
          </div>
          {!admin && (
            <>
              <nav aria-label="Khám phá">
                <h2 className={heading}>Khám phá</h2>
                <ul className="mt-2 space-y-0.5">
                  <li>
                    <Link to="/" className={link}>
                      Câu hỏi cộng đồng
                    </Link>
                  </li>
                  <li>
                    <Link to="/articles" className={link}>
                      Bài viết chuyên môn
                    </Link>
                  </li>
                  <li>
                    <Link to="/tags" className={link}>
                      Chủ đề &amp; chuyên khoa
                    </Link>
                  </li>
                  <li>
                    <Link to="/search" className={link}>
                      Tìm kiếm y khoa
                    </Link>
                  </li>
                </ul>
              </nav>
              <nav aria-label="Tài khoản">
                <h2 className={heading}>Tài khoản</h2>
                <ul className="mt-2 space-y-0.5">
                  <li>
                    <Link to="/profile" className={link}>
                      Hồ sơ của tôi
                    </Link>
                  </li>
                  <li>
                    <Link to="/profile/saved" className={link}>
                      Đã lưu
                    </Link>
                  </li>
                  <li>
                    <Link to="/settings/security" className={link}>
                      Cài đặt &amp; Bảo mật
                    </Link>
                  </li>
                  <li>
                    <Link to="/doctor-verification/status" className={link}>
                      Xác minh bác sĩ
                    </Link>
                  </li>
                </ul>
              </nav>
            </>
          )}
          <nav aria-label="Pháp lý y tế">
            <h2 className={heading}>Pháp lý y tế</h2>
            <LegalLinks className="mt-2 space-y-0.5" linkClass="text-primary-200 hover:text-white" />
          </nav>
        </div>

        <aside
          role="note"
          aria-label="Cảnh báo cấp cứu y tế"
          className="mt-8 rounded-lg border border-danger-600/70 bg-primary-900 p-4 text-white"
        >
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning-100" aria-hidden />
              <div>
                <p className="text-body-lg font-semibold text-white">{EMERGENCY_NOTICE}</p>
                <p className="mt-1 text-body-md text-primary-200">{DISCLAIMER}</p>
              </div>
            </div>
            <a
              href="tel:115"
              className="touch-target inline-flex min-h-11 shrink-0 items-center justify-center gap-2 self-start rounded-md bg-danger-600 px-4 text-body-md font-semibold text-white transition-colors duration-150 hover:bg-danger-700 md:self-center"
            >
              <Phone className="size-4" aria-hidden />
              Gọi cấp cứu 115
            </a>
          </div>
        </aside>

        <p className="mt-6 border-t border-primary-800 pt-4 text-caption text-primary-200">
          © {YEAR} MediQ · Mạng xã hội Hỏi &amp; Đáp Y tế · SE214 Team 12.
        </p>
      </div>
    </footer>
  )
}
