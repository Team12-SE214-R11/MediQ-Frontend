# MediQ Frontend

Giao diện React + TypeScript + Vite của MediQ. Các màn xác thực và cài đặt tài khoản gọi API thực; các màn nội dung chưa được chuyển đổi vẫn sử dụng dữ liệu mẫu từ prototype.

## Chạy cục bộ

Yêu cầu Node.js 24 và pnpm theo phiên bản `packageManager` trong `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev --host 127.0.0.1
```

Mở địa chỉ do Vite hiển thị (mặc định `http://127.0.0.1:5173/login`). Dev server chuyển tiếp `/api/v1` tới backend tại `http://localhost:8080`. Có thể đặt `VITE_API_URL` trong `.env.local` để dùng API khác; nếu gọi khác origin, backend phải cho phép CORS kèm cookie.

Các luồng đăng ký, xác minh email, đăng nhập, refresh token và đăng xuất cần backend cùng dịch vụ email đang chạy. Dữ liệu mẫu không cung cấp tài khoản đăng nhập.

## Sinh kiểu dữ liệu API

Script `pnpm api:types` đọc OpenAPI từ **repository MediQ-Docs đặt cạnh checkout này**, không lấy spec từ bên trong frontend:

```text
SE214/
├── MediQ-Frontend/
└── MediQ-Docs/
    └── Architecture-And-Database-Design/04-API-Specification/openapi.yaml
```

Nếu chưa có docs, clone trước rồi sinh lại types:

```sh
git clone https://github.com/Team12-SE214-R11/MediQ-Docs.git ../MediQ-Docs
pnpm api:types
```

Kết quả được ghi vào `src/api/generated.ts` và commit cùng thay đổi API. Script chạy `openapi-typescript` với TypeScript 5 riêng vì công cụ này chưa tương thích TypeScript 7 của dự án. Build thông thường và CI dùng file đã sinh, không cần checkout docs.

## Kiểm tra

```sh
pnpm test
pnpm lint
pnpm build
```

Các test hồi quy chạy bằng Node.js, dùng transport/API giả để kiểm tra refresh, thông báo gửi lại email, xác minh trong StrictMode và thao tác thoát bước 2FA. Chúng không thay thế kiểm thử tích hợp với backend thật hoặc kiểm tra giao diện Chrome, Firefox và mobile.
