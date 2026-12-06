# Sprint 2 — Route guards, hồ sơ bác sĩ và bookmark

Liên quan: [Frontend #6](https://github.com/Team12-SE214-R11/MediQ-Frontend/issues/6). Nhánh `ph5/fe-guards-doctor-profile`.

## Phần đã triển khai

- Guards đọc Zustand auth store, chờ khôi phục phiên, giữ pathname/query/hash cho đăng nhập; chặn vai trò không phù hợp và tài khoản `SUSPENDED`.
- `GuestOnly` đưa thành viên về `/`, admin về `/admin`. `RequireRole` dùng cho cổng admin và màn tạo bài viết của bác sĩ. Đích quay lại sau đăng nhập phải là đường dẫn nội bộ an toàn.
- Chỉ `403 ACCOUNT_SUSPENDED` tạo trạng thái khóa khi chưa có profile. `TOKEN_REVOKED` không được suy diễn thành bị khóa. Refresh dùng chung, bảo toàn phiên khi lỗi mạng/5xx và không cho phản hồi phiên cũ ghi đè phiên mới.
- `WF-USR-04`: `GET /users/{userId}` và `GET /doctors/{userId}`, các trường chuyên môn và kinh nghiệm từ DTO; badge chỉ hiện khi cờ API xác minh và trạng thái `APPROVED` phù hợp. ADMIN không gọi endpoint `/users/{userId}` dành riêng cho thành viên.
- Dùng UUID tài khoản cho route `/doctor/:userId`; `/doctors/:userId` nhận cùng màn hình để tương thích `doctorProfileUrl`. Không dùng username hoặc `profileId` thay UUID tài khoản.
- Hợp đồng dùng `hidden`, tương đương nghịch đảo `visible` trong checklist. Hồ sơ ẩn không được render cho thành viên khác, kể cả khi server vô tình trả DTO. Owner/Admin vẫn được xem theo quyền API.
- Owner thay đổi visibility bằng `PUT /doctors/me/visibility`; không báo thành công khi API lỗi. `409 CONSENT_REQUIRED` mở bước đồng ý trước khi gửi lại `consentAccepted: true`.
- `WF-USR-03`: `GET /bookmarks`, cursor opaque tối đa 20 mục/trang, `PUT /bookmarks` gửi trạng thái mong muốn. Bỏ lưu cập nhật ngay, lỗi thì chỉ khôi phục mục tương ứng; thao tác đồng thời không làm xuất hiện lại mục đã bỏ lưu thành công.
- Bookmark bị xóa nội dung chỉ hiện nhãn `[Nội dung đã bị xoá]`, không hiện tiêu đề/tác giả/liên kết cũ. Cache tách theo tài khoản và xóa khi đăng xuất hoặc đổi tài khoản.

## Phụ thuộc còn mở — không đủ điều kiện đóng issue #6

Đối chiếu upstream ngày 06/12/2026: backend đã có API người dùng, nhưng chưa có controller hồ sơ bác sĩ và bookmark. Hai nhóm endpoint này thuộc [Backend #9](https://github.com/Team12-SE214-R11/MediQ-Backend/issues/9) và [Backend #12](https://github.com/Team12-SE214-R11/MediQ-Backend/issues/12). Frontend gọi theo OpenAPI đã có; kiểm thử API giả lập không thay thế nghiệm thu backend thật.

`GET /articles` hiện chỉ có `cursor`, `size`, `tagId`; chưa có lọc tác giả. Do đó màn bác sĩ chỉ dùng `activeArticleCount` từ DTO và báo danh sách tạm chưa khả dụng khi số bài lớn hơn 0. Không gọi endpoint với tham số tự đặt, không dùng mock thay thế và không tải một trang rồi lọc client để coi đó là toàn bộ bài viết.

### Đề xuất bổ sung OpenAPI cho bài viết theo bác sĩ

Đây là **đề xuất cần nhóm Docs/Backend thống nhất**, chưa phải contract đã duyệt. Thay đổi dự kiến tại operation `GET /articles` trong `paths/articles.yaml` của MediQ-Docs:

```yaml
- name: authorId
  in: query
  required: false
  description: Lọc bài viết ACTIVE theo UUID tài khoản tác giả; kết hợp AND với tagId nếu có.
  schema:
    type: string
    format: uuid
```

- Giữ nguyên response và phân trang cursor hiện có; filter phải thực hiện trước phân trang trên server.
- Cursor phải gắn với bộ lọc `authorId`/`tagId`; không tái sử dụng cursor của bộ lọc khác.
- UUID sai định dạng trả `422`; không có bài phù hợp trả danh sách rỗng. Giữ quy tắc xác thực và hạn chế ADMIN của operation hiện tại.
- Bài viết ACTIVE đã xuất bản vẫn được đọc theo quy tắc hiện hành khi bác sĩ bị thu hồi xác minh; không lấy badge/visibility làm điều kiện tự xóa bài.
- Sau khi spec được duyệt: cập nhật generated types, nối infinite query theo `authorId`, kiểm tra tác giả thực tế và phân trang với nhiều hơn một trang bài viết.

## Kiểm tra đã thực hiện

- `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm build`, `pnpm test`, `git diff --check`.
- Regression cho auth/refresh, guards/redirect, API bác sĩ/visibility/consent, badge/quyền riêng tư và bookmark/rollback/phân trang/đổi phiên.
- Chromium và Firefox với response giả lập đúng dạng OpenAPI: guest/admin/bác sĩ/tài khoản khóa, bookmark và hồ sơ bác sĩ; desktop 1440px, tablet 820px, mobile 390px, kiểm tra tràn ngang và lỗi runtime.
- Các ảnh minh họa dùng dữ liệu tổng hợp để kiểm thử, không chứa thông tin người dùng hay dữ liệu y tế thật.

## Cần xác minh trước Gate 2

- [ ] Backend #9/#12 cung cấp endpoint đúng contract và kiểm tra phân quyền phía server.
- [ ] Duyệt bộ lọc tác giả, triển khai và nối danh sách bài viết thật.
- [ ] Chạy lại các luồng với backend/CSDL thật, bao gồm visibility, thu hồi xác minh, bookmark nội dung đã xóa và tài khoản khóa.
- [ ] Khoa/Dũng review, CI xanh và nghiệm thu Gate 2 trước 23:59 ngày 12/12/2026.
