// Runs on Netlify's production schedule even when both web apps are closed.
export const config = { schedule: '*/10 * * * *' };

export default async function checkKitchenReadiness() {
  const response = await fetch('https://bramarambika-backend.onrender.com/api/health/ready', {
    headers: { 'User-Agent': 'Bramarambika-Netlify-Readiness/1.0', 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(25000)
  });
  if (!response.ok) throw new Error('Kitchen readiness returned HTTP ' + response.status);
  const { ready, database } = await response.json();
  if (!ready || !database?.connected || !database.tableReady) {
    throw new Error('Kitchen database readiness check failed');
  }
  console.info('Render and Supabase are ready');
}
