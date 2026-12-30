import React from 'react';
import { render, screen, waitFor, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MadrasaProvider, useMadrasa } from './MadrasaContext';
import { fetchRemoteLogo, saveRemoteLogo } from '../utils/logoStore';

const M = '11111111-1111-4111-8111-111111111111';
const auth = { role: 'admin' };

vi.mock('./AuthContext', () => ({
  useAuth: () => ({ user: auth.user, profile: auth.profile, role: auth.role, loading: false })
}));
vi.mock('../utils/logoStore', () => ({ fetchRemoteLogo: vi.fn(), saveRemoteLogo: vi.fn() }));
vi.mock('../lib/supabaseClient', () => {
  const chain = {};
  ['select', 'eq', 'not', 'order'].forEach((k) => { chain[k] = () => chain; });
  chain.single = () => Promise.resolve({ data: null, error: null });
  chain.maybeSingle = chain.single;
  chain.then = (resolve) => resolve({ data: [], count: 0, error: null });
  return { supabase: { from: () => chain }, isValidUUID: (v) => typeof v === 'string' && v.length === 36 };
});

let ctx;
function Probe() {
  ctx = useMadrasa();
  return <div data-testid="logo">{ctx.activeLogo || 'none'}</div>;
}
const mount = () => render(<MadrasaProvider><Probe /></MadrasaProvider>);
const seed = (value) => localStorage.setItem('hf_madrasa_logos_v1', JSON.stringify({ [M]: value }));
const shown = () => screen.getByTestId('logo').textContent;

describe('Madrasa logo stored on the server', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    auth.role = 'admin';
    auth.user = { id: 'u' };
    auth.profile = { madrasa_id: M };
    saveRemoteLogo.mockResolvedValue();
  });
  afterEach(cleanup);

  it('server row wins over the cache', async () => {
    seed('data:image/png;base64,OLD');
    fetchRemoteLogo.mockResolvedValue({ ok: true, row: { logo_data: 'data:image/png;base64,NEW' } });
    mount();
    await waitFor(() => expect(shown()).toBe('data:image/png;base64,NEW'));
    expect(saveRemoteLogo).not.toHaveBeenCalled();
  });

  it('a removed logo does not come back from the cache', async () => {
    seed('data:image/png;base64,OLD');
    fetchRemoteLogo.mockResolvedValue({ ok: true, row: { logo_data: null } });
    mount();
    await waitFor(() => expect(shown()).toBe('none'));
    expect(saveRemoteLogo).not.toHaveBeenCalled();
  });

  it('admin moves a browser-only logo once, without overwriting', async () => {
    seed('data:image/png;base64,OLD');
    fetchRemoteLogo.mockResolvedValue({ ok: true, row: null });
    mount();
    await waitFor(() => expect(saveRemoteLogo).toHaveBeenCalledWith(M, 'data:image/png;base64,OLD', { onlyIfMissing: true }));
  });

  it('teacher never uploads the cached logo', async () => {
    seed('data:image/png;base64,OLD');
    auth.role = 'teacher';
    fetchRemoteLogo.mockResolvedValue({ ok: true, row: null });
    mount();
    await act(async () => {});
    expect(saveRemoteLogo).not.toHaveBeenCalled();
  });

  it('fetch error keeps the cache', async () => {
    seed('data:image/png;base64,OLD');
    fetchRemoteLogo.mockResolvedValue({ ok: false, row: null });
    mount();
    await act(async () => {});
    expect(shown()).toBe('data:image/png;base64,OLD');
    expect(saveRemoteLogo).not.toHaveBeenCalled();
  });

  it('failed remove or upload keeps the old logo', async () => {
    seed('data:image/png;base64,OLD');
    fetchRemoteLogo.mockResolvedValue({ ok: false, row: null });
    saveRemoteLogo.mockRejectedValue(new Error('x'));
    mount();
    await act(async () => {
      await expect(ctx.removeLogo()).rejects.toThrow('سرور');
      await expect(ctx.uploadLogo(new File(['a'], 'a.png', { type: 'image/png' }))).rejects.toThrow('سرور');
    });
    expect(shown()).toBe('data:image/png;base64,OLD');
  });

  it('successful upload saves to the server and shows the new logo', async () => {
    fetchRemoteLogo.mockResolvedValue({ ok: true, row: null });
    mount();
    await act(async () => {
      await ctx.uploadLogo(new File(['a'], 'a.png', { type: 'image/png' }));
    });
    expect(saveRemoteLogo).toHaveBeenCalledWith(M, expect.stringContaining('data:image/png'));
    expect(shown()).toContain('data:image/png');
  });
});
