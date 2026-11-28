import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { digest, fail, Problem } from './common.mjs';
import { makeService } from './service.mjs';

const eq = (a, b) => timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
async function body(req) {
  if (!req.headers['content-type']?.startsWith('application/json'))
    fail(415, 'json_required', 'Send application/json.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) fail(413, 'body_too_large', 'Request exceeds 8 KiB.');
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    fail(400, 'invalid_json', 'Invalid JSON.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    fail(400, 'invalid_body', 'Expected a JSON object.');
  return value;
}
export function createApi({ env = process.env, service = makeService(env) } = {}) {
  const token = env.FLAGJANITOR_API_TOKEN;
  if (
    (env.FLAGSMITH_MANAGEMENT_TOKEN ||
      env.OPENAI_API_KEY ||
      env.FLAGJANITOR_MODEL_BASE ||
      env.GITHUB_READ_TOKEN ||
      env.FLAGJANITOR_REPOS) &&
    !token
  )
    fail(500, 'config', 'Set FLAGJANITOR_API_TOKEN for configured integrations.');
  const server = http.createServer(async (req, res) => {
    function send(status, data) {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(JSON.stringify(data));
    }
    try {
      if (!token && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || ''))
        fail(403, 'host', 'Use loopback for the local demo.');
      if (req.headers.origin)
        fail(403, 'server_only', 'Call this API through your dashboard server.');
      if (token && !eq(req.headers.authorization ?? '', 'Bearer ' + token))
        fail(401, 'unauthorized', 'Missing or invalid API token.');
      const url = new URL(req.url, 'http://localhost');
      const route = url.pathname
        .split('/')
        .filter(Boolean)
        .map((x) => decodeURIComponent(x));
      if (route.shift() !== 'v1') fail(404, 'route', 'Unknown route.');
      const [resource, id, part, key, operation] = route;
      const get = req.method === 'GET',
        post = req.method === 'POST';
      const mode = url.searchParams.get('mode') ?? 'demo';
      if (!['demo', 'live'].includes(mode)) fail(400, 'bad_mode', 'Choose demo or live.');
      if (get && route.length === 1) {
        if (resource === 'connections') return send(200, service.connections());
        if (resource === 'projects') return send(200, { projects: await service.projects(mode) });
        if (resource === 'environments')
          return send(200, { environments: await service.environments(mode) });
      }
      if (resource === 'scans') {
        if (post && route.length === 1) {
          const input = await body(req);
          if (Object.keys(input).some((k) => !['mode', 'repository'].includes(k)))
            fail(400, 'invalid_body', 'Only mode and repository can be specified.');
          return send(201, await service.start(input));
        }
        if (get && route.length === 2) return send(200, service.scan(id));
        if (get && route.length === 3 && part === 'findings')
          return send(200, { findings: service.findings(id) });
        if (get && route.length === 3 && part === 'events')
          return send(200, { events: service.events(id) });
        if (get && route.length === 4 && part === 'findings')
          return send(200, await service.inspect(id, key));
        if (post && route.length === 5 && part === 'findings' && operation === 'proposal')
          return send(200, await service.propose(id, key));
        if (post && route.length === 5 && part === 'proposals' && operation === 'validate')
          return send(200, await service.validate(id, key));
      }
      fail(404, 'route', 'Unknown route or method.');
    } catch (e) {
      if (e instanceof URIError)
        return send(400, { error: { code: 'invalid_path', message: 'Invalid path encoding.' } });
      if (e instanceof Problem)
        return send(e.status, { error: { code: e.code, message: e.message, details: e.details } });
      send(500, { error: { code: 'internal_error', message: 'Unexpected internal error.' } });
    }
  });
  server.requestTimeout = 30000;
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 4317);
  createApi().listen(port, '127.0.0.1', () =>
    console.log('FlagJanitor API listening on http://127.0.0.1:' + port + '/v1/connections'),
  );
}
