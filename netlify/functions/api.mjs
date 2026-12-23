import { getStore } from '@netlify/blobs';
import { handle, ApiError } from '../lib/core.mjs';

const KEY = 'copa-2026';
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export default async (req, context) => {
  // Las vistas previas de Netlify usan otros datos, para no pisar la copa real.
  const prod = !context.deploy?.context || context.deploy.context === 'production';
  const blobs = getStore({ name: prod ? 'henschien-cup' : 'henschien-cup-prueba', consistency: 'strong' });
  const store = {
    async read() {
      const r = await blobs.getWithMetadata(KEY, { type: 'json' });
      return r && { data: r.data, etag: r.etag };
    },
    async write(data, etag) {
      const r = await blobs.setJSON(KEY, data, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
      return r.modified;
    },
  };
  try {
    let body = null;
    if (req.method === 'POST') {
      try { body = await req.json(); } catch { throw new ApiError(400, 'Pedido inválido.'); }
    } else if (req.method !== 'GET') throw new ApiError(405, 'Método no permitido.');
    return json(await handle(store, { method: req.method, body }, Netlify.env.get('ADMIN_PIN')));
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'El servidor no pudo guardar. Probá de nuevo.' }, 500);
  }
};

export const config = { path: '/api' };
