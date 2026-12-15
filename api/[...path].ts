import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server.ts';

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse): void {
  if (req.url && req.url.startsWith('/api/[...path]')) {
    const parsed = new URL(req.url, 'http://localhost');
    const pathParam = parsed.searchParams.getAll('...path').concat(parsed.searchParams.getAll('path'));
    if (pathParam.length > 0) {
      parsed.searchParams.delete('...path');
      parsed.searchParams.delete('path');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${pathParam.join('/')}${qs ? `?${qs}` : ''}`;
    }
  }
  (app as unknown as (request: IncomingMessage, response: ServerResponse) => void)(req, res);
}
