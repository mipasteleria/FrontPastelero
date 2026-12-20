import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import axios from "axios";
import Swal from "sweetalert2";
import NavbarAdmin from "@/src/components/navbar";
import Asideadmin from "@/src/components/asideadmin";
import FooterDashboard from "@/src/components/footeradmin";
import { useAuth } from "@/src/context";
import NotasInternas from "@/src/components/NotasInternas";
import { sofia, nunito } from "@/src/lib/fonts";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

const STORE_ADDRESS = "Calle Bogotá 2866a, Col. Providencia, Guadalajara, Jal.";
const STORE_PHONE   = "332 929 5129";

const ESTADOS = [
  { key: "pendiente",       label: "Pendiente",       color: "#FFE99B", text: "#6B4F1A" },
  { key: "confirmado",      label: "Confirmado",      color: "#B8E6D3", text: "#1D5A45" },
  { key: "en_preparacion",  label: "En preparación",  color: "#D9C4E8", text: "#4B2A6E" },
  { key: "listo",           label: "Listo",           color: "#FFC9A5", text: "#7A4A1F" },
  { key: "entregado",       label: "Entregado",       color: "#9FB864", text: "#fff"    },
  { key: "cancelado",       label: "Cancelado",       color: "#F3C9D4", text: "#9c2a44" },
];

function formatearFechaLarga(d) {
  if (!d) return "";
  const dias  = ["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"];
  const meses = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
  const f = new Date(d);
  return `${dias[f.getDay()]} ${f.getDate()} de ${meses[f.getMonth()]}, ${f.getFullYear()}`;
}

export default function PedidoDetail() {
  const router = useRouter();
  const { id } = router.query;
  const { userToken } = useAuth();
  const authHeader = userToken ? { Authorization: `Bearer ${userToken}` } : {};

  const [pedido, setPedido] = useState(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);

  const cargar = async () => {
    if (!id || !userToken) return;
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/galletaPedidos/${id}`, { headers: authHeader });
      setPedido(res.data.data);
    } catch (err) {
      Swal.fire({ icon: "error", title: "Error", text: err.response?.data?.message || "No se pudo cargar el pedido" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { cargar(); /* eslint-disable-next-line */ }, [id, userToken]);

  const cambiarEstado = async (nuevoEstado) => {
    setUpdating(true);
    try {
      const res = await axios.patch(
        `${API_BASE}/galletaPedidos/${id}/estado`,
        { estado: nuevoEstado },
        { headers: authHeader }
      );
      setPedido(res.data.data);
      Swal.fire({
        icon: "success", title: "Estado actualizado",
        timer: 1200, showConfirmButton: false,
        background: "#fff1f2", color: "#540027",
      });
    } catch (err) {
      Swal.fire({ icon: "error", title: "Error", text: err.response?.data?.message || err.message });
    } finally {
      setUpdating(false);
    }
  };

  const totalPiezas = pedido
    ? (pedido.cajas || []).reduce((s, c) => s + (c.items || []).reduce((x, it) => x + it.cantidad, 0), 0)
    : 0;

  const money = (n) => `$${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString("es-MX")}`;
  const abonado = Number(pedido?.anticipo?.monto) || 0;
  const saldo = pedido ? Math.round((pedido.total - abonado) * 100) / 100 : 0;

  const FRONT = typeof window !== "undefined" ? window.location.origin : "";
  const enlace = pedido?.publicToken ? `${FRONT}/pedido/${pedido.publicToken}` : "";

  // Mensaje listo para pegar en WhatsApp, con el enlace del comprobante
  // para que la clienta vea su pedido sin tener cuenta.
  const mensajeWhats = enlace
    ? `¡Hola ${pedido.cliente?.nombre || ""}! Tu pedido en Pastelería el Ruiseñor ya quedó registrado 🌸\n\n` +
      `Orden: ${pedido.numeroOrden}\n` +
      `Entrega: ${formatearFechaLarga(pedido.fechaEntrega)} a las ${pedido.horaEntrega}\n` +
      `Total: ${money(pedido.total)}${saldo > 0 ? ` (pendiente ${money(saldo)})` : " — pagado"}\n\n` +
      `Aquí puedes ver tu comprobante:\n${enlace}`
    : "";
  const whatsHref = `https://wa.me/${String(pedido?.cliente?.telefono || "").replace(/\D/g, "")}?text=${encodeURIComponent(mensajeWhats)}`;

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(mensajeWhats);
      Swal.fire({ icon: "success", title: "Mensaje copiado", timer: 1200, showConfirmButton: false, background: "#fff1f2", color: "#540027" });
    } catch {
      // Sin permiso de portapapeles (pasa en algunos navegadores): se le
      // muestra el texto para que lo copie a mano en vez de no hacer nada.
      Swal.fire({ title: "Copia el mensaje", input: "textarea", inputValue: mensajeWhats, background: "#fff1f2", color: "#540027" });
    }
  };

  const registrarPago = async () => {
    const { value: metodo } = await Swal.fire({
      title: `Registrar ${money(saldo)}`,
      input: "select",
      inputOptions: { efectivo: "Efectivo", transferencia: "Transferencia", terminal: "Terminal" },
      inputValue: "efectivo",
      showCancelButton: true,
      confirmButtonText: "Registrar el pago",
      confirmButtonColor: "#540027",
      background: "#fff1f2",
      color: "#540027",
    });
    if (!metodo) return;
    try {
      const res = await axios.patch(`${API_BASE}/galletaPedidos/${id}/pago`, { metodo }, { headers: authHeader });
      setPedido(res.data.data);
      Swal.fire({ icon: "success", title: "Pago registrado", timer: 1400, showConfirmButton: false, background: "#fff1f2", color: "#540027" });
    } catch (err) {
      Swal.fire({ icon: "error", title: "No se registró", text: err.response?.data?.message || err.message, background: "#fff1f2", color: "#540027" });
    }
  };

  /**
   * Corrige el anticipo capturado mal. Aparte de "Registrar el pago":
   * ese suma dinero que acaba de entrar, este reemplaza una cifra
   * equivocada. Confundirlos registraría un cobro que nunca ocurrió.
   */
  const corregirAnticipo = async () => {
    const { value: datos } = await Swal.fire({
      title: "Corregir el anticipo",
      html:
        `<p style="font-size:14px;margin-bottom:12px">¿Cuánto te dio en realidad? Esto no registra un pago nuevo: corrige lo que ya habías capturado.</p>` +
        `<input id="sw-monto" type="number" min="0" step="any" class="swal2-input" placeholder="Monto" value="${abonado || ""}">` +
        `<select id="sw-metodo" class="swal2-select">
           <option value="efectivo">Efectivo</option>
           <option value="transferencia">Transferencia</option>
           <option value="terminal">Terminal</option>
         </select>`,
      didOpen: () => {
        const sel = document.getElementById("sw-metodo");
        if (sel && pedido.anticipo?.metodo) sel.value = pedido.anticipo.metodo;
      },
      preConfirm: () => ({
        monto: Number(document.getElementById("sw-monto").value) || 0,
        metodo: document.getElementById("sw-metodo").value,
      }),
      showCancelButton: true,
      confirmButtonText: "Guardar la corrección",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#540027",
      background: "#fff1f2",
      color: "#540027",
    });
    if (!datos) return;
    try {
      const res = await axios.patch(`${API_BASE}/galletaPedidos/${id}/anticipo`, datos, { headers: authHeader });
      setPedido(res.data.data);
      const s = res.data.saldo;
      Swal.fire({
        icon: "success",
        title: "Anticipo corregido",
        text: s > 0
          ? `Ahora quedan ${money(s)} por cobrar.`
          : s < 0
          ? `Con esta cifra te pagó ${money(Math.abs(s))} de más. El comprobante ya se lo dice.`
          : "El pedido queda pagado.",
        background: "#fff1f2", color: "#540027", confirmButtonColor: "#540027",
      });
    } catch (err) {
      Swal.fire({ icon: "error", title: "No se guardó", text: err.response?.data?.message || err.message, background: "#fff1f2", color: "#540027" });
    }
  };

  return (
    <div className={nunito.className} style={{ minHeight: "100vh", background: "var(--bg-sunken)" }}>
      {/* CSS de impresión: oculta navegación, muestra solo el ticket */}
      <style jsx global>{`
        @media print {
          html, body { background: #fff !important; }
          aside, nav, footer, .no-print { display: none !important; }
          .print-only { display: block !important; }
          .ticket {
            box-shadow: none !important;
            border: 1px solid #ddd !important;
            page-break-inside: avoid;
          }
          /* Tamaño 80mm para tickets térmicos. Si imprimes en carta, Chrome
             lo escala automáticamente. Para forzar 80mm: en el diálogo de
             impresión elige tamaño "80mm x auto" o "Receipt 80mm". */
          @page { margin: 8mm; }
        }
        .print-only { display: none; }
      `}</style>

      <NavbarAdmin />
      <div className="flex" style={{ marginTop: 64 }}>
        <Asideadmin />
        <div className="flex-1 flex flex-col">
          <main className="flex-1 p-6" style={{ maxWidth: 1100, margin: "0 auto", width: "100%" }}>

          {loading || !pedido ? (
            <div style={{ background: "var(--bg-raised)", borderRadius: "var(--r-xl)", padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>
              Cargando…
            </div>
          ) : (
            <>
              {/* Top bar (no se imprime) */}
              <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem", flexWrap: "wrap", gap: "0.75rem" }}>
                <Link href="/dashboard/pedidos-galletas" style={{ color: "var(--text-soft)", fontSize: "0.85rem", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}>
                  ← Volver a la lista
                </Link>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <Link
                    href={`/dashboard/pedidos-galletas/nuevo?editar=${pedido._id}`}
                    style={{ padding: "10px 22px", borderRadius: "var(--r-pill)", background: "transparent", color: "var(--burdeos)", border: "2px solid var(--burdeos)", fontWeight: 800, fontSize: "0.85rem", textDecoration: "none" }}
                  >
                    ✏️ Corregir
                  </Link>
                  <button
                    onClick={() => window.print()}
                    style={{ padding: "10px 22px", borderRadius: "var(--r-pill)", background: "var(--burdeos)", color: "#fff", border: "none", fontWeight: 800, fontSize: "0.85rem", cursor: "pointer", boxShadow: "var(--shadow-sm)" }}
                  >
                    🖨️ Imprimir
                  </button>
                </div>
              </div>

              {/* ── Compartir con la clienta y cobrar el saldo ── */}
              {enlace && (
                <div className="no-print" style={{ background: "var(--bg-raised)", borderRadius: "var(--r-xl)", padding: "1.25rem", marginBottom: "1rem", boxShadow: "var(--shadow-sm)" }}>
                  <p style={{ fontWeight: 800, color: "var(--burdeos)", marginBottom: 2 }}>Avísale a la clienta</p>
                  <p style={{ fontSize: "0.85rem", color: "var(--text-soft)", marginBottom: 12 }}>
                    El enlace le muestra su pedido registrado. No necesita cuenta ni correo.
                  </p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <a href={whatsHref} target="_blank" rel="noopener noreferrer"
                       style={{ padding: "10px 20px", borderRadius: "var(--r-pill)", background: "#25D366", color: "#fff", fontWeight: 800, fontSize: "0.85rem", textDecoration: "none" }}>
                      Mandar por WhatsApp
                    </a>
                    <button onClick={copiar}
                      style={{ padding: "10px 20px", borderRadius: "var(--r-pill)", background: "transparent", color: "var(--burdeos)", border: "2px solid var(--border-color)", fontWeight: 800, fontSize: "0.85rem", cursor: "pointer" }}>
                      Copiar el mensaje
                    </button>
                    <a href={enlace} target="_blank" rel="noopener noreferrer"
                       style={{ padding: "10px 20px", borderRadius: "var(--r-pill)", color: "var(--burdeos)", border: "2px solid var(--border-color)", fontWeight: 800, fontSize: "0.85rem", textDecoration: "none" }}>
                      Ver el comprobante
                    </a>
                  </div>

                  {abonado > 0 && (
                    <p style={{ fontSize: "0.85rem", color: "var(--text-soft)", marginTop: 12 }}>
                      Abonado ({pedido.anticipo?.metodo || "—"}): <strong>−{money(abonado)}</strong>
                      {" · "}
                      {saldo > 0 ? (
                        <>Por cobrar <strong style={{ color: "#B45309" }}>{money(saldo)}</strong></>
                      ) : saldo < 0 ? (
                        <>Le devuelves <strong style={{ color: "#B45309" }}>{money(Math.abs(saldo))}</strong></>
                      ) : (
                        <strong style={{ color: "#059669" }}>Pedido pagado</strong>
                      )}
                    </p>
                  )}
                  <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
                    {saldo > 0 && (
                      <button onClick={registrarPago}
                        style={{ padding: "10px 22px", borderRadius: "var(--r-pill)", background: "var(--burdeos)", color: "#fff", border: "none", fontWeight: 800, fontSize: "0.85rem", cursor: "pointer" }}>
                        Registrar el pago de {money(saldo)}
                      </button>
                    )}
                    {/* Siempre disponible: el error de captura puede
                        aparecer después de liquidar, y hasta ahí debe
                        poder arreglarse. */}
                    <button onClick={corregirAnticipo}
                      style={{ background: "none", border: "none", color: "var(--text-muted)", fontSize: "0.78rem", cursor: "pointer", textDecoration: "underline", padding: 0 }}>
                      ¿Capturaste mal el anticipo? Corrígelo
                    </button>
                  </div>
                </div>
              )}

              {/* Estado actual — banner prominente (no se imprime) */}
              {(() => {
                const estadoActual = ESTADOS.find(e => e.key === pedido.estado) || ESTADOS[0];
                const pagoBadge = {
                  paid:     { label: "✓ Pagado",     color: "#1D5A45", bg: "#B8E6D3" },
                  pending:  { label: "⏳ Pago pendiente", color: "#6B4F1A", bg: "#FFE99B" },
                  failed:   { label: "✗ Pago fallido", color: "#9c2a44", bg: "#F3C9D4" },
                  refunded: { label: "↩ Reembolsado", color: "#4B2A6E", bg: "#D9C4E8" },
                }[pedido.estadoPago] || { label: pedido.estadoPago, color: "#666", bg: "#eee" };
                return (
                  <div className="no-print" style={{
                    background: estadoActual.color,
                    borderRadius: "var(--r-xl)",
                    padding: "1.25rem 1.5rem",
                    marginBottom: "1rem",
                    boxShadow: "var(--shadow-md)",
                    color: estadoActual.text,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "0.75rem",
                  }}>
                    <div>
                      <p style={{ fontSize: "0.72rem", textTransform: "uppercase", letterSpacing: "0.12em", fontWeight: 700, opacity: 0.85, marginBottom: 4 }}>Estado actual</p>
                      <p className={sofia.className} style={{ fontSize: "clamp(1.6rem, 4vw, 2.2rem)", lineHeight: 1 }}>{estadoActual.label}</p>
                    </div>
                    <span style={{ padding: "8px 16px", borderRadius: "var(--r-pill)", background: pagoBadge.bg, color: pagoBadge.color, fontWeight: 800, fontSize: "0.85rem", whiteSpace: "nowrap" }}>
                      {pagoBadge.label}
                    </span>
                  </div>
                );
              })()}

              {/* Cambiar estado (no se imprime) */}
              <div className="no-print" style={{ background: "var(--bg-raised)", borderRadius: "var(--r-xl)", padding: "1rem 1.25rem", marginBottom: "1rem", boxShadow: "var(--shadow-sm)" }}>
                <p style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 700, marginBottom: 8 }}>Cambiar estado</p>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {ESTADOS.map(e => {
                    const active = pedido.estado === e.key;
                    return (
                      <button
                        key={e.key}
                        onClick={() => !active && cambiarEstado(e.key)}
                        disabled={updating || active}
                        style={{
                          padding: "7px 16px",
                          borderRadius: "var(--r-pill)",
                          border: `2px solid ${active ? "var(--burdeos)" : "var(--border-color)"}`,
                          background: active ? "var(--burdeos)" : e.color,
                          color: active ? "#fff" : e.text,
                          fontWeight: 700, fontSize: "0.78rem",
                          cursor: (updating || active) ? "default" : "pointer",
                          fontFamily: "var(--font-nunito)",
                          opacity: updating ? 0.6 : 1,
                          transition: "all 120ms",
                        }}
                      >
                        {active && "✓ "}{e.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Notas internas (admin-only, no se imprime) */}
              <NotasInternas
                apiBaseEndpoint={`${API_BASE}/galletaPedidos/${pedido._id}`}
                authHeader={authHeader}
                initialNotas={pedido.notasInternas || []}
              />

              {/* TICKET — se imprime */}
              <div className="ticket" style={{ background: "var(--bg-raised)", borderRadius: "var(--r-xl)", boxShadow: "var(--shadow-md)", overflow: "hidden" }}>

                {/* Header del ticket */}
                <div style={{ background: "linear-gradient(135deg,#FFC3C9,#FFA1AA)", padding: "1.5rem", textAlign: "center", color: "#fff" }}>
                  <p className={sofia.className} style={{ fontSize: "1.5rem", lineHeight: 1, marginBottom: 4 }}>Pastelería El Ruiseñor</p>
                  <p style={{ fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.16em", fontWeight: 700, opacity: 0.95 }}>Galletas NY · Pedido</p>
                </div>

                <div style={{ padding: "1.5rem" }}>
                  {/* Número de orden */}
                  <div style={{ borderLeft: "4px solid var(--rosa)", paddingLeft: "0.75rem", marginBottom: "1.25rem" }}>
                    <p style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.1em", fontWeight: 700 }}>Número de orden</p>
                    <p className={sofia.className} style={{ fontSize: "1.6rem", color: "var(--burdeos)", fontFamily: "monospace", letterSpacing: "0.04em" }}>{pedido.numeroOrden}</p>
                  </div>

                  {/* Grid 2 columnas */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.25rem", marginBottom: "1.25rem" }}>
                    {/* Cliente */}
                    <div>
                      <p style={{ fontSize: "0.7rem", color: "var(--rosa)", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700, marginBottom: 6 }}>Cliente</p>
                      <p style={{ color: "var(--burdeos)", fontWeight: 700 }}>{pedido.cliente?.nombre}</p>
                      <p style={{ color: "var(--text-soft)", fontSize: "0.85rem" }}>{pedido.cliente?.email}</p>
                      <p style={{ color: "var(--text-soft)", fontSize: "0.85rem" }}>📞 {pedido.cliente?.telefono}</p>
                    </div>

                    {/* Entrega */}
                    <div>
                      <p style={{ fontSize: "0.7rem", color: "var(--rosa)", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700, marginBottom: 6 }}>
                        {pedido.tipoEntrega === "envio" ? "🚗 Envío a domicilio" : "🏪 Recoger en sucursal"}
                      </p>
                      {pedido.tipoEntrega === "envio" ? (
                        <>
                          <p style={{ color: "var(--burdeos)", fontWeight: 700 }}>{pedido.direccionEnvio?.calleNumero}</p>
                          <p style={{ color: "var(--text-soft)", fontSize: "0.85rem" }}>Col. {pedido.direccionEnvio?.colonia}, {pedido.direccionEnvio?.municipio}</p>
                          {pedido.direccionEnvio?.referencias && (
                            <p style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>Ref: {pedido.direccionEnvio.referencias}</p>
                          )}
                          <p style={{ color: "var(--text-muted)", fontSize: "0.78rem", marginTop: 4 }}>Zona {pedido.direccionEnvio?.zona}</p>
                        </>
                      ) : (
                        <>
                          <p style={{ color: "var(--burdeos)", fontWeight: 700 }}>{STORE_ADDRESS}</p>
                        </>
                      )}
                      <div style={{ marginTop: "0.5rem", paddingTop: "0.5rem", borderTop: "1px dashed var(--border-color)" }}>
                        <p style={{ color: "var(--burdeos)", fontWeight: 700, fontSize: "0.95rem" }}>{formatearFechaLarga(pedido.fechaEntrega)}</p>
                        <p style={{ color: "var(--text-soft)", fontSize: "0.85rem" }}>Hora: <strong>{pedido.horaEntrega}</strong></p>
                      </div>
                    </div>
                  </div>

                  {/* Detalle de cajas */}
                  <div style={{ marginBottom: "1rem" }}>
                    <p style={{ fontSize: "0.7rem", color: "var(--rosa)", textTransform: "uppercase", letterSpacing: "0.08em", fontWeight: 700, marginBottom: 8 }}>
                      Detalle ({totalPiezas} galletas en {pedido.cajas?.length || 0} caja{(pedido.cajas?.length || 0) > 1 ? "s" : ""})
                    </p>
                    {pedido.cajas?.map((caja, i) => (
                      <div key={i} style={{ background: "#fff1f2", borderRadius: "var(--r-md)", padding: "0.75rem 1rem", marginBottom: "0.5rem" }}>
                        <p style={{ fontWeight: 800, color: "var(--burdeos)", fontSize: "0.85rem", marginBottom: 4 }}>
                          {/* "suelta" es un encargo directo por cantidad
                              libre: decirle "caja" sería mentir en el ticket
                              con el que se arma el pedido. */}
                          {caja.tamano === "suelta"
                            ? `Galletas sueltas (${(caja.items || []).reduce((s, it) => s + it.cantidad, 0)})`
                            : `Caja ${i + 1} — ${caja.tamano === "12" ? "Docena (12)" : "Media docena (6)"}`}
                        </p>
                        <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.85rem", color: "var(--text-soft)" }}>
                          {caja.items.map((it, j) => (
                            <li key={j}>{it.cantidad}× {it.saborNombre} <span style={{ color: "var(--text-muted)" }}>(${it.precioUnitario} c/u)</span></li>
                          ))}
                        </ul>
                        {caja.descuento > 0 && (
                          <p style={{ fontSize: "0.78rem", color: "var(--menta-deep)", marginTop: 4 }}>Descuento: −${caja.descuento}</p>
                        )}
                        <p style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--burdeos)", textAlign: "right", marginTop: 4 }}>Subtotal: ${caja.total}</p>
                      </div>
                    ))}
                  </div>

                  {/* Totales */}
                  <table style={{ width: "100%", marginBottom: "1rem" }}>
                    <tbody>
                      <tr><td style={{ padding: "3px 0", color: "var(--text-soft)", fontSize: "0.85rem" }}>Productos</td><td style={{ padding: "3px 0", textAlign: "right", color: "var(--burdeos)", fontWeight: 700 }}>${pedido.subtotalProductos}</td></tr>
                      {pedido.costoEnvio > 0 && (
                        <tr><td style={{ padding: "3px 0", color: "var(--text-soft)", fontSize: "0.85rem" }}>Envío</td><td style={{ padding: "3px 0", textAlign: "right", color: "var(--burdeos)", fontWeight: 700 }}>${pedido.costoEnvio}</td></tr>
                      )}
                      <tr>
                        <td style={{ padding: "8px 0 0", borderTop: "2px solid var(--border-color)", color: "var(--burdeos)", fontWeight: 800 }}>Total</td>
                        <td style={{ padding: "8px 0 0", borderTop: "2px solid var(--border-color)", textAlign: "right", color: "var(--burdeos)", fontWeight: 800, fontSize: "1.2rem" }}>${pedido.total}</td>
                      </tr>
                    </tbody>
                  </table>

                  {/* Notas */}
                  {pedido.notas && (
                    <div style={{ background: "#FFE99B", borderRadius: "var(--r-md)", padding: "0.75rem 1rem", marginBottom: "1rem" }}>
                      <p style={{ fontSize: "0.72rem", color: "#6B4F1A", textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 700, marginBottom: 2 }}>Nota del cliente</p>
                      <p style={{ color: "#6B4F1A", fontSize: "0.88rem", lineHeight: 1.5 }}>{pedido.notas}</p>
                    </div>
                  )}

                  {/* Estado del pago + estado del pedido (solo en pantalla) */}
                  <div className="no-print" style={{ display: "flex", gap: 8, fontSize: "0.78rem", color: "var(--text-muted)", paddingTop: "0.75rem", borderTop: "1px dashed var(--border-color)" }}>
                    <span>Pago: <strong style={{ color: "var(--burdeos)" }}>{pedido.estadoPago}</strong></span>
                    <span>·</span>
                    <span>Estado: <strong style={{ color: "var(--burdeos)" }}>{pedido.estado}</strong></span>
                    <span>·</span>
                    <span>Recibido: {new Date(pedido.createdAt).toLocaleString("es-MX")}</span>
                  </div>

                  {/* Footer del ticket — solo se imprime */}
                  <div className="print-only" style={{ marginTop: "1rem", paddingTop: "1rem", borderTop: "2px dashed #ccc", textAlign: "center" }}>
                    <p style={{ fontSize: "0.78rem", color: "#555" }}>{STORE_ADDRESS}</p>
                    <p style={{ fontSize: "0.78rem", color: "#555" }}>Tel. {STORE_PHONE}</p>
                    <p style={{ fontSize: "0.7rem", color: "#888", marginTop: 6 }}>Recibido el {new Date(pedido.createdAt).toLocaleString("es-MX")}</p>
                  </div>
                </div>
              </div>
            </>
          )}
          </main>
          <FooterDashboard />
        </div>
      </div>
    </div>
  );
}
