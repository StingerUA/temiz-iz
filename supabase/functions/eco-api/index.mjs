import { createApi } from './api.mjs';

// Supabase provides these two server-side environment values to Edge Functions.
// This function validates the bearer token again with Supabase Auth on every request.
const handler = createApi({
  SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  GOOGLE_CLIENT_ID: Deno.env.get('GOOGLE_CLIENT_ID'),
  GOOGLE_CLIENT_SECRET: Deno.env.get('GOOGLE_CLIENT_SECRET'),
  GOOGLE_REFRESH_TOKEN: Deno.env.get('GOOGLE_REFRESH_TOKEN'),
  GOOGLE_FOLDER_ID: Deno.env.get('GOOGLE_FOLDER_ID'),
  EXPERIMENTAL_REPORTS: Deno.env.get('TEMIZ_ENABLE_EXPERIMENTAL_REPORTS'),
});
// Fail closed if this draft is accidentally deployed before production review.
Deno.serve(Deno.env.get('TEMIZ_ENABLE_DRAFT_API') === 'true'
  ? handler
  : () => new Response(JSON.stringify({error:'not_ready'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}}));
