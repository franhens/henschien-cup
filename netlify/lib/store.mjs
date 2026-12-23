import { initial } from './core.mjs';

const ID = 'copa-2026';

export const pgStore = (pool) => ({
  async read() {
    const { rows } = await pool.query('SELECT data FROM copa WHERE id = $1', [ID]);
    return rows[0]?.data ?? null;
  },
  async update(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('INSERT INTO copa (id, data) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING', [ID, JSON.stringify(initial())]);
      const { rows } = await client.query('SELECT data FROM copa WHERE id = $1 FOR UPDATE', [ID]);
      const state = rows[0].data;
      const before = JSON.stringify(state);
      const out = fn(state);
      const after = JSON.stringify(state);
      if (after !== before) await client.query('UPDATE copa SET data = $2, updated_at = now() WHERE id = $1', [ID, after]);
      await client.query('COMMIT');
      return out;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  },
});
