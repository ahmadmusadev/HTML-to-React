import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MadrasaProvider, useMadrasa } from './MadrasaContext';
import { supabase } from '../lib/supabaseClient';

const VALID_UUID = '11111111-1111-1111-1111-111111111111';
const LOCAL_ID = 'demo-local-madrasa';

vi.mock('./AuthContext', () => ({
  useAuth: vi.fn(() => ({
    profile: null,
    user: null,
    role: null,
    loading: false
  }))
}));

vi.mock('../utils/syncQueue', () => ({
  enqueueWrite: vi.fn(),
  getQueue: vi.fn(() => []),
  isNetworkError: vi.fn(() => false),
  flushQueue: vi.fn().mockResolvedValue({ processed: 0, remaining: 0 }),
  subscribeSyncQueue: vi.fn(() => () => {}),
  SYNC_QUEUE_STORAGE_KEY: 'hf_offline_sync_queue_v1'
}));

function createBuilder(response) {
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    not: vi.fn(() => builder),
    single: vi.fn(() => Promise.resolve(response)),
    then: (onFulfilled, onRejected) => Promise.resolve(response).then(onFulfilled, onRejected),
    catch: (onRejected) => Promise.resolve(response).catch(onRejected)
  };
  return builder;
}

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    from: vi.fn()
  },
  isValidUUID: (str) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)
}));

function TestConsumer({ onReady }) {
  const context = useMadrasa();
  React.useEffect(() => {
    if (onReady) onReady(context);
  }, [context, onReady]);
  return <div>Ready</div>;
}

describe('MadrasaContext Student Seat Quota Counting', () => {
  let madrasaCtx;

  beforeEach(async () => {
    localStorage.clear();
    vi.clearAllMocks();

    await act(async () => {
      render(
        <MadrasaProvider>
          <TestConsumer onReady={(ctx) => { madrasaCtx = ctx; }} />
        </MadrasaProvider>
      );
    });
  });

  it('fetchActiveStudentsCount excludes left, withdrawn and graduated in the Supabase query', async () => {
    const studentsBuilder = createBuilder({ count: 4, error: null });
    supabase.from.mockReturnValue(studentsBuilder);

    let count;
    await act(async () => {
      count = await madrasaCtx.fetchActiveStudentsCount(VALID_UUID);
    });

    expect(count).toBe(4);
    expect(supabase.from).toHaveBeenCalledWith('students');
    expect(studentsBuilder.not).toHaveBeenCalledWith(
      'status',
      'in',
      '("left","withdrawn","graduated")'
    );
  });

  it('fetchActiveStudentsCount excludes graduated/left/withdrawn and locally withdrawn records from local fallback', async () => {
    localStorage.setItem(`hf_records_v1_${LOCAL_ID}`, JSON.stringify({
      records: [
        { id: '1', status: 'active' },
        { id: '2', status: 'inactive' },
        { id: '3', status: 'graduated' },
        { id: '4', status: 'left' },
        { id: '5', status: 'withdrawn' },
        { id: '6', status: 'active', isWithdrawn: true }
      ]
    }));

    let count;
    await act(async () => {
      count = await madrasaCtx.fetchActiveStudentsCount(LOCAL_ID);
    });

    expect(count).toBe(2);
  });

  it('checkStudentQuota uses the same excluded statuses in its live count', async () => {
    const madrasasBuilder = createBuilder({
      data: { id: VALID_UUID, max_students: 5, plan_name: 'free_maktab' },
      error: null
    });
    const studentsBuilder = createBuilder({ count: 3, error: null });

    supabase.from.mockImplementation((table) => (
      table === 'madrasas' ? madrasasBuilder : studentsBuilder
    ));

    let quota;
    await act(async () => {
      quota = await madrasaCtx.checkStudentQuota(2, VALID_UUID);
    });

    expect(studentsBuilder.not).toHaveBeenCalledWith(
      'status',
      'in',
      '("left","withdrawn","graduated")'
    );
    expect(quota.currentCount).toBe(3);
    expect(quota.remaining).toBe(2);
    expect(quota.allowed).toBe(true);

    let disallowed;
    await act(async () => {
      disallowed = await madrasaCtx.checkStudentQuota(3, VALID_UUID);
    });
    expect(disallowed.allowed).toBe(false);
    expect(disallowed.message).toContain('منظور شدہ حد (5 طلباء)');
  });

  it('checkStudentQuota local fallback ignores graduated, left, withdrawn and locally withdrawn records', async () => {
    localStorage.setItem(`hf_records_v1_${LOCAL_ID}`, JSON.stringify({
      records: [
        { id: '1', status: 'active' },
        { id: '2', status: 'active' },
        { id: '3', status: 'graduated' },
        { id: '4', status: 'left' },
        { id: '5', status: 'withdrawn' },
        { id: '6', status: 'active', isWithdrawn: true }
      ]
    }));

    let quota;
    await act(async () => {
      quota = await madrasaCtx.checkStudentQuota(1, LOCAL_ID);
    });

    expect(quota.currentCount).toBe(2);
    expect(quota.allowed).toBe(true);
    expect(quota.remaining).toBe(48);
  });
});
