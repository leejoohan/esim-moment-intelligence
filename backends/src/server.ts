import http, { type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';

export interface RequestContext {
  params: Record<string,string>;
  query: Record<string,string>;
  body: Record<string,unknown>;
  headers: IncomingHttpHeaders;
}
export type RequestHandler = (context: RequestContext) => unknown | Promise<unknown>;
interface RouteMatch {
  handler: RequestHandler;
  params: Record<string,string>;
}
type RegisterRoute = (path: string, handler: RequestHandler) => Router;
export interface Router {
  get: RegisterRoute;
  post: RegisterRoute;
  patch: RegisterRoute;
  put: RegisterRoute;
  delete: RegisterRoute;
  match(method: string | undefined, pathname: string): RouteMatch | null;
}
interface RouteDefinition {
  method: string;
  pattern: RegExp;
  params: string[];
  handler: RequestHandler;
}
interface ErrorInfo {
  statusCode?: unknown;
  status?: unknown;
  code?: string;
  name?: string;
  message?: unknown;
}
const errorInfo = (value: unknown): ErrorInfo =>
  value !== null && typeof value === 'object' ? value as ErrorInfo : {};

const DEFAULT_BODY_LIMIT = 1_048_576; // 1 MiB
const LOCAL_ORIGINS = new Set([
  'http://localhost:3000','http://localhost:3001',
  'http://127.0.0.1:3000','http://127.0.0.1:3001',
]);

export function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

function canonicalPath(path: string) {
  const normalized = path.startsWith('/') ? path : '/' + path;
  const apiPath = /^\/api(?:\/|$)/.test(normalized) ? normalized : '/api' + normalized;
  return apiPath.replace(/\/+$/, '') || '/';
}
function compilePath(path: string) {
  const params: string[] = [];
  const regex = canonicalPath(path).split('/').map(segment => {
    if (segment.startsWith(':')) {
      params.push(segment.slice(1));
      return '([^/]+)';
    }
    return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('/');
  return { pattern: new RegExp('^' + regex + '$'), params };
}

/**
 * Minimal asynchronous JSON router. Register routes as
 * router.get('/api/products', async ({ params, query, body }) => object).
 */
export function createRouter(): Router {
  const routes: RouteDefinition[] = [];
  const register = (method: string): RegisterRoute => (path, handler) => {
    if (typeof handler !== 'function') throw new TypeError('Route handler must be a function');
    routes.push({ method, ...compilePath(path), handler });
    return router;
  };
  const router: Router = {
    get: register('GET'),
    post: register('POST'),
    patch: register('PATCH'),
    put: register('PUT'),
    delete: register('DELETE'),
    match(method, pathname) {
      const path = pathname.replace(/\/+$/, '') || '/';
      const all = routes.filter(r => r.method === method)
        .flatMap(route => {
          const match = route.pattern.exec(path);
          return match ? [{ route, match }] : [];
        });
      // Prefer literal paths over equally shaped parameterized paths.
      all.sort((a,b) => a.route.params.length - b.route.params.length);
      if (!all.length) return null;
      const { route, match } = all[0];
      const params: Record<string,string> = {};
      route.params.forEach((name, i) => {
        try { params[name] = decodeURIComponent(match[i+1]); }
        catch { throw httpError(400, 'Invalid URL path'); }
      });
      return { handler: route.handler, params };
    }
  };
  return router;
}

async function readBody(req: IncomingMessage, limit: number): Promise<Record<string,unknown>> {
  if (!['POST','PATCH','PUT','DELETE'].includes(req.method ?? '')) return {};
  let size = 0; const buffers: Buffer[] = [];
  for await (const raw of req) {
    const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw));
    size += chunk.length;
    if (size > limit) throw httpError(413, 'Request body too large');
    buffers.push(chunk);
  }
  if (!size) return {};
  try {
    const body: unknown = JSON.parse(Buffer.concat(buffers).toString('utf8'));
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new Error('Not a JSON object');
    }
    return body as Record<string,unknown>;
  } catch {
    throw httpError(400, 'Request body must be a valid JSON object');
  }
}

// Prisma Decimal#toJSON normally returns strings; replace decimal fields with
// numbers before returning JSON. Preserve dates, arrays and nested data.
function responseValue(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object' && value.constructor?.name === 'Decimal' && 'toNumber' in value && typeof value.toNumber === 'function') return value.toNumber();
  if (Array.isArray(value)) return value.map(responseValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,responseValue(v)]));
  }
  return value;
}
function sendJson(res: ServerResponse, status: number, data: unknown) {
  if (res.writableEnded) return;
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(responseValue(data)));
}
function errorResponse(value: unknown) {
  const error = errorInfo(value);
  let status = Number(error?.statusCode || error?.status);
  if (!Number.isInteger(status) || status < 400 || status > 599) {
    if (error?.code === 'P2025') status = 404;
    else if (error?.code === 'P2002') status = 409;
    else if (['P1000','P1001','P1002','P1008','P1017'].includes(error.code ?? '') || 
             error.name === 'PrismaClientInitializationError') status = 503;
    else status = 500;
  }
  const message = status === 404 && error?.code === 'P2025' ? 'Record not found' :
    status === 409 && error?.code === 'P2002' ? 'Record already exists' :
    status === 503 ? 'Database unavailable; check the MySQL service and DATABASE_URL' :
    status >= 500 ? 'Internal server error' : String(error?.message || 'Invalid request');
  return {status, message};
}

export function createHttpServer(router: Router, {bodyLimit=DEFAULT_BODY_LIMIT, logger=console}: {bodyLimit?: number;logger?: Pick<Console,'error'>}={}) {
  return http.createServer(async (req,res) => {
    const origin = req.headers.origin;
    if (origin && LOCAL_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin',origin);
      res.setHeader('Vary','Origin');
      res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods','GET, POST, PATCH, PUT, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      if (origin && !LOCAL_ORIGINS.has(origin)) return sendJson(res,403,{error:'Origin not allowed'});
      res.writeHead(204); return res.end();
    }
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const match = router.match(req.method,url.pathname);
      if (!match) return sendJson(res,404,{error:'API route not found'});
      const body = await readBody(req,bodyLimit);
      const query = Object.fromEntries(url.searchParams);
      const data = await match.handler({params:match.params,query,body,headers:req.headers});
      sendJson(res,200,data ?? {ok:true});
    } catch (error) {
      const {status,message} = errorResponse(error);
      if (status >= 500) logger.error?.('API request failed:', errorInfo(error).message || error);
      sendJson(res,status,{error:message});
    }
  });
}

export async function bootstrap({port=Number(process.env.PORT || 4000),host=process.env.HOST || '0.0.0.0'}={}) {
  const { prisma } = await import('./db.js');
  const { registerCatalogue } = await import('./catalogue.js');
  const { registerOperations, startFulfilmentWorker, serializeOrder, importMockMarketplaceOrders } = await import('./operations.js');
  const { seedCatalogue } = await import('../prisma/seed-catalogue.js');
  const { registerSystem } = await import('./system.js');
  const router = createRouter();
  router.get('/api/health',async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return {status:'ok',database:'connected',service:'esim-backends',mode:'MOCK'};
    } catch (error) {
      throw httpError(503,'Database unavailable');
    }
  });
  registerCatalogue(router);
  registerOperations(router);
  registerSystem(router,{prisma,serializeOrder,importMockMarketplaceOrders,seedCatalogue});
  const server = createHttpServer(router);
  await new Promise<void>((resolve,reject) => {
    server.once('error',reject);
    server.listen(port,host,resolve);
  });
  const stopWorker = startFulfilmentWorker();
  const address = server.address();
  const listeningPort = typeof address === 'object' && address ? address.port : port;
  console.log(`eSIM backend listening on http://${host}:${listeningPort}/api (mock mode)`);
  let stopping = false;
  const close = async () => {
    if (stopping) return;
    stopping = true;
    if (typeof stopWorker === 'function') stopWorker();
    await new Promise<void>((resolve,reject) => server.close(error => error ? reject(error) : resolve()));
    await prisma.$disconnect();
  };
  return {server,close};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  bootstrap().then(({close}) => {
    const handle = () => close().then(() => process.exit(0)).catch(() => process.exit(1));
    process.once('SIGTERM',handle); process.once('SIGINT',handle);
  }).catch(error => {
    console.error('Failed to start eSIM backend:',errorInfo(error).message || error);
    process.exitCode=1;
  });
}
