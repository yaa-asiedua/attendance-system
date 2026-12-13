// Shared database settings, read from backend/.env.
import 'dotenv/config';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Where the built-in database keeps its files. */
export const DATA_DIR = path.join(backendDir, '.pgdata');

export const embeddedEnabled = () => (process.env.USE_EMBEDDED_DB ?? 'true').toLowerCase() === 'true';

export function connectionDetails() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL is missing. Copy backend/.env.example to backend/.env first.');
  const u = new URL(raw);
  return {
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    port: Number(u.port || 5432),
    database: u.pathname.replace(/^\//, ''),
  };
}

/** True if something is answering on this port on this computer. */
export function portInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host: '127.0.0.1' });
    sock.once('connect', () => { sock.destroy(); resolve(true); });
    sock.once('error', () => resolve(false));
  });
}
