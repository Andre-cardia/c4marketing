import { handle } from './handler.ts';

Deno.serve(request => handle(request, {
    url: Deno.env.get('SUPABASE_URL') ?? '',
    anon: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    key: Deno.env.get('CALCOM_API_KEY') ?? '',
}));
