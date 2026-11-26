# "A pagar" — extractos y abonos de tarjeta — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Guardar los extractos de cada tarjeta y sus abonos, mostrar en `/registro` un bloque "A pagar" y hacer que el Plan use el pago total del extracto para ciclos cerrados.

**Architecture:** Dos tablas nuevas con RLS por cuenta (`tarjeta_extractos`, `tarjeta_abonos`). La lógica va en funciones puras (`lib/extractos/calculo.ts`) y las consultas en `lib/extractos/queries.ts`, siguiendo el patrón de `lib/pagos/*`. El Plan recibe extractos y abonos como parámetros opcionales. El consumo (`expenses`) no se toca.

**Tech Stack:** Next.js App Router, React, Supabase (Postgres + RLS), TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-26-a-pagar-extractos-design.md`

## Global Constraints

- Montos en pesos enteros (`number` en TS, `bigint` en SQL); fechas `'YYYY-MM-DD'`; ciclos `'YYYY-MM'` = mes de cierre (`lib/ciclo.ts`).
- "Hoy" siempre con `hoyISO()` (Bogotá). Nunca defaults de fecha en la base.
- Todo por `cuenta_id` con RLS `cuenta_id = mi_cuenta()`; grants explícitos `revoke all … from anon, authenticated; grant select, insert, update, delete … to authenticated`.
- Migración `0016_extractos_tarjeta.sql`, sin sufijo de letra; confirmar que ningún PR abierto usa `0016`.
- El consumo no cambia: `expenses`, topes, quincenas, Historial y análisis no leen extractos.
- Copia en español, como el resto de la app. Textos fijos (exactos):
  - pie del bloque: `El consumo del ciclo y lo que cobra el banco no son iguales: el banco suma saldo arrastrado e intereses y resta abonos.`
  - sin extracto: `Todavía no cargaste el extracto de este ciclo. Se paga el {etiquetaPago(ciclo)}.`
  - confirmar borrado: `Esto borra el extracto y sus abonos.`
  - etiquetas de origen del Plan: `real` → `consumo del ciclo`, `extracto` → `según extracto`; mezcla → sufijo ` + consumo`.
- Nivel L3: TDD; revisión por dimensiones (seguridad, arquitectura, tests) y `/security-review` antes del PR; David revisa el diff antes del merge; la migración se aplica después del merge, con su aprobación.

## Review Focus

1. **Montos escritos con formato colombiano** ("5.481.383" o "5.694.138,37"): deben quedar en 5481383 / 5694138, nunca en 5 ni en 569413837. Test: `parsearMonto` en Task 2.
2. **Extracto con pago total 0** (todo pagado o saldo a favor): debe verse "pagado", sin "falta" negativo. Test en `resumenAPagar` (Task 2).
3. **Tarjeta "Otra"** (p. ej. la 6152): la clave generada debe cumplir el `check` de la base (`^[a-z0-9-]{1,40}$`), o el guardado falla sin explicación. Test: `claveTarjetaOtra` (Task 2).
4. **Borrar un extracto** debe quitar también sus abonos de la pantalla, no solo de la base (cascada). Test: `quitarExtracto` (Task 2).
5. **Error de lectura** de extractos o abonos: la pantalla entra en solo lectura, no muestra "Todavía no cargaste el extracto". Se cubre al incluir los errores en `lecturaFallida` (Task 5) y se verifica a mano.

---

### Task 1: Migración y tipos

**Files:**
- Create: `supabase/migrations/0016_extractos_tarjeta.sql`
- Create: `lib/extractos/migracion.test.ts`
- Modify: `lib/types.ts` (tipos de fila y entradas de `Database`, junto a `PlanPago`)

**Interfaces:**
- Produces (en `lib/types.ts`):
  - `interface TarjetaExtracto { id: string; cuenta_id: string; tarjeta: string; nombre: string; ciclo: string; fecha_corte: string | null; vence: string; pago_total: number; pago_minimo: number; created_by: string | null; created_at: string; updated_at: string }`
  - `interface TarjetaAbono { id: string; cuenta_id: string; extracto_id: string; fecha: string; monto: number; nota: string | null; created_by: string | null; created_at: string }`
  - `Database['public']['Tables']['tarjeta_extractos' | 'tarjeta_abonos']` con `Row`/`Insert`/`Update`, igual que `plan_pagos`.

- [ ] **Step 1: Test de contrato de la migración (falla: el archivo no existe)**

`lib/extractos/migracion.test.ts` lee el archivo y verifica, con regex insensibles a mayúsculas y espacios:
`create table tarjeta_extractos`, `create table tarjeta_abonos`; `unique (cuenta_id, tarjeta, ciclo)`; `unique (id, cuenta_id)`;
`foreign key (extracto_id, cuenta_id) references tarjeta_extractos (id, cuenta_id) on delete cascade`;
`check (pago_minimo >= 0 and pago_minimo <= pago_total)`; `check (monto > 0)`;
el check ciclo↔vence de la spec (`to_char(vence, 'YYYY-MM') = to_char(to_date(ciclo || '-01', 'YYYY-MM-DD') + interval '1 month', 'YYYY-MM')`);
`enable row level security` y una política con `cuenta_id = mi_cuenta()` **para cada tabla**;
`revoke all on table <t> from anon, authenticated` y `grant select, insert, update, delete on table <t> to authenticated` **para cada tabla**.

- [ ] **Step 2: Correr y ver que falla** — `npx vitest run lib/extractos/migracion.test.ts` → FAIL (ENOENT).

- [ ] **Step 3: Escribir la migración** con las columnas, checks y FKs de la sección 1 de la spec, y triggers como `0013`: `set_created_by` en insert para ambas tablas; una función que conserva `created_by` en update por tabla; `set_updated_at` en `tarjeta_extractos`; índice en `tarjeta_abonos (extracto_id)`. Agregar los tipos a `lib/types.ts`.

- [ ] **Step 4: Verde y typecheck** — `npx vitest run lib/extractos/migracion.test.ts` PASS; `npx tsc --noEmit` exit 0.

- [ ] **Step 5: Ensayo en producción sin dejar rastro.** Ejecutar el archivo dentro de un `do $do$ … execute $mig$<archivo>$mig$; … raise exception 'ENSAYO …' end $do$`. Dentro del bloque: insertar un extracto válido (ciclo `2026-11`, vence `2026-12-02`) y un abono; contar ambos; y comprobar en `information_schema.tables` que existen. Esperado: el error del ensayo trae los conteos 1/1. Después, `to_regclass('public.tarjeta_extractos')` es `null` (no quedó nada).

- [ ] **Step 6: Commit** — `feat(db): tablas de extractos y abonos de tarjeta (0016)`.

### Task 2: Cálculo puro del bloque

**Files:**
- Create: `lib/extractos/calculo.ts`
- Test: `lib/extractos/calculo.test.ts`

**Interfaces:**
- Consumes: `TarjetaExtracto`, `TarjetaAbono` (Task 1); `estadoPago`, `EstadoPago` de `lib/pagos/estado.ts`; `estadoCiclo` de `lib/plan/calculo.ts`; `desplazarMes`, `mesDe`, `cicloPago` de `lib/ciclo.ts`.
- Produces:
  - `interface ResumenTarjeta { extractoId: string; tarjeta: string; nombre: string; vence: string; pagoTotal: number; pagoMinimo: number; abonado: number; falta: number; aFavor: number; minimoCubierto: boolean; estado: EstadoPago }`
  - `interface ResumenAPagar { tarjetas: ResumenTarjeta[]; pagoTotal: number; abonado: number; falta: number; venceMasProximo: string | null }`
  - `resumenAPagar(extractos: TarjetaExtracto[], abonos: TarjetaAbono[], ciclo: string, hoy: string): ResumenAPagar`
  - `cicloDelBloque(cicloVisto: string, extractos: TarjetaExtracto[], abonos: TarjetaAbono[], hoy: string): string | null`
  - `venceCoincideConCiclo(ciclo: string, vence: string): boolean`
  - `parsearMonto(texto: string): number | null`
  - `claveTarjetaOtra(ultimos4: string): string | null`
  - `quitarExtracto(extractos: TarjetaExtracto[], abonos: TarjetaAbono[], id: string): { extractos: TarjetaExtracto[]; abonos: TarjetaAbono[] }`

- [ ] **Step 1: Tests (fallan: el módulo no existe).** Fábricas `ext(over)` y `abono(over)` en el test. Datos base, el caso real de noviembre:
  VISA `{ id:"v", tarjeta:"principal", nombre:"VISA ·8244", ciclo:"2026-11", vence:"2026-12-02", pago_total:5_481_383, pago_minimo:3_204_854 }`,
  Occidente `{ id:"o", tarjeta:"respaldo", nombre:"Occidente ·7095", ciclo:"2026-11", vence:"2026-12-02", pago_total:5_694_138, pago_minimo:164_000 }`.

  `resumenAPagar`:
  - sin extractos → `{ tarjetas: [], pagoTotal: 0, abonado: 0, falta: 0, venceMasProximo: null }`
  - ambos, sin abonos, hoy `2026-11-26` → `pagoTotal 11_175_521`, `falta 11_175_521`, `venceMasProximo "2026-12-02"`, estados `"pendiente"`; orden por vence y luego nombre ("Occidente ·7095" antes que "VISA ·8244").
  - estado por fecha: hoy `2026-11-30` → `"vence_pronto"`; hoy `2026-12-03` → `"vencido"`.
  - dos abonos a VISA (3_000_000 y 2_481_383) → VISA `falta 0`, `estado "pagado"`, `aFavor 0`; total `falta 5_694_138`.
  - abono de 6_000_000 a VISA → `aFavor 518_617`, `falta 0`.
  - abono de 3_204_854 a VISA → `minimoCubierto true`; de 3_204_853 → `false`.
  - extracto con `pago_total 0, pago_minimo 0` → `estado "pagado"`, `falta 0` (Review Focus 2).
  - abonos de otro `extracto_id` y extractos de otro ciclo no cuentan.
  - `venceMasProximo` ignora tarjetas con `falta 0`.

  `cicloDelBloque` (hoy `2026-11-26`, ciclo en curso `2026-12`):
  - viendo `2026-12` con VISA de `2026-11` impaga → `"2026-11"`
  - viendo `2026-12` sin ningún extracto de `2026-11` (hoy ≤ `cicloPago("2026-11")`) → `"2026-11"`
  - viendo `2026-12` con todo `2026-11` pagado y hoy `2026-12-05` → `null`
  - viendo `2026-11` (cerrado) → `"2026-11"`; viendo `2027-01` (no iniciado) → `null`

  `venceCoincideConCiclo`: (`2026-11`,`2026-12-02`) true; (`2026-11`,`2027-01-05`) false; (`2026-12`,`2027-01-04`) true.
  `parsearMonto`: `"5.481.383"` → 5481383; `"5.694.138,37"` → 5694138; `"$ 62.176"` → 62176; `""` → null; `"abc"` → null; `"0"` → 0.
  `claveTarjetaOtra`: `"6152"` → `"otra-6152"`; `"61a2"` → null; `""` → null.
  `quitarExtracto` con id `"v"` → quita VISA y sus abonos; deja Occidente y los suyos.

- [ ] **Step 2: Correr y ver que fallan** — `npx vitest run lib/extractos/calculo.test.ts` → FAIL (módulo no encontrado).

- [ ] **Step 3: Implementar** en `lib/extractos/calculo.ts`. `estado` = `estadoPago(vence, falta === 0, hoy)`. `cicloDelBloque`: cerrado → el mismo; en curso → el anterior si alguno de sus extractos tiene `falta > 0` o `vence >= hoy`, o si no tiene extractos y `hoy <= cicloPago(anterior)`; si no, `null`; no iniciado → `null`. `parsearMonto`: quita todo salvo dígitos y coma, descarta lo que va después de la coma.

- [ ] **Step 4: Verde** — mismo comando, PASS; `npx tsc --noEmit` exit 0.

- [ ] **Step 5: Commit** — `feat(extractos): cálculo de lo que falta por pagar por tarjeta`.

### Task 3: Consultas

**Files:**
- Create: `lib/extractos/queries.ts`
- Test: `lib/extractos/queries.test.ts`

**Interfaces:**
- Consumes: tipos de Task 1; `sinTipar` de `lib/supabase/queries.ts`; mismo `Resultado<T>` que `lib/pagos/queries.ts`.
- Produces:
  - `type NuevoExtracto = Pick<TarjetaExtracto, "tarjeta" | "nombre" | "ciclo" | "fecha_corte" | "vence" | "pago_total" | "pago_minimo">`
  - `listarExtractos(supabase): Promise<Resultado<TarjetaExtracto[]>>` — orden `ciclo.asc,tarjeta.asc`
  - `listarAbonos(supabase): Promise<Resultado<TarjetaAbono[]>>` — orden `fecha.asc,id.asc`
  - `guardarExtracto(supabase, cuentaId, datos: NuevoExtracto): Promise<Resultado<TarjetaExtracto>>` — upsert `on_conflict=cuenta_id,tarjeta,ciclo`
  - `borrarExtracto(supabase, cuentaId, id): Promise<{ error }>` — DELETE con `cuenta_id=eq.` e `id=eq.`
  - `registrarAbono(supabase, cuentaId, extractoId, monto, fecha, nota: string | null): Promise<Resultado<TarjetaAbono>>` — insert
  - `borrarAbono(supabase, cuentaId, id): Promise<{ error }>`

- [ ] **Step 1: Tests (fallan)** con el `clienteQueCaptura` de `lib/pagos/queries.test.ts` (copiarlo). Uno por función: URL con la tabla correcta, `order=` exacto, `on_conflict=cuenta_id,tarjeta,ciclo` y `resolution=merge-duplicates` en el upsert, cuerpo JSON exacto con `cuenta_id`, filtros del DELETE, y "propaga el error de la base" con `{ code: "23514" }` en `guardarExtracto`.
- [ ] **Step 2:** `npx vitest run lib/extractos/queries.test.ts` → FAIL.
- [ ] **Step 3:** Implementar siguiendo `lib/pagos/queries.ts` (lecturas tipadas; escrituras con `sinTipar`).
- [ ] **Step 4:** PASS; `npx tsc --noEmit` exit 0.
- [ ] **Step 5: Commit** — `feat(extractos): consultas de extractos y abonos`.

### Task 4: El Plan usa el extracto

**Files:**
- Modify: `lib/plan/etiquetas.ts`, `lib/plan/etiquetas.test.ts`
- Modify: `lib/plan/calculo.ts` (`TCPlan`, `calcularTC`, `calcularPlan`), `lib/plan/calculo.test.ts`
- Modify: `components/plan/DetalleMes.tsx` (etiqueta + mezcla), `components/plan/GraficaAhorro.tsx` (`extracto` cuenta como dato firme, igual que `real`)
- Modify: `app/(app)/plan/page.tsx`, `components/plan/PlanClient.tsx` (cargar y pasar extractos y abonos)

**Interfaces:**
- Consumes: Task 1 (tipos), Task 3 (`listarExtractos`, `listarAbonos`).
- Produces:
  - `OrigenTC` incluye `"extracto"`.
  - `TCPlan` gana `mezcla?: boolean` (true solo con `origen "extracto"` y alguna tarjeta del sistema sin extracto y con consumo > 0).
  - `calcularTC(gastos, ajustes, mes, hoy, extractos: TarjetaExtracto[] = [], abonos: TarjetaAbono[] = []): TCPlan`
  - `calcularPlan({ …, extractos?: TarjetaExtracto[], abonos?: TarjetaAbono[] })`

- [ ] **Step 1: Tests (fallan).**
  `etiquetas.test.ts`: cambiar la expectativa de `"real"` a `"consumo del ciclo"`; agregar `etiquetaOrigenTC("extracto")` → `"según extracto"`.
  `calculo.test.ts`: la fábrica `gasto(fecha, monto, tarjeta = "principal")` gana el tercer parámetro. Con `hoy "2026-11-26"`, mes `"2026-12"` (paga el ciclo cerrado `2026-11`), gastos `gasto("2026-11-01", 9_000_000)` y `gasto("2026-11-02", 5_000_000, "respaldo")`, y los extractos VISA y Occidente de Task 2:
  - ambos → `{ monto: 11_175_521, origen: "extracto", editable: false, ciclo: "2026-11", referencia: 14_000_000, origenReferencia: "real", mezcla: false }`
  - solo VISA → `monto 10_481_383`, `mezcla true`
  - ambos + `{ tarjeta: "otra-6152", pago_total: 62_176, pago_minimo: 62_176 }` → `monto 11_237_697`
  - abono a VISA con fecha `2026-11-28` de 1_000_000 → `monto 10_175_521`; con fecha `2026-12-02` → `11_175_521`
  - mes `"2027-01"` (ciclo `2026-12` en curso) con un extracto de ciclo `2026-12` cargado → `origen "ritmo"` (lo ignora)
  - `calcularPlan` pasa `extractos`/`abonos` a cada mes: el mes `2026-12` del plan tiene `tc.monto 11_175_521`.
  Los tests existentes de `calcularTC` no cambian (sin extractos = igual que hoy).
- [ ] **Step 2:** `npx vitest run lib/plan` → FAIL en los nuevos.
- [ ] **Step 3:** Implementar la regla de la sección 2 de la spec (por extracto `max(0, pago_total − abonos con fecha < "${mes}-01")`, más el consumo de `principal`/`respaldo` sin extracto en ese ciclo). Mostrar la etiqueta con el sufijo ` + consumo` cuando `mezcla`. Cargar extractos y abonos en `plan/page.tsx` con sus errores dentro de `lecturaFallida`.
- [ ] **Step 4:** `npx vitest run` (suite completa) PASS; `npx tsc --noEmit` y `npx eslint .` exit 0.
- [ ] **Step 5: Commit** — `feat(plan): la tarjeta de un ciclo cerrado usa el extracto si existe`.

### Task 5: Bloque "A pagar" en /registro

**Files:**
- Create: `components/registro/APagarCard.tsx`, `components/registro/ExtractoModal.tsx`, `components/registro/AbonoModal.tsx`
- Modify: `app/(app)/registro/page.tsx` (cargar extractos y abonos; sus errores van en `lecturaFallida`)
- Modify: `components/registro/RegistroClient.tsx` (estado, `cicloDelBloque`, montar el bloque debajo de `TopeCard`, modales, toasts)

**Interfaces:**
- Consumes: Task 2 (`resumenAPagar`, `cicloDelBloque`, `venceCoincideConCiclo`, `parsearMonto`, `claveTarjetaOtra`, `quitarExtracto`), Task 3 (consultas), `etiquetaCiclo`, `etiquetaPago` (`lib/labels.ts`), `pesos` (`lib/money.ts`), `Modal`/`Button` (como `TopesModal`).
- Produces: `APagarCard({ ciclo, esCicloAnterior, resumen, soloLectura, onNuevoExtracto, onEditarExtracto, onAbonar })`; `ExtractoModal({ ciclo, inicial, onGuardar, onBorrar, onCerrar })`; `AbonoModal({ resumen, abonos, onRegistrar, onBorrar, onCerrar })`.

- [ ] **Step 1: Cablear la carga** en `registro/page.tsx` y las props nuevas de `RegistroClient` (`extractosIniciales`, `abonosIniciales`). `npx tsc --noEmit` exit 0.
- [ ] **Step 2: `APagarCard`** según el boceto de la spec. Título `A pagar · vence {fecha}` o, si `esCicloAnterior`, `A pagar · ciclo {etiquetaCiclo(ciclo)}`. Por tarjeta: total, mínimo, abonado, falta y estado. Fila de total. Pie con el texto fijo. Estado vacío con el texto fijo y `[+ Extracto]`. Con `soloLectura`, sin botones.
- [ ] **Step 3: `ExtractoModal`**: tarjeta (Principal / Respaldo / Otra → últimos 4 dígitos con `claveTarjetaOtra` y nombre), pago total y mínimo con `parsearMonto`, fecha límite (por defecto `cicloPago(ciclo)`), fecha de corte opcional. Errores en el modal, sin guardar:
  - fecha fuera del mes siguiente (`venceCoincideConCiclo`) → `La fecha límite tiene que caer en {mes siguiente}.`
  - mínimo mayor que total → `El mínimo no puede ser mayor que el pago total.`
  Al editar, botón Borrar con el texto de confirmación fijo.
- [ ] **Step 4: `AbonoModal`**: monto por defecto = falta, fecha por defecto `hoyISO()`, nota opcional; lista de abonos del extracto con Borrar.
- [ ] **Step 5: `RegistroClient`**: estado local de extractos y abonos. Tras cada escritura, actualizar el estado con lo que devuelve la base (borrado de extracto con `quitarExtracto`); en error, `mostrar(...)` y no tocar el estado. Montar el bloque solo si `cicloDelBloque(...) !== null`.
- [ ] **Step 6: Verificación** — `npx vitest run`, `npx tsc --noEmit`, `npx eslint .` exit 0. No hay tests de componentes en el repo: la revisión visual la hace David en el preview de Vercel del PR (Claude no puede iniciar sesión).
- [ ] **Step 7: Commit** — `feat(registro): bloque "A pagar" con extractos y abonos`.

### Task 6: Revisión, PR y despliegue (operativo)

- [ ] **Step 1:** Revisión por tres dimensiones distintas (seguridad/RLS, arquitectura, tests) y `/security-review`; aplicar lo que encuentren con su test.
- [ ] **Step 2:** PR con resumen, evidencia del ensayo de la migración y el procedimiento de despliegue. David revisa el diff y mergea.
- [ ] **Step 3 (después del merge, con aprobación explícita de David):** aplicar `0016` en una sola transacción (`begin; set local lock_timeout = '3s'; <archivo>; commit;`). Verificar en `information_schema.columns`, `pg_policies` (una política por tabla) y `role_table_grants` (solo `authenticated`; `anon` sin filas).
- [ ] **Step 4: Prueba de seguridad** de la sección 1 de la spec con `SET ROLE authenticated` y `request.jwt.claims` de un miembro: debe pasar leer y escribir lo propio; debe fallar ver o escribir otra cuenta y un abono a un extracto ajeno. Sin capturar excepciones dentro del bloque que cambió el rol, porque el rol vuelve a superusuario.
- [ ] **Step 5: Carga inicial** del ciclo `2026-11` (con aprobación). Antes, confirmar en el PDF el mínimo de Occidente y si los ~$62.176 de la 6152 son total o mínimo. Verificar por SQL: la suma de `pago_total` de `2026-11` = 11.175.521 (más la 6152 si se carga).
- [ ] **Step 6:** Pedirle a David que confirme en la app el bloque de noviembre y el Plan de diciembre "según extracto".
