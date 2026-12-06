import { LIMITS } from '../../lib/utils'

export const VERIFICATION_GUIDE = [
  'Ảnh rõ nét, không mất góc, không chụp màn hình mờ.',
  'Định dạng: JPG, PNG, WEBP, GIF tĩnh.',
  `Tối đa ${LIMITS.verificationFiles} tệp, mỗi tệp không quá ${LIMITS.fileSizeMB} MB.`,
  'Thời gian duyệt: 1–3 ngày làm việc.',
]
