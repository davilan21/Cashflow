"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { listarGastos, listarCategorias, obtenerSettings, actualizarTopes } from "@/lib/supabase/queries";
import { borrarAbono, borrarExtracto, guardarExtracto, listarAbonos, listarExtractos, registrarAbono, type NuevoExtracto } from "@/lib/extractos/queries";
import { bloqueAPagar, quitarExtracto } from "@/lib/extractos/calculo";
import { useGastos } from "@/hooks/useGastos";
import { useToast } from "@/hooks/useToast";
import {
  cicloDe,
  cicloInicio,
  cicloFin,
  mitadDe,
  mitad1Fin,
  mitad2Inicio,
  diasCorridosEnRango,
  desplazarMes,
  diasEntre,
  hoyISO,
} from "@/lib/ciclo";
import { etiquetaMitad1, etiquetaMitad2 } from "@/lib/labels";
import { pesos } from "@/lib/money";
import { totalesPorTarjeta } from "@/lib/historial";
import type { Category, Expense, Miembro, NuevoGasto, Settings, TarjetaAbono, TarjetaExtracto } from "@/lib/types";

import { CicloHeader } from "./CicloHeader";
import { TopeCard } from "./TopeCard";
import { EntradaTexto } from "./EntradaTexto";
import { ConfirmarGastos } from "./ConfirmarGastos";
import { Tabs, type Vista } from "./Tabs";
import { DesgloseCategoria } from "./DesgloseCategoria";
import { ListaMovimientos } from "./ListaMovimientos";
import { EditarGastoModal } from "./EditarGastoModal";
import { TopesModal } from "./TopesModal";
import { TopeQuincena } from "./TopeQuincena";
import { APagarCard } from "./APagarCard";
import { ExtractoModal } from "./ExtractoModal";
import { AbonoModal } from "./AbonoModal";
import { Banner } from "@/components/ui/Banner";
import { Toast } from "@/components/ui/Toast";

const CATEGORIA_VACIA: Category = { id: "otros", nombre: "Otros", color: "#6B6F76", orden: 99, cuenta_id: null };

export function RegistroClient({
  userId,
  cuentaId,
  gastosIniciales,
  categorias: categoriasIniciales,
  settingsIniciales,
  miembros,
  extractosIniciales,
  abonosIniciales,
  lecturaFallida,
}: {
  userId: string;
  cuentaId: string;
  gastosIniciales: Expense[];
  categorias: Category[];
  settingsIniciales: Settings;
  miembros: Miembro[];
  extractosIniciales: TarjetaExtracto[];
  abonosIniciales: TarjetaAbono[];
  lecturaFallida: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);
  const {
    gastos,
    bloqueado,
    guardadoError,
    agregar,
    editar,
    eliminar,
    reemplazarGastos,
    pendientesIds,
    hayPendientes,
    online,
  } = useGastos({ supabase, userId, cuentaId, iniciales: gastosIniciales, lecturaFallida });
  const { mensaje, mostrar } = useToast();

  // Atribución: mapear created_by -> nombre a mostrar. Solo tiene sentido cuando
  // hay 2+ miembros en la cuenta; con una sola persona no mostramos nada.
  const mostrarAutor = miembros.length >= 2;
  const autorDe = (createdBy: string | null): string | null => {
    if (!mostrarAutor || !createdBy) return null;
    if (createdBy === userId) return "tú";
    const m = miembros.find((x) => x.user_id === createdBy);
    return m?.apodo?.trim() || "otra persona";
  };

  const [categorias, setCategorias] = useState(categoriasIniciales);
  const [settings, setSettings] = useState(settingsIniciales);
  const [cargandoReintento, setCargandoReintento] = useState(false);

  const searchParams = useSearchParams();
  const cicloUrl = searchParams.get("ciclo");
  const vistaUrl = searchParams.get("vista");
  const [ciclo, setCiclo] = useState(cicloUrl && /^\d{4}-\d{2}$/.test(cicloUrl) ? cicloUrl : cicloDe(hoyISO()));
  const [vista, setVista] = useState<Vista>(
    vistaUrl === "m1" || vistaUrl === "m2" || vistaUrl === "ciclo" ? vistaUrl : mitadDe(hoyISO()) === 1 ? "m1" : "m2"
  );
  const [texto, setTexto] = useState("");
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [propuestos, setPropuestos] = useState<NuevoGasto[] | null>(null);
  const [editando, setEditando] = useState<Expense | null>(null);
  const [editandoTopes, setEditandoTopes] = useState(false);
  const [extractos, setExtractos] = useState(extractosIniciales);
  const [abonos, setAbonos] = useState(abonosIniciales);
  // undefined = cerrado; null = extracto nuevo.
  const [editandoExtracto, setEditandoExtracto] = useState<TarjetaExtracto | null | undefined>(undefined);
  const [abonandoA, setAbonandoA] = useState<string | null>(null);

  const catById = (id: string) => categorias.find((c) => c.id === id) ?? CATEGORIA_VACIA;

  const reintentar = async () => {
    setCargandoReintento(true);
    const [gastosRes, categoriasRes, settingsRes, extractosRes, abonosRes] = await Promise.all([
      listarGastos(supabase),
      listarCategorias(supabase),
      obtenerSettings(supabase),
      listarExtractos(supabase),
      listarAbonos(supabase),
    ]);
    setCargandoReintento(false);
    if (gastosRes.error || categoriasRes.error || settingsRes.error || extractosRes.error || abonosRes.error) return;
    setExtractos(extractosRes.data ?? []);
    setAbonos(abonosRes.data ?? []);
    reemplazarGastos(gastosRes.data ?? []);
    setCategorias(categoriasRes.data ?? []);
    if (settingsRes.data) setSettings(settingsRes.data);
  };

  const hoy = hoyISO();
  const cicloHoy = cicloDe(hoy);
  const esCicloActual = cicloHoy === ciclo;
  const haySiguiente = ciclo < cicloHoy;

  const delCiclo = useMemo(
    () => gastos.filter((g) => cicloDe(g.fecha) === ciclo).sort((a, b) => b.fecha.localeCompare(a.fecha)),
    [gastos, ciclo]
  );
  const total = delCiclo.reduce((s, g) => s + g.monto, 0);
  const porTarjeta = useMemo(() => totalesPorTarjeta(delCiclo), [delCiclo]);
  const m1 = delCiclo.filter((g) => mitadDe(g.fecha) === 1);
  const m2 = delCiclo.filter((g) => mitadDe(g.fecha) === 2);
  const totalM1 = m1.reduce((s, g) => s + g.monto, 0);
  const totalM2 = m2.reduce((s, g) => s + g.monto, 0);
  const visibles = vista === "ciclo" ? delCiclo : vista === "m1" ? m1 : m2;
  const totalVisible = vista === "ciclo" ? total : vista === "m1" ? totalM1 : totalM2;

  const largo = diasEntre(cicloInicio(ciclo), cicloFin(ciclo)) + 1;
  const corridos = esCicloActual ? diasEntre(cicloInicio(ciclo), hoy) + 1 : largo;
  const restantes = Math.max(0, largo - corridos);
  const proyeccion = corridos > 0 ? (total / corridos) * largo : 0;

  const etiquetaM1 = etiquetaMitad1(ciclo);
  const etiquetaM2 = etiquetaMitad2(ciclo);

  // Proyección por quincena, igual que la del ciclo completo pero acotada a
  // cada mitad — para la alerta de "a este ritmo" discriminada por quincena.
  const inicioM1 = cicloInicio(ciclo);
  const finM1 = mitad1Fin(ciclo);
  const inicioM2 = mitad2Inicio(ciclo);
  const finM2 = cicloFin(ciclo);
  const largoM1 = diasEntre(inicioM1, finM1) + 1;
  const largoM2 = diasEntre(inicioM2, finM2) + 1;
  const corridosM1 = esCicloActual ? diasCorridosEnRango(inicioM1, finM1, hoy) : largoM1;
  const corridosM2 = esCicloActual ? diasCorridosEnRango(inicioM2, finM2, hoy) : largoM2;
  const quincena1 = {
    etiqueta: etiquetaM1,
    empezada: corridosM1 > 0,
    proyeccion: corridosM1 > 0 ? (totalM1 / corridosM1) * largoM1 : 0,
    restantes: Math.max(0, largoM1 - corridosM1),
  };
  const quincena2 = {
    etiqueta: etiquetaM2,
    empezada: corridosM2 > 0,
    proyeccion: corridosM2 > 0 ? (totalM2 / corridosM2) * largoM2 : 0,
    restantes: Math.max(0, largoM2 - corridosM2),
  };

  const porCategoria = useMemo(() => {
    const mapa = new Map<string, number>();
    visibles.forEach((g) => mapa.set(g.categoria, (mapa.get(g.categoria) ?? 0) + g.monto));
    return [...mapa.entries()].sort((a, b) => b[1] - a[1]);
  }, [visibles]);

  const registrar = async () => {
    const t = texto.trim();
    if (!t || procesando || bloqueado) return;
    setProcesando(true);
    setError("");
    try {
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: t }),
      });
      if (!res.ok) throw new Error("parse falló");
      const data = await res.json();
      const nuevos: NuevoGasto[] = data.gastos ?? [];
      if (nuevos.length === 0) {
        setError('No encontré un monto ahí. Prueba con algo como "200k en almuerzo".');
        return;
      }
      setPropuestos(nuevos);
    } catch {
      setError("No pude interpretar eso. Intenta de nuevo.");
    } finally {
      setProcesando(false);
    }
  };

  const confirmarPropuestos = async (confirmados: NuevoGasto[]) => {
    setPropuestos(null);
    setTexto("");
    for (const g of confirmados) await agregar(g);
    if (confirmados[0]) {
      setCiclo(cicloDe(confirmados[0].fecha));
      setVista(mitadDe(confirmados[0].fecha) === 1 ? "m1" : "m2");
    }
  };

  const guardarTopes = async (topeCiclo: number, topeQuincena: number) => {
    const anterior = settings;
    setSettings((s) => ({ ...s, tope_ciclo: topeCiclo, tope_quincena: topeQuincena }));
    setEditandoTopes(false);
    const { data, error: err } = await actualizarTopes(supabase, cuentaId, {
      tope_ciclo: topeCiclo,
      tope_quincena: topeQuincena,
    });
    if (err || !data) {
      setSettings(anterior);
      mostrar("No se pudieron guardar los topes");
    }
  };

  // Extractos y abonos: el estado solo cambia con lo que la base confirma.
  // Con un error de lectura no hay bloque: no se sabe si hay extractos.
  const bloque = bloqueAPagar(ciclo, extractos, abonos, hoy, bloqueado);
  const cicloBloque = bloque?.ciclo ?? null;
  const resumenBloque = bloque?.resumen ?? null;

  const guardarElExtracto = async (datos: NuevoExtracto) => {
    const { data, error: err } = await guardarExtracto(supabase, cuentaId, datos);
    if (err || !data) {
      mostrar("No se pudo guardar el extracto");
      return;
    }
    setExtractos((xs) => [...xs.filter((x) => x.id !== data.id), data]);
    setEditandoExtracto(undefined);
  };

  const borrarElExtracto = async (id: string) => {
    const { error: err } = await borrarExtracto(supabase, cuentaId, id);
    if (err) {
      mostrar("No se pudo borrar el extracto");
      return;
    }
    const r = quitarExtracto(extractos, abonos, id);
    setExtractos(r.extractos);
    setAbonos(r.abonos);
    setEditandoExtracto(undefined);
  };

  const registrarElAbono = async (extractoId: string, monto: number, fecha: string, nota: string | null) => {
    const { data, error: err } = await registrarAbono(supabase, cuentaId, extractoId, monto, fecha, nota);
    if (err || !data) {
      mostrar("No se pudo registrar el abono");
      return;
    }
    setAbonos((xs) => [...xs, data]);
    setAbonandoA(null);
  };

  const borrarElAbono = async (id: string) => {
    const { error: err } = await borrarAbono(supabase, cuentaId, id);
    if (err) return mostrar("No se pudo borrar el abono");
    setAbonos((xs) => xs.filter((a) => a.id !== id));
  };

  const guardarEdicion = async (cambios: { monto: number; categoria: string; nota: string; fecha: string }) => {
    if (!editando) return;
    await editar(editando.id, cambios);
    setEditando(null);
  };

  return (
    <>
      {bloqueado && (
        <Banner accion={{ etiqueta: cargandoReintento ? "Reintentando…" : "Reintentar", onClick: reintentar }}>
          No pude leer tus datos guardados. No voy a escribir nada para no borrarlos por encima.
        </Banner>
      )}
      {!bloqueado && guardadoError && (
        <Banner>No se pudo guardar en el servidor. Lo que ves sigue acá, pero podría perderse al recargar.</Banner>
      )}
      {!bloqueado && !online && (
        <Banner>Sin conexión: los cambios se guardan cuando vuelva la señal.</Banner>
      )}
      {!bloqueado && online && hayPendientes && (
        <Banner>Hay movimientos pendientes por sincronizar.</Banner>
      )}

      <CicloHeader
        ciclo={ciclo}
        haySiguiente={haySiguiente}
        onAnterior={() => setCiclo(desplazarMes(ciclo, -1))}
        onSiguiente={() => setCiclo(desplazarMes(ciclo, 1))}
      />

      <TopeCard
        total={total}
        porTarjeta={porTarjeta}
        tope={settings.tope_ciclo}
        topeQuincena={settings.tope_quincena}
        onEditarTopes={() => setEditandoTopes(true)}
        esCicloActual={esCicloActual}
        restantes={restantes}
        proyeccion={proyeccion}
        quincena1={quincena1}
        quincena2={quincena2}
      />

      {cicloBloque && resumenBloque && (
        <APagarCard
          ciclo={cicloBloque}
          esCicloAnterior={cicloBloque !== ciclo}
          resumen={resumenBloque}
          hoy={hoy}
          soloLectura={bloqueado}
          onNuevoExtracto={() => setEditandoExtracto(null)}
          onEditarExtracto={(id) => setEditandoExtracto(extractos.find((e) => e.id === id))}
          onAbonar={setAbonandoA}
        />
      )}

      <EntradaTexto
        texto={texto}
        onChange={setTexto}
        onEnviar={registrar}
        procesando={procesando}
        deshabilitado={bloqueado}
        error={error}
      />

      <Tabs
        vista={vista}
        onCambiar={setVista}
        etiquetaM1={etiquetaM1}
        etiquetaM2={etiquetaM2}
        totalM1={totalM1}
        totalM2={totalM2}
        total={total}
      />

      {vista !== "ciclo" && <TopeQuincena totalVisible={totalVisible} topeQuincena={settings.tope_quincena} />}

      {visibles.length === 0 ? (
        <div className="bg-surface border border-dashed border-line rounded-2xl px-4.5 py-6.5 text-center text-muted text-sm leading-relaxed">
          Nada registrado en este corte.
          <br />
          Escribe arriba tu primer consumo.
        </div>
      ) : (
        <>
          <div className="flex justify-between items-baseline gap-2.5 text-[11px] tracking-wider uppercase text-muted font-semibold my-6 mb-2.5">
            <span>Desglose</span>
            <span className="num">{pesos(totalVisible)}</span>
          </div>
          <DesgloseCategoria porCategoria={porCategoria} totalVisible={totalVisible} catById={catById} />

          <div className="flex justify-between items-baseline gap-2.5 text-[11px] tracking-wider uppercase text-muted font-semibold my-6 mb-2.5">
            <span>Movimientos</span>
          </div>
          <ListaMovimientos
            visibles={visibles}
            vista={vista}
            catById={catById}
            pendientesIds={pendientesIds}
            autorDe={autorDe}
            onEditar={setEditando}
            onEliminar={eliminar}
          />
        </>
      )}

      {propuestos && (
        <ConfirmarGastos
          propuestos={propuestos}
          categorias={categorias}
          onConfirmar={confirmarPropuestos}
          onCancelar={() => setPropuestos(null)}
        />
      )}

      {editando && (
        <EditarGastoModal
          gasto={editando}
          categorias={categorias}
          onGuardar={guardarEdicion}
          onEliminar={() => {
            eliminar(editando.id);
            setEditando(null);
          }}
          onCerrar={() => setEditando(null)}
        />
      )}

      {editandoTopes && (
        <TopesModal
          topeCiclo={settings.tope_ciclo}
          topeQuincena={settings.tope_quincena}
          onGuardar={guardarTopes}
          onCerrar={() => setEditandoTopes(false)}
        />
      )}

      {editandoExtracto !== undefined && cicloBloque && (
        <ExtractoModal
          ciclo={cicloBloque}
          inicial={editandoExtracto}
          extractos={extractos}
          onGuardar={guardarElExtracto}
          onBorrar={borrarElExtracto}
          onCerrar={() => setEditandoExtracto(undefined)}
        />
      )}

      {abonandoA && resumenBloque?.tarjetas.some((t) => t.extractoId === abonandoA) && (
        <AbonoModal
          resumen={resumenBloque.tarjetas.find((t) => t.extractoId === abonandoA)!}
          abonos={abonos.filter((a) => a.extracto_id === abonandoA)}
          onRegistrar={(monto, fecha, nota) => registrarElAbono(abonandoA, monto, fecha, nota)}
          onBorrar={borrarElAbono}
          onCerrar={() => setAbonandoA(null)}
        />
      )}

      <Toast mensaje={mensaje} />
    </>
  );
}
