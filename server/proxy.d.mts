import type { IncomingMessage, ServerResponse } from 'node:http';

export function handleProxyHttp(req: IncomingMessage, res: ServerResponse): Promise<boolean>;
