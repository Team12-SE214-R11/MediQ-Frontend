import { useMutation } from '@tanstack/react-query'
import { apiClient, HttpApiError, type ImageInfo } from '../api/client'
import { validateImageUploadFile } from '../lib/utils'

export type UploadImageInput = {
  file: File
  onProgress?: (percent: number) => void
}

/** Branch on Backend error code first (AGENTS.md), falling back to clear Vietnamese guidance. */
export function mapImageUploadError(error: unknown): { code: string; message: string } {
  if (error instanceof HttpApiError) {
    switch (error.code) {
      case 'UNSUPPORTED_FILE_TYPE':
        return {
          code: error.code,
          message: error.message || 'Định dạng ảnh không được hỗ trợ. Chỉ nhận JPEG, PNG, WEBP hoặc GIF tĩnh.',
        }
      case 'FILE_TOO_LARGE':
        return {
          code: error.code,
          message: error.message || 'Dung lượng ảnh vượt quá giới hạn 10 MB.',
        }
      case 'TOO_MANY_PENDING_IMAGES':
        return {
          code: error.code,
          message:
            error.message ||
            'Bạn đang giữ quá nhiều ảnh chờ đính kèm (tối đa 20 ảnh PENDING). Hãy đăng bài hoặc gỡ bớt ảnh trước khi tải thêm.',
        }
      case 'TOO_MANY_ITEMS':
      case 'INVALID_IMAGE_ID':
        return { code: error.code, message: error.message }
      default:
        return { code: error.code, message: error.message || 'Không tải được ảnh lên máy chủ.' }
    }
  }
  if (error instanceof Error) {
    return { code: 'UPLOAD_FAILED', message: error.message }
  }
  return { code: 'UPLOAD_FAILED', message: 'Không tải được ảnh lên máy chủ. Vui lòng thử lại.' }
}

/** Upload a single content image to MinIO (`POST /api/v1/images`) returning PENDING ImageInfo. */
export function useUploadImage() {
  return useMutation<ImageInfo, HttpApiError, UploadImageInput>({
    mutationFn: async ({ file, onProgress }) => {
      const clientError = validateImageUploadFile(file)
      if (clientError) {
        throw new HttpApiError(422, clientError.message, clientError.code, [
          { field: 'file', code: clientError.code, message: clientError.message },
        ])
      }
      onProgress?.(0)
      const uploaded = await apiClient.uploadImage(file, onProgress)
      onProgress?.(100)
      return uploaded
    },
  })
}
