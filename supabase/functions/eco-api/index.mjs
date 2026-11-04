import { createApi } from './api.mjs';

// Supabase provides these two server-side environment values to Edge Functions.
// This function validates the bearer token again with Supabase Auth on every request.
// A project administrator can pause the pilot without changing the application code.
const pilotEnabled = Deno.env.get('TEMIZ_PAUSE_PILOT') !== 'true';
const handler = createApi({
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  GOOGLE_CLIENT_ID: Deno.env.get('GOOGLE_CLIENT_ID'),
  GOOGLE_CLIENT_SECRET: Deno.env.get('GOOGLE_CLIENT_SECRET'),
  GOOGLE_REFRESH_TOKEN: Deno.env.get('GOOGLE_REFRESH_TOKEN'),
  GOOGLE_FOLDER_ID: Deno.env.get('GOOGLE_FOLDER_ID'),
  // The project owner can moderate once their email-confirmed account creates a profile.
  INITIAL_ADMIN_EMAIL: Deno.env.get('TEMIZ_INITIAL_ADMIN_EMAIL') || 'idrisalbayrak10@gmail.com',
  EXPERIMENTAL_REPORTS: pilotEnabled ? 'true' : 'false',
});
Deno.serve(pilotEnabled
  ? handler
  : () => new Response(JSON.stringify({error:'not_ready'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}));
