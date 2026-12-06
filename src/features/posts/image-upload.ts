import axios from 'axios'
import type { components } from '../../api/generated'
import { HttpApiError } from '../../lib/api-client'
import { LIMITS, readImageFile } from '../../lib/utils'
import { useAuthStore } from '../../store/auth'

export type ImageUploadHandler = (file: File) => Promise<string>
export type PendingUploadedImage = components['schemas']['ImageInfo']

const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const MAX_IMAGE_BYTES = LIMITS.fileSizeMB * 1024 * 1024

/** Kiểm tra sơ bộ định dạng và dung lượng tệp ảnh phía client (CI-05) trước khi gọi upload. */
export function validateImageFile(file: Pick<File, 'name' | 'type' | 'size'>): void {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    throw new HttpApiError(
      422,
      `"${file.name}": định dạng không được hỗ trợ. Chỉ nhận JPEG, PNG, WEBP hoặc GIF tĩnh.`,
      'UNSUPPORTED_FILE_TYPE',
    )
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new HttpApiError(
      422,
      `"${file.name}": dung lượng vượt quá ${LIMITS.fileSizeMB} MB. Vui lòng chọn ảnh nhỏ hơn.`,
      'FILE_TOO_LARGE',
    )
  }
}

/** Bộ xử lý upload cục bộ mặc định cho Sprint 1 (tạo preview URL sau khi kiểm tra CI-05). */
export async function defaultImageUpload(file: File): Promise<string> {
  validateImageFile(file)
  return readImageFile(file)
}

/** Hợp đồng gọi API upload ảnh MinIO thật (`POST /api/v1/images`) sẵn sàng cho Sprint 2. */
export async function uploadContentImage(file: File): Promise<PendingUploadedImage> {
  validateImageFile(file)
  const form = new FormData()
  form.append('file', file)
  const accessToken = useAuthStore.getState().accessToken
  const baseURL = import.meta.env.VITE_API_URL ?? '/api/v1'
  const response = await axios.post<PendingUploadedImage>(`${baseURL}/images`, form, {
    withCredentials: true,
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  })
  return response.data
}
