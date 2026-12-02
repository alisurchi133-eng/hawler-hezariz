import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

const app = initializeApp({
  apiKey: 'AIzaSyCdj2s2WbMqxE9ncWm3iO3irFrErLiiG7Y',
  authDomain: 'hawler-hezariz-ea338.firebaseapp.com',
  projectId: 'hawler-hezariz-ea338',
});
const auth = getAuth(app);
const origin = 'https://shaband-api.alisurchi133.workers.dev';
const base = origin + '/api/swiss/live';

export async function swissReady() {
  try {
    const response = await fetch(origin + '/health', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    return response.ok && (await response.json()).swissTablesReady === true;
  } catch {
    return false;
  }
}
export const watchUser = callback => onAuthStateChanged(auth, user => callback(
  user?.emailVerified && !user.isAnonymous ? user : null,
));
export const $ = id => document.getElementById(id);
export const signInMessage = 'لە پرۆفایل بە ئەکاونتێکی پشتڕاستکراوە بچۆ ژوورەوە.';

export async function swiss(path, input) {
  if (!auth.currentUser) throw Error(signInMessage);
  const headers = { Authorization: 'Bearer ' + await auth.currentUser.getIdToken() };
  const init = { headers, cache: 'no-store', signal: AbortSignal.timeout(10000) };
  if (input !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.method = 'POST';
    init.body = JSON.stringify(input);
  }
  const response = await fetch(base + path, init);
  const data = await response.json();
  if (!response.ok) throw Object.assign(Error(data.error), { status: response.status });
  return data;
}

export function clock(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
