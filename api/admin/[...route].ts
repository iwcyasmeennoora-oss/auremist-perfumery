import { dispatchAdminApiRequest } from '../../server/supabaseAdmin.js';
import {
  applyCookies,
  isHttpsRequest,
  readJsonBody,
  sendJson,
  type VercelRequest,
  type VercelResponse,
} from '../_vercelHelper.js';

function resolveAdminSubPath(req: VercelRequest): string {
  const routeParam = req.query?.route;
  if (Array.isArray(routeParam) && routeParam.length > 0) {
    return routeParam.join('/');
  }
  if (typeof routeParam === 'string' && routeParam.trim()) {
    return routeParam.replace(/^\/+/, '');
  }
  const urlPath = (req.url || '/api/admin').split('?')[0];
  const match = urlPath.match(/\/api\/admin\/?(.*)$/);
  return match?.[1] ?? '';
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
) {
  try {
    const method = (req.method || 'GET').toUpperCase();
    const body =
      method === 'GET' || method === 'HEAD'
        ? {}
        : await readJsonBody<Record<string, unknown>>(req);

    const subPath = resolveAdminSubPath(req);
    const result = await dispatchAdminApiRequest({
      method,
      subPath,
      headers: req.headers,
      body,
      isHttps: isHttpsRequest(req),
    });

    applyCookies(res, result.cookies);
    sendJson(res, result.statusCode, result.payload);
  } catch (error) {
    sendJson(res, 500, {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : 'Unexpected admin API server error.',
    });
  }
}
