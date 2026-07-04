# Restaurant Management System V2

Hệ thống quản lý nhà hàng triển khai theo từng giai đoạn từ đặc tả V2. Workspace hiện đã hoàn thành Giai đoạn 4: nền kỹ thuật, bàn/phiên bàn, thực đơn/modifier, kho nguyên liệu cơ bản, order PENDING/SENT, bếp realtime/KDS, thanh toán, audit, quản trị nhân viên và báo cáo quản lý.

## Stack

- Backend: NestJS, Prisma, MySQL, JWT, Swagger, Socket.io.
- Frontend: React Vite, TailwindCSS, React Router.
- Shared: TypeScript package dùng chung enum, event name và helper định dạng tiền.
- Database local: Docker Compose chạy MySQL 8.4.

## Chạy Giai Đoạn 4

1. Cài Docker Desktop và đảm bảo lệnh `docker` chạy được trong terminal.
2. Cài dependency:

```bash
npm install
```

3. Sinh Prisma client:

```bash
npm run db:generate
```

4. Khởi động MySQL:

```bash
docker compose up -d mysql
```

5. Chạy migration và seed:

```bash
npm run db:migrate
npm run db:seed
```

6. Chạy app:

```bash
npm run dev
```

- API: `http://localhost:3000/api/health`
- Swagger: `http://localhost:3000/api/docs`
- Web: `http://localhost:5173`

## Chức Năng Giai Đoạn 1

- Bàn: tạo bàn, mở phiên bàn, ghép bàn, chuyển bàn, tách bàn khỏi nhóm ghép.
- Menu: xem/tạo món, modifier, gắn modifier vào món, đánh dấu món đang bán/tạm hết.
- Kho: tạo nguyên liệu, cập nhật tồn kho, gắn công thức nguyên liệu cho món, cảnh báo tồn thấp.
- Order: tạo order trong phiên bàn, thêm/sửa/xóa món khi `PENDING`, snapshot giá món/modifier, gửi bếp để chuyển `SENT` và khóa sửa.

## Chức Năng Giai Đoạn 2

- KDS: route web `/kitchen`, API `GET /api/kitchen/queue`, lọc theo station và tự refresh qua Socket.io.
- Trạng thái bếp: `HOLD -> QUEUED -> COOKING -> READY -> SERVED`; order có thể gửi ở chế độ HOLD để bếp fire course sau.
- Realtime: phát `order.sent`, `orderItem.statusChanged`, `menuItem.availabilityChanged`, `audit.created`.
- 86'd món: `PATCH /api/kitchen/menu-items/:id/availability`, yêu cầu actor role `ADMIN` hoặc `KITCHEN`, có audit.
- Void món: `POST /api/kitchen/order-items/:id/void`, yêu cầu actor role `ADMIN` hoặc `CASHIER`, bắt buộc lý do và audit before/after.
- Priority override: `POST /api/kitchen/order-items/:id/priority`, yêu cầu actor role `ADMIN`, ghi audit và cập nhật priority queue.

## Chức Năng Giai Đoạn 3

- Thanh toán: route web `/payments`, API `POST /api/payments/table-sessions/:id/preview` và `POST /api/payments/table-sessions/:id/pay`.
- Preview hóa đơn theo phiên bàn, bỏ qua món `VOID`, tính VAT/service charge từ `restaurant_settings`.
- Voucher demo: `WELCOME10`, `VIP50K`; manual discount yêu cầu lý do và ghi audit `MANUAL_DISCOUNT`.
- Split bill: `EQUALLY` hoặc `BY_ITEM`, hỗ trợ phương thức thanh toán riêng từng phần và kiểm tra tổng sau làm tròn.
- Checkout đóng phiên bàn, trả bàn về `AVAILABLE`, ghi payment `PAID`, tạo invoice number và phát realtime `payment.paid`.
- Khách hàng vãng lai/thành viên, rating món ăn/dịch vụ, hóa đơn hiển thị dạng print-friendly.

## Chức Năng Giai Đoạn 4

- Quản trị nhân viên: route web `/admin`, API `GET/POST/PATCH /api/employees`, phân quyền ADMIN, khóa/kích hoạt tài khoản dạng soft status.
- Phân quyền: các API quản trị, audit và báo cáo yêu cầu actor role `ADMIN`; chặn role sai ở cả service và UI.
- Audit log: route web `/admin`, API `GET /api/audit-logs`, hiển thị actor, thời gian, lý do, before/after cho void, 86'd, priority, manual discount và thay đổi nhân viên.
- Báo cáo: route web `/reports`, API `GET /api/reports/dashboard`, `revenue`, `menu-items`, `vouchers`, `voids`.
- Dashboard quản lý: doanh thu, bill trung bình, VAT/phí phục vụ, voucher, giảm giá tay, món bán chạy/chậm, void/thất thoát, nhân viên active/inactive.

## Kiểm Tra

```bash
npm run lint
npm test
npm run build
npm run e2e
```

Nếu Docker chưa được cài, các bước API/web/test/build/e2e vẫn chạy được; riêng `db:migrate`, `db:seed` và dữ liệu nghiệp vụ thật cần MySQL live.
