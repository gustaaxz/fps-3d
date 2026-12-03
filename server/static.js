/**
 * Minimal dependency-free static file server.
 * Serves the client from /client and the shared modules from /shared so the
 * browser can import the exact same arena + math code the server uses.
 */

import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

/** Resolves a URL path to a file on disk, or null when it escapes the root. */
function resolveFile(urlPath) {
  let clean = decodeURIComponent(urlPath.split('?')[0].split('#')[0]);
  if (clean === '/' || clean === '') clean = '/client/index.html';
  if (clean.startsWith('/vendor/three.module.js')) {
    return join(ROOT, 'node_modules', 'three', 'build', 'three.module.js');
  }
  const normalized = normalize(clean).replace(/^([/\\])+/, '');
  const full = join(ROOT, normalized);
  if (!full.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) return null;
  return full;
}

function tryFile(path) {
  try {
    const stat = statSync(path);
    return stat.isFile() ? stat : null;
  } catch {
    return null;
  }
}

export function serveStatic(req, res) {
  const file = resolveFile(req.url || '/');
  const stat = file ? tryFile(file) : null;

  if (!file || !stat) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return true;
  }

  const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, {
    'content-type': type,
    'content-length': stat.size,
    'cache-control': 'no-cache',
  });

  if (req.method === 'HEAD') {
    res.end();
    return true;
  }

  createReadStream(file).pipe(res);
  return true;
}
