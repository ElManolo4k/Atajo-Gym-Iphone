import { createHash, timingSafeEqual } from 'node:crypto';
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import catalog from './catalog.json';

type Result = APIGatewayProxyStructuredResultV2;

const sha256 = (s: string) => createHash('sha256').update(s).digest();

// Se comparan hashes para que timingSafeEqual reciba buffers del mismo largo.
export function isAuthorized(header: string | undefined, expected: string): boolean {
  if (!expected || !header?.startsWith('Bearer ')) return false;
  return timingSafeEqual(sha256(header.slice('Bearer '.length)), sha256(expected));
}

const json = (statusCode: number, body: unknown, headers: Record<string, string> = {}): Result => ({
  statusCode,
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

export async function route(event: APIGatewayProxyEventV2, expectedToken: string): Promise<Result> {
  if (!isAuthorized(event.headers?.authorization, expectedToken)) {
    return json(401, { error: 'unauthorized' });
  }
  switch (`${event.requestContext.http.method} ${event.rawPath}`) {
    case 'GET /catalog':
      return json(200, catalog, { 'cache-control': 'max-age=300' });
    default:
      return json(404, { error: 'not found' });
  }
}

const ssm = new SSMClient({});
// shortcut: el token se cachea por contenedor; al rotarlo, los contenedores viejos aceptan el anterior hasta reciclarse (redeploy para forzar).
let token: Promise<string> | undefined;

function loadToken(): Promise<string> {
  token ??= ssm
    .send(new GetParameterCommand({ Name: process.env.TOKEN_PARAM, WithDecryption: true }))
    .then((r) => r.Parameter?.Value ?? '')
    .catch((err) => {
      token = undefined; // no cachear el fallo
      throw err;
    });
  return token;
}

export async function handler(event: APIGatewayProxyEventV2): Promise<Result> {
  return route(event, await loadToken());
}
