import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import App from '../src/App';

describe('App', () => {
  beforeEach(() => {
    const jsonResponse = (body: unknown) =>
      Promise.resolve({
        ok: true,
        text: () => Promise.resolve(JSON.stringify(body)),
      });

    window.localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.endsWith('/auth/demo-login')) {
          return jsonResponse({
            accessToken: 'demo-token',
            tokenType: 'Bearer',
            expiresIn: '8h',
            user: {
              id: 'demo-cashier',
              username: 'cashier',
              displayName: 'Nhân viên demo',
              role: 'CASHIER',
            },
          });
        }

        if (
          url.endsWith('/tables') ||
          url.endsWith('/menu/items') ||
          url.endsWith('/inventory/ingredients')
        ) {
          return jsonResponse([]);
        }

        return jsonResponse({
          status: 'ok',
          service: 'restaurant-api',
          stage: 'foundation',
          timestamp: new Date().toISOString(),
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('logs into the operations console with a demo role', async () => {
    render(<App />);

    expect(await screen.findByRole('heading', { name: /Đăng nhập vận hành/i })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Đăng nhập/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /^Tổng quan$/i })).toBeInTheDocument();
    });
    expect(screen.getByText('Nhân viên demo')).toBeInTheDocument();
  });
});
