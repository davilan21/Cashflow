import { describe, it, expect } from "vitest";
import {
  resumenAPagar,
  cicloDelBloque,
  venceCoincideConCiclo,
  parsearMonto,
  claveTarjetaOtra,
  quitarExtracto,
  bloqueAPagar,
  validarExtracto,
  extractoExistente,
} from "./calculo";
import type { TarjetaAbono, TarjetaExtracto } from "@/lib/types";

function ext(over: Partial<TarjetaExtracto> = {}): TarjetaExtracto {
  return {
    id: "x",
    cuenta_id: "c",
    tarjeta: "principal",
    nombre: "Tarjeta",
    ciclo: "2026-11",
    fecha_corte: null,
    vence: "2026-12-02",
    pago_total: 0,
    pago_minimo: 0,
    created_by: null,
    created_at: "2026-11-26T00:00:00Z",
    updated_at: "2026-11-26T00:00:00Z",
    ...over,
  };
}

let n = 0;
function abono(over: Partial<TarjetaAbono> = {}): TarjetaAbono {
  return {
    id: `a${++n}`,
    cuenta_id: "c",
    extracto_id: "v",
    fecha: "2026-11-28",
    monto: 0,
    nota: null,
    created_by: null,
    created_at: "2026-11-28T00:00:00Z",
    ...over,
  };
}

// El caso real de noviembre de 2026.
const VISA = ext({ id: "v", tarjeta: "principal", nombre: "VISA ·8244", pago_total: 5_481_383, pago_minimo: 3_204_854 });
const OCC = ext({ id: "o", tarjeta: "respaldo", nombre: "Occidente ·7095", pago_total: 5_694_138, pago_minimo: 164_000 });

describe("resumenAPagar", () => {
  it("sin extractos: todo en cero", () => {
    expect(resumenAPagar([], [], "2026-11", "2026-11-26")).toEqual({
      tarjetas: [],
      pagoTotal: 0,
      abonado: 0,
      falta: 0,
      venceMasProximo: null,
    });
  });

  it("noviembre real, sin abonos: falta 11.175.521", () => {
    const r = resumenAPagar([VISA, OCC], [], "2026-11", "2026-11-26");
    expect(r.pagoTotal).toBe(11_175_521);
    expect(r.abonado).toBe(0);
    expect(r.falta).toBe(11_175_521);
    expect(r.venceMasProximo).toBe("2026-12-02");
    expect(r.tarjetas.map((t) => t.estado)).toEqual(["pendiente", "pendiente"]);
  });

  it("ordena por vencimiento y luego por nombre", () => {
    const r = resumenAPagar([VISA, OCC], [], "2026-11", "2026-11-26");
    expect(r.tarjetas.map((t) => t.nombre)).toEqual(["Occidente ·7095", "VISA ·8244"]);
    const antes = ext({ id: "z", nombre: "Zeta", vence: "2026-12-01", pago_total: 10 });
    expect(resumenAPagar([VISA, antes], [], "2026-11", "2026-11-26").tarjetas[0].nombre).toBe("Zeta");
  });

  it("el estado depende de la fecha: pronto el 30 y vencido el 3", () => {
    expect(resumenAPagar([VISA], [], "2026-11", "2026-11-30").tarjetas[0].estado).toBe("vence_pronto");
    expect(resumenAPagar([VISA], [], "2026-11", "2026-12-03").tarjetas[0].estado).toBe("vencido");
  });

  it("dos abonos que completan la VISA la dejan pagada", () => {
    const abonos = [abono({ monto: 3_000_000 }), abono({ monto: 2_481_383 })];
    const r = resumenAPagar([VISA, OCC], abonos, "2026-11", "2026-11-26");
    const v = r.tarjetas.find((t) => t.extractoId === "v")!;
    expect(v.abonado).toBe(5_481_383);
    expect(v.falta).toBe(0);
    expect(v.aFavor).toBe(0);
    expect(v.estado).toBe("pagado");
    expect(r.abonado).toBe(5_481_383);
    expect(r.falta).toBe(5_694_138);
  });

  it("abonar de más deja saldo a favor y falta 0, nunca negativo", () => {
    const v = resumenAPagar([VISA], [abono({ monto: 6_000_000 })], "2026-11", "2026-11-26").tarjetas[0];
    expect(v.falta).toBe(0);
    expect(v.aFavor).toBe(518_617);
  });

  it("el mínimo queda cubierto justo cuando lo abonado lo alcanza", () => {
    const cubre = (monto: number) =>
      resumenAPagar([VISA], [abono({ monto })], "2026-11", "2026-11-26").tarjetas[0].minimoCubierto;
    expect(cubre(3_204_854)).toBe(true);
    expect(cubre(3_204_853)).toBe(false);
  });

  it("un extracto con pago total 0 se ve pagado, sin falta", () => {
    const t = resumenAPagar([ext({ id: "p", pago_total: 0, pago_minimo: 0 })], [], "2026-11", "2026-12-10").tarjetas[0];
    expect(t.estado).toBe("pagado");
    expect(t.falta).toBe(0);
    expect(t.aFavor).toBe(0);
  });

  it("no cuenta abonos de otro extracto ni extractos de otro ciclo", () => {
    const otroCiclo = ext({ id: "viejo", ciclo: "2026-10", vence: "2026-11-02", pago_total: 9_999 });
    const r = resumenAPagar([VISA, otroCiclo], [abono({ extracto_id: "viejo", monto: 1_000 })], "2026-11", "2026-11-26");
    expect(r.tarjetas.map((t) => t.extractoId)).toEqual(["v"]);
    expect(r.abonado).toBe(0);
    expect(r.pagoTotal).toBe(5_481_383);
  });

  it("venceMasProximo ignora las tarjetas ya pagadas", () => {
    const pronto = ext({ id: "p", nombre: "Pronto", vence: "2026-12-01", pago_total: 100, pago_minimo: 0 });
    const r = resumenAPagar([VISA, pronto], [abono({ extracto_id: "p", monto: 100 })], "2026-11", "2026-11-26");
    expect(r.venceMasProximo).toBe("2026-12-02");
    const todo = resumenAPagar([pronto], [abono({ extracto_id: "p", monto: 100 })], "2026-11", "2026-11-26");
    expect(todo.venceMasProximo).toBeNull();
  });
});

describe("cicloDelBloque", () => {
  const HOY = "2026-11-26"; // ciclo en curso: 2026-12

  it("en el ciclo en curso muestra el anterior si tiene algo impago", () => {
    expect(cicloDelBloque("2026-12", [VISA], [], HOY)).toBe("2026-11");
  });

  it("en el ciclo en curso muestra el anterior sin extractos mientras no pase su fecha de pago", () => {
    expect(cicloDelBloque("2026-12", [], [], HOY)).toBe("2026-11");
    expect(cicloDelBloque("2026-12", [], [], "2026-12-02")).toBe("2026-11");
    expect(cicloDelBloque("2026-12", [], [], "2026-12-03")).toBeNull();
  });

  it("deja de mostrar el anterior cuando todo está pagado y ya venció", () => {
    const abonos = [abono({ extracto_id: "v", monto: 5_481_383 }), abono({ extracto_id: "o", monto: 5_694_138 })];
    expect(cicloDelBloque("2026-12", [VISA, OCC], abonos, "2026-12-05")).toBeNull();
    // Pagado pero todavía no vence: se sigue viendo.
    expect(cicloDelBloque("2026-12", [VISA, OCC], abonos, HOY)).toBe("2026-11");
  });

  it("un ciclo cerrado muestra sus propios extractos; uno no iniciado, nada", () => {
    expect(cicloDelBloque("2026-11", [VISA], [], HOY)).toBe("2026-11");
    expect(cicloDelBloque("2027-01", [VISA], [], HOY)).toBeNull();
  });
});

describe("venceCoincideConCiclo", () => {
  it("la fecha límite cae en el mes siguiente al ciclo", () => {
    expect(venceCoincideConCiclo("2026-11", "2026-12-02")).toBe(true);
    expect(venceCoincideConCiclo("2026-11", "2027-01-05")).toBe(false);
    expect(venceCoincideConCiclo("2026-12", "2027-01-04")).toBe(true);
    expect(venceCoincideConCiclo("2026-11", "2026-11-30")).toBe(false);
  });
});

describe("parsearMonto", () => {
  it("entiende el formato colombiano y descarta centavos", () => {
    expect(parsearMonto("5.481.383")).toBe(5_481_383);
    expect(parsearMonto("5.694.138,37")).toBe(5_694_138);
    expect(parsearMonto("$ 62.176")).toBe(62_176);
    expect(parsearMonto("0")).toBe(0);
  });

  it("vacío o sin dígitos es null", () => {
    expect(parsearMonto("")).toBeNull();
    expect(parsearMonto("abc")).toBeNull();
    expect(parsearMonto(",50")).toBeNull();
  });
});

describe("claveTarjetaOtra", () => {
  it("cuatro dígitos dan una clave que cumple el check de la base", () => {
    const clave = claveTarjetaOtra("6152");
    expect(clave).toBe("otra-6152");
    expect(clave).toMatch(/^[a-z0-9-]{1,40}$/);
    expect(claveTarjetaOtra(" 6152 ")).toBe("otra-6152");
  });

  it("cualquier otra cosa es null", () => {
    expect(claveTarjetaOtra("61a2")).toBeNull();
    expect(claveTarjetaOtra("")).toBeNull();
    expect(claveTarjetaOtra("615")).toBeNull();
    expect(claveTarjetaOtra("61522")).toBeNull();
  });
});

describe("quitarExtracto", () => {
  it("quita el extracto y sus abonos, deja los demás", () => {
    const av = abono({ extracto_id: "v", monto: 1 });
    const ao = abono({ extracto_id: "o", monto: 2 });
    const r = quitarExtracto([VISA, OCC], [av, ao], "v");
    expect(r.extractos.map((e) => e.id)).toEqual(["o"]);
    expect(r.abonos.map((a) => a.id)).toEqual([ao.id]);
  });
});

describe("cicloDelBloque: bordes", () => {
  it("una deuda vencida e impaga se sigue viendo", () => {
    expect(cicloDelBloque("2026-12", [VISA], [], "2026-12-05")).toBe("2026-11");
  });

  it("pagado se ve hasta el día del vencimiento inclusive", () => {
    const pagada = [abono({ extracto_id: "v", monto: 5_481_383 })];
    expect(cicloDelBloque("2026-12", [VISA], pagada, "2026-12-02")).toBe("2026-11");
    expect(cicloDelBloque("2026-12", [VISA], pagada, "2026-12-03")).toBeNull();
  });

  it("el 14 el ciclo sigue en curso; el 15 ya está cerrado", () => {
    // 2026-11 = 15 oct – 14 nov.
    expect(cicloDelBloque("2026-11", [VISA], [], "2026-11-14")).toBeNull();
    expect(cicloDelBloque("2026-11", [VISA], [], "2026-11-15")).toBe("2026-11");
  });
});

describe("bloqueAPagar", () => {
  it("con error de lectura no hay bloque: nunca dice 'todavía no cargaste'", () => {
    expect(bloqueAPagar("2026-12", [], [], "2026-11-30", true)).toBeNull();
    expect(bloqueAPagar("2026-11", [], [], "2026-11-30", true)).toBeNull();
  });

  it("sin error devuelve el ciclo y su resumen", () => {
    const b = bloqueAPagar("2026-12", [VISA, OCC], [], "2026-11-30", false)!;
    expect(b.ciclo).toBe("2026-11");
    expect(b.resumen.falta).toBe(11_175_521);
    expect(bloqueAPagar("2027-01", [VISA], [], "2026-11-30", false)).toBeNull();
  });
});

describe("parsearMonto: formatos que no son colombianos", () => {
  it("rechaza el formato estadounidense en vez de leer 5", () => {
    expect(parsearMonto("5,481,383")).toBeNull();
    expect(parsearMonto("5,694,138.37")).toBeNull();
  });

  it("acepta una coma decimal con uno o dos dígitos", () => {
    expect(parsearMonto("62.176,5")).toBe(62_176);
    expect(parsearMonto("62176,50")).toBe(62_176);
  });
});

describe("validarExtracto", () => {
  const FORM = {
    tarjetaFija: null,
    opcion: "principal" as const,
    ultimos4: "",
    nombre: "VISA ·8244",
    total: "5.481.383",
    minimo: "3.204.854",
    vence: "2026-12-02",
    corte: "2026-11-16",
  };

  it("arma los datos del extracto", () => {
    expect(validarExtracto(FORM, "2026-11")).toEqual({
      datos: {
        tarjeta: "principal",
        nombre: "VISA ·8244",
        ciclo: "2026-11",
        fecha_corte: "2026-11-16",
        vence: "2026-12-02",
        pago_total: 5_481_383,
        pago_minimo: 3_204_854,
      },
    });
  });

  it("mínimo vacío es 0 y corte vacío es null", () => {
    const r = validarExtracto({ ...FORM, minimo: "", corte: "" }, "2026-11");
    expect(r).toMatchObject({ datos: { pago_minimo: 0, fecha_corte: null } });
  });

  it("rechaza lo que la base rechazaría, con un mensaje claro", () => {
    expect(validarExtracto({ ...FORM, minimo: "6.000.000" }, "2026-11")).toEqual({ error: "El mínimo no puede ser mayor que el pago total." });
    expect(validarExtracto({ ...FORM, vence: "2027-01-05" }, "2026-11")).toEqual({ error: "La fecha límite tiene que caer en diciembre de 2026." });
    expect(validarExtracto({ ...FORM, vence: "" }, "2026-11")).toEqual({ error: "La fecha límite tiene que caer en diciembre de 2026." });
    expect(validarExtracto({ ...FORM, total: "" }, "2026-11")).toEqual({ error: "Escribe el pago total del extracto." });
    expect(validarExtracto({ ...FORM, total: "5,481,383" }, "2026-11")).toEqual({ error: "Escribe el pago total del extracto." });
    expect(validarExtracto({ ...FORM, nombre: "  " }, "2026-11")).toEqual({ error: "Ponle un nombre a la tarjeta." });
    expect(validarExtracto({ ...FORM, opcion: "otra", ultimos4: "61" }, "2026-11")).toEqual({ error: "Escribe los últimos 4 dígitos de la tarjeta." });
  });

  it("tarjeta otra: clave a partir de los 4 dígitos", () => {
    expect(validarExtracto({ ...FORM, opcion: "otra", ultimos4: "6152" }, "2026-11")).toMatchObject({ datos: { tarjeta: "otra-6152" } });
  });

  it("al editar conserva la clave guardada, aunque no tenga el formato otra-NNNN", () => {
    const r = validarExtracto({ ...FORM, tarjetaFija: "occidente-6152", opcion: "otra", ultimos4: "occidente-6152" }, "2026-11");
    expect(r).toMatchObject({ datos: { tarjeta: "occidente-6152" } });
  });
});

describe("extractoExistente", () => {
  it("encuentra el extracto de esa tarjeta en ese ciclo", () => {
    expect(extractoExistente([VISA, OCC], "2026-11", "respaldo")?.id).toBe("o");
    expect(extractoExistente([VISA, OCC], "2026-12", "respaldo")).toBeUndefined();
    expect(extractoExistente([VISA, OCC], "2026-11", null)).toBeUndefined();
  });
});
