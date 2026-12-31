// Sets a new generated password for one teacher login account.
// Kept in a single file so it can be deployed from the Supabase dashboard editor.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });

// Unbiased random integer in [0, max)
const randomIndex = (max: number) => {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return buf[0] % max;
};

const generatePassword = (length = 12) => {
  // Look-alike characters (0 O 1 l I) are left out because the password is retyped by hand.
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '@#$%&*?'];
  const all = sets.join('');
  const chars = sets.map((set) => set[randomIndex(set.length)]);
  while (chars.length < length) chars.push(all[randomIndex(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return reply({ error: 'درخواست درست نہیں ہے۔' }, 405);

  try {
    const url = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!url || !serviceKey) return reply({ error: 'سرور کی ترتیبات میں کمی ہے۔' }, 500);

    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    if (!token) return reply({ error: 'لاگ ان درکار ہے۔' }, 401);

    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: { user }, error: authError } = await admin.auth.getUser(token);
    if (authError || !user) return reply({ error: 'آپ کا سیشن ختم ہو چکا ہے۔ دوبارہ لاگ ان کریں۔' }, 401);

    const { data: caller } = await admin
      .from('profiles').select('role, madrasa_id').eq('id', user.id).single();
    if (!caller || !['admin', 'super_admin'].includes(caller.role)) {
      return reply({ error: 'آپ کو پاس ورڈ بدلنے کا اختیار نہیں ہے۔' }, 403);
    }

    let teacherId = '';
    try {
      teacherId = String((await req.json())?.teacherId || '');
    } catch {
      return reply({ error: 'درخواست درست نہیں ہے۔' }, 400);
    }
    if (!UUID_REGEX.test(teacherId)) return reply({ error: 'درخواست درست نہیں ہے۔' }, 400);

    const { data: target } = await admin
      .from('profiles').select('role, madrasa_id').eq('id', teacherId).single();
    const allowed = target?.role === 'teacher' &&
      (caller.role === 'super_admin' ||
        (Boolean(caller.madrasa_id) && target.madrasa_id === caller.madrasa_id));
    if (!allowed) return reply({ error: 'یہ استاد کا اکاؤنٹ آپ کے مدرسے میں نہیں ملا۔' }, 403);

    const password = generatePassword();
    const { error: updateError } = await admin.auth.admin.updateUserById(teacherId, { password });
    if (updateError) {
      console.error('Password update failed:', updateError.message);
      return reply({ error: 'پاس ورڈ تبدیل نہیں ہو سکا۔ دوبارہ کوشش کریں۔' }, 500);
    }
    return reply({ success: true, password });
  } catch (err) {
    console.error('reset-teacher-password error:', err);
    return reply({ error: 'غیر متوقع خرابی پیش آئی ہے۔' }, 500);
  }
});
