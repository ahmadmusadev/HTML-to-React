import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MadrasaProvider, useMadrasa } from './MadrasaContext';
import { supabase } from '../lib/supabaseClient';

const VALID_UUID = '11111111-1111-1111-1111-111111111111';
const CLASS_UUID = '22222222-2222-2222-2222-222222222222';
const OFFLINE_TENANT = 'demo-madrasa-local';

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

function createQueryBuilder(response = { data: [], error: null }) {
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    order: vi.fn(() => builder),
    then: (resolve, reject) => Promise.resolve(response).then(resolve, reject),
    catch: (reject) => Promise.resolve(response).catch(reject)
  };
  return builder;
}

function createUpsertBuilder(response = { data: [], error: null }) {
  const builder = {
    upsert: vi.fn(() => builder),
    select: vi.fn(() => Promise.resolve(response))
  };
  return builder;
}

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } }
      }),
      signOut: vi.fn().mockResolvedValue({ error: null })
    },
    from: vi.fn(() => createQueryBuilder())
  },
  isValidUUID: (str) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)
}));

function TestConsumer({ onReady }) {
  const context = useMadrasa();
  React.useEffect(() => {
    onReady(context);
  }, [context, onReady]);
  return <div>Ready</div>;
}

async function renderContext() {
  let madrasaCtx;
  await act(async () => {
    render(
      <MadrasaProvider>
        <TestConsumer onReady={(ctx) => { madrasaCtx = ctx; }} />
      </MadrasaProvider>
    );
  });
  return madrasaCtx;
}

describe('MadrasaContext exam local cache merge keys', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    supabase.from.mockImplementation(() => createQueryBuilder());
  });

  it('remote exam_miqdar cache keeps a different year/term record and updates same term/year in place', async () => {
    const storageKey = `hf_records_v1_${VALID_UUID}`;
    localStorage.setItem(storageKey, JSON.stringify({
      examMiqdar: [{
        student_id: 'std-1',
        studentId: 'std-1',
        regNo: '101',
        classId: 'cls-1',
        term: 'first',
        year: 2026,
        startPara: 1,
        startRuku: 1,
        endPara: 1,
        endRuku: 10,
        targetRuku: 30
      }]
    }));
    const ctx = await renderContext();

    const returned = {
      id: 'mq-2',
      madrasa_id: VALID_UUID,
      student_id: 'std-1',
      class_id: CLASS_UUID,
      term: 'second',
      year: 2027,
      start_para: 29,
      start_ruku: 1,
      end_para: 29,
      end_ruku: 10,
      target_ruku: 60,
      students: { id: 'std-1', name: 'محمد ابراہیم', roll_number: '101', father_name: '', class_id: CLASS_UUID },
      classes: { id: CLASS_UUID, class_name: 'حفظ اول' }
    };
    const builder = createUpsertBuilder({ data: [returned], error: null });
    supabase.from.mockImplementation((table) => (
      table === 'exam_miqdar' ? builder : createQueryBuilder()
    ));

    await act(async () => {
      await ctx.upsertExamMiqdarToSupabase([{
        student_id: 'std-1',
        class_id: CLASS_UUID,
        term: 'second',
        year: 2027,
        start_para: 29,
        start_ruku: 1,
        end_para: 29,
        end_ruku: 10,
        target_ruku: 60
      }], VALID_UUID);
    });

    expect(builder.upsert).toHaveBeenCalledWith(
      [expect.objectContaining({ student_id: 'std-1', class_id: CLASS_UUID, term: 'second', year: 2027 })],
      { onConflict: 'student_id,term,year' }
    );
    let stored = JSON.parse(localStorage.getItem(storageKey));
    expect(stored.examMiqdar).toHaveLength(2);
    expect(stored.examMiqdar.find((r) => r.term === 'first' && Number(r.year) === 2026).targetRuku).toBe(30);
    expect(stored.examMiqdar.find((r) => r.term === 'second' && Number(r.year) === 2027).targetRuku).toBe(60);

    const updated = { ...returned, target_ruku: 75 };
    builder.select.mockImplementation(() => Promise.resolve({ data: [updated], error: null }));
    await act(async () => {
      await ctx.upsertExamMiqdarToSupabase([{
        student_id: 'std-1',
        class_id: CLASS_UUID,
        term: 'second',
        year: 2027,
        start_para: 29,
        start_ruku: 1,
        end_para: 29,
        end_ruku: 15,
        target_ruku: 75
      }], VALID_UUID);
    });

    stored = JSON.parse(localStorage.getItem(storageKey));
    expect(stored.examMiqdar).toHaveLength(2);
    expect(stored.examMiqdar.find((r) => r.term === 'first' && Number(r.year) === 2026).targetRuku).toBe(30);
    expect(stored.examMiqdar.find((r) => r.term === 'second' && Number(r.year) === 2027).targetRuku).toBe(75);
  });

  it('remote exam_results cache keeps a different year/term record and updates same term/year in place', async () => {
    const storageKey = `hf_records_v1_${VALID_UUID}`;
    localStorage.setItem(storageKey, JSON.stringify({
      examResults: [{
        student_id: 'std-1',
        studentId: 'std-1',
        regNo: '101',
        studentName: 'محمد ابراہیم',
        classId: CLASS_UUID,
        classNm: 'حفظ اول',
        term: 'first',
        year: 2026,
        targetRuku: 100,
        achievedRuku: 20,
        pct: 20
      }]
    }));
    const ctx = await renderContext();

    const returned = {
      id: 'res-2',
      madrasa_id: VALID_UUID,
      student_id: 'std-1',
      class_id: CLASS_UUID,
      term: 'second',
      year: 2027,
      target_ruku: 100,
      achieved_ruku: 30,
      pct: 30,
      students: { id: 'std-1', name: 'محمد ابراہیم', roll_number: '101', father_name: '', class_id: CLASS_UUID },
      classes: { id: CLASS_UUID, class_name: 'حفظ اول' }
    };
    const builder = createUpsertBuilder({ data: [returned], error: null });
    supabase.from.mockImplementation((table) => (
      table === 'exam_results' ? builder : createQueryBuilder()
    ));

    await act(async () => {
      await ctx.upsertExamResultsToSupabase([{
        student_id: 'std-1',
        class_id: CLASS_UUID,
        term: 'second',
        year: 2027,
        target_ruku: 100,
        achieved_ruku: 30,
        pct: 30
      }], VALID_UUID);
    });

    expect(builder.upsert).toHaveBeenCalledWith(
      [expect.objectContaining({ student_id: 'std-1', class_id: CLASS_UUID, term: 'second', year: 2027 })],
      { onConflict: 'student_id,term,year' }
    );
    let stored = JSON.parse(localStorage.getItem(storageKey));
    expect(stored.examResults).toHaveLength(2);
    expect(stored.examResults.find((r) => r.term === 'first' && Number(r.year) === 2026).achievedRuku).toBe(20);
    expect(stored.examResults.find((r) => r.term === 'second' && Number(r.year) === 2027).achievedRuku).toBe(30);

    const updated = { ...returned, achieved_ruku: 45, pct: 45 };
    builder.select.mockImplementation(() => Promise.resolve({ data: [updated], error: null }));
    await act(async () => {
      await ctx.upsertExamResultsToSupabase([{
        student_id: 'std-1',
        class_id: CLASS_UUID,
        term: 'second',
        year: 2027,
        target_ruku: 100,
        achieved_ruku: 45,
        pct: 45
      }], VALID_UUID);
    });

    stored = JSON.parse(localStorage.getItem(storageKey));
    expect(stored.examResults).toHaveLength(2);
    expect(stored.examResults.find((r) => r.term === 'first' && Number(r.year) === 2026).achievedRuku).toBe(20);
    expect(stored.examResults.find((r) => r.term === 'second' && Number(r.year) === 2027).achievedRuku).toBe(45);
  });

  it('local fallback exam_miqdar cache keeps a different year/term record and updates same term/year in place', async () => {
    const storageKey = `hf_records_v1_${OFFLINE_TENANT}`;
    localStorage.setItem(storageKey, JSON.stringify({
      examMiqdar: [{
        student_id: 'std-1',
        studentId: 'std-1',
        regNo: '101',
        classId: 'cls-1',
        term: 'first',
        year: 2026,
        startPara: 1,
        startRuku: 1,
        endPara: 1,
        endRuku: 10,
        targetRuku: 30
      }]
    }));
    const ctx = await renderContext();

    await act(async () => {
      await ctx.upsertExamMiqdarToSupabase([{
        student_id: 'std-1',
        class_id: 'cls-1',
        term: 'second',
        year: 2027,
        start_para: 29,
        start_ruku: 1,
        end_para: 29,
        end_ruku: 10,
        target_ruku: 60
      }], OFFLINE_TENANT);
    });

    let stored = JSON.parse(localStorage.getItem(storageKey));
    expect(stored.examMiqdar).toHaveLength(2);
    expect(stored.examMiqdar.find((r) => r.term === 'first' && Number(r.year) === 2026).targetRuku).toBe(30);
    expect(stored.examMiqdar.find((r) => r.term === 'second' && Number(r.year) === 2027).targetRuku).toBe(60);

    await act(async () => {
      await ctx.upsertExamMiqdarToSupabase([{
        student_id: 'std-1',
        class_id: 'cls-1',
        term: 'second',
        year: 2027,
        start_para: 29,
        start_ruku: 1,
        end_para: 29,
        end_ruku: 15,
        target_ruku: 75
      }], OFFLINE_TENANT);
    });

    stored = JSON.parse(localStorage.getItem(storageKey));
    expect(stored.examMiqdar).toHaveLength(2);
    expect(stored.examMiqdar.find((r) => r.term === 'first' && Number(r.year) === 2026).targetRuku).toBe(30);
    expect(stored.examMiqdar.find((r) => r.term === 'second' && Number(r.year) === 2027).targetRuku).toBe(75);
  });

  it('local fallback exam_results cache keeps a different year/term record and updates same term/year in place', async () => {
    const storageKey = `hf_records_v1_${OFFLINE_TENANT}`;
    localStorage.setItem(storageKey, JSON.stringify({
      examResults: [{
        student_id: 'std-1',
        studentId: 'std-1',
        regNo: '101',
        studentName: 'محمد ابراہیم',
        classId: 'cls-1',
        classNm: 'حفظ اول',
        term: 'first',
        year: 2026,
        targetRuku: 100,
        achievedRuku: 20,
        pct: 20
      }]
    }));
    const ctx = await renderContext();

    await act(async () => {
      await ctx.upsertExamResultsToSupabase([{
        student_id: 'std-1',
        class_id: 'cls-1',
        term: 'second',
        year: 2027,
        target_ruku: 100,
        achieved_ruku: 30,
        pct: 30
      }], OFFLINE_TENANT);
    });

    let stored = JSON.parse(localStorage.getItem(storageKey));
    expect(stored.examResults).toHaveLength(2);
    expect(stored.examResults.find((r) => r.term === 'first' && Number(r.year) === 2026).achievedRuku).toBe(20);
    expect(stored.examResults.find((r) => r.term === 'second' && Number(r.year) === 2027).achievedRuku).toBe(30);

    await act(async () => {
      await ctx.upsertExamResultsToSupabase([{
        student_id: 'std-1',
        class_id: 'cls-1',
        term: 'second',
        year: 2027,
        target_ruku: 100,
        achieved_ruku: 45,
        pct: 45
      }], OFFLINE_TENANT);
    });

    stored = JSON.parse(localStorage.getItem(storageKey));
    expect(stored.examResults).toHaveLength(2);
    expect(stored.examResults.find((r) => r.term === 'first' && Number(r.year) === 2026).achievedRuku).toBe(20);
    expect(stored.examResults.find((r) => r.term === 'second' && Number(r.year) === 2027).achievedRuku).toBe(45);
  });
});
