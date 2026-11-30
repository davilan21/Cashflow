import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { Database, TarjetaAbono, TarjetaExtracto } from "@/lib/types";
import { sinTipar } from "@/lib/supabase/queries";

type Cliente = SupabaseClient<Database>;
type Resultado<T> = { data: T | null; error: PostgrestError | null };

export type NuevoExtracto = Pick<
  TarjetaExtracto,
  "tarjeta" | "nombre" | "ciclo" | "fecha_corte" | "vence" | "pago_total" | "pago_minimo"
>;

// RLS ya limita a la cuenta. (ciclo, tarjeta) es único dentro de una cuenta: el orden no baila.
export async function listarExtractos(supabase: Cliente): Promise<Resultado<TarjetaExtracto[]>> {
  const { data, error } = await supabase
    .from("tarjeta_extractos")
    .select("*")
    .order("ciclo", { ascending: true })
    .order("tarjeta", { ascending: true });
  return { data: data as TarjetaExtracto[] | null, error };
}

export async function listarAbonos(supabase: Cliente): Promise<Resultado<TarjetaAbono[]>> {
  const { data, error } = await supabase
    .from("tarjeta_abonos")
    .select("*")
    .order("fecha", { ascending: true })
    .order("id", { ascending: true });
  return { data: data as TarjetaAbono[] | null, error };
}

/** Carga o corrige el extracto de una tarjeta en un ciclo (uno por tarjeta y ciclo). */
export async function guardarExtracto(supabase: Cliente, cuentaId: string, datos: NuevoExtracto): Promise<Resultado<TarjetaExtracto>> {
  const { data, error } = await sinTipar(supabase)
    .from("tarjeta_extractos")
    .upsert({ cuenta_id: cuentaId, ...datos }, { onConflict: "cuenta_id,tarjeta,ciclo" })
    .select()
    .single();
  return { data: data as TarjetaExtracto | null, error };
}

/** Borra el extracto; la base borra sus abonos en cascada. */
export async function borrarExtracto(supabase: Cliente, cuentaId: string, id: string): Promise<{ error: PostgrestError | null }> {
  const { error } = await sinTipar(supabase).from("tarjeta_extractos").delete().eq("cuenta_id", cuentaId).eq("id", id);
  return { error };
}

/** `fecha` siempre explícita (hoy en Bogotá): la tabla no tiene default. */
export async function registrarAbono(
  supabase: Cliente,
  cuentaId: string,
  extractoId: string,
  monto: number,
  fecha: string,
  nota: string | null
): Promise<Resultado<TarjetaAbono>> {
  const { data, error } = await sinTipar(supabase)
    .from("tarjeta_abonos")
    .insert({ cuenta_id: cuentaId, extracto_id: extractoId, monto, fecha, nota })
    .select()
    .single();
  return { data: data as TarjetaAbono | null, error };
}

export async function borrarAbono(supabase: Cliente, cuentaId: string, id: string): Promise<{ error: PostgrestError | null }> {
  const { error } = await sinTipar(supabase).from("tarjeta_abonos").delete().eq("cuenta_id", cuentaId).eq("id", id);
  return { error };
}
