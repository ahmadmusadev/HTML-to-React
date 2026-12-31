// Closes or reopens one teacher login account. Nothing is deleted.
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
      return reply({ error: 'آپ کو اکاؤنٹ بند کرنے یا کھولنے کا اختیار نہیں ہے۔' }, 403);
    }

    let teacherId = '';
    let disabled: unknown;
    try {
      const body = await req.json();
      teacherId = String(body?.teacherId || '');
      disabled = body?.disabled;
    } catch {
      return reply({ error: 'درخواست درست نہیں ہے۔' }, 400);
    }
    if (!UUID_REGEX.test(teacherId) || typeof disabled !== 'boolean') return reply({ error: 'درخواست درست نہیں ہے۔' }, 400);

    const { data: target } = await admin
      .from('profiles').select('role, madrasa_id').eq('id', teacherId).single();
    const allowed = target?.role === 'teacher' &&
      (caller.role === 'super_admin' ||
        (Boolean(caller.madrasa_id) && target.madrasa_id === caller.madrasa_id));
    if (!allowed) return reply({ error: 'یہ استاد کا اکاؤنٹ آپ کے مدرسے میں نہیں ملا۔' }, 403);

    const { error: updateError } = await admin.auth.admin.updateUserById(teacherId, {
      ban_duration: disabled ? '876000h' : 'none'
    });
    if (updateError) {
      console.error('Account access update failed:', updateError.message);
      return reply({ error: 'محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔' }, 500);
    }
    return reply({ success: true, disabled });
  } catch (err) {
    console.error('set-teacher-access error:', err);
    return reply({ error: 'غیر متوقع خرابی پیش آئی ہے۔' }, 500);
  }
});
