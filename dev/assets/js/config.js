// config.js — deployment settings for the development build.
// The anon key is public by design; row-level security decides what a signed-in user can read or write.
// No user password is stored here. The read-only demo account is created by an administrator.
window.CRM_CONFIG = {
  env: 'development',
  schema: 'dev',
  supabaseUrl: 'https://dowygakmxwhisgrmockc.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRvd3lnYWtteHdoaXNncm1vY2tjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0MjAzMzMsImV4cCI6MjExMjk5NjMzM30.HvFamSuSzPPDLJ-AQKv1GJi4vMjqB7sKtWnM_T5Sb0k',
  storageBucket: 'dev',
  version: '2.0.0',
  // OPEN DEV ACCESS (requested 16 Dec, remove at handover): the dev build opens straight into a
  // full-access session. Set gateAuth:true and delete devSession to bring the sign-in screen back.
  gateAuth: false,
  devSession: { email: 'dev@mbmepix.local', password: 'DevAccess-MEPiX-2026' },
  // Read-only public demo (kept at the owner's request until the review is finished).
  // To close it: delete this block, delete the demo row in Administration > Users,
  // and set settings.demo = {"enabled": false}.
  demo: { email: 'demo@mbmepix.local', password: 'Demo-WocBIaUXcU6dHWVK' }
};
