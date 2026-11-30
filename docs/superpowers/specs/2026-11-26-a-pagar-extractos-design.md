# "A pagar" — extractos y abonos de tarjeta — design

## Qué resuelve

La pantalla del ciclo (`/registro`) muestra el **consumo** del ciclo ("Va del
ciclo $15.049.836") y debajo dice "Se paga el 2 de diciembre". David leyó eso
como "esto es lo que pago el 2", pero lo que el banco cobra es otra cosa: el
**pago total del extracto**. En el ciclo 15 oct – 14 nov de 2026 la diferencia
fue de $3,87M:

| | |
|---|---:|
| Consumo del ciclo en la app | $15.049.836 |
| − compras manuales (no son de tarjeta) | −$1.850.000 |
| − compras VISA del 12 al 14-nov (el banco las pasó al extracto siguiente) | −$706.155 |
| − abonos que excedieron el extracto anterior (ya pagados) | −$1.581.376 |
| + saldo de Occidente que quedó sin pagar del corte anterior | +$263.216 |
| **= VISA $5.481.383 + Occidente $5.694.138** | **$11.175.521** |

Esa diferencia no se puede deducir del consumo: depende de cuándo registra el
banco cada compra, del saldo arrastrado, los intereses, lo diferido a cuotas y
los abonos. **El único dato fiable es el extracto.** Hoy la app no tiene dónde
guardarlo.

El mismo error está en el **Plan**: para un ciclo cerrado, `calcularTC` usa el
consumo como "Factura del ciclo" (`origen: "real"`, etiqueta "factura"). En
diciembre mostraría $15,05M en vez de $11,18M e inflaría el plan de caja.

## Objetivos

1. Guardar, por tarjeta y ciclo, lo que dice el extracto: pago total, pago
   mínimo, fecha de corte y fecha límite de pago.
2. Registrar los abonos a cada extracto (varios por extracto: en noviembre
   David pagó en dos partes) y mostrar cuánto falta.
3. En `/registro`, un bloque **"A pagar"** para el ciclo que se está viendo.
4. En el **Plan**, cuando un ciclo cerrado tiene extracto, la línea de tarjeta
   usa el pago total del extracto en vez del consumo.

## No-objetivos

- Leer los PDF de los extractos automáticamente desde Gmail. Exigiría guardar
  en el servidor la cédula que los abre y mantener dos formatos de banco que
  cambian. Puede ser un paso posterior.
- Llevar las deudas que no son de tarjeta (las compras "manuales" como el
  casco y el mantenimiento). Si David quiere planearlas, van como fijo del
  Plan en el mes en que las pague.
- Calcular intereses, cuotas o la "deuda a la fecha" en vivo.
- Tocar el módulo Flujo (existe solo en la base, su código no está en `main`).

## Anti-objetivos (fallaría aunque "funcione")

- **Que cambie el consumo.** Los números de gasto, topes, quincenas, Historial
  y análisis siguen saliendo solo de `expenses`. El extracto es otra capa.
- **Que la app diga "pagado" cuando no lo está.** El estado sale de abonos
  registrados contra el pago total, nunca de suposiciones.
- **Que el Plan mezcle sin decirlo** consumo y extracto: si usa el extracto, la
  línea lo dice; si una tarjeta no tiene extracto, se nota.

## Restricciones

- Supabase (proyecto `cashflow`, plan Free, **sin ledger de migraciones**): la
  migración se aplica a mano en una sola transacción, después del merge, y se
  verifica por efecto (`information_schema`, `pg_policies`,
  `role_table_grants`), no por el mensaje de éxito.
- Tablas nuevas **necesitan GRANT explícito** (`revoke all … from anon,
  authenticated; grant select, insert, update, delete … to authenticated`);
  sin él, `authenticated` recibe `42501`.
- Cuentas compartidas: todo va por `cuenta_id` con RLS `cuenta_id = mi_cuenta()`.
- Montos en pesos enteros (`bigint`), fechas `date` / `'YYYY-MM-DD'`,
  ciclos `'YYYY-MM'` identificados por su mes de cierre, como en `lib/ciclo.ts`.
- Nivel de riesgo L3 (datos financieros + migración a producción): TDD, revisión
  por dimensiones, `/security-review`, y David revisa el diff antes del merge.

## Approaches

1. **Calcular "a pagar" desde consumo + pagos** (sin datos del extracto).
   Descartado: es justo lo que falló; la diferencia de $3,87M no se deduce.
2. **Leer los extractos de Gmail automáticamente.** Descartado por ahora:
   guardar la clave de los PDF en el servidor y parsear formatos cambiantes de
   dos bancos es frágil y sensible.
3. **Reutilizar `plan_ajustes` o `plan_pagos`.** Descartado: `plan_ajustes`
   guarda un número por mes para toda la tarjeta (sin tarjeta, mínimo ni fecha)
   y `plan_pagos` es uno por fijo y mes (sin varios abonos, y la tarjeta no es
   un rubro).
4. **Tablas nuevas de extractos y abonos + funciones puras + bloque en
   `/registro` + el Plan las usa.** **Elegido** (alcance "C", que David eligió:
   mostrar + registrar abonos + que el Plan use el extracto).

## 1. Datos — migración `0016_extractos_tarjeta.sql`

Número: el siguiente libre (`0015` es la última en `main`). Sin sufijo de letra.
Antes de crearla, confirmar que ningún PR abierto usa `0016`.

### `tarjeta_extractos`

| columna | tipo | nota |
|---|---|---|
| `id` | uuid pk | |
| `cuenta_id` | uuid not null → `cuentas(id)` on delete cascade | |
| `tarjeta` | text not null | clave: `'principal'`, `'respaldo'` o una clave libre para tarjetas que no están en `expenses` (p. ej. `'otra-6152'`). `check (tarjeta ~ '^[a-z0-9-]{1,40}$')` |
| `nombre` | text not null | lo que se ve: "VISA ·8244", "Occidente ·7095". `check (length(trim(nombre)) between 1 and 60)` |
| `ciclo` | text not null | `'YYYY-MM'`: el ciclo de la app que factura este extracto (= `cicloQuePagaEn(mes de vence)`). Mismo `check` de formato que `plan_pagos.mes` |
| `fecha_corte` | date null | informativa |
| `vence` | date not null | fecha límite de pago |
| `pago_total` | bigint not null `check (pago_total >= 0)` | |
| `pago_minimo` | bigint not null `check (pago_minimo >= 0 and pago_minimo <= pago_total)` | |
| `created_by` | uuid → `auth.users` on delete set null | triggers `set_created_by` / conservar, como `plan_pagos` |
| `created_at`, `updated_at` | timestamptz | trigger `set_updated_at` |

`unique (cuenta_id, tarjeta, ciclo)` y `unique (id, cuenta_id)` (destino de la
FK compuesta de abonos).

**Coherencia ciclo ↔ vence (decisión mía):** el ciclo que se guarda es el que
el extracto factura, y la fecha límite tiene que caer en el mes siguiente:
`check (to_char(vence, 'YYYY-MM') = to_char(to_date(ciclo || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM'))`.
Así un extracto con vence 2-dic solo puede ser del ciclo `2026-11`; un 2 que
cae en fin de semana y el banco corre al 4 sigue siendo válido. La app valida
lo mismo antes de guardar, con un mensaje claro.

### `tarjeta_abonos`

| columna | tipo | nota |
|---|---|---|
| `id` | uuid pk | |
| `cuenta_id` | uuid not null → `cuentas(id)` on delete cascade | |
| `extracto_id` | uuid not null | FK **compuesta** `(extracto_id, cuenta_id) → tarjeta_extractos (id, cuenta_id) on delete cascade`, igual que `plan_pagos` → `plan_rubros`: RLS valida el `cuenta_id` de la fila, no a quién pertenece el extracto apuntado |
| `fecha` | date not null | el cliente siempre la manda (hoy en Bogotá); sin default UTC |
| `monto` | bigint not null `check (monto > 0)` | |
| `nota` | text null | p. ej. "Wompi-PSE" |
| `created_by`, `created_at` | | como arriba |

Índice en `extracto_id`.

### RLS y grants

- Ambas tablas: `enable row level security`; una política `for all using
  (cuenta_id = mi_cuenta()) with check (cuenta_id = mi_cuenta())`.
- `revoke all … from anon, authenticated; grant select, insert, update,
  delete … to authenticated` en ambas.

### Prueba de seguridad (contra la base, con `SET ROLE authenticated`)

Con control positivo y negativo, como en la spec de pagos:
- un miembro de la cuenta inserta/lee su extracto y su abono (**debe pasar**);
- un usuario de otra cuenta no lo ve ni lo puede escribir (**debe fallar**);
- un abono con `cuenta_id` propio apuntando a un extracto de otra cuenta
  falla por la FK compuesta;
- `anon` no tiene permisos (`role_table_grants`).

## 2. Cálculo — funciones puras (`lib/extractos/calculo.ts`)

Sin acceso a la base; todo testeable.

```ts
interface ResumenTarjeta {
  extractoId: string; tarjeta: string; nombre: string; vence: string;
  pagoTotal: number; pagoMinimo: number;
  abonado: number;          // suma de abonos del extracto
  falta: number;            // max(0, pagoTotal - abonado)
  aFavor: number;           // max(0, abonado - pagoTotal)
  minimoCubierto: boolean;  // abonado >= pagoMinimo
  estado: EstadoPago;       // reutiliza estadoPago(vence, falta === 0, hoy) de lib/pagos/estado.ts
}
interface ResumenAPagar {
  tarjetas: ResumenTarjeta[];   // orden: vence, luego nombre
  pagoTotal: number; abonado: number; falta: number;
  venceMasProximo: string | null;  // el vence más próximo entre las que aún tienen falta > 0
}
function resumenAPagar(extractos, abonos, ciclo, hoy): ResumenAPagar
```

### Plan (`lib/plan/calculo.ts`)

`calcularTC` recibe además los extractos y los abonos (parámetros nuevos,
opcionales para no romper llamadas). Para un ciclo **cerrado**:

- Si hay **al menos un** extracto de ese ciclo, el monto es la suma de los
  `pago_total` de sus extractos, más el **consumo** de cada tarjeta del sistema
  (`'principal'`, `'respaldo'`) que **no** tenga extracto en ese ciclo.
  `origen: "extracto"`, `editable: false`, `referencia` = consumo del ciclo,
  con `origenReferencia: "real"`.
- Si no hay ninguno: igual que hoy (`origen: "real"`).

**Los abonos no se restan en el Plan (corregido en la revisión).** La primera
versión restaba los abonos hechos antes del mes M "porque ya salieron de la
caja de un mes anterior". Pero ningún mes anterior los suma: el mes M−1 paga
el ciclo anterior. Restarlos hacía desaparecer esa plata del Plan e inflaba el
ahorro acumulado. Ahora el extracto cuenta entero en el mes en que vence; un
abono anticipado solo corre la salida unos días. Los abonos se usan en el
bloque "A pagar" (cuánto falta), no en el Plan.

**Límite conocido (aceptado):** las compras "manuales" quedan como
`tarjeta = 'principal'` (default de `0014`). Si la principal no tiene extracto
en un ciclo cerrado, su consumo las incluye. No se agrega columna nueva:
la principal siempre tiene extracto mensual, y llevar deudas que no son de
tarjeta es un no-objetivo.

Para ciclos en curso o no iniciados no cambia nada (ritmo / promedio / manual).

Etiquetas (`lib/plan/etiquetas.ts`): `OrigenTC` suma `"extracto"` →
"según extracto". **Mi decisión:** cambiar la etiqueta de `"real"` de
"factura" a **"consumo del ciclo"**, porque decir "factura" a un consumo es el
mismo malentendido que motivó esto. Si la tarjeta usa una mezcla (una con
extracto y otra sin él), la línea lo indica ("según extracto + consumo").

### Tests mínimos

- Sin extractos: `resumenAPagar` vacío; `calcularTC` idéntico a hoy (los tests
  actuales del Plan no cambian).
- Caso real de noviembre: VISA 5.481.383 + Occidente 5.694.138 → total
  11.175.521; sin abonos, falta = total.
- Abonos parciales (dos abonos), exactos y en exceso (`aFavor`).
- Estado por fecha: pendiente / vence pronto (≤ 3 días) / vencido / pagado.
- Mínimo cubierto con un abono parcial.
- Plan: ciclo cerrado con ambos extractos, con uno solo (mezcla), con una
  tarjeta extra (`otra-6152`), y ciclo en curso (ignora extractos).
- Un extracto de otro ciclo no se cuela.
- Plan: un extracto de otro ciclo no se cuela; sin consumo en la tarjeta sin
  extracto no hay mezcla.
- Qué ciclo muestra el bloque: viendo el en curso aparece el anterior mientras
  tenga `falta > 0` o no haya vencido, y desaparece cuando está pagado y vencido.
- La validación ciclo ↔ vence rechaza un vence fuera del mes siguiente al ciclo.

## 3. Pantalla

### `/registro` — bloque "A pagar"

Va justo debajo del bloque "Va del ciclo" (TopeCard).

**Qué ciclo muestra (decisión mía):** la pantalla abre en el ciclo en curso,
pero del 15 al 2 de cada mes lo que hay que pagar es el ciclo **anterior**.
Por eso:

- viendo un ciclo **cerrado**: sus propios extractos;
- viendo el ciclo **en curso**: los extractos del ciclo anterior mientras
  alguno tenga `falta > 0` o su `vence` no haya pasado, con el título
  "A pagar · ciclo 15 oct – 14 nov";
- si el ciclo anterior ya está pagado y vencido: el bloque no aparece en el
  ciclo en curso.

Así se ve (ciclo cerrado o el anterior, desde el en curso):

```
A PAGAR · vence 2 dic                               falta $11.175.521
──────────────────────────────────────────────────────────────────────
VISA ·8244          total $5.481.383   mínimo $3.204.854   [Abonar]
                    abonado $0 · falta $5.481.383          pendiente
Occidente ·7095     total $5.694.138   mínimo $164.000     [Abonar]
                    abonado $0 · falta $5.694.138          pendiente
──────────────────────────────────────────────────────────────────────
Total               $11.175.521                    [+ Extracto]
El consumo del ciclo ($15,05M) y lo que cobra el banco no son iguales: el
banco suma saldo arrastrado e intereses y resta abonos.
```

- **Sin extracto en un ciclo cerrado** (o en el anterior, viendo el en curso,
  antes del 2): "Todavía no cargaste el extracto de este ciclo. Se paga el 2
  de diciembre." + `[+ Extracto]`.
- **Formulario de extracto** (modal, como `TopesModal`): tarjeta (Principal /
  Respaldo / Otra + clave y nombre), pago total, pago mínimo, fecha límite
  (por defecto `cicloPago(ciclo)`) y fecha de corte opcional. El ciclo es el
  del bloque. Si ya hay extracto de esa tarjeta en ese ciclo, el mismo
  formulario lo **edita** en vez de chocar con el `unique`.
- **Borrar un extracto** (decisión mía): se puede, con confirmación que avisa
  que borra también sus abonos (cascada).
- **Abonar** (modal): monto (por defecto, lo que falta) y fecha (por defecto,
  hoy en Bogotá). Lista de abonos del extracto con opción de borrar uno; un
  abono mal cargado se borra y se vuelve a cargar (no se edita).
- Errores de lectura: igual que el resto de la pantalla (modo solo lectura, no
  asumir "vacío").

### Plan

La línea "Factura del ciclo" cambia de etiqueta según el origen (ver arriba).
Sin cambios de layout.

## 4. Carga inicial (después de aplicar la migración)

Con aprobación explícita de David, Claude carga los extractos del ciclo
`2026-11` que ya se revisaron:

- VISA ·8244 (`principal`): total 5.481.383, mínimo 3.204.854, corte
  2026-11-16, vence 2026-12-02.
- Occidente ·7095 (`respaldo`): total 5.694.138, corte 2026-11-17, vence
  2026-12-02. **El mínimo hay que confirmarlo en el extracto** al cargar: el
  PDF muestra "para pago a plazos" $4.934.000 y "pago mínimo alterno"
  $164.000, y no se verificó cuál es el mínimo.
- Occidente ·6152 (`otra-6152`): ~$62.176, **confirmar en el extracto si
  es el total o el mínimo** antes de cargarlo.

El ciclo `2026-10` (extractos de octubre, ya pagados) no se carga salvo que
David lo pida, para no cambiar meses pasados del Plan sin que lo vea.

## Lo que queda a criterio de quien construye

- Orden y estilo exactos del bloque y de los modales (siguiendo los
  componentes existentes: `TopeCard`, `TopesModal`, `Banner`).
- Nombres de archivos y componentes, y cómo se leen las tablas en
  `registro/page.tsx` y en el Plan (mismo patrón de `lib/pagos/queries.ts`).
- Cómo se ve la mezcla extracto + consumo en la línea del Plan, mientras se
  note.

## Verificación antes de declarar terminado

- `npx vitest run`, `npx tsc --noEmit`, `npx eslint` en verde, con tests que
  fallaron antes de la implementación.
- Migración ensayada en producción dentro de una transacción deshecha; luego,
  aplicada después del merge y verificada en `information_schema`,
  `pg_policies` y `role_table_grants`, y la prueba de seguridad de la sección 1.
- Revisión por dimensiones distintas (seguridad, arquitectura, tests) y
  `/security-review`; David revisa el diff antes del merge.
- Después de la carga inicial: el bloque de noviembre suma $11.175.521 y el Plan
  de diciembre muestra ese valor "según extracto".
