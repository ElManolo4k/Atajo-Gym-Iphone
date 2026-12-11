import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DeleteCommand, DynamoDBDocumentClient, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import catalog from './catalog.json';
import { muscleOf, validateSet, type SetItem } from './sets';
import { addDays, localDate, mondayOf, weeklyReport, type StoredSet } from './report';
import { renderReportPdf } from './pdf';

type Result = APIGatewayProxyStructuredResultV2;
// Solo lo que usa el handler; en los tests se pasa un falso.
export type Db = Pick<DynamoDBDocumentClient, 'send'>;

// shortcut: un solo usuario fijo; cambiar por el id del usuario si algún día hay multiusuario.
const PK = 'USER#me';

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

function parseBody(event: APIGatewayProxyEventV2): unknown {
  if (!event.body) return undefined;
  const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

async function createSet(event: APIGatewayProxyEventV2, db: Db, table: string): Promise<Result> {
  const result = validateSet(parseBody(event));
  if (!result.ok) return json(400, { error: result.error });

  const createdAt = new Date().toISOString();
  const item: SetItem = {
    PK,
    SK: `SET#${createdAt}#${randomUUID().slice(0, 8)}`,
    muscleId: muscleOf(result.value.exerciseId),
    createdAt,
    ...result.value,
  };
  await db.send(new PutCommand({ TableName: table, Item: item }));
  return json(201, item);
}

async function deleteLastSet(db: Db, table: string): Promise<Result> {
  const { Items } = await db.send(
    new QueryCommand({
      TableName: table,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :set)',
      ExpressionAttributeValues: { ':pk': PK, ':set': 'SET#' },
      ScanIndexForward: false,
      Limit: 1,
    }),
  );
  const last = Items?.[0];
  if (!last) return json(404, { error: 'no hay series para borrar' });
  await db.send(new DeleteCommand({ TableName: table, Key: { PK: last.PK, SK: last.SK } }));
  return json(200, { deleted: last });
}

const isValidDate = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  // El round-trip descarta fechas que JS "corrige", como 2026-02-30.
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
};

async function weeklyPdf(event: APIGatewayProxyEventV2, db: Db, table: string, timeZone: string): Promise<Result> {
  const week = event.queryStringParameters?.week ?? localDate(new Date().toISOString(), timeZone);
  if (!isValidDate(week)) return json(400, { error: 'week debe ser una fecha YYYY-MM-DD' });

  // Todo el historial hasta el fin de la semana (los PRs comparan contra él). +2 días cubre el desfase UTC.
  // shortcut: lee todo el historial; pasar a un resumen de PRs guardado si pasa de ~10k series.
  const until = `SET#${addDays(mondayOf(week), 8)}`;
  const sets: StoredSet[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const page = await db.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: 'PK = :pk AND SK BETWEEN :from AND :until',
        ExpressionAttributeValues: { ':pk': PK, ':from': 'SET#', ':until': until },
        ExclusiveStartKey,
      }),
    );
    sets.push(...((page.Items ?? []) as StoredSet[]));
    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);

  const report = weeklyReport(sets, week, timeZone);
  const pdf = await renderReportPdf(report);
  return {
    statusCode: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="reporte-${report.weekStart}.pdf"`,
    },
    body: Buffer.from(pdf).toString('base64'),
    isBase64Encoded: true,
  };
}

// El catálogo agrupado por nombres (músculo -> ejercicio -> máquina -> id) para que el Atajo
// lo recorra con "Obtener valor del diccionario" en lugar de filtrar con bucles.
const machineNames = new Map(catalog.machines.map((m) => [m.id, m.name]));
export const menu = Object.fromEntries(
  catalog.muscles
    .map((m) => [
      m.name,
      Object.fromEntries(
        catalog.exercises
          .filter((e) => e.muscle === m.id)
          .map((e) => [e.name, { exerciseId: e.id, machines: Object.fromEntries(e.machines.map((id) => [machineNames.get(id) ?? id, id])) }]),
      ),
    ] as const)
    .filter(([, exercises]) => Object.keys(exercises).length > 0),
);

export async function route(event: APIGatewayProxyEventV2, expectedToken: string, db: Db, table: string, timeZone = 'America/Bogota'): Promise<Result> {
  if (!isAuthorized(event.headers?.authorization, expectedToken)) {
    return json(401, { error: 'unauthorized' });
  }
  switch (`${event.requestContext.http.method} ${event.rawPath}`) {
    case 'GET /catalog':
      return json(200, catalog, { 'cache-control': 'max-age=300' });
    case 'GET /menu':
      return json(200, menu, { 'cache-control': 'max-age=300' });
    case 'POST /sets':
      return createSet(event, db, table);
    case 'DELETE /sets/last':
      return deleteLastSet(db, table);
    case 'GET /reports/weekly':
      return weeklyPdf(event, db, table, timeZone);
    default:
      return json(404, { error: 'not found' });
  }
}

const ssm = new SSMClient({});
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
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
  return route(event, await loadToken(), db, process.env.TABLE_NAME!, process.env.TIME_ZONE);
}
