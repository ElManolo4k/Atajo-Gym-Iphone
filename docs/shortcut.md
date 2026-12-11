# Cómo armar el Atajo en el iPhone

Esta guía arma, a mano en la app **Atajos** (Shortcuts), un atajo llamado **Gym** con tres opciones:

1. **Registrar serie**: músculo, ejercicio, máquina, tipo, peso y reps (con dropsets).
2. **Borrar última serie**, con confirmación.
3. **Reporte semanal** en PDF, de esta semana o la pasada.

Los nombres de las acciones van **en inglés**, como aparecen en un iPhone en inglés. La primera vez que aparece cada una va también su nombre en español. Para agregar una acción, toca la barra de búsqueda de abajo y escribe su nombre.

---

## 0. Antes de empezar

Necesitas dos datos:

- **URL de la API**: está en tu `.env` como `API_URL` (sale como `ApiUrl` al final de `npx cdk deploy`). Va **sin barra al final**, por ejemplo `https://xxxxxxxxxx.execute-api.us-east-1.amazonaws.com`.
- **Token**: el que generaste con `openssl rand -hex 32`. Si no lo guardaste, puedes leerlo con:
  ```bash
  aws ssm get-parameter --name /pr-controller/token --with-decryption --profile pr-controller --query Parameter.Value --output text
  ```

Pásalos al iPhone de forma privada (por ejemplo, una nota que borres después). No los mandes por chats.

---

## 1. Lo básico de Atajos

Lee esto primero. Casi todos los problemas al armar el atajo salen de estos puntos.

### 1.1 Guardar algo en una variable

Cuando la guía dice "**Set Variable `X`**", agrega la acción **Set Variable** (Establecer variable) **justo debajo** de la acción que quieres guardar:

1. Toca **Variable Name** y escribe el nombre, por ejemplo `URL`.
2. Revisa la parte azul de la derecha: debe ser la acción de arriba (por ejemplo **Text**). Atajos la pone sola.

Si una acción quedó en otro lugar, mantenla pulsada y arrástrala.

### 1.2 Poner una variable en un campo (burbuja azul)

1. Toca el campo. Sobre el teclado aparece una barra.
2. Toca **Select Variable** (Seleccionar variable). Las acciones se marcan en azul.
3. Sube y toca la burbuja de la variable, por ejemplo **URL**.
4. Si hay que escribir algo después, como `/menu`, toca a la derecha de la burbuja y escríbelo: `[URL]/menu`.

Algunos campos no abren el teclado, como el número del **Repeat** o un campo de tipo **List**. En esos, **mantén pulsado** el campo y elige **Select Variable**.

### 1.3 Texto escrito o burbuja

Esto es lo que más confunde. Algunos valores se **escriben a mano** porque son nombres fijos que espera la API. Otros son **burbujas** porque dependen de lo que eliges.

| Se escribe a mano | Es burbuja |
|---|---|
| `Authorization`, `exerciseId`, `machineId`, `type`, `segments`, `machines`, `error`, `weightKg`, `reps` | `URL`, `Auth`, `Músculo`, `NombreEjercicio`, `NombreMáquina`, `ExerciseId`, `MachineId`, `Tipo`, `Segmentos`, `Peso`, `Reps` |

Los textos fijos van **letra por letra**: `exerciseId` lleva la `I` mayúscula y no lleva "c" después de la "x".

### 1.4 Si un campo no te deja elegir la variable

En **Get Dictionary Value**, el campo **Dictionary** a veces no deja elegir la variable que quieres. El truco: pon justo encima la acción **Get Variable** (Obtener variable) con esa variable. **Get Dictionary Value** toma sola la salida de la acción de arriba.

```
┌ Get Variable [Menú] ───────────────────────────┐
┌ Get [Value] for [Músculo] in [Variable] ───────┐
```

### 1.5 Si una burbuja muestra una propiedad

A veces Atajos pone una **propiedad** de la variable en lugar de la variable misma, por ejemplo **File Size** o **Name**. Está mal: siempre tiene un valor y no es lo que quieres.

Toca la burbuja y, arriba de la lista de propiedades, elige el **nombre de la variable sola**. O mantenla pulsada, toca **Clear** y vuelve a elegirla.

### 1.6 Cada llamada lleva su propio encabezado

Hay cuatro **Get Contents of URL** (Obtener contenido de URL) en el atajo: menú, guardar, borrar y reporte. **Cada uno** necesita su encabezado:

- **Key**: `Authorization`
- **Value**: la burbuja **Auth**

Si falta en uno, solo esa opción responde `unauthorized`.

### 1.7 Ver qué tiene una variable

Si algo falla y no sabes por qué, agrega temporalmente **Show Alert** (Mostrar alerta) con la burbuja de esa variable en el mensaje. Al ejecutar, te muestra su valor. Bórrala cuando termines.

---

## 2. El atajo completo de un vistazo

Así queda todo armado. Las secciones siguientes explican cada parte.

```
Text (URL)                       → Set Variable URL
Text (token)                     → Set Variable Token
Text "Bearer [Token]"            → Set Variable Auth
Choose from Menu "Gym"
  ▸ Registrar serie
      Get Contents of [URL]/menu                     → Set Variable Menú
      Get All Keys in Menú → Choose from Keys        → Set Variable Músculo
      Get Variable Menú → Get Value for Músculo      → Set Variable Ejercicios
      Get All Keys in Ejercicios → Choose from Keys  → Set Variable NombreEjercicio
      Get Variable Ejercicios → Get Value for NombreEjercicio → Set Variable Ejercicio
      Get Value for exerciseId                       → Set Variable ExerciseId
      Get Variable Ejercicio → Get Value for machines → Set Variable Máquinas
      Get All Keys in Máquinas → Choose from Keys    → Set Variable NombreMáquina
      Get Variable Máquinas → Get Value for NombreMáquina → Set Variable MachineId
      Choose from Menu "Tipo"
        ▸ Normal         Text normal        → Tipo,  Number 1          → Cantidad
        ▸ Calentamiento  Text calentamiento → Tipo,  Number 1          → Cantidad
        ▸ Dropset        Text dropset       → Tipo,  Ask for Number    → Cantidad
      End Menu
      Repeat [Cantidad] times
        Ask for Number "Peso (kg)" → Peso
        Ask for Number "Reps"      → Reps
        Dictionary {weightKg, reps} → Add to Variable Segmentos
      End Repeat
      Get Contents of [URL]/sets (POST)              → Set Variable Respuesta
      Get Value for error in Respuesta
      If has any value → Show Alert   Otherwise → Show Notification   End If
  ▸ Borrar última serie
      Show Alert (confirmar)
      Get Contents of [URL]/sets/last (DELETE)       → Set Variable Respuesta
      Get Value for error → If … Show Alert   Otherwise … Show Notification   End If
  ▸ Reporte semanal
      Choose from Menu "¿Qué semana?" → Set Variable Día   End Menu
      Format Date [Día] yyyy-MM-dd                    → Set Variable Semana
      Get Contents of [URL]/reports/weekly?week=[Semana]
      Quick Look
End Menu
```

---

## 3. Configuración

Abre **Atajos** → **+** → toca el nombre arriba y ponle **Gym**. Agrega estas seis acciones:

```
┌ Text ─────────────────────────────────────────────┐
│ https://xxxxxxxxxx.execute-api.us-east-1.amazonaws.com │
┌ Set variable URL to Text ─────────────────────────┐
┌ Text ─────────────────────────────────────────────┐
│ (tu token de 64 caracteres)                       │
┌ Set variable Token to Text ───────────────────────┐
┌ Text ─────────────────────────────────────────────┐
│ Bearer [Token]                                    │
┌ Set variable Auth to Text ────────────────────────┐
```

Revisa:

- **La URL** termina en `.amazonaws.com`, **sin `/` al final**.
- **El token** no tiene espacios ni saltos de línea al principio o al final. Al pegar desde Notas a veces se cuela un salto de línea: toca al final del texto y bórralo si el cursor baja de línea.
- **El texto de `Auth`** es `Bearer`, **un espacio** y la burbuja **Token**. Con B mayúscula y nada más.

---

## 4. Menú principal

Agrega **Choose from Menu** (Seleccionar del menú) con el título `Gym` y tres opciones:

- `Registrar serie`
- `Borrar última serie`
- `Reporte semanal`

Atajos crea un bloque por opción y un **End Menu** al final. Las secciones 5, 6 y 7 van **dentro** de su bloque, entre su etiqueta y la siguiente.

---

## 5. Registrar serie

Todo esto va dentro del bloque **Registrar serie**.

### 5.1 Traer el menú de ejercicios

```
┌ Get Contents of [URL]/menu ──────────────────────┐
│  Method: GET                                     │
│  Headers: Authorization → [Auth]                 │
┌ Set variable Menú to Contents of URL ────────────┐
```

Toca la flecha **›** de **Get Contents of URL** para ver **Method** y **Headers**.

### 5.2 Elegir el músculo

```
┌ Get [All Keys] in [Menú] ────────────────────────┐
┌ Choose from [Keys]  ·  Prompt: Músculo ──────────┐
┌ Set variable Músculo to Chosen Item ─────────────┐
```

- **Get Dictionary Value** (Obtener valor del diccionario): cambia **Value** por **All Keys**.
- **Choose from List** (Elegir de la lista) tiene que usar **Keys**, no **Menú**. Si usa **Menú**, la lista muestra solo `error` o el JSON completo.

### 5.3 Elegir el ejercicio

```
┌ Get Variable [Menú] ─────────────────────────────┐
┌ Get [Value] for [Músculo] in [Variable] ─────────┐
┌ Set variable Ejercicios to Dictionary Value ─────┐
┌ Get [All Keys] in [Ejercicios] ──────────────────┐
┌ Choose from [Keys]  ·  Prompt: Ejercicio ────────┐
┌ Set variable NombreEjercicio to Chosen Item ─────┐
```

- **Get Variable Menú** es el truco de la sección 1.4.
- **Músculo** va como **burbuja**, no escrito.
- Otra vez, **Choose from** tiene que usar **Keys**.

### 5.4 Sacar el id del ejercicio y sus máquinas

```
┌ Get Variable [Ejercicios] ───────────────────────────────┐
┌ Get [Value] for [NombreEjercicio] in [Variable] ─────────┐
┌ Set variable Ejercicio to Dictionary Value ──────────────┐
┌ Get [Value] for exerciseId in [Ejercicio] ───────────────┐
┌ Set variable ExerciseId to Dictionary Value ─────────────┐
┌ Get Variable [Ejercicio] ────────────────────────────────┐
┌ Get [Value] for machines in [Variable] ──────────────────┐
┌ Set variable Máquinas to Dictionary Value ───────────────┐
```

- `exerciseId` y `machines` se **escriben a mano**.
- **NombreEjercicio** es **burbuja**.

### 5.5 Elegir la máquina

```
┌ Get [All Keys] in [Máquinas] ────────────────────────────┐
┌ Choose from [Keys]  ·  Prompt: Máquina ──────────────────┐
┌ Set variable NombreMáquina to Chosen Item ───────────────┐
┌ Get Variable [Máquinas] ─────────────────────────────────┐
┌ Get [Value] for [NombreMáquina] in [Variable] ───────────┐
┌ Set variable MachineId to Dictionary Value ──────────────┐
```

- **Choose from** usa **Keys**, no **Máquinas**. Si usa **Máquinas**, `MachineId` queda vacío y la API responde `machineId no válido`.
- **NombreMáquina** es **burbuja**.
- **MachineId** guarda el **Dictionary Value** (por ejemplo `barra`), no el **Chosen Item** (`Barra libre`).

### 5.6 Tipo de serie

Agrega **Choose from Menu** con el título `Tipo` y las opciones `Normal`, `Calentamiento` y `Dropset`. Dentro de cada opción van cuatro acciones:

```
▸ Normal
   ┌ Text  normal ─────────────────────────────────────┐
   ┌ Set variable Tipo to Text ────────────────────────┐
   ┌ Number  1 ────────────────────────────────────────┐
   ┌ Set variable Cantidad to Number ──────────────────┐
▸ Calentamiento
   ┌ Text  calentamiento ──────────────────────────────┐
   ┌ Set variable Tipo to Text ────────────────────────┐
   ┌ Number  1 ────────────────────────────────────────┐
   ┌ Set variable Cantidad to Number ──────────────────┐
▸ Dropset
   ┌ Text  dropset ────────────────────────────────────┐
   ┌ Set variable Tipo to Text ────────────────────────┐
   ┌ Ask for Number with ¿Cuántas bajadas? (2 a 10) ───┐
   ┌ Set variable Cantidad to Provided Input ──────────┐
End Menu
```

- **Tipo** se usa para el campo `type` de la API. El texto va exactamente `normal`, `calentamiento` o `dropset`: minúsculas, sin tildes.
- **Cantidad** dice cuántas veces pedir peso y reps. Una serie normal tiene 1 segmento; un dropset, uno por bajada.
- **Number** (Número) es una acción, igual que **Text**.
- En Dropset, **Ask for Input** (Solicitar entrada) con **Input Type: Number**.
- Este menú va **dentro** de **Registrar serie**, antes de la etiqueta **Borrar última serie**.

### 5.7 Pedir peso y reps

Agrega **Repeat** (Repetir) **debajo del End Menu** de "Tipo":

```
┌ Repeat [Cantidad] times ────────────────────────────────────┐
│ ┌ Ask for Number with Peso (kg) ───────────────────────┐    │
│ ┌ Set variable Peso to Provided Input ─────────────────┐    │
│ ┌ Ask for Number with Reps ────────────────────────────┐    │
│ ┌ Set variable Reps to Provided Input ─────────────────┐    │
│ ┌ Dictionary  weightKg: [Peso]   reps: [Reps] ─────────┐    │
│ ┌ Add Dictionary to Segmentos ─────────────────────────┐    │
└ End Repeat ─────────────────────────────────────────────────┘
```

- **El número del Repeat**: mantén pulsado el número, toca **Select Variable** y elige **Cantidad**. El + y el − solo sirven para números fijos.
- **Peso**: en **Ask for Input**, toca **›** y activa **Allow Decimals** para poder anotar 22,5.
- **Dictionary** (Diccionario): toca **Add new item** → **Number** dos veces. Claves `weightKg` y `reps`, valores las burbujas **Peso** y **Reps**. Si los creas como **Text**, la API responde `weightKg debe ser un número`.
- **Add to Variable** (Añadir a la variable), no **Set Variable**. "Add" junta un segmento por vuelta; "Set" borraría el anterior.
- En un dropset, la primera vez que pide el peso es la bajada más pesada; ve bajando en orden.

### 5.8 Enviar la serie

Debajo de **End Repeat**:

```
┌ Get Contents of [URL]/sets ──────────────────────────┐
│  Method: POST                                        │
│  Headers: Authorization → [Auth]                     │
│  Request Body: JSON                                  │
│    Text  exerciseId → [ExerciseId]                   │
│    Text  machineId  → [MachineId]                    │
│    Text  type       → [Tipo]                         │
│    List  segments   → [Segmentos]                    │
┌ Set variable Respuesta to Contents of URL ───────────┐
```

- **Headers**: este **Get Contents of URL** necesita su propio encabezado (sección 1.6).
- **Request Body**: elige **JSON** y toca **Add new field** cuatro veces.
- **En `exerciseId` va ExerciseId**, el id (`press-banca`), no NombreEjercicio. **En `machineId` va MachineId** (`barra`), no NombreMáquina.
- **`segments` es de tipo List**. Para poner **Segmentos**, mantén pulsado el valor y toca **Select Variable**. No agregues elementos con **Add new item**.

### 5.9 Avisar si se guardó

```
┌ Get [Value] for error in [Respuesta] ──────────────────────┐
┌ If [Dictionary Value] has any value ───────────────────────┐
│ ┌ Show alert [Dictionary Value]  ·  Title: No se guardó ┐  │
├ Otherwise ─────────────────────────────────────────────────┤
│ ┌ Show notification Guardado: [NombreEjercicio] ([Tipo]) ┐ │
└ End If ────────────────────────────────────────────────────┘
```

- `error` se escribe a mano. Si la serie se guardó, la respuesta no lo tiene y da vacío.
- En **If** (Si) la burbuja tiene que ser **Dictionary Value**. Si dice **File Size** u otra propiedad, corrígela (sección 1.5). Condición: **has any value**.

---

## 6. Borrar última serie

Dentro del bloque **Borrar última serie**:

```
┌ Show alert ¿Borrar la última serie?  ·  No se puede deshacer. ┐
┌ Get Contents of [URL]/sets/last ─────────────────────────────┐
│  Method: DELETE                                              │
│  Headers: Authorization → [Auth]                             │
┌ Set variable Respuesta to Contents of URL ───────────────────┐
┌ Get [Value] for error in [Respuesta] ────────────────────────┐
┌ If [Dictionary Value] has any value ─────────────────────────┐
│ ┌ Show alert [Dictionary Value] ────────────────────────┐    │
├ Otherwise ───────────────────────────────────────────────────┤
│ ┌ Get Variable [Respuesta] ─────────────────────────────┐    │
│ ┌ Get [Value] for deleted.exerciseId in [Variable] ─────┐    │
│ ┌ Show notification Borrada: [Dictionary Value] ────────┐    │
└ End If ──────────────────────────────────────────────────────┘
```

- En el primer **Show Alert** deja activado **Show Cancel**: si tocas Cancelar, el atajo se detiene y no borra nada.
- Este **Get Contents of URL** necesita su propio encabezado.
- `deleted.exerciseId` se escribe a mano, con el punto. Si no funciona en tu iOS, usa dos **Get Dictionary Value**: primero `deleted` y luego `exerciseId`.

---

## 7. Reporte semanal

Dentro del bloque **Reporte semanal**:

```
┌ Choose from Menu ¿Qué semana? ───────────────────────────────┐
▸ Esta semana
   ┌ Date  Current Date ──────────────────────────────────┐
   ┌ Set variable Día to Date ────────────────────────────┐
▸ Semana pasada
   ┌ Adjust Date: Subtract 7 days from Current Date ──────┐
   ┌ Set variable Día to Adjusted Date ───────────────────┐
End Menu
┌ Format [Día]  ·  Date Format: Custom  ·  yyyy-MM-dd ─────────┐
┌ Set variable Semana to Formatted Date ───────────────────────┐
┌ Get Contents of [URL]/reports/weekly?week=[Semana] ──────────┐
│  Method: GET                                                 │
│  Headers: Authorization → [Auth]                             │
┌ Quick Look ──────────────────────────────────────────────────┐
```

- **Format Date** (Formatear fecha) va **debajo del End Menu** de "¿Qué semana?", porque sirve para las dos opciones.
- **El formato** es `yyyy-MM-dd` con **MM mayúscula** (mes). `mm` en minúscula son minutos. Si aparece **Time Format**, ponlo en **None**.
- **Este Get Contents of URL** necesita su propio encabezado.
- **Quick Look** (Vista rápida) abre el PDF. Desde ahí puedes compartirlo o guardarlo en Archivos.

---

## 8. Probarlo

1. **Registrar serie**: registra una serie normal. Debe salir la notificación `Guardado: …`.
2. **Reporte semanal** → **Esta semana**: el PDF debe mostrar esa serie.
3. **Borrar última serie** → confirma. Debe salir `Borrada: …`. Abre el reporte otra vez: la serie ya no está.
4. Registra un dropset de 3 bajadas y revisa en el reporte que salgan las tres, por ejemplo `70 kg x 6 > 50 kg x 8 > 35 kg x 10`.

Para tenerlo a mano: mantén pulsado **Gym** → **Share** → **Add to Home Screen**. También puedes decir "Hey Siri, Gym".

---

## 9. Si algo falla

| Lo que ves | Causa probable | Dónde |
|---|---|---|
| `unauthorized` en una sola opción | Ese **Get Contents of URL** no tiene el encabezado, o la Key está mal escrita. | 1.6 |
| `unauthorized` en todo | Falta el espacio en `Bearer `, el token tiene un salto de línea, o `Auth` no tiene la burbuja **Token**. | 3 |
| `not found` | La URL termina en `/` (queda `//menu`) o la ruta está mal escrita. | 3 |
| La lista de músculos solo muestra `error` | Falló la llamada a `/menu`. Ve el mensaje con **Show Alert** debajo de esa llamada. | 1.7, 5.1 |
| La lista muestra JSON en lugar de nombres | **Choose from** usa la variable y no **Keys**. | 5.2, 5.3, 5.5 |
| No deja elegir la variable en **Dictionary** | Usa **Get Variable** justo encima. | 1.4 |
| `machineId no válido…` | `MachineId` quedó vacío o con el nombre. Revísalo con **Show Alert**. | 5.5 |
| `exerciseId no existe en el catálogo` | En el cuerpo va NombreEjercicio en lugar de ExerciseId, o la Key está mal escrita. | 5.8 |
| `weightKg debe ser un número` / `reps debe ser un entero…` | En el **Dictionary** los valores son **Text**, o las reps tienen decimales. | 5.7 |
| `un dropset necesita al menos 2 segmentos` | En Dropset pusiste 1 bajada. | 5.6 |
| `segments debe tener entre 1 y 10 elementos` | `segments` no es de tipo **List**, o usaste **Set Variable** en lugar de **Add to Variable**. | 5.7, 5.8 |
| Sale la alerta de error aunque se guardó | El **If** usa una propiedad (**File Size**) y no **Dictionary Value**. | 1.5, 5.9 |
| `week debe ser una fecha YYYY-MM-DD` | El formato no es `yyyy-MM-dd`. | 7 |
| `Too Many Requests` | Superaste el límite de peticiones por segundo; espera un momento. | |
| Quick Look muestra texto en lugar del PDF | La llamada devolvió un error en JSON: revisa los casos de arriba. | 7 |

---

## 10. Seguridad

- El token queda **dentro del atajo**. **No compartas el atajo**, ni por enlace de iCloud: quien lo reciba tendría tu token.
- Si pierdes el iPhone o crees que el token se filtró, crea uno nuevo y vuelve a desplegar para que la Lambda deje de aceptar el anterior:
  ```bash
  TOKEN=$(openssl rand -hex 32); echo "$TOKEN"
  aws ssm put-parameter --name /pr-controller/token --type SecureString --value "$TOKEN" --overwrite --profile pr-controller
  npx cdk deploy --profile pr-controller
  ```
  Luego pega el token nuevo en el atajo (sección 3).
