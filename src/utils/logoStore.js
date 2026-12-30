import { supabase } from '../lib/supabaseClient';

const TABLE = 'madrasa_logos';

// Returns { ok, row }. ok=false means the answer is unknown (offline, missing table).
export async function fetchRemoteLogo(madrasaId) {
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select('logo_data')
      .eq('madrasa_id', madrasaId)
      .maybeSingle();
    if (error) return { ok: false, row: null };
    return { ok: true, row: data || null };
  } catch {
    return { ok: false, row: null };
  }
}

// logoData=null records a removal. onlyIfMissing never overwrites an existing row.
export async function saveRemoteLogo(madrasaId, logoData, { onlyIfMissing = false } = {}) {
  const { error } = await supabase.from(TABLE).upsert(
    { madrasa_id: madrasaId, logo_data: logoData, updated_at: new Date().toISOString() },
    { onConflict: 'madrasa_id', ignoreDuplicates: onlyIfMissing }
  );
  if (error) throw error;
}
