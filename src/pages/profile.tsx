import { Copy, Fingerprint, Lock, Pencil, Plus, Settings, ShieldCheck, Trash2 } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { HttpApiError } from '../api/client'
import { usePublicProfile } from '../hooks/use-doctor-profile'
import { useCurrentUser } from '../store/auth'
import { Disclaimer, DoctorBadge, ReportButton } from '../components/domain'
import { Avatar, Badge, Breadcrumb, Button, Card, ErrorBanner, InfoBox, Modal, SkeletonList, TextInput, Textarea, toast, useAction } from '../components/ui'
import { NotFoundPage } from '../layouts'
import { PasswordInput, PasswordStrength } from './auth'
import { LIMITS, cn, formatDate, passwordChecks, readImageFile } from '../lib/utils'
import { applySession } from '../app/session'
import { apiClient, fromBase64Url, sessionToken, toBase64Url, type PasskeySummary, type RegisterPasskeyOptions } from '../lib/api-client'

export { SavedPage } from './saved'
export { DoctorProfilePage } from './doctor-profile'

const NARROW = 'mx-auto max-w-[845px]'

// ---------- WF-USR-01 ----------
export function UserProfilePage() {
  const { userId } = useParams()
  const me = useCurrentUser()!
  const navigate = useNavigate()
  const other = usePublicProfile(userId && userId !== me.id ? userId : undefined)
  const account = userId && userId !== me.id ? other.data : me
  if (other.error instanceof HttpApiError && [403, 404, 422].includes(other.error.status)) return <NotFoundPage />
  if (other.error) return <div className={NARROW}><ErrorBanner message={other.error.message} onRetry={() => void other.refetch()} /></div>
  if (!account) return <div className={NARROW}><SkeletonList count={1} /></div>
  if (account.id !== me.id && me.role === 'ADMIN') return <NotFoundPage />
  const mine = account.id === me.id
  const doctor = account.verifiedDoctor
  return (
    <div className={NARROW}>
      <Breadcrumb items={[{ label: 'Trang chủ', to: '/' }, mine ? 'Hồ sơ của tôi' : 'Hồ sơ']} />
      <Card>
        <div className="flex flex-col items-center gap-4 text-center md:flex-row md:items-start md:text-left">
          <Avatar name={account.displayName ?? ''} src={account.avatarUrl} size={96} ring={doctor} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-center gap-3 md:justify-start">
              <h1 className="text-h3 break-words text-neutral-950 md:text-h2">{account.displayName}</h1>
              <DoctorBadge author={account} size="md" />
              {account.status === 'SUSPENDED' && <Badge tone="danger">Tạm khoá</Badge>}
            </div>
            <p className="mt-1 text-body-md break-all text-neutral-700">@{account.username}</p>
            {mine && <p className="mt-1 text-caption text-neutral-700">Email của bạn không hiển thị công khai.</p>}
          </div>
          {!mine && <ReportButton targetType="ACCOUNT" targetId={account.id} targetLabel={account.displayName ?? ''} />}
        </div>
        {mine && (
          <div className="mt-4 flex flex-col gap-3 md:flex-row">
            <Button variant="outline" icon={<Pencil className="size-4" />} onClick={() => navigate('/profile/edit')}>Chỉnh sửa hồ sơ</Button>
            <Button variant="outline" onClick={() => navigate('/profile/saved')}>Đã lưu</Button>
            <Button variant="outline" icon={<Settings className="size-4" />} onClick={() => navigate('/settings/security')}>Cài đặt & Bảo mật</Button>
          </div>
        )}
        <h2 className="mt-6 text-h4 font-semibold">Giới thiệu</h2>
        <p className="mt-2 text-body-lg break-words whitespace-pre-line text-neutral-700">{account.bio || 'Chưa có giới thiệu.'}</p>
        {account.doctorProfileUrl && (
          <Link to={account.doctorProfileUrl} className="mt-2 inline-flex min-h-11 items-center text-body-md font-semibold text-primary-500 underline">Xem hồ sơ chuyên môn của bác sĩ →</Link>
        )}
        {mine && !doctor && (
          <div className="mt-6">
            <InfoBox icon={<ShieldCheck />}>
              <p className="font-semibold text-neutral-900">Bạn là bác sĩ?</p>
              <p className="mt-1">Xác minh chứng chỉ hành nghề để nhận huy hiệu Bác sĩ xác minh và đăng bài viết chuyên môn.</p>
              <Link to="/doctor-verification/status" className="mt-1 inline-flex min-h-11 items-center font-semibold text-primary-500 underline">Xác minh bác sĩ</Link>
            </InfoBox>
          </div>
        )}
      </Card>
      <div className="mt-4"><Disclaimer /></div>
    </div>
  )
}

// ---------- WF-USR-02 ----------
export function EditProfilePage() {
  const me = useCurrentUser()!
  const navigate = useNavigate()
  const [displayName, setDisplayName] = useState(me.displayName)
  const [bio, setBio] = useState(me.bio ?? '')
  const [avatar, setAvatar] = useState(me.avatarUrl)
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const { run, loading, error } = useAction()
  const pick = async (f?: File) => {
    if (!f) return
    try {
      setAvatarFile(f)
      setAvatar(await readImageFile(f))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Không tải được ảnh.')
    }
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const result = await run(async () => {
      const profile = await apiClient.updateMe({ displayName, bio })
      if (avatarFile) {
        const uploaded = await apiClient.uploadAvatar(avatarFile)
        return { ...profile, avatarUrl: uploaded.thumbnailUrl }
      }
      if (!avatar && me.avatarUrl) await apiClient.deleteAvatar()
      return profile
    }, { silent: true })
    if (result) {
      applySession(result, me.role)
      toast.success('Đã lưu hồ sơ')
      navigate('/profile')
    }
  }
  return (
    <form onSubmit={submit} className={cn(NARROW, 'space-y-4')}>
      <Breadcrumb items={[{ label: 'Trang chủ', to: '/' }, { label: 'Hồ sơ của tôi', to: '/profile' }, 'Chỉnh sửa hồ sơ']} />
      {error && <ErrorBanner message={error.message} />}
      <Card>
        <h2 className="text-h4 font-semibold">Ảnh đại diện</h2>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <Avatar name={displayName || (me.displayName ?? '')} src={avatar} size={96} />
          <div className="space-y-2">
            <div className="flex flex-wrap gap-3">
              <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => void pick(e.target.files?.[0])} aria-label="Tải ảnh đại diện mới" />
              <Button variant="outline" onClick={() => file.current?.click()}>Tải ảnh mới</Button>
              <Button variant="ghost" disabled={!avatar} onClick={() => { setAvatar(null); setAvatarFile(null) }}>Xoá ảnh</Button>
            </div>
            <p className="text-caption text-neutral-700">JPEG, PNG, WEBP hoặc GIF tĩnh, tối đa {LIMITS.fileSizeMB} MB.</p>
          </div>
        </div>
      </Card>
      <Card className="space-y-6">
        <h2 className="text-h4 font-semibold">Thông tin công khai</h2>
        <TextInput label="Tên hiển thị" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} max={LIMITS.displayName} error={error?.fieldError('displayName')} />
        <Textarea label="Giới thiệu (Bio)" value={bio} onChange={(e) => setBio(e.target.value)} max={LIMITS.bio} error={error?.fieldError('bio')} />
        <TextInput label="Username" value={`@${me.username}`} disabled readOnly prefix={<Lock className="size-4" />} hint="Không thể đổi sau khi đăng ký." />
      </Card>
      {me.role === 'VERIFIED_DOCTOR' && (
        <InfoBox icon={<ShieldCheck />}>
          Thông tin chuyên môn (chức danh, chuyên khoa, nơi công tác) đã được xác minh. Để thay đổi, hãy nộp hồ sơ cập nhật.{' '}
          <Link to="/doctor-verification/apply" className="font-semibold text-primary-500 underline">Nộp hồ sơ cập nhật thông tin chuyên môn →</Link>
        </InfoBox>
      )}
      <div className="flex flex-col-reverse gap-3 md:flex-row md:justify-end">
        <Button variant="outline" size="lg" className="md:h-10" onClick={() => navigate('/profile')}>Huỷ</Button>
        <Button type="submit" size="lg" className="md:h-10" loading={loading}>Lưu thay đổi</Button>
      </div>
    </form>
  )
}

// ---------- WF-USR-05 ----------
const SECTIONS = [['password', 'Đổi mật khẩu'], ['2fa', 'Xác thực 2 yếu tố'], ['passkey', 'Passkey'], ['danger', 'Vùng nguy hiểm']] as const

function toCredentialCreationOptions(options: RegisterPasskeyOptions): PublicKeyCredentialCreationOptions {
  return {
    ...options.publicKey,
    challenge: fromBase64Url(options.publicKey.challenge),
    user: { ...options.publicKey.user, id: fromBase64Url(options.publicKey.user.id) },
    excludeCredentials: options.publicKey.excludeCredentials.map((credential) => ({ ...credential, id: fromBase64Url(credential.id) })),
  }
}

export function SecurityPage() {
  const me = useCurrentUser()
  const navigate = useNavigate()
  const [setup, setSetup] = useState(false)
  const [twoFactorEnabled, setTwoFactorEnabled] = useState<boolean | null>(null)
  const [twoFactorSecret, setTwoFactorSecret] = useState<string | null>(null)
  const [twoFactorUri, setTwoFactorUri] = useState<string | null>(null)
  const [pw, setPw] = useState('')
  const [code, setCode] = useState('')
  const [passkeys, setPasskeys] = useState<PasskeySummary[]>([])
  const [passkeysLoading, setPasskeysLoading] = useState(true)
  const [passkeysLoadError, setPasskeysLoadError] = useState<string | null>(null)
  const [del, setDel] = useState(false)
  const [delPw, setDelPw] = useState('')
  const twofa = useAction()
  const passkeyAction = useAction()
  const [passkeyToDelete, setPasskeyToDelete] = useState<PasskeySummary | null>(null)
  const [passkeyToRename, setPasskeyToRename] = useState<PasskeySummary | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const pwAction = useAction()
  const [curPw, setCurPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [newPw2, setNewPw2] = useState('')
  const remove = useAction()
  useEffect(() => {
    let cancelled = false
    void apiClient.listPasskeys().then(({ data }) => {
      if (!cancelled) setPasskeys(data)
    }).catch((error: unknown) => {
      if (!cancelled) setPasskeysLoadError(error instanceof Error ? error.message : 'Không tải được danh sách Passkey.')
    }).finally(() => {
      if (!cancelled) setPasskeysLoading(false)
    })
    return () => { cancelled = true }
  }, [])
  if (!me) return <Navigate to="/login" replace />

  const openTwoFactorSetup = async () => {
    const result = await twofa.run(() => apiClient.setupTwoFactor({ action: 'SETUP' }), { silent: true })
    if (!result) return
    setTwoFactorEnabled(result.twoFactorEnabled)
    setTwoFactorSecret('secret' in result ? result.secret : null)
    setTwoFactorUri('otpauthUri' in result ? result.otpauthUri : null)
    setSetup(true)
  }
  const toggle2FA = async () => {
    if (twoFactorEnabled === null) return
    const action = twoFactorEnabled ? 'DISABLE' : 'ENABLE'
    const result = await twofa.run(() => apiClient.setupTwoFactor({ action, currentPassword: pw, totpCode: code }), { silent: true })
    if (result) {
      setTwoFactorEnabled(result.twoFactorEnabled)
      setTwoFactorSecret(null)
      setTwoFactorUri(null)
      toast.success(result.twoFactorEnabled ? 'Đã bật xác thực hai yếu tố' : 'Đã tắt xác thực hai yếu tố')
      setSetup(false)
      setPw('')
      setCode('')
    }
  }
  const changePassword = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await pwAction.run(async () => { await apiClient.changePassword(curPw, newPw); return true }, { silent: true })
    if (ok) {
      toast.success('Đã đổi mật khẩu')
      setCurPw('')
      setNewPw('')
      setNewPw2('')
    }
  }
  const deleteAccount = async () => {
    const ok = await remove.run(async () => { await apiClient.deleteAccount(delPw); sessionToken.clear(); return true }, { silent: true })
    if (ok) {
      toast.success('Tài khoản đã được xoá')
      navigate('/login')
    }
  }
  const addPasskey = async () => {
    const name = window.prompt('Tên cho Passkey mới', `Thiết bị ${passkeys.length + 1}`)?.trim()
    if (!name) return
    const result = await passkeyAction.run(async () => {
      if (!window.PublicKeyCredential || !navigator.credentials) throw new Error('Trình duyệt chưa hỗ trợ Passkey.')
      const options = await apiClient.passkeyRegistrationChallenge()
      const credential = await navigator.credentials.create({ publicKey: toCredentialCreationOptions(options) })
      if (!(credential instanceof window.PublicKeyCredential)) throw new Error('Không nhận được Passkey từ thiết bị.')
      const response = credential.response as AuthenticatorAttestationResponse
      return apiClient.registerPasskey(options.publicKey.challenge, {
        id: credential.id,
        rawId: toBase64Url(credential.rawId),
        type: 'public-key',
        response: {
          clientDataJSON: toBase64Url(response.clientDataJSON),
          attestationObject: toBase64Url(response.attestationObject),
        },
        clientExtensionResults: credential.getClientExtensionResults() as Record<string, unknown>,
      }, name)
    }, { silent: true })
    if (result) {
      setPasskeys((current) => [...current, result])
      toast.success('Đã thêm Passkey')
    }
  }
  const renamePasskey = async () => {
    const name = renameDraft.trim()
    if (!passkeyToRename || !name || name === passkeyToRename.name) return
    const result = await passkeyAction.run(() => apiClient.renamePasskey(passkeyToRename.id, name), { silent: true })
    if (result) {
      setPasskeyToRename(null)
      setPasskeys((current) => current.map((item) => item.id === result.id ? result : item))
      toast.success('Đã đổi tên Passkey')
    }
  }
  const removePasskey = async (passkey: PasskeySummary) => {
    const removed = await passkeyAction.run(async () => {
      await apiClient.deletePasskey(passkey.id)
      return true
    }, { silent: true })
    setPasskeyToDelete(null)
    if (removed) {
      setPasskeys((current) => current.filter((item) => item.id !== passkey.id))
      toast.success('Đã xoá Passkey')
    }
  }
  return (
    <div>
      <Breadcrumb items={[{ label: 'Trang chủ', to: '/' }, { label: 'Hồ sơ của tôi', to: '/profile' }, 'Cài đặt & Bảo mật']} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <nav aria-label="Mục cài đặt" className="hidden lg:col-span-3 lg:block">
          <ul className="sticky top-28 space-y-1">
            {SECTIONS.map(([id, label]) => <li key={id}><a href={`#${id}`} className="flex h-11 items-center rounded-md px-3 text-body-md font-semibold text-neutral-700 hover:bg-neutral-100">{label}</a></li>)}
          </ul>
        </nav>
        <div className="space-y-6 lg:col-span-8">
          <Card id="password">
            <h2 className="text-h4 font-semibold">1. Đổi mật khẩu</h2>
            <form onSubmit={changePassword} className="mt-4 space-y-6" noValidate>
              {pwAction.error && pwAction.error.code !== 'INVALID_PASSWORD' && <ErrorBanner message={pwAction.error.message} />}
              <PasswordInput label="Mật khẩu hiện tại" value={curPw} onChange={setCurPw} autoComplete="current-password" error={pwAction.error?.code === 'INVALID_PASSWORD' ? pwAction.error.message : null} />
              <div><PasswordInput label="Mật khẩu mới" value={newPw} onChange={setNewPw} autoComplete="new-password" error={pwAction.error?.fieldError('newPassword')} /><PasswordStrength password={newPw} /></div>
              <div>
                <PasswordInput label="Nhập lại mật khẩu mới" value={newPw2} onChange={setNewPw2} autoComplete="new-password" error={newPw2 && newPw !== newPw2 ? 'Hai mật khẩu chưa khớp nhau.' : null} />
              </div>
              <div className="flex justify-end">
                <Button type="submit" loading={pwAction.loading} disabled={!curPw || !passwordChecks(newPw).valid || newPw !== newPw2}>Đổi mật khẩu</Button>
              </div>
            </form>
            <p className="mt-4 text-caption text-neutral-700">Quên mật khẩu hiện tại? Hãy đăng xuất và dùng "Quên mật khẩu" ở trang đăng nhập.</p>
          </Card>

          <Card id="2fa">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-h4 font-semibold">2. Xác thực hai yếu tố (2FA TOTP)</h2>
              <Badge tone={twoFactorEnabled ? 'success' : 'neutral'}>{twoFactorEnabled === null ? 'Chưa tải trạng thái' : twoFactorEnabled ? 'Đang bật' : 'Chưa bật'}</Badge>
            </div>
            {twofa.error && <div className="mt-4"><ErrorBanner message={twofa.error.message} /></div>}
            {!setup ? (
              <div className="mt-4"><Button variant={twoFactorEnabled ? 'outline' : 'primary'} loading={twofa.loading} onClick={() => void openTwoFactorSetup()}>{twoFactorEnabled === null ? 'Quản lý 2FA' : twoFactorEnabled ? 'Tắt 2FA' : 'Bật 2FA'}</Button></div>
            ) : (
              <div className="mt-4 space-y-4">
                {twoFactorEnabled === false && (
                  <div>
                    <p className="text-body-md font-semibold">B1. Quét mã QR bằng ứng dụng Authenticator</p>
                    <div className="mt-2 flex flex-wrap items-center gap-4">
                      {twoFactorUri && <div className="rounded-md border border-neutral-300 bg-white p-2"><QRCodeSVG value={twoFactorUri} size={160} aria-label="Mã QR thiết lập xác thực hai yếu tố" /></div>}
                      <div>
                        {twoFactorSecret && <>
                          <p className="text-body-md text-neutral-700">Hoặc nhập khoá thủ công:</p>
                          <p className="mt-1 font-mono text-body-lg font-medium">{twoFactorSecret.match(/.{1,4}/g)?.join(' ')}</p>
                          <Button variant="ghost" size="sm" icon={<Copy className="size-4" />} onClick={() => { void navigator.clipboard?.writeText(twoFactorSecret); toast.success('Đã sao chép khoá') }}>Sao chép</Button>
                        </>}
                      </div>
                    </div>
                  </div>
                )}
                {twoFactorEnabled && <p className="text-body-md text-neutral-700">Nhập mã hiện tại từ ứng dụng Authenticator để xác nhận tắt 2FA.</p>}
                <TextInput label="Nhập mật khẩu hiện tại" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
                <TextInput label={twoFactorEnabled ? 'Nhập mã 6 chữ số hiện tại' : 'B2. Nhập mã 6 chữ số từ ứng dụng'} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="font-mono tracking-widest" />
                <div className="flex flex-col-reverse gap-3 md:flex-row md:justify-end">
                  <Button variant="outline" onClick={() => { setSetup(false); setTwoFactorSecret(null); setTwoFactorUri(null); twofa.clearError() }}>Huỷ</Button>
                  <Button variant={twoFactorEnabled ? 'danger' : 'primary'} loading={twofa.loading} disabled={!pw || code.length !== 6} onClick={toggle2FA}>{twoFactorEnabled ? 'Xác nhận tắt 2FA' : 'Xác nhận bật 2FA'}</Button>
                </div>
              </div>
            )}
          </Card>

          <Card id="passkey">
            <h2 className="text-h4 font-semibold">3. Passkey (đăng nhập không mật khẩu) <span className="font-normal text-neutral-700">({passkeys.length}/{LIMITS.passkeys})</span></h2>
            {passkeysLoadError && <div className="mt-4"><ErrorBanner message={passkeysLoadError} /></div>}
            {passkeyAction.error && <div className="mt-4"><ErrorBanner message={passkeyAction.error.message} /></div>}
            <ul className="mt-4 divide-y divide-neutral-200 rounded-md border border-neutral-200">
              {passkeysLoading && <li className="p-4 text-body-md text-neutral-700">Đang tải danh sách Passkey…</li>}
              {!passkeysLoading && passkeys.length === 0 && <li className="p-4 text-body-md text-neutral-700">Chưa có Passkey nào.</li>}
              {passkeys.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <span className="flex items-center gap-3 text-body-md"><Fingerprint className="size-5 text-primary-700" aria-hidden /><span><span className="font-semibold">{p.name}</span><span className="block text-caption text-neutral-700">Tạo {formatDate(p.createdAt)}{p.lastUsedAt && ` · Dùng gần nhất ${formatDate(p.lastUsedAt)}`}</span></span></span>
                  <span className="flex gap-1">
                    <Button variant="ghost" size="sm" disabled={passkeyAction.loading} onClick={() => { setRenameDraft(p.name); setPasskeyToRename(p) }}>Đổi tên</Button>
                    <Button variant="ghost" size="sm" disabled={passkeyAction.loading} className="text-danger-700" icon={<Trash2 className="size-4" />} onClick={() => setPasskeyToDelete(p)}>Xoá</Button>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-4">
              <Button variant="outline" loading={passkeyAction.loading} icon={<Plus className="size-4" />} disabled={passkeyAction.loading || passkeysLoading || !!passkeysLoadError || passkeys.length >= LIMITS.passkeys} onClick={() => void addPasskey()}>Thêm Passkey mới</Button>
            </div>
          </Card>

          <Card id="danger" className="border-danger-600">
            <h2 className="text-h4 font-semibold text-danger-700">4. Vùng nguy hiểm</h2>
            <p className="mt-2 text-body-md text-neutral-700">Xoá vĩnh viễn tài khoản. Không thể khôi phục.</p>
            <div className="mt-4"><Button variant="danger" onClick={() => setDel(true)}>Xoá tài khoản của tôi</Button></div>
          </Card>
        </div>
      </div>

      <Modal open={passkeyToRename !== null} onClose={() => setPasskeyToRename(null)} title="Đổi tên Passkey" size="sm"
        footer={<><Button variant="outline" onClick={() => setPasskeyToRename(null)}>Huỷ</Button><Button loading={passkeyAction.loading} disabled={!renameDraft.trim() || renameDraft.trim() === passkeyToRename?.name} onClick={() => void renamePasskey()}>Lưu</Button></>}>
        <form onSubmit={(e) => { e.preventDefault(); void renamePasskey() }}>
          <TextInput label="Tên Passkey" value={renameDraft} max={LIMITS.passkeyName} autoFocus error={passkeyAction.error?.message}
            onChange={(e) => setRenameDraft(e.target.value)} />
        </form>
      </Modal>

      <Modal open={passkeyToDelete !== null} onClose={() => setPasskeyToDelete(null)} title="Xoá Passkey?" tone="danger" size="sm"
        footer={<><Button variant="outline" onClick={() => setPasskeyToDelete(null)}>Huỷ</Button><Button variant="danger" loading={passkeyAction.loading} onClick={() => passkeyToDelete && void removePasskey(passkeyToDelete)}>Xoá Passkey</Button></>}>
        <p className="text-body-md text-neutral-700">Passkey "{passkeyToDelete?.name}" sẽ bị xoá khỏi tài khoản. Bạn không thể dùng nó để đăng nhập nữa.</p>
      </Modal>

      <Modal open={del} onClose={() => setDel(false)} title="Xoá vĩnh viễn tài khoản?" tone="danger"
        footer={<><Button variant="outline" onClick={() => setDel(false)}>Huỷ</Button><Button variant="danger" loading={remove.loading} disabled={!delPw} onClick={deleteAccount}>Tôi hiểu, xoá tài khoản</Button></>}>
        <p className="text-body-md font-semibold">Hành động này KHÔNG THỂ HOÀN TÁC và có hiệu lực ngay:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-body-md text-neutral-700">
          <li>Email, username, avatar và Bio của bạn bị xoá; tên hiển thị đổi thành "Deleted MediQ user".</li>
          <li>Câu hỏi, bài viết và bình luận của bạn được giữ lại, hiển thị dưới tên "Deleted MediQ user".</li>
          <li>Dấu trang (Bookmark) và thông báo của bạn bị xoá.</li>
          {me.role === 'VERIFIED_DOCTOR' && <li>Hồ sơ chuyên môn và ảnh giấy phép bị xoá vĩnh viễn.</li>}
          <li>Bạn bị đăng xuất khỏi mọi thiết bị.</li>
        </ul>
        <div className="mt-4"><TextInput label="Nhập mật khẩu hiện tại để xác nhận" type="password" autoComplete="current-password" value={delPw} onChange={(e) => setDelPw(e.target.value)} error={remove.error?.message} /></div>
      </Modal>
    </div>
  )
}
