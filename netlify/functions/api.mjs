import { getDatabase } from '@netlify/database';
import { handle, ApiError } from '../lib/core.mjs';
import { pgStore } from '../lib/store.mjs';

let store;
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

export default async (req) => {
  try {
    let body = null;
    if (req.method === 'POST') {
      try { body = await req.json(); } catch { throw new ApiError(400, 'Pedido inválido.'); }
    } else if (req.method !== 'GET') throw new ApiError(405, 'Método no permitido.');
    store ??= pgStore(getDatabase().pool);
    return json(await handle(store, { method: req.method, body, key: req.headers.get('x-clave') }, Netlify.env.get('ADMIN_PIN')));
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'El servidor no pudo guardar. Probá de nuevo.' }, 500);
  }
};

export const config = { path: '/api' };
