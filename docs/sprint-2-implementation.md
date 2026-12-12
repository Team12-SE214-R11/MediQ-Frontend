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

## Đối chiếu tiến độ và review ngày 09/12/2026

- Backend `main` tại `d9c810a` vẫn chưa có controller bác sĩ, bài viết hoặc bookmark. [Đạt — Backend #9](https://github.com/Team12-SE214-R11/MediQ-Backend/issues/9) chưa có PR bàn giao trên GitHub; không suy luận về phần làm cục bộ. [Bình — PR #45](https://github.com/Team12-SE214-R11/MediQ-Backend/pull/45) đang chờ review lại và chỉ triển khai ảnh; bookmark thuộc Backend #12 vẫn cần bàn giao.
- [Dũng — Frontend #28](https://github.com/Team12-SE214-R11/MediQ-Frontend/pull/28) đã mở, CI xanh, chưa merge và còn góp ý của Khoa. Không nhập nhánh này vào PR #27 khi chưa được duyệt.
- Docs `main` tại `7f425c8` đã bổ sung test case Sprint 2 nhưng `GET /articles` vẫn chỉ có `cursor`, `size`, `tagId`. Chưa có PR/spec duyệt bộ lọc tác giả. Danh sách bài viết thật và nghiệm thu tích hợp vẫn bị chặn bởi các phụ thuộc này.
- Theo review [Frontend #27](https://github.com/Team12-SE214-R11/MediQ-Frontend/pull/27), thay liên kết tự đóng issue bằng `Refs #6` để tránh đóng issue trước nghiệm thu. Các component nhận dữ liệu prototype không gọi bookmark API và không dẫn ID bác sĩ mock sang endpoint hồ sơ thật. Sau khi #28 vào `main`, cờ `apiBacked` đã bỏ: nút Lưu của #28 dùng dữ liệu API (`bookmarked` trong DTO) và vẫn làm mới danh sách `['bookmarks']` của trang Đã lưu; author của API dùng UUID tài khoản và cờ `verifiedDoctor` của server.
- Giữ mã lỗi cấp ngoài cho xác thực; giữ nguyên `errors[]` và `details` để luồng upload ở #28 đọc `FILE_TOO_LARGE`/`UNSUPPORTED_FILE_TYPE` từ từng lỗi trường, không thay mã xác thực bằng mã chi tiết. Khi giải quyết conflict cần giữ cơ chế chống phản hồi phiên cũ và cache bookmark theo tài khoản của #27.
- `403 ACCOUNT_SUSPENDED` từ login/2FA/passkey giữ `details.suspendedUntil` trong bộ nhớ dù đã xóa credentials; trang tạm khóa hiển thị thời hạn GMT+7. `null` là vô thời hạn; thiếu trường không được diễn giải thành vô thời hạn. Đăng nhập phiên mới hoặc xóa phiên xóa luôn thông tin này.

### Giới hạn contract cho tạm khóa giữa phiên

`JwtBlacklistFilter` và `RefreshSessionService` trên backend `main` trả chung `401 TOKEN_REVOKED`, không kèm lý do hoặc thời hạn, cho nhiều trường hợp: tạm khóa, xóa tài khoản, thu hồi phiên hoặc hết hiệu lực theo cutoff. Frontend xử lý bằng xóa phiên và yêu cầu đăng nhập lại; chỉ chuyển `/suspended` khi nhận được bằng chứng `ACCOUNT_SUSPENDED` hoặc profile `SUSPENDED`. Không thử refresh token đã bị thu hồi để đoán lý do.

Vì vậy yêu cầu tự động nhận biết tài khoản bị khóa **ngay giữa phiên** vẫn cần Backend/Docs thống nhất tín hiệu phân biệt. Hiển thị thời hạn khi đăng nhập lại đã có đủ dữ liệu; điều đó không chứng minh tiêu chí giữa phiên đã hoàn tất. Không đánh dấu DoD tương ứng đã đạt.
