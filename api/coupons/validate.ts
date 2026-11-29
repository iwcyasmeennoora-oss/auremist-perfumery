import {
  validateCouponFromSupabase,
} from '../../server/supabaseServer.js';
import {
  readJsonBody,
  sendJson,
  type VercelRequest,
  type VercelResponse,
} from '../_vercelHelper.js';

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, message: 'Method not allowed.' });
    return;
  }

  try {
    const body = await readJsonBody<{
      code?: string;
      itemSubtotal?: number;
    }>(req);

    const code = typeof body.code === 'string' ? body.code : '';
    const itemSubtotal = Math.max(0, Number(body.itemSubtotal ?? 0));

    if (!code.trim()) {
      sendJson(res, 400, {
        ok: false,
        message: 'Please enter a coupon code before applying.',
      });
      return;
    }

    const result = await validateCouponFromSupabase(code, itemSubtotal);
    if (!result.ok) {
      sendJson(res, result.statusCode, {
        ok: false,
        message: result.message,
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      coupon: result.coupon,
      discountAmountPkr: result.discountAmountPkr,
    });
  } catch (error) {
    sendJson(res, 400, {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : 'Unable to validate coupon code.',
    });
  }
}
