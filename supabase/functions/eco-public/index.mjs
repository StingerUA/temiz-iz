import {createPublicImageHandler} from './handler.mjs';
const handler=createPublicImageHandler({
 SUPABASE_URL:Deno.env.get('SUPABASE_URL'),
 SUPABASE_SERVICE_ROLE_KEY:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
 GOOGLE_CLIENT_ID:Deno.env.get('GOOGLE_CLIENT_ID'),
 GOOGLE_CLIENT_SECRET:Deno.env.get('GOOGLE_CLIENT_SECRET'),
 GOOGLE_REFRESH_TOKEN:Deno.env.get('GOOGLE_REFRESH_TOKEN'),
 GOOGLE_FOLDER_ID:Deno.env.get('GOOGLE_FOLDER_ID')
});
Deno.serve(handler);
