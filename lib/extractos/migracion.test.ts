import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Contrato estático de la migración 0016: lo que no puede faltar para que las
// tablas queden protegidas por cuenta y los datos sean coherentes. No prueba
// que la política FUNCIONE (eso es el test con SET ROLE en producción).
const sql = () =>
  readFileSync(join(__dirname, "../../supabase/migrations/0016_extractos_tarjeta.sql"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/--.*$/gm, "")
    .replace(/\s+/g, " ")
    .toLowerCase();

const tiene = (re: RegExp) => expect(sql()).toMatch(re);

describe("migración 0016_extractos_tarjeta", () => {
  it("crea las dos tablas", () => {
    tiene(/create table tarjeta_extractos\b/);
    tiene(/create table tarjeta_abonos\b/);
  });

  it("un extracto por tarjeta y ciclo, y destino de la FK compuesta", () => {
    tiene(/unique \(cuenta_id, tarjeta, ciclo\)/);
    tiene(/unique \(id, cuenta_id\)/);
  });

  it("el abono apunta a un extracto de la MISMA cuenta y se borra con él", () => {
    tiene(/foreign key \(extracto_id, cuenta_id\) references tarjeta_extractos \(id, cuenta_id\) on delete cascade/);
  });

  it("montos: mínimo entre 0 y el total; abono positivo", () => {
    tiene(/check \(pago_minimo >= 0 and pago_minimo <= pago_total\)/);
    tiene(/check \(monto > 0\)/);
  });

  it("el vencimiento cae en el mes siguiente al ciclo", () => {
    tiene(
      /to_char\(vence, 'yyyy-mm'\) = to_char\(to_date\(ciclo \|\| '-01', 'yyyy-mm-dd'\) \+ interval '1 month', 'yyyy-mm'\)/,
    );
  });

  it("nada que abra o desarme la protección", () => {
    for (const malo of [/disable row level security/, /drop policy/, /alter policy/, /using \(true\)/, /with check \(true\)/, /security definer/]) {
      expect(sql()).not.toMatch(malo);
    }
  });

  for (const t of ["tarjeta_extractos", "tarjeta_abonos"]) {
    it(`${t}: una sola política (las permisivas se suman con OR)`, () => {
      expect(sql().match(new RegExp(`create policy [^;]* on ${t}\\b`, "g"))).toHaveLength(1);
    });

    it(`${t}: RLS por cuenta`, () => {
      tiene(new RegExp(`alter table ${t} enable row level security`));
      tiene(
        new RegExp(
          `create policy "?${t}_rw"? on ${t} for all using \\(cuenta_id = mi_cuenta\\(\\)\\) with check \\(cuenta_id = mi_cuenta\\(\\)\\)`,
        ),
      );
    });

    it(`${t}: grants explícitos, nada para anon`, () => {
      tiene(new RegExp(`revoke all on table ${t} from anon, authenticated`));
      tiene(new RegExp(`grant select, insert, update, delete on table ${t} to authenticated`));
      expect(sql()).not.toMatch(new RegExp(`grant [^;]* on (table )?${t}\\b[^;]* to [^;]*(anon|public)`));
      expect(sql()).not.toMatch(/on all tables in schema/);
    });
  }
});
