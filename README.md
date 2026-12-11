# Atajo Gym iPhone

Registro personal de entrenamientos de gimnasio desde un **Atajo de iPhone**, con backend serverless en AWS y reporte semanal en PDF.

Eliges músculo, ejercicio y máquina, anotas peso y repeticiones (incluidos dropsets) y cada serie se guarda en DynamoDB. Uso personal: un solo usuario, autenticado con un token.



## Arquitectura

```mermaid
flowchart LR
    A[Atajo iPhone] -->|Bearer token| B[API Gateway HTTP API]
    B --> C[Lambda Node.js 22 ARM64]
    C --> D[(DynamoDB on-demand)]
    C --> E[SSM Parameter Store: token]
```

- **API Gateway HTTP API** con throttling, como freno de costos.
- **Una Lambda** con un router mínimo (`src/handler.ts`).
- **DynamoDB on-demand** con PITR, protección contra borrado y `RETAIN`.
- **Token** guardado como `SecureString` en SSM; nunca en el código.
- **AWS Budgets**: alerta por correo al 80% del gasto real y al 100% del proyectado (sin contar créditos).
- Infraestructura con **AWS CDK** en TypeScript (`lib/stack.ts`).

## Estructura

```
bin/app.ts          Entrada de CDK (lee .env)
lib/stack.ts        Infraestructura
src/handler.ts      Lambda: autenticación y rutas
src/sets.ts         Validación de series
src/report.ts       Cálculos del reporte semanal
src/pdf.ts          Dibujo del PDF (pdf-lib)
src/catalog.json    Músculos, máquinas y ejercicios
docs/shortcut.md    Guía para armar el Atajo de iPhone
```

## Requisitos

- Node.js 22+
- AWS CLI v2 con un perfil SSO
- Una cuenta de AWS con CDK bootstrap en `us-east-1`

## Puesta en marcha

1. Instala dependencias:
   ```bash
   npm install
   ```
2. Copia `.env.example` a `.env` y rellena tus valores. 
3. Crea el token en SSM (guárdalo, lo usará el Atajo):
   ```bash
   TOKEN=$(openssl rand -hex 32); echo "$TOKEN"
   aws ssm put-parameter --name /pr-controller/token --type SecureString --value "$TOKEN" --profile pr-controller
   ```
4. Bootstrap (una sola vez por cuenta y región) y despliegue:
   ```bash
   npx cdk bootstrap aws://<ACCOUNT_ID>/us-east-1 --profile pr-controller
   npx cdk diff --profile pr-controller
   npx cdk deploy --profile pr-controller
   ```
   La URL de la API sale como `ApiUrl`; guárdala en `.env` como `API_URL`.
5. Confirma el correo de suscripción que envía AWS Budgets.
6. Arma el Atajo en el iPhone siguiendo [docs/shortcut.md](docs/shortcut.md).


## API

Todas las rutas requieren el header `Authorization: Bearer <token>`. Sin token o con uno incorrecto, la API responde `401`.

| Método | Ruta | Qué hace | Respuestas |
|---|---|---|---|
| GET | `/catalog` | Devuelve músculos, máquinas y ejercicios | `200` |
| GET | `/menu` | El catálogo agrupado por nombres (músculo → ejercicio → máquina → id), para el Atajo | `200` |
| POST | `/sets` | Registra una serie | `201` con la serie guardada, `400` si los datos no son válidos |
| DELETE | `/sets/last` | Borra la serie más reciente | `200` con la serie borrada, `404` si no hay series |
| GET | `/reports/weekly?week=YYYY-MM-DD` | Devuelve el reporte semanal en PDF | `200` con `application/pdf`, `400` si la fecha no es válida |

### Registrar una serie

```json
{
  "exerciseId": "press-banca",
  "machineId": "barra",
  "type": "dropset",
  "segments": [
    { "weightKg": 60, "reps": 8 },
    { "weightKg": 45, "reps": 6 }
  ]
}
```

- `exerciseId`: un ejercicio del catálogo.
- `machineId`: una de las máquinas permitidas para ese ejercicio.
- `type`: `normal`, `calentamiento` o `dropset`.
- `segments`: `normal` y `calentamiento` llevan 1 segmento; `dropset` lleva de 2 a 10.
- `weightKg`: número entre 0 y 1000 (0 para peso corporal).
- `reps`: entero entre 1 y 200.

Si algo no es válido, la respuesta `400` trae el motivo en `error`, por ejemplo `{"error":"machineId no válido para press-banca"}`.

El músculo y la fecha (UTC) los agrega el servidor a partir del catálogo.

## Reporte semanal

`src/report.ts` calcula, para una semana de lunes a domingo en la zona horaria configurada (`America/Bogota`):

- **Sesiones por día**: cada serie con hora local, ejercicio, máquina, tipo, segmentos y si fue PR.
- **Volumen por músculo** (peso × reps de todos los segmentos) y su cambio porcentual frente a la semana anterior.
- **Totales** de series y volumen, también comparados con la semana anterior.
- **PRs** de la semana, con la marca que superaste.

Reglas:

- Las series de `calentamiento` aparecen en la lista del día, pero no suman volumen ni cuentan para PRs.
- Un PR se mide por ejercicio **y** máquina: más peso que tu mejor marca, o el mismo peso con más reps. En un dropset cuenta el segmento más pesado.
- La primera vez que haces un ejercicio no es PR, porque no hay marca previa.
- Si la semana anterior no tiene volumen, el cambio porcentual queda en `null`.

### PDF

`GET /reports/weekly` arma el PDF con esos datos: encabezado con totales, barras de volumen por músculo (esta semana frente a la anterior), lista de PRs y sesiones día por día, con las series PR marcadas.

- `week` acepta cualquier día; se usa la semana (lunes a domingo) que lo contiene.
- Sin `week`, devuelve la semana actual.
- El PDF se devuelve directo en la respuesta (`inline; filename="reporte-YYYY-MM-DD.pdf"`).

## Catálogo

`src/catalog.json` define músculos, máquinas y ejercicios. Los `id` deben ser únicos y no cambiar una vez registres series (las series guardan el `id`, no el nombre).

Los **nombres** también deben ser únicos: los de músculos y máquinas, y los de ejercicios dentro de un mismo músculo. `/menu` usa los nombres como claves, así que dos iguales se pisarían. Después de editar el catálogo, despliega (`npx cdk deploy`) para que el Atajo vea los cambios.

## Atajo

Para crear el atajo revisar el archivo shorcut.md , es una guia detallada para crear el atajo 
