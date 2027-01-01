import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';
import { MadrasaProvider, useMadrasa } from './MadrasaContext';

const MADRASA_ID = '11111111-1111-4111-8111-111111111111';
const MADRASA_ROW = {
  id: MADRASA_ID,
  name: 'جامعہ حفظ',
  plan_name: 'pro',
  max_students: 50
};

const auth = {
  profile: null,
  user: null,
  role: null,
  loading: false
};

vi.mock('./AuthContext', () => ({
  useAuth: () => ({
    profile: auth.profile,
    user: auth.user,
    role: auth.role,
    loading: auth.loading
  })
}));

vi.mock('../utils/syncQueue', () => ({
  enqueueWrite: vi.fn(),
  getQueue: vi.fn(() => []),
  isNetworkError: vi.fn(() => false),
  flushQueue: vi.fn().mockResolvedValue({ processed: 0, remaining: 0 }),
  subscribeSyncQueue: vi.fn(() => () => {}),
  SYNC_QUEUE_STORAGE_KEY: 'hf_offline_sync_queue_v1'
}));

vi.mock('../utils/logoStore', () => ({
  fetchRemoteLogo: vi.fn().mockResolvedValue({ ok: true, row: null }),
  saveRemoteLogo: vi.fn().mockResolvedValue()
}));

let madrasaQueryCount = 0;
let madrasaSingleHandler;

function createStudentsBuilder() {
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    not: vi.fn(() => builder),
    then: (resolve, reject) => Promise.resolve({ count: 3, error: null }).then(resolve, reject),
    catch: (reject) => Promise.resolve({ count: 3, error: null }).catch(reject)
  };
  return builder;
}

function createMadrasaBuilder() {
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    single: vi.fn(() => madrasaSingleHandler()),
    then: (resolve, reject) => madrasaSingleHandler().then(resolve, reject),
    catch: (reject) => madrasaSingleHandler().catch(reject)
  };
  return builder;
}

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } }
      })
    },
    from: vi.fn((table) => {
      if (table === 'madrasas') {
        madrasaQueryCount += 1;
        return createMadrasaBuilder();
      }
      if (table === 'students') return createStudentsBuilder();
      return createStudentsBuilder();
    })
  },
  isValidUUID: (str) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)
}));

function Probe({ onRender }) {
  const context = useMadrasa();
  onRender(context);
  return (
    <div data-testid="state">{context.madrasaLoading ? 'loading' : 'ready'}</div>
  );
}

describe('MadrasaContext stable user id dependency', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    madrasaQueryCount = 0;
    madrasaSingleHandler = () => Promise.resolve({ data: MADRASA_ROW, error: null });
    auth.profile = { madrasa_id: MADRASA_ID, role: 'admin' };
    auth.user = { id: 'user-1', email: 'first@example.com' };
    auth.role = 'admin';
    auth.loading = false;
  });

  afterEach(() => {
    cleanup();
  });

  it('does not refetch the madrasa or set madrasaLoading when a new user object has the same id', async () => {
    const loadingHistory = [];
    const renderTree = () => (
      <MadrasaProvider>
        <Probe onRender={(ctx) => loadingHistory.push(ctx.madrasaLoading)} />
      </MadrasaProvider>
    );

    const { rerender } = render(renderTree());
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(madrasaQueryCount).toBe(1);
    expect(screen.getByTestId('state').textContent).toBe('ready');
    expect(loadingHistory[loadingHistory.length - 1]).toBe(false);

    const historyBefore = loadingHistory.length;

    // Simulates a fresh user/profile object from Supabase auth events with the same ids
    auth.user = { ...auth.user };
    auth.profile = { ...auth.profile };

    await act(async () => {
      rerender(renderTree());
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(madrasaQueryCount).toBe(1);
    expect(loadingHistory.slice(historyBefore)).not.toContain(true);
    expect(screen.getByTestId('state').textContent).toBe('ready');
  });

  it('refetches the madrasa and sets madrasaLoading when the user id changes', async () => {
    const loadingHistory = [];
    const renderTree = () => (
      <MadrasaProvider>
        <Probe onRender={(ctx) => loadingHistory.push(ctx.madrasaLoading)} />
      </MadrasaProvider>
    );

    const { rerender } = render(renderTree());
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(madrasaQueryCount).toBe(1);
    expect(screen.getByTestId('state').textContent).toBe('ready');

    let resolveMadrasaFetch;
    madrasaSingleHandler = () => new Promise((resolve) => {
      resolveMadrasaFetch = resolve;
    });

    auth.user = { id: 'user-2', email: 'second@example.com' };

    await act(async () => {
      rerender(renderTree());
      await Promise.resolve();
    });

    expect(madrasaQueryCount).toBe(2);
    expect(screen.getByTestId('state').textContent).toBe('loading');
    expect(loadingHistory[loadingHistory.length - 1]).toBe(true);

    await act(async () => {
      resolveMadrasaFetch({ data: MADRASA_ROW, error: null });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId('state').textContent).toBe('ready');
    expect(loadingHistory[loadingHistory.length - 1]).toBe(false);
  });
});
