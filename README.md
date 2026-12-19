# MediQ Frontend

Giao diện React + TypeScript + Vite của MediQ. Mọi màn hình gọi API thực qua client sinh từ `openapi.yaml`; không còn dữ liệu mẫu trong mã nguồn.

## Chạy cục bộ

Yêu cầu Node.js 24 và pnpm theo phiên bản `packageManager` trong `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev --host 127.0.0.1
```

Mở địa chỉ do Vite hiển thị (mặc định `http://127.0.0.1:5173/login`). Dev server chuyển tiếp `/api/v1` tới backend tại `http://localhost:8080`. Có thể đặt `VITE_API_URL` trong `.env.local` để dùng API khác; nếu gọi khác origin, backend phải cho phép CORS kèm cookie.

Các luồng đăng ký, xác minh email, đăng nhập, refresh token và đăng xuất cần backend cùng dịch vụ email đang chạy. Dữ liệu mẫu không cung cấp tài khoản đăng nhập.

## Sinh kiểu dữ liệu API

Script `pnpm api:types` đọc bản sao hợp đồng OpenAPI nằm trong `api-spec/` (đồng bộ thủ công từ repository tài liệu của nhóm) và sinh kiểu dữ liệu:

```sh
pnpm api:types
```

Khi hợp đồng API thay đổi, cập nhật `api-spec/` trước rồi sinh lại types. Kết quả được ghi vào `src/api/generated.ts` và commit cùng thay đổi API. Script chạy `openapi-typescript` với TypeScript 5 riêng vì công cụ này chưa tương thích TypeScript 7 của dự án. Build thông thường và CI dùng file đã sinh.

## Kiểm tra

```sh
pnpm test
pnpm lint
pnpm build
```

Các test hồi quy chạy bằng Node.js, dùng transport/API giả để kiểm tra refresh, thông báo gửi lại email, xác minh trong StrictMode và thao tác thoát bước 2FA. Chúng không thay thế kiểm thử tích hợp với backend thật hoặc kiểm tra giao diện Chrome, Firefox và mobile.
