import { execSync } from 'node:child_process';

import { expect, test, type Page } from '@playwright/test';

const databaseUrl =
  process.env.DATABASE_URL ??
  'mysql://restaurant_app:restaurant_app_password@127.0.0.1:3306/restaurant_db';

test.beforeEach(() => {
  execSync('npm run db:seed', {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
});

async function login(page: Page, role: 'CASHIER' | 'ADMIN' = 'CASHIER') {
  await page.goto('/');
  await page.getByLabel('Cổng vào').selectOption(role);
  await page.getByRole('button', { name: /^Đăng nhập$/i }).click();
}

test('demo login opens the operations dashboard', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: /Đăng nhập vận hành/i })).toBeVisible();
  await page.getByRole('button', { name: /^Đăng nhập$/i }).click();
  await expect(page.getByRole('heading', { name: /^Tổng quan$/i })).toBeVisible();
  await expect.poll(async () => page.locator('header').boundingBox()).toMatchObject({ y: 0 });
  await expect(page.getByText('Nhân viên demo', { exact: true })).toBeVisible();
  await expect(page.locator('nav').getByRole('link', { name: /Bếp/i })).toHaveCount(0);
  await page.locator('nav').getByRole('link', { name: 'Thanh toán', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Thanh toán$/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Checkout/i })).toBeVisible();
  await page.locator('nav').getByRole('link', { name: 'Báo cáo', exact: true }).click();
  await expect(page.locator('h1', { hasText: /^Báo cáo$/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Báo cáo vận hành/i })).toBeVisible();
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: /^Tổng quan$/i })).toBeVisible();
  await page.getByRole('button', { name: /Đăng xuất/i }).click();

  await login(page, 'ADMIN');
  await expect(page.getByText('Quản lý demo', { exact: true })).toBeVisible();
  await expect(page.locator('nav').getByRole('link', { name: 'Order', exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.locator('nav').getByRole('link', { name: 'Thanh toán', exact: true }),
  ).toHaveCount(0);
  await page.locator('nav').getByRole('link', { name: 'Bếp', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Bếp$/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Hàng bếp realtime/i })).toBeVisible();
  await expect(page.getByText('Tự động đang chạy')).toBeVisible();
  await page.locator('nav').getByRole('link', { name: 'Mở rộng', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Mở rộng$/i })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Mở rộng vận hành/i })).toBeVisible();
});

test('employee can order by table and open the payment bill', async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => undefined;
  });

  await login(page);
  await page.locator('nav').getByRole('link', { name: 'Order', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Order theo bàn/i })).toBeVisible();

  await page.getByRole('button', { name: /Bàn 08/i }).click();
  await expect(page.getByRole('heading', { name: /Menu bàn 08/i })).toBeVisible();

  const friedRice = page.locator('article').filter({ hasText: 'Cơm chiên nhà hàng' }).first();
  await expect(friedRice.getByText('Bestseller')).toBeVisible();
  await friedRice.getByRole('button', { name: /Chọn món/i }).click();
  await page.getByLabel(/Tăng số lượng/i).click();
  await page.getByLabel(/Thêm trứng/i).check();
  await page.getByRole('button', { name: /Thêm vào order/i }).click();

  await expect(page.getByRole('heading', { name: /Kiểm tra order/i })).toBeVisible();
  await expect(page.getByText('Cơm chiên nhà hàng').last()).toBeVisible();
  await expect(page.getByText(/x2/).first()).toBeVisible();

  await page.getByRole('button', { name: /Xóa đơn/i }).click();
  await expect(page.getByText(/Đã xóa đơn/i)).toBeVisible();
  await friedRice.getByRole('button', { name: /Chọn món/i }).click();
  await page.getByRole('button', { name: /Thêm vào order/i }).click();
  await expect(page.getByRole('heading', { name: /Kiểm tra order/i })).toBeVisible();

  await page.getByRole('button', { name: /In tạm & gửi bếp/i }).click();
  await expect(page.getByRole('heading', { name: /Hoàn thành order/i })).toBeVisible();
  await expect(page.getByText(/Order đã được gửi vào hàng đợi bếp/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /Xóa/i }).first()).toBeDisabled();

  await page.locator('nav').getByRole('link', { name: 'Thanh toán', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Thanh toán$/i })).toBeVisible();
  await page.getByRole('button', { name: /Bàn 08/i }).click();
  await expect(page.getByText('Bill bàn 08')).toBeVisible();
  await expect(page.getByText('Cơm chiên nhà hàng')).toBeVisible();
  await expect(page.getByText('Phải thu')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Thanh toán$/i })).toBeEnabled();
});
