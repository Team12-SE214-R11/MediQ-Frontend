# Sprint 2 — Route guards, hồ sơ bác sĩ và bookmark

Cập nhật ngày **12/12/2026** cho [Frontend issue #6](https://github.com/Team12-SE214-R11/MediQ-Frontend/issues/6). Khoa đã merge [PR #27](https://github.com/Team12-SE214-R11/MediQ-Frontend/pull/27) vào `main` tại `2f9f947` và đóng issue #6. Nhánh tiếp nối `ph5/fe-sprint2-integration-fixes` bàn giao các sửa lỗi tích hợp còn ở local lúc merge và bằng chứng kiểm thử bổ sung. Trạng thái đóng issue trên GitHub không thay đổi giới hạn kỹ thuật về nhận biết tạm khóa giữa phiên nêu bên dưới.

## Phần đã triển khai và tích hợp

- Route guards đọc Zustand, chờ khôi phục phiên và giữ `pathname`/query/hash để quay lại sau đăng nhập. Chặn đường dẫn chuyển hướng ra ngoài; thiếu quyền đến `/403`. `GuestOnly` giữ đích quay lại hợp lệ sau khi đăng nhập và tránh đua điều hướng với cập nhật auth store; phiên đã được khôi phục vẫn về trang chủ theo vai trò (`/` hoặc `/admin`).
- Nhận `403 ACCOUNT_SUSPENDED` hoặc profile `SUSPENDED` thì chuyển `/suspended`. Giữ `details.suspendedUntil` trong bộ nhớ và hiển thị GMT+7; `null` là vô thời hạn, thiếu trường là chưa có thông tin. Refresh đồng thời dùng chung; lỗi mạng/5xx không tự xóa phiên hợp lệ; phản hồi của phiên cũ không được ghi đè phiên mới.
- `WF-USR-04` gọi `GET /users/{userId}` và `GET /doctors/{userId}` bằng UUID tài khoản. Chức danh, chuyên khoa, nơi công tác, kinh nghiệm, số giấy phép đã che và số bài viết đến từ DTO. ADMIN chỉ đọc doctor DTO, không gọi nhầm endpoint hồ sơ thành viên. `/doctor/:userId` và `/doctors/:userId` dùng chung màn hình; không thay UUID bằng username hoặc `profileId`.
- Badge chỉ hiện khi cờ `verifiedDoctor` của API và trạng thái xác minh `APPROVED` phù hợp. Hồ sơ `REVOKED` giữ thông tin được phép xem, bỏ badge và hiển thị nhãn thu hồi. Hồ sơ `hidden` chỉ cho owner/Admin; không render cho thành viên khác dù nhận được DTO ngoài ý muốn.
- Owner đổi `hidden` bằng `PUT /doctors/me/visibility`. `409 CONSENT_REQUIRED` yêu cầu đồng ý lại, hiện phiên bản điều khoản từ `details.consentVersion` và chỉ gửi `consentAccepted: true` sau khi người dùng đồng ý. Lỗi API không được báo thành công.
- `WF-USR-03` đọc `GET /bookmarks`, tải tiếp bằng cursor opaque, tối đa 20 mục/trang; `PUT /bookmarks` gửi trạng thái lưu mong muốn. Bỏ lưu biến mất ngay trên UI, lỗi thì chỉ hoàn tác mục đó; thao tác song song không làm xuất hiện lại mục đã bỏ lưu thành công. Cache và mutation gắn với tài khoản, không dùng dữ liệu phiên trước sau khi đổi tài khoản.
- Bookmark của nội dung đã xóa chỉ hiện `[Nội dung đã bị xoá]`, không để lộ tiêu đề, tác giả hoặc liên kết nội dung cũ. Các nút lưu dùng chung và trang Đã lưu được tích hợp với dữ liệu API của [PR #28](https://github.com/Team12-SE214-R11/MediQ-Frontend/pull/28); author API dùng UUID tài khoản và badge do server trả.
- Các nút lưu trên Feed, chi tiết, trang tag, bài viết bác sĩ và bộ sưu tập dùng chung mutation/cache theo tài khoản. Trạng thái phản hồi ngay, khóa thao tác lặp trong lúc chờ và chỉ hoàn tác mục lỗi; dữ liệu nội dung mới từ server có thể thay thế trạng thái cục bộ sau khi mutation hoàn tất.
- Danh sách bài viết bác sĩ dùng `GET /doctors/{userId}/articles` do Khoa tích hợp tại `3c8eda1`, kế thừa [Backend #55](https://github.com/Team12-SE214-R11/MediQ-Backend/pull/55). Infinite query chuyển tiếp cursor opaque, hiển thị loading/empty/error và tải thêm. Backend lọc đúng tác giả trước phân trang; không lọc một trang Feed tại client.
- Giữ mã lỗi xác thực cấp ngoài; giữ nguyên `errors[]` và `details` để upload đọc `FILE_TOO_LARGE`/`UNSUPPORTED_FILE_TYPE`, còn form hiển thị đúng lỗi trường `422`. Không thay mã xác thực bằng mã lỗi upload.
- Proxy phát triển chỉ chuyển `/media/avatars/` tới bucket avatar MinIO và bỏ header `Authorization`; `/media/content/` vẫn qua backend để giữ quy tắc truy cập ảnh nội dung. Không gửi token ứng dụng tới MinIO.

## Phụ thuộc đã sẵn sàng

Frontend đã tích hợp `main` tại `2f9f947`, gồm PR #28, bản sửa review `f02a260` và endpoint bài viết bác sĩ `3c8eda1` của Khoa. Không còn coi #28 là PR chưa merge hoặc giữ cờ `apiBacked` cũ để chặn nút lưu của dữ liệu API.

Backend tại `12dbe87` đã có các endpoint bác sĩ/bookmark và danh sách bài viết bác sĩ, chạy cục bộ cùng PostgreSQL, Redis, MinIO qua loopback. Các kiểm tra trình duyệt bên dưới gọi backend này và dữ liệu tổng hợp trong CSDL thật. Đây là bằng chứng tích hợp cục bộ, chưa thay thế nghiệm thu QA trên môi trường triển khai chung.

## Contract và giới hạn còn cần phối hợp

### Danh sách bài viết theo bác sĩ

Backend đã chọn endpoint riêng `GET /doctors/{userId}/articles`, thay cho đề xuất `GET /articles?authorId=...`. Contract đã được công bố qua [Docs PR #107](https://github.com/Team12-SE214-R11/MediQ-Docs/pull/107), `main` tại `df63ac8`. [Docs PR #106](https://github.com/Team12-SE214-R11/MediQ-Docs/pull/106) bổ sung diễn giải chi tiết và các ca nghiệm thu tương ứng; không còn chờ PR #106 để có route trong OpenAPI.

`userId` là UUID tài khoản; backend áp dụng quyền xem hồ sơ, giữ bài viết `ACTIVE` của bác sĩ đã bị thu hồi xác minh và loại nội dung đã xóa. Cursor hiện tại dùng thời điểm/id bài viết, không được mô tả là đã ràng buộc với tác giả/tag. Frontend khởi tạo lại query khi đổi bác sĩ. Endpoint trả `Cache-Control: no-store`; không sửa `GET /articles` hoặc tự thêm `authorId`.

File generated dùng đúng types đã công bố tại frontend `main` `49f6f4e`, theo Docs `df63ac8`; adapter dùng kiểu response của operation `listDoctorArticles`. Có thể tái sinh bằng `pnpm api:types` với checkout Docs tương ứng (`openapi-typescript 7.13.0`, TypeScript `5.9.3`). Không giữ bản types của đề xuất khi `main` đã công bố contract tương đương.

### Nhận biết tạm khóa ngay giữa phiên

Backend vẫn trả chung `401 TOKEN_REVOKED`, không có tín hiệu phân biệt lý do/thời hạn, cho các trường hợp thu hồi phiên, cutoff, xóa tài khoản hoặc tạm khóa. Frontend xóa phiên và yêu cầu đăng nhập lại theo contract; không suy mọi token bị thu hồi thành tài khoản bị khóa, cũng không thử refresh để đoán lý do.

Khi đăng nhập nhận `403 ACCOUNT_SUSPENDED`, frontend đã hiển thị trang khóa và thời hạn GMT+7 với backend thật. Điều đó chưa chứng minh tiêu chí tự chuyển `/suspended` ngay lúc tài khoản đang đăng nhập bị khóa đã đạt. Cần Backend/Docs thống nhất tín hiệu phân biệt để hoàn tất tiêu chí này.

## Phạm vi kiểm tra và bằng chứng

Các dữ liệu kiểm tra là dữ liệu tổng hợp; không đưa credentials, token hoặc thông tin cá nhân vào tài liệu và ảnh chụp.

| Nhóm | Đã kiểm tra | Giới hạn |
| --- | --- | --- |
| Regression tự động | **144/144 tests đạt**: auth/refresh, redirect/guards, phản hồi phiên cũ, lỗi trường `422`, doctor DTO/visibility/consent, quyền riêng tư/badge, pagination bài viết bằng observer thật và bookmark/rollback/phân trang/cache tài khoản. Frozen install, lint, TypeScript/build và diff check đạt. | Build còn cảnh báo kích thước bundle >500 kB; không có lỗi build. |
| Backend và CSDL thật | 25 bookmark qua hai trang 20+5; tombstone; bài viết bác sĩ qua hai trang 20+4, đúng tác giả và không có bài xóa; cursor sai trả `422`; hồ sơ ẩn/thu hồi; avatar; owner/Admin/consent; `403 ACCOUNT_SUSPENDED` và thời hạn GMT+7; đăng nhập quay lại route bảo vệ. | Kiểm tra cục bộ trên backend `12dbe87` và PostgreSQL/Redis/MinIO. Backend build dùng `-DskipTests`; không tuyên bố đã chạy toàn bộ test backend. |
| Trình duyệt với backend thật | Chromium và Firefox đều đạt 6 nhóm kịch bản; thêm 4 lượt đồng bộ bookmark (2 trình duyệt × 1440px/390px), kiểm tra Saved → feed/chi tiết, chi tiết → feed/Saved, khóa thao tác lặp và dữ liệu đã lưu trên API. Không có lỗi runtime/tràn ngang quan sát được. | Mã chạy trình duyệt tại `991eb13`; sau đó `699c973` chỉ đồng bộ types từ main và chạy lại 144 tests. Không coi kiểm tra tablet bằng fixture là bằng chứng tablet với backend thật. |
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

Kết quả máy đọc được nằm trong [bằng chứng Chromium](verification/sprint-2/live-browser-results-chromium.json), [Firefox](verification/sprint-2/live-browser-results-firefox.json) và [đồng bộ bookmark](verification/sprint-2/live-bookmark-sharing-results.json). Ảnh kiểm tra bằng dữ liệu tổng hợp: [bác sĩ desktop](screenshots/sprint-2/live-doctor-desktop.png), [bác sĩ mobile](screenshots/sprint-2/live-doctor-mobile.png), [Đã lưu desktop](screenshots/sprint-2/live-saved-desktop.png), [Đã lưu mobile](screenshots/sprint-2/live-saved-mobile.png). Ảnh trước/sau bằng fixture từ PR #27 vẫn được giữ riêng.

## Cập nhật sau review ngày 12/12/2026

Đã xử lý [review của Khoa trên PR #34](https://github.com/Team12-SE214-R11/MediQ-Frontend/pull/34#pullrequestreview-6312807444) tại commit `4643cbc`:

- Ghép `main` `c9c110c` chứa PR #35, giữ cả `skipToken` và `useSyncExternalStore`; query trạng thái bookmark chỉ đọc cache dùng `queryFn: skipToken`.
- Bổ sung export `skipToken` vào bản thay thế TanStack Query trong test tích hợp; hai bản thay thế React hỗ trợ `useCallback`.
- Memoize callback đăng ký cache theo QueryClient, tài khoản và target để React không đăng ký lại khi các giá trị này giữ nguyên.
- Frozen install, **144/144 tests**, lint, TypeScript/build và diff check đạt. Chạy lại 4 lượt đồng bộ bookmark trên Chromium/Firefox ở 1440px/390px với backend `12dbe87`; không có lỗi runtime/tràn ngang quan sát được. [Kết quả sau review](verification/sprint-2/bookmark-review-validation.json).

## Hướng dẫn kiểm tra lại thủ công

1. Khởi động backend và các dịch vụ cục bộ theo hướng dẫn Backend; tại frontend chạy `pnpm dev --host 127.0.0.1`. Dùng tài khoản kiểm thử được nhóm cung cấp riêng, gồm thành viên thường, bác sĩ và Admin.
2. Trong cửa sổ chưa đăng nhập, mở `/profile/saved?view=all#saved`. Sau đăng nhập phải quay lại đúng đường dẫn nội bộ, không bị `GuestOnly` đưa về Feed. Đăng nhập sẵn và mở trang login thì về trang chủ đúng vai trò; thành viên thường vào `/admin` nhận `/403`.
3. Mở `/doctor/{UUID tài khoản bác sĩ}`; đối chiếu trường DTO, badge, avatar và danh sách bài viết. Chuẩn bị hơn 20 bài viết của bác sĩ đó và bài viết của tác giả khác; tải thêm phải giữ đúng tác giả, không có bài đã xóa. Owner thử ẩn/hiện profile, xử lý bước đồng ý lại nếu backend yêu cầu; người khác không xem được hồ sơ ẩn, Admin được xem theo quyền. Bác sĩ đã bị thu hồi không còn badge và không lộ giấy phép đầy đủ.
4. Chuẩn bị hơn 20 bookmark; mở `/profile/saved`, tải thêm và kiểm tra không trùng/thiếu mục giữa các trang. Bỏ lưu phải phản hồi ngay; nội dung đã xóa chỉ hiện tombstone. Khi có lỗi mutation, mục lỗi phục hồi đúng vị trí mà không phục hồi mục khác đã bỏ lưu thành công. Đối chiếu trạng thái lưu giữa danh sách và màn chi tiết, rồi đổi tài khoản để kiểm tra cache.
5. Đăng nhập tài khoản kiểm thử đang bị đình chỉ để backend trả `ACCOUNT_SUSPENDED`; đối chiếu thời hạn GMT+7 với `details.suspendedUntil`, kể cả khi trình duyệt dùng múi giờ UTC. Thử lại luồng tạm khóa giữa phiên và ghi đúng giới hạn `TOKEN_REVOKED` nêu trên.
6. Lặp lại trên Chromium và Firefox ở 1440px/390px; kiểm tra tràn ngang, lỗi runtime, ảnh và phản hồi thao tác. Chụp bằng chứng bằng dữ liệu tổng hợp; ghi commit frontend/backend và phạm vi kịch bản cùng kết quả, không ghi credentials.

## Việc còn lại sau PR #27

- [ ] Review phần diễn giải và ca nghiệm thu bổ sung tại Docs PR #106; contract endpoint đã có trên `main` qua #107.
- [ ] Backend/Docs thống nhất tín hiệu tài khoản bị khóa giữa phiên và frontend hoàn tất kiểm tra điều hướng `/suspended` tương ứng.
- [x] Hoàn tất kiểm tra cục bộ trên cùng source frontend sau tích hợp component chung và lưu bằng chứng trình duyệt. CI của PR tiếp nối được ghi theo trạng thái thực trên GitHub.
- [ ] Khoa/Dũng review các sửa lỗi trong PR tiếp nối; QA ghi nhận giới hạn tạm khóa giữa phiên khi nghiệm thu Gate 2.
