import { describe, it, expect } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { listarExtractos, listarAbonos, guardarExtracto, borrarExtracto, registrarAbono, borrarAbono } from "./queries";

// Copia del de lib/pagos/queries.test.ts: captura lo que el cliente manda a PostgREST.
function clienteQueCaptura(respuesta: unknown, status = 200) {
  const peticiones: { url: string; metodo: string; cuerpo: string | null; headers: Headers }[] = [];
  const supabase = createClient("https://ejemplo.supabase.co", "llave-de-prueba", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        peticiones.push({
          url: decodeURIComponent(typeof input === "string" ? input : input.toString()),
          metodo: init?.method ?? "GET",
          cuerpo: typeof init?.body === "string" ? init.body : null,
          headers: new Headers(init?.headers),
        });
        const body = status === 204 ? null : JSON.stringify(respuesta);
        return new Response(body, { status, headers: { "Content-Type": "application/json" } });
      }) as typeof fetch,
    },
  });
  return { supabase, peticiones };
}

const DATOS = {
  tarjeta: "principal",
  nombre: "VISA ·8244",
  ciclo: "2026-11",
  fecha_corte: "2026-11-16",
  vence: "2026-12-02",
  pago_total: 5_481_383,
  pago_minimo: 3_204_854,
};

describe("listarExtractos", () => {
  it("lee tarjeta_extractos ordenado por (ciclo, tarjeta), que es único por cuenta", async () => {
    const { supabase, peticiones } = clienteQueCaptura([]);
    await listarExtractos(supabase);
    expect(peticiones[0].url).toContain("/tarjeta_extractos?");
    expect(peticiones[0].url.match(/order=([^&]+)/)?.[1]).toBe("ciclo.asc,tarjeta.asc");
  });
});

describe("listarAbonos", () => {
  it("lee tarjeta_abonos ordenado por fecha y luego id", async () => {
    const { supabase, peticiones } = clienteQueCaptura([]);
    await listarAbonos(supabase);
    expect(peticiones[0].url).toContain("/tarjeta_abonos?");
    expect(peticiones[0].url.match(/order=([^&]+)/)?.[1]).toBe("fecha.asc,id.asc");
  });
});

describe("guardarExtracto", () => {
  it("upsert sobre (cuenta_id, tarjeta, ciclo): cargar dos veces el mismo extracto lo corrige", async () => {
    const fila = { id: "e1", cuenta_id: "c1", ...DATOS };
    const { supabase, peticiones } = clienteQueCaptura(fila);
    const { data, error } = await guardarExtracto(supabase, "c1", DATOS);
    expect(peticiones[0].metodo).toBe("POST");
    expect(peticiones[0].url).toContain("/tarjeta_extractos?");
    expect(peticiones[0].url).toContain("on_conflict=cuenta_id,tarjeta,ciclo");
    expect(peticiones[0].headers.get("Prefer")).toContain("resolution=merge-duplicates");
    expect(JSON.parse(peticiones[0].cuerpo!)).toEqual({ cuenta_id: "c1", ...DATOS });
    expect(error).toBeNull();
    expect(data).toEqual(fila);
  });

  it("propaga el error de la base", async () => {
    const { supabase } = clienteQueCaptura({ code: "23514", message: "check" }, 400);
    const { data, error } = await guardarExtracto(supabase, "c1", DATOS);
    expect(data).toBeNull();
    expect(error?.code).toBe("23514");
  });
});

describe("borrarExtracto", () => {
  it("borra filtrando por cuenta e id", async () => {
    const { supabase, peticiones } = clienteQueCaptura(null, 204);
    const { error } = await borrarExtracto(supabase, "c1", "e1");
    expect(error).toBeNull();
    expect(peticiones[0].metodo).toBe("DELETE");
    expect(peticiones[0].url).toContain("/tarjeta_extractos?");
    expect(peticiones[0].url).toContain("cuenta_id=eq.c1");
    expect(peticiones[0].url).toContain("id=eq.e1");
  });
});

describe("registrarAbono", () => {
  it("inserta el abono con la fecha explícita", async () => {
    const fila = { id: "a1", cuenta_id: "c1", extracto_id: "e1", fecha: "2026-11-30", monto: 1_000_000, nota: "PSE" };
    const { supabase, peticiones } = clienteQueCaptura(fila);
    const { data, error } = await registrarAbono(supabase, "c1", "e1", 1_000_000, "2026-11-30", "PSE");
    expect(peticiones[0].metodo).toBe("POST");
    expect(peticiones[0].url).toContain("/tarjeta_abonos?");
    expect(peticiones[0].url).not.toContain("on_conflict");
    expect(JSON.parse(peticiones[0].cuerpo!)).toEqual({ cuenta_id: "c1", extracto_id: "e1", monto: 1_000_000, fecha: "2026-11-30", nota: "PSE" });
    expect(error).toBeNull();
    expect(data).toEqual(fila);
  });
});

describe("borrarAbono", () => {
  it("borra filtrando por cuenta e id", async () => {
    const { supabase, peticiones } = clienteQueCaptura(null, 204);
    const { error } = await borrarAbono(supabase, "c1", "a1");
    expect(error).toBeNull();
    expect(peticiones[0].metodo).toBe("DELETE");
    expect(peticiones[0].url).toContain("/tarjeta_abonos?");
    expect(peticiones[0].url).toContain("cuenta_id=eq.c1");
    expect(peticiones[0].url).toContain("id=eq.a1");
  });
});
