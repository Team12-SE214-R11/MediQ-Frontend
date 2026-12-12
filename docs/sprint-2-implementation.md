# Sprint 2 — Route guards, hồ sơ bác sĩ và bookmark

Cập nhật ngày **12/12/2026** cho [Frontend issue #6](https://github.com/Team12-SE214-R11/MediQ-Frontend/issues/6), nhánh `ph5/fe-guards-doctor-profile`, [PR #27](https://github.com/Team12-SE214-R11/MediQ-Frontend/pull/27). PR hiện mở để review, **không còn là PR nháp**. Dùng `Refs #6` vì danh sách bài viết theo bác sĩ và một phần tiêu chí tạm khóa giữa phiên vẫn chưa đủ điều kiện nghiệm thu.

## Phần đã triển khai và tích hợp

- Route guards đọc Zustand, chờ khôi phục phiên và giữ `pathname`/query/hash để quay lại sau đăng nhập. Chặn đường dẫn chuyển hướng ra ngoài; thiếu quyền đến `/403`. `GuestOnly` giữ đích quay lại hợp lệ sau khi đăng nhập và tránh đua điều hướng với cập nhật auth store; phiên đã được khôi phục vẫn về trang chủ theo vai trò (`/` hoặc `/admin`).
- Nhận `403 ACCOUNT_SUSPENDED` hoặc profile `SUSPENDED` thì chuyển `/suspended`. Giữ `details.suspendedUntil` trong bộ nhớ và hiển thị GMT+7; `null` là vô thời hạn, thiếu trường là chưa có thông tin. Refresh đồng thời dùng chung; lỗi mạng/5xx không tự xóa phiên hợp lệ; phản hồi của phiên cũ không được ghi đè phiên mới.
- `WF-USR-04` gọi `GET /users/{userId}` và `GET /doctors/{userId}` bằng UUID tài khoản. Chức danh, chuyên khoa, nơi công tác, kinh nghiệm, số giấy phép đã che và số bài viết đến từ DTO. ADMIN chỉ đọc doctor DTO, không gọi nhầm endpoint hồ sơ thành viên. `/doctor/:userId` và `/doctors/:userId` dùng chung màn hình; không thay UUID bằng username hoặc `profileId`.
- Badge chỉ hiện khi cờ `verifiedDoctor` của API và trạng thái xác minh `APPROVED` phù hợp. Hồ sơ `REVOKED` giữ thông tin được phép xem, bỏ badge và hiển thị nhãn thu hồi. Hồ sơ `hidden` chỉ cho owner/Admin; không render cho thành viên khác dù nhận được DTO ngoài ý muốn.
- Owner đổi `hidden` bằng `PUT /doctors/me/visibility`. `409 CONSENT_REQUIRED` yêu cầu đồng ý lại, hiện phiên bản điều khoản từ `details.consentVersion` và chỉ gửi `consentAccepted: true` sau khi người dùng đồng ý. Lỗi API không được báo thành công.
- `WF-USR-03` đọc `GET /bookmarks`, tải tiếp bằng cursor opaque, tối đa 20 mục/trang; `PUT /bookmarks` gửi trạng thái lưu mong muốn. Bỏ lưu biến mất ngay trên UI, lỗi thì chỉ hoàn tác mục đó; thao tác song song không làm xuất hiện lại mục đã bỏ lưu thành công. Cache và mutation gắn với tài khoản, không dùng dữ liệu phiên trước sau khi đổi tài khoản.
- Bookmark của nội dung đã xóa chỉ hiện `[Nội dung đã bị xoá]`, không để lộ tiêu đề, tác giả hoặc liên kết nội dung cũ. Các nút lưu dùng chung và trang Đã lưu được tích hợp với dữ liệu API của [PR #28](https://github.com/Team12-SE214-R11/MediQ-Frontend/pull/28); author API dùng UUID tài khoản và badge do server trả.
- Giữ mã lỗi xác thực cấp ngoài; giữ nguyên `errors[]` và `details` để upload đọc `FILE_TOO_LARGE`/`UNSUPPORTED_FILE_TYPE`, còn form hiển thị đúng lỗi trường `422`. Không thay mã xác thực bằng mã lỗi upload.
- Proxy phát triển chỉ chuyển `/media/avatars/` tới bucket avatar MinIO và bỏ header `Authorization`; `/media/content/` vẫn qua backend để giữ quy tắc truy cập ảnh nội dung. Không gửi token ứng dụng tới MinIO.

## Phụ thuộc đã sẵn sàng

Frontend đã tích hợp `main` tại `1c31495` chứa PR #28 và bản sửa review `f02a260` của Khoa. Không còn coi #28 là PR chưa merge hoặc giữ cờ `apiBacked` cũ để chặn nút lưu của dữ liệu API.

Backend tại `ce3ab9e` đã có các endpoint bác sĩ/bookmark liên quan và được chạy cục bộ cùng PostgreSQL, Redis, MinIO qua loopback. Các kiểm tra trình duyệt bên dưới gọi backend này và dữ liệu tổng hợp trong CSDL thật; không còn chỉ dựa vào phản hồi API giả lập. Đây là bằng chứng tích hợp cục bộ, chưa thay thế nghiệm thu QA trên môi trường triển khai chung.

## Hai phần còn cần phối hợp

### Danh sách bài viết theo bác sĩ

`GET /articles` của contract/backend hiện hành chưa hỗ trợ `authorId`. Đề xuất cụ thể tại [Docs PR #106](https://github.com/Team12-SE214-R11/MediQ-Docs/pull/106) sửa operation `listArticles` trong `Architecture-And-Database-Design/04-API-Specification/paths/content.yaml`, kèm các ca nghiệm thu AF-01..10. **Đề xuất chưa được duyệt và backend chưa triển khai filter**, nên frontend chưa gọi tham số này.

Đề xuất dùng UUID tài khoản tác giả, kết hợp AND với `tagId`, lọc trên server trước phân trang; cursor gắn với bộ lọc. UUID sai định dạng trả `422`; UUID hợp lệ không có bài trả danh sách rỗng. Giữ RBAC hiện tại và giữ bài viết cũ còn `ACTIVE` khi tác giả bị thu hồi xác minh.

Hiện màn bác sĩ dùng `activeArticleCount` từ DTO và thông báo danh sách chưa khả dụng nếu có bài. Không tải một trang Feed rồi lọc tại client để coi là toàn bộ bài viết, và không thay bằng mock. Sau khi Docs/Backend duyệt và bàn giao, cần sinh lại types, nối infinite query theo `authorId` và kiểm tra nhiều trang bài viết của đúng bác sĩ.

### Nhận biết tạm khóa ngay giữa phiên

Backend vẫn trả chung `401 TOKEN_REVOKED`, không có tín hiệu phân biệt lý do/thời hạn, cho các trường hợp thu hồi phiên, cutoff, xóa tài khoản hoặc tạm khóa. Frontend xóa phiên và yêu cầu đăng nhập lại theo contract; không suy mọi token bị thu hồi thành tài khoản bị khóa, cũng không thử refresh để đoán lý do.

Khi đăng nhập nhận `403 ACCOUNT_SUSPENDED`, frontend đã hiển thị trang khóa và thời hạn GMT+7 với backend thật. Điều đó chưa chứng minh tiêu chí tự chuyển `/suspended` ngay lúc tài khoản đang đăng nhập bị khóa đã đạt. Cần Backend/Docs thống nhất tín hiệu phân biệt để hoàn tất tiêu chí này.

## Phạm vi kiểm tra và bằng chứng

Các dữ liệu kiểm tra là dữ liệu tổng hợp; không đưa credentials, token hoặc thông tin cá nhân vào tài liệu và ảnh chụp.

| Nhóm | Đã kiểm tra | Giới hạn |
| --- | --- | --- |
| Regression tự động | Auth/refresh, redirect/guards, phản hồi phiên cũ, lỗi trường `422`, doctor DTO/visibility/consent, quyền riêng tư/badge và bookmark/rollback/phân trang/cache tài khoản. | Số lượng test và kết quả lần chạy cuối được ghi trong PR; không dùng số cũ khi đang bổ sung kiểm tra tích hợp component chung. |
| Backend và CSDL thật | 25 bookmark qua hai trang 20+5; tombstone nội dung xóa; bỏ lưu phản hồi ngay; hồ sơ ẩn với owner/thành viên/Admin; hồ sơ thu hồi và badge; avatar; `403 ACCOUNT_SUSPENDED` và thời hạn GMT+7; đăng nhập quay lại route bảo vệ. | Kiểm tra cục bộ trên backend `ce3ab9e` và PostgreSQL/Redis/MinIO, không phải toàn bộ bộ test QA. |
| Trình duyệt với backend thật | Chromium: 6 kịch bản ở bản tích hợp hiện tại; Firefox: 6 kịch bản ở lần kiểm tra trước khi ghép `main` cuối. Độ rộng kiểm tra thực tế 1440px và 390px. | Cần ghi nhận lần chạy Firefox sau bản ghép cuối trước khi kết luận cả hai trình duyệt đạt trên cùng commit. Không coi kiểm tra tablet bằng fixture là bằng chứng tablet với backend thật. |
| Kiểm tra trước đây bằng fixture | Chromium/Firefox, desktop 1440px, tablet 820px, mobile 390px; các trạng thái loading/error/empty và phục hồi bookmark lỗi. | Phản hồi giả lập đúng dạng OpenAPI; chỉ bổ sung độ phủ UI, không thay thế bằng chứng endpoint/CSDL thật. |

Các lệnh kiểm tra của repository:

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm lint
pnpm build
git diff --check
```

Chạy lại sau thay đổi cuối cùng; chỉ ghi kết quả đạt khi lệnh và kiểm tra trình duyệt tương ứng hoàn tất. Không tuyên bố đã nghiệm thu toàn bộ 2FA/Passkey, upload, Content/Social hoặc Gate 2 chỉ từ các kịch bản Sprint 2 này.

## Hướng dẫn kiểm tra lại thủ công

1. Khởi động backend và các dịch vụ cục bộ theo hướng dẫn Backend; tại frontend chạy `pnpm dev --host 127.0.0.1`. Dùng tài khoản kiểm thử được nhóm cung cấp riêng, gồm thành viên thường, bác sĩ và Admin.
2. Trong cửa sổ chưa đăng nhập, mở `/profile/saved?view=all#saved`. Sau đăng nhập phải quay lại đúng đường dẫn nội bộ, không bị `GuestOnly` đưa về Feed. Đăng nhập sẵn và mở trang login thì về trang chủ đúng vai trò; thành viên thường vào `/admin` nhận `/403`.
3. Mở `/doctor/{UUID tài khoản bác sĩ}`; đối chiếu trường DTO, badge và avatar. Owner thử ẩn/hiện profile, xử lý bước đồng ý lại nếu backend yêu cầu; người khác không xem được hồ sơ ẩn, Admin được xem theo quyền. Kiểm tra bác sĩ đã bị thu hồi không còn badge và không lộ giấy phép đầy đủ.
4. Chuẩn bị hơn 20 bookmark; mở `/profile/saved`, tải thêm và kiểm tra không trùng/thiếu mục giữa các trang. Bỏ lưu phải phản hồi ngay; nội dung đã xóa chỉ hiện tombstone. Khi có lỗi mutation, mục lỗi phục hồi đúng vị trí mà không phục hồi mục khác đã bỏ lưu thành công. Đối chiếu trạng thái lưu giữa danh sách và màn chi tiết, rồi đổi tài khoản để kiểm tra cache.
5. Đăng nhập tài khoản kiểm thử đang bị đình chỉ để backend trả `ACCOUNT_SUSPENDED`; đối chiếu thời hạn GMT+7 với `details.suspendedUntil`, kể cả khi trình duyệt dùng múi giờ UTC. Thử lại luồng tạm khóa giữa phiên và ghi đúng giới hạn `TOKEN_REVOKED` nêu trên.
6. Lặp lại trên Chromium và Firefox ở 1440px/390px; kiểm tra tràn ngang, lỗi runtime, ảnh và phản hồi thao tác. Chụp bằng chứng bằng dữ liệu tổng hợp; ghi commit frontend/backend và phạm vi kịch bản cùng kết quả, không ghi credentials.

## Điều kiện còn lại trước nghiệm thu issue #6

- [ ] Docs PR #106 được duyệt, backend triển khai `authorId`, frontend nối và kiểm thử danh sách bài viết của bác sĩ từ CSDL thật.
- [ ] Backend/Docs thống nhất tín hiệu tài khoản bị khóa giữa phiên và frontend hoàn tất kiểm tra điều hướng `/suspended` tương ứng.
- [ ] Hoàn tất kiểm tra trên cùng bản frontend cuối sau tích hợp component chung, cập nhật CI và bằng chứng trình duyệt.
- [ ] Khoa/Dũng review và QA nghiệm thu Gate 2; các test cục bộ ở trên không tự đóng issue hoặc thay quyết định nghiệm thu của nhóm.
