// config.js — deployment settings for the production build.
// The anon key is public by design; row-level security decides what a signed-in user can read or write.
// No user password is stored here. The read-only demo account is created by an administrator.
window.CRM_CONFIG = {
  env: 'production',
  schema: 'public',
  supabaseUrl: 'https://dowygakmxwhisgrmockc.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRvd3lnYWtteHdoaXNncm1vY2tjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0MjAzMzMsImV4cCI6MjExMjk5NjMzM30.HvFamSuSzPPDLJ-AQKv1GJi4vMjqB7sKtWnM_T5Sb0k',
  storageBucket: 'attachments',
  version: '2.0.0',
  // Real sign-in only. No session or password is stored in this file.
  gateAuth: true,
};
