<!-- ============================================================================== -->
<!-- MediQ-Frontend Pull Request Template                                           -->
<!-- HƯỚNG DẪN CHUNG:                                                               -->
<!-- 1. Điền đầy đủ các mục [BẮT BUỘC].                                             -->
<!-- 2. Các mục đánh dấu [TÙY CHỌN] có thể giữ lại điền hoặc xóa bỏ nếu PR không    -->
<!--    liên quan (ví dụ: PR chỉ sửa lỗi CSS nhỏ không có API mới hoặc State mới).   -->
<!-- 3. Đọc kỹ các comment Hướng dẫn trong từng mục trước khi điền.                   -->
<!-- ============================================================================== -->

# [Loại PR]: #{MÃ_ISSUE} - {Tiêu đề ngắn gọn mô tả thay đổi giao diện hoặc tính năng client}

<!--
Hướng dẫn đặt tiêu đề PR:
- Cú pháp: [loại-thay-đổi]: #issue - Tiêu đề
- Tiền tố loại thay đổi:
  + feat: Tính năng mới, trang mới, component UI mới
  + fix: Sửa lỗi hiển thị giao diện, lỗi logic state, lỗi validate form
  + refactor: Tái cấu trúc component/hook/store (không làm thay đổi UI bên ngoài)
  + style: Căn chỉnh CSS, responsive, font chữ, khoảng cách, icon
  + perf: Tối ưu số lần re-render, lazy load hình ảnh/component, memoize
  + chore: Cấu hình linter, cập nhật package.json, build script
-->

| Thông tin | Chi tiết |
|---|---|
| **Dự án** | `MediQ-Frontend` (React / TypeScript / Vite) |
| **Nhánh làm việc** | `{feature|fix|refactor}/{tên-nhánh}` |
| **Nhánh đích (Target)** | `main` / `develop` / `staging` |
| **Mã Issue / Ticket** | `#{MÃ_ISSUE}` *(Ví dụ: #45, TICKET-101)* |
| **Thiết kế UI / Figma** | [Link Frame Figma / User Story / Prototype](#) |
| **Tác giả & Reviewer** | Tác giả: `@author` · Reviewer: `@reviewer_1`, `@reviewer_2` |

---

## 1. 📋 Tóm tắt tổng quan (Executive Summary) [BẮT BUỘC]

<!--
Hướng dẫn mục 1:
- Trình bày súc tích trong 1-2 câu: PR này giải quyết vấn đề gì trên giao diện?
- Cải thiện trải nghiệm nào cho người dùng hoặc nhóm người dùng nào?
-->
- **Mục tiêu thay đổi:** {Mô tả súc tích mục đích của PR}
- **Vai trò người dùng tác động:** `{End-user / Admin / Operator / Tất cả người dùng}`

### Danh sách các hạng mục bàn giao:
<!-- Đánh dấu tick [x] và liệt kê các component, trang hoặc luồng nghiệp vụ được bàn giao -->
- [ ] Trang mới / Màn hình mới: `{Tên trang / Đường dẫn route}`
- [ ] Component UI mới: `{Tên component reusable}`
- [ ] Cập nhật luồng tương tác / Form: `{Mô tả luồng tương tác}`
- [ ] Tích hợp API mới: `{Endpoint API tương ứng}`

---

## 2. 🎨 Đặc tả Giao diện & Trạng thái UI (UI/UX Contract) [BẮT BUỘC]

### 2.1. Quản lý trạng thái & Xử lý 4 trạng thái giao diện
<!--
Hướng dẫn mục 2.1:
- Nêu rõ thư viện/phương thức quản lý state đang dùng (Zustand, React Query, Context, local state).
- Đảm bảo đã xử lý đầy đủ cả 4 trạng thái UI chuẩn trước khi gửi review.
-->
- **Cơ chế State & Data Fetching:** `{Zustand / TanStack React Query / Context API / useState}`
- **Route / URL giao diện:** `{Ví dụ: /dashboard, /profile, /management/items/:id}`
- **Xác nhận xử lý 4 trạng thái giao diện:**
  - [ ] **Loading:** Hiển thị Skeleton loader hoặc Spinner rõ ràng trong lúc chờ API.
  - [ ] **Empty:** Giao diện khi dữ liệu rỗng (hình minh họa / thông báo kèm nút gợi ý hành động).
  - [ ] **Error:** Hiển thị Toast thông báo hoặc Error Banner khi API trả về lỗi/mất mạng.
  - [ ] **Success:** Render dữ liệu chuẩn xác, hiển thị feedback thành công khi người dùng submit form.

### 2.2. Kiểm tra Responsive & Độ tương thích
<!-- Đánh dấu các kích thước màn hình mà bạn đã trực tiếp kiểm tra và tối ưu -->
- [ ] **Desktop:** Màn hình tiêu chuẩn (>= 1280px)
- [ ] **Tablet:** Giao diện máy tính bảng (768px - 1024px)
- [ ] **Mobile:** Giao diện điện thoại di động (< 768px - nếu tính năng có hỗ trợ mobile)

### 2.3. 📸 Ảnh chụp / GIF minh họa (Visual Proof) [BẮT BUỘC VỚI THAY ĐỔI UI]
<!--
Hướng dẫn mục 2.3:
- Dán ảnh chụp màn hình hoặc ảnh GIF động trước và sau khi thay đổi.
- Có thể dùng ảnh kéo thả trực tiếp vào khung mô tả PR của GitHub.
-->
| Trước thay đổi (Before) | Sau thay đổi (After) |
|:---:|:---:|
| *(Dán ảnh trước khi sửa)* | *(Dán ảnh / GIF sau khi sửa)* |

---

## 3. 🔌 Tích hợp API & Ràng buộc Client (API Integration) [TÙY CHỌN]

<!--
Hướng dẫn mục 3:
- Điền nếu PR có gọi API mới hoặc xử lý các mã lỗi nghiệp vụ từ Backend.
- Xóa mục này nếu PR thuần về UI tĩnh hoặc CSS.
-->
- **API Endpoints sử dụng:**
  - `GET /api/v1/{resources}`
  - `POST /api/v1/{resources}`
- **Xử lý các mã phản hồi HTTP:**
  - `401 Unauthorized`: Chuyển hướng người dùng về trang đăng nhập.
  - `403 Forbidden`: Hiển thị thông báo không đủ quyền hạn truy cập.
  - `400 / 422 Bad Request`: Trích xuất lỗi validation từ backend và hiển thị vào từng ô input của form.
  - `409 Conflict`: Hiển thị thông báo xung đột dữ liệu (ví dụ: bản ghi đã tồn tại hoặc đang bị khóa).
- **Biến môi trường mới (`.env.example`):**
  - `{VITE_FEATURE_ENABLED=true}` *(nếu có biến cấu hình mới)*

---

## 4. 🧪 Các bước kiểm tra & Xác minh (Verification Steps) [BẮT BUỘC]

<!--
Hướng dẫn mục 4:
- Viết từng bước cụ thể để reviewer có thể tự mình tái hiện và kiểm tra tính năng trên trình duyệt.
-->
1. **Chuẩn bị môi trường / Tài khoản:** Đăng nhập với tài khoản có vai trò `{ROLE_NAME}`.
2. **Truy cập trang:** Điều hướng tới `{/đường-dẫn-trang}`.
3. **Thao tác kiểm tra:**
   - Bước 1: Nhập dữ liệu vào form `{...}`
   - Bước 2: Bấm nút `{Tên nút}`
4. **Kết quả mong đợi:** Giao diện phản hồi `{mô tả kết quả thành công / thông báo lỗi mong đợi}`.

---

## 5. ✅ Checklist trước khi gửi PR (Pre-flight Checklist) [BẮT BUỘC]

<!-- Tự kiểm tra và đánh dấu tick [x] vào các ô trước khi chuyển trạng thái PR sang Ready for Review -->
- [ ] Mã nguồn tuân thủ TypeScript nghiêm ngặt, không ép kiểu `any` tùy tiện.
- [ ] Đã chạy linter không còn lỗi: `pnpm run lint` hoặc `npx oxlint`.
- [ ] Không còn `console.log` thừa hoặc lỗi đỏ trong Tab Console của Browser DevTools.
- [ ] Giao diện không bị tràn ngang ngoài ý muốn (không xuất hiện horizontal scrollbar).
- [ ] Đã kiểm tra giao diện trên ít nhất 2 trình duyệt (Chrome, Firefox, Safari, hoặc Edge).

---

## 6. 🔗 Liên kết Issue (Issue Linking) [BẮT BUỘC]

<!-- Sử dụng cú pháp Closes #id để GitHub tự động đóng issue liên quan khi PR được merge -->
Closes #{MÃ_ISSUE}
