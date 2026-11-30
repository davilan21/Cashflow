export type CategoryId =
  | "mercado"
  | "restaurantes"
  | "transporte"
  | "vivienda"
  | "salud"
  | "ocio"
  | "compras"
  | "suscripciones"
  | "otros";

export interface Category {
  id: string;
  nombre: string;
  color: string;
  orden: number;
  cuenta_id: string | null;
}

export interface Settings {
  cuenta_id: string;
  tope_ciclo: number;
  tope_quincena: number;
  dia_corte: number;
  dia_pago: number;
  updated_at: string;
}

/** Tarjeta a la que pertenece un gasto. "respaldo" es la terminada en 7095, en uso desde el 2026-10-15. */
export type Tarjeta = "principal" | "respaldo";

export interface Expense {
  id: string;
  cuenta_id: string;
  fecha: string; // 'YYYY-MM-DD'
  monto: number;
  categoria: string;
  nota: string | null;
  created_by: string | null; // quién lo registró (atribución)
  tarjeta: Tarjeta;
  ref_import: string | null; // huella del CSV del banco; null si no vino de una importación
  created_at: string;
  updated_at: string;
}

/** Un gasto recién creado, antes de tener id/timestamps del servidor. */
export interface NuevoGasto {
  fecha: string;
  monto: number;
  categoria: string;
  nota: string;
}

/** Una cuenta compartida (hogar). */
export interface Cuenta {
  id: string;
  join_code: string | null;
  join_expira: string | null;
  created_at: string;
}

/** Un miembro de una cuenta. */
export interface Miembro {
  cuenta_id: string;
  user_id: string;
  apodo: string | null;
  joined_at: string;
}

/** Conexión de Gmail de un usuario (solo accesible con service role). */
export interface GmailConexion {
  user_id: string;
  email_conectado: string;
  refresh_token: string;
  estado: "activo" | "expirado" | "error";
  ultimo_sync_at: string | null;
  ultimo_error: string | null;
  created_at: string;
}

/** Un gasto detectado en Gmail, pendiente de revisión. */
export interface GastoPendiente {
  id: string;
  cuenta_id: string;
  creado_por: string;
  gmail_message_id: string;
  fecha: string;
  monto: number;
  categoria: string;
  nota: string;
  estado: "pendiente" | "confirmado" | "descartado";
  created_at: string;
}

export type TipoRubro = "ingreso" | "fijo";

/** Una fuente de ingreso o un gasto fijo recurrente del plan mensual. */
export interface PlanRubro {
  id: string;
  cuenta_id: string;
  tipo: TipoRubro;
  nombre: string;
  monto_default: number;
  desde: string; // 'YYYY-MM'
  hasta: string | null; // 'YYYY-MM' o null = sin fin
  /** Día del mes en que vence (1-31). Solo fijos; null = sin día. */
  dia_pago: number | null;
  orden: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Lo que el usuario define al crear/editar un rubro. */
export interface NuevoRubro {
  tipo: TipoRubro;
  nombre: string;
  monto_default: number;
  desde: string;
  hasta: string | null;
  dia_pago: number | null;
}

/** Un monto sobreescrito para un mes. rubro_id null = el estimado de tarjeta. */
export interface PlanAjuste {
  id: string;
  cuenta_id: string;
  mes: string; // 'YYYY-MM'
  rubro_id: string | null;
  monto: number;
  updated_at: string;
}

/** El pago real de un fijo en un mes. `mes` es el mes al que corresponde, no el de `pagado_el`. */
export interface PlanPago {
  id: string;
  cuenta_id: string;
  rubro_id: string;
  mes: string; // 'YYYY-MM'
  monto: number;
  pagado_el: string; // 'YYYY-MM-DD'
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Extracto de una tarjeta para un ciclo, tal como lo emite el banco. `ciclo` = mes de cierre que factura. */
export interface TarjetaExtracto {
  id: string;
  cuenta_id: string;
  tarjeta: string; // 'principal' | 'respaldo' | clave libre (p. ej. 'otra-6152')
  nombre: string;
  ciclo: string; // 'YYYY-MM'
  fecha_corte: string | null; // 'YYYY-MM-DD'
  vence: string; // 'YYYY-MM-DD'
  pago_total: number;
  pago_minimo: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

/** Un abono hecho contra un extracto. */
export interface TarjetaAbono {
  id: string;
  cuenta_id: string;
  extracto_id: string;
  fecha: string; // 'YYYY-MM-DD'
  monto: number;
  nota: string | null;
  created_by: string | null;
  created_at: string;
}

export type TipoInstrumento = "cdt" | "acciones" | "fondo" | "cuenta" | "otro";
export type Moneda = "COP" | "USD";
export type TipoMovimiento = "aporte" | "retiro";
export type FuenteTrm = "datos.gov.co" | "manual";

/** Un ahorro: CDT, acciones, fondo, cuenta de ahorros u otro. */
export interface AhorroInstrumento {
  id: string;
  cuenta_id: string;
  nombre: string;
  tipo: TipoInstrumento;
  moneda: Moneda;
  titular: string | null; // user_id del miembro; null = del hogar
  entidad: string | null;
  tasa_ea: number | null; // % efectivo anual, solo CDT
  vencimiento: string | null; // 'YYYY-MM-DD', solo CDT
  activo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface NuevoInstrumento {
  nombre: string;
  tipo: TipoInstrumento;
  moneda: Moneda;
  titular: string | null;
  entidad: string | null;
  tasa_ea: number | null;
  vencimiento: string | null;
  activo?: boolean;
}

/** Aporte o retiro. El signo lo da `tipo`; `monto` siempre positivo, en la moneda del instrumento. */
export interface AhorroMovimiento {
  id: string;
  cuenta_id: string;
  instrumento_id: string;
  fecha: string;
  tipo: TipoMovimiento;
  monto: number;
  nota: string | null;
  created_by: string | null;
  created_at: string;
}

export interface NuevoMovimiento {
  instrumento_id: string;
  fecha: string;
  tipo: TipoMovimiento;
  monto: number;
  nota: string | null;
}

/** "El día `fecha` este instrumento valía `valor`", en su moneda. */
export interface AhorroValoracion {
  id: string;
  cuenta_id: string;
  instrumento_id: string;
  fecha: string;
  valor: number;
  nota: string | null;
  created_by: string | null;
  created_at: string;
}

/** TRM (pesos por dólar) de una fecha, por cuenta. */
export interface Trm {
  cuenta_id: string;
  fecha: string;
  valor: number;
  fuente: FuenteTrm;
  created_at: string;
}

/**
 * Nota: Insert/Update van como literales de objeto inline (no como referencia
 * a un `interface` aparte). Con @supabase/postgrest-js 2.x, cuando Insert/Update
 * son una referencia a un tipo con nombre, la inferencia genérica de
 * `.insert()/.update()` colapsa a `never`. Un literal inline es exactamente
 * el formato que produce `supabase gen types typescript`.
 */
export interface Database {
  public: {
    Tables: {
      expenses: {
        Row: Expense;
        Insert: {
          id?: string;
          cuenta_id: string;
          fecha: string;
          monto: number;
          categoria: string;
          nota?: string | null;
          created_by?: string | null;
          tarjeta?: Tarjeta;
          ref_import?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          cuenta_id?: string;
          fecha?: string;
          monto?: number;
          categoria?: string;
          nota?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      settings: {
        Row: Settings;
        Insert: {
          cuenta_id: string;
          tope_ciclo?: number;
          tope_quincena?: number;
          dia_corte?: number;
          dia_pago?: number;
          updated_at?: string;
        };
        Update: {
          cuenta_id?: string;
          tope_ciclo?: number;
          tope_quincena?: number;
          dia_corte?: number;
          dia_pago?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: Category;
        Insert: {
          id: string;
          nombre: string;
          color: string;
          orden: number;
          cuenta_id?: string | null;
        };
        Update: {
          id?: string;
          nombre?: string;
          color?: string;
          orden?: number;
          cuenta_id?: string | null;
        };
        Relationships: [];
      };
      cuentas: {
        Row: Cuenta;
        Insert: {
          id?: string;
          join_code?: string | null;
          join_expira?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          join_code?: string | null;
          join_expira?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      cuenta_miembros: {
        Row: Miembro;
        Insert: {
          cuenta_id: string;
          user_id: string;
          apodo?: string | null;
          joined_at?: string;
        };
        Update: {
          cuenta_id?: string;
          user_id?: string;
          apodo?: string | null;
          joined_at?: string;
        };
        Relationships: [];
      };
      gmail_conexiones: {
        Row: GmailConexion;
        Insert: {
          user_id: string;
          email_conectado: string;
          refresh_token: string;
          estado?: string;
          ultimo_sync_at?: string | null;
          ultimo_error?: string | null;
          created_at?: string;
        };
        Update: {
          email_conectado?: string;
          refresh_token?: string;
          estado?: string;
          ultimo_sync_at?: string | null;
          ultimo_error?: string | null;
        };
        Relationships: [];
      };
      gastos_pendientes: {
        Row: GastoPendiente;
        Insert: {
          id?: string;
          cuenta_id: string;
          creado_por: string;
          gmail_message_id: string;
          fecha: string;
          monto: number;
          categoria: string;
          nota: string;
          estado?: string;
          created_at?: string;
        };
        Update: {
          estado?: string;
          monto?: number;
          categoria?: string;
          nota?: string;
          fecha?: string;
        };
        Relationships: [];
      };
      plan_rubros: {
        Row: PlanRubro;
        Insert: {
          id?: string;
          cuenta_id: string;
          tipo: string;
          nombre: string;
          monto_default: number;
          desde: string;
          hasta?: string | null;
          dia_pago?: number | null;
          orden?: number;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          tipo?: string;
          nombre?: string;
          monto_default?: number;
          desde?: string;
          hasta?: string | null;
          dia_pago?: number | null;
          orden?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      plan_ajustes: {
        Row: PlanAjuste;
        Insert: {
          id?: string;
          cuenta_id: string;
          mes: string;
          rubro_id?: string | null;
          monto: number;
          updated_at?: string;
        };
        Update: {
          monto?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      plan_pagos: {
        Row: PlanPago;
        Insert: {
          id?: string;
          cuenta_id: string;
          rubro_id: string;
          mes: string;
          monto: number;
          pagado_el?: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          monto?: number;
          pagado_el?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      tarjeta_extractos: {
        Row: TarjetaExtracto;
        Insert: {
          id?: string;
          cuenta_id: string;
          tarjeta: string;
          nombre: string;
          ciclo: string;
          fecha_corte?: string | null;
          vence: string;
          pago_total: number;
          pago_minimo: number;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          nombre?: string;
          fecha_corte?: string | null;
          vence?: string;
          pago_total?: number;
          pago_minimo?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      tarjeta_abonos: {
        Row: TarjetaAbono;
        Insert: {
          id?: string;
          cuenta_id: string;
          extracto_id: string;
          fecha: string;
          monto: number;
          nota?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          fecha?: string;
          monto?: number;
          nota?: string | null;
        };
        Relationships: [];
      };
      ahorro_instrumentos: {
        Row: AhorroInstrumento;
        Insert: {
          id?: string;
          cuenta_id: string;
          nombre: string;
          tipo: string;
          moneda: string;
          titular?: string | null;
          entidad?: string | null;
          tasa_ea?: number | null;
          vencimiento?: string | null;
          activo?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          nombre?: string;
          tipo?: string;
          moneda?: string;
          titular?: string | null;
          entidad?: string | null;
          tasa_ea?: number | null;
          vencimiento?: string | null;
          activo?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      ahorro_movimientos: {
        Row: AhorroMovimiento;
        Insert: {
          id?: string;
          cuenta_id: string;
          instrumento_id: string;
          fecha: string;
          tipo: string;
          monto: number;
          nota?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: { fecha?: string; tipo?: string; monto?: number; nota?: string | null };
        Relationships: [];
      };
      ahorro_valoraciones: {
        Row: AhorroValoracion;
        Insert: {
          id?: string;
          cuenta_id: string;
          instrumento_id: string;
          fecha: string;
          valor: number;
          nota?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: { valor?: number; nota?: string | null };
        Relationships: [];
      };
      ahorro_trm: {
        Row: Trm;
        Insert: { cuenta_id: string; fecha: string; valor: number; fuente: string; created_at?: string };
        Update: { valor?: number; fuente?: string };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      mi_cuenta: { Args: Record<string, never>; Returns: string };
      generar_codigo: { Args: Record<string, never>; Returns: string };
      unirse_a_cuenta: { Args: { codigo: string }; Returns: string };
      set_apodo: { Args: { nombre: string }; Returns: undefined };
      confirmar_gasto_pendiente: { Args: { p_id: string; p_monto: number; p_categoria: string; p_nota: string; p_fecha: string }; Returns: string };
    };
  };
}
