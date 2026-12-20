import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import Swal from "sweetalert2";
import NavbarAdmin from "@/src/components/navbar";
import Asideadmin from "@/src/components/asideadmin";
import FooterDashboard from "@/src/components/footeradmin";
import { poppins, sofia } from "@/src/lib/fonts";
import { useAuth } from "@/src/context";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
const FRONT = typeof window !== "undefined" ? window.location.origin : "";

const ESTADOS = [
  ["pendiente", "Pendiente"],
  ["confirmado", "Confirmado"],
  ["en_preparacion", "En preparación"],
  ["listo", "Listo"],
  ["entregado", "Entregado"],
  ["cancelado", "Cancelado"],
];

const money = (n) => `$${(Number(n) || 0).toLocaleString("es-MX")}`;
const fLarga = (d) =>
  d
    ? new Date(d).toLocaleDateString("es-MX", {
        timeZone: "UTC", weekday: "long", day: "2-digit", month: "long", year: "numeric",
      })
    : "—";

export default function DetallePedidoPostre() {
  const { userToken } = useAuth();
  const router = useRouter();
  const { id } = router.query;

  const [p, setP] = useState(null);
  const [cargando, setCargando] = useState(true);

  const H = { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` };

  useEffect(() => {
    if (!id || !userToken) return;
    fetch(`${API_BASE}/postrePedidos/${id}`, { headers: { Authorization: `Bearer ${userToken}` } })
      .then((r) => r.json())
      .then((j) => setP(j.data || null))
      .catch(console.error)
      .finally(() => setCargando(false));
  }, [id, userToken]);

  if (cargando) return <Marco><p className="text-gray-400">Cargando…</p></Marco>;
  if (!p) return <Marco><p className="text-gray-400">Pedido no encontrado.</p></Marco>;

  const abonado = Number(p.anticipo?.monto) || 0;
  const saldo = Math.round(((Number(p.total) || 0) - abonado) * 100) / 100;
  const enlace = p.publicToken ? `${FRONT}/pedido/${p.publicToken}` : "";

  // Mensaje listo para pegar en WhatsApp. Se arma con el enlace del
  // comprobante para que la clienta vea su pedido sin tener cuenta.
  const mensajeWhats = enlace
    ? `¡Hola ${p.cliente?.nombre || ""}! Tu pedido en Pastelería el Ruiseñor ya quedó registrado 🌸\n\n` +
      `Orden: ${p.numeroOrden}\n` +
      `Entrega: ${fLarga(p.fechaEntrega)} a las ${p.horaEntrega}\n` +
      `Total: ${money(p.total)}${saldo > 0 ? ` (pendiente ${money(saldo)})` : " — pagado"}\n\n` +
      `Aquí puedes ver tu comprobante:\n${enlace}`
    : "";

  const whatsHref = `https://wa.me/${String(p.cliente?.telefono || "").replace(/\D/g, "")}?text=${encodeURIComponent(mensajeWhats)}`;

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(mensajeWhats);
      Swal.fire({ icon: "success", title: "Copiado", text: "Pégalo en el chat de la clienta.", timer: 1600, showConfirmButton: false, background: "#fff1f2", color: "#540027" });
    } catch {
      Swal.fire({ icon: "info", title: "Copia el mensaje", input: "textarea", inputValue: mensajeWhats, background: "#fff1f2", color: "#540027" });
    }
  };

  const cambiarEstado = async (estado) => {
    const r = await fetch(`${API_BASE}/postrePedidos/${p._id}/estado`, {
      method: "PATCH", headers: H, body: JSON.stringify({ estado }),
    });
    const j = await r.json();
    if (r.ok) setP(j.data);
    else Swal.fire({ icon: "error", text: j.message, background: "#fff1f2", color: "#540027" });
  };

  const registrarPago = async () => {
    const { value: metodo } = await Swal.fire({
      title: `Cobrar ${money(saldo)}`,
      input: "select",
      inputOptions: { efectivo: "Efectivo", transferencia: "Transferencia", terminal: "Terminal" },
      inputValue: "efectivo",
      showCancelButton: true,
      confirmButtonText: "Registrar el pago",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#540027",
      background: "#fff1f2",
      color: "#540027",
    });
    if (!metodo) return;
    const r = await fetch(`${API_BASE}/postrePedidos/${p._id}/pago`, {
      method: "PATCH", headers: H, body: JSON.stringify({ metodo }),
    });
    const j = await r.json();
    if (r.ok) setP(j.data);
    else Swal.fire({ icon: "error", text: j.message, background: "#fff1f2", color: "#540027" });
  };

  /**
   * Corrige el anticipo que se capturó mal. Va aparte de "Registrar el
   * pago" a propósito: ese suma dinero que acaba de entrar, este
   * reemplaza una cifra equivocada. Confundirlos registraría un cobro
   * que nunca ocurrió.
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
        if (sel && p.anticipo?.metodo) sel.value = p.anticipo.metodo;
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
    const r = await fetch(`${API_BASE}/postrePedidos/${p._id}/anticipo`, {
      method: "PATCH", headers: H, body: JSON.stringify(datos),
    });
    const j = await r.json();
    if (!r.ok) {
      return Swal.fire({ icon: "error", text: j.message, background: "#fff1f2", color: "#540027" });
    }
    setP(j.data);
    Swal.fire({
      icon: "success",
      title: "Anticipo corregido",
      text: j.saldo > 0
        ? `Ahora quedan ${money(j.saldo)} por cobrar.`
        : j.saldo < 0
        ? `Con esta cifra te pagó ${money(Math.abs(j.saldo))} de más. El comprobante ya se lo dice.`
        : "El pedido queda pagado.",
      background: "#fff1f2", color: "#540027", confirmButtonColor: "#540027",
    });
  };

  return (
    <Marco>
      <div className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div>
          <Link href="/dashboard/pedidos-postres" className="text-xs text-gray-400 hover:underline">
            ← Pedidos de postres
          </Link>
          <h1 className={`text-3xl ${sofia.className}`}>{p.numeroOrden}</h1>
          <p className="text-xs text-gray-400">
            {p.origen === "manual" ? "Encargo directo" : "Pedido de la página"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            className="border rounded px-3 py-2 text-sm"
            value={p.estado}
            onChange={(e) => cambiarEstado(e.target.value)}
          >
            {ESTADOS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <a
            href={`/dashboard/pedidos-postres/nuevo?editar=${p._id}`}
            className="px-4 py-2 rounded-full text-sm font-semibold border"
            style={{ color: "var(--burdeos, #540027)", borderColor: "var(--burdeos, #540027)" }}
          >
            ✏️ Corregir
          </a>
          <a
            href={`/dashboard/postres/imprimir?ids=${p._id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 rounded-full text-sm font-semibold border"
            style={{ color: "var(--burdeos, #540027)", borderColor: "var(--burdeos, #540027)" }}
          >
            🖨️ Imprimir
          </a>
        </div>
      </div>

      {/* ── Compartir con la clienta ── */}
      {enlace && (
        <section className="bg-white shadow rounded-lg p-5 mb-4">
          <h2 className="font-semibold mb-1">Avísale a la clienta</h2>
          <p className="text-sm text-gray-500 mb-3">
            El enlace le muestra su pedido registrado. No necesita cuenta ni correo.
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              href={whatsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-2.5 rounded-full text-sm font-semibold text-white"
              style={{ background: "#25D366" }}
            >
              Mandar por WhatsApp
            </a>
            <button onClick={copiar} className="px-5 py-2.5 rounded-full text-sm font-semibold border">
              Copiar el mensaje
            </button>
            <a
              href={enlace}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-2.5 rounded-full text-sm font-semibold border"
            >
              Ver el comprobante
            </a>
          </div>
        </section>
      )}

      <div className="grid md:grid-cols-2 gap-4">
        {/* ── Cliente y entrega ── */}
        <section className="bg-white shadow rounded-lg p-5">
          <h2 className="font-semibold mb-3">Cliente y entrega</h2>
          <Dato k="Nombre" v={p.cliente?.nombre} />
          <Dato k="Teléfono" v={p.cliente?.telefono} />
          <Dato k="Correo" v={p.cliente?.email || "—"} />
          <hr className="my-3" />
          <Dato k="Fecha" v={fLarga(p.fechaEntrega)} />
          <Dato k="Hora" v={p.horaEntrega} />
          <Dato k="Modo" v={p.tipoEntrega === "envio" ? "Se lo llevas" : "Lo recoge"} />
          {p.tipoEntrega === "envio" && (
            <Dato
              k="Dirección"
              v={[p.direccionEnvio?.calleNumero, p.direccionEnvio?.colonia, p.direccionEnvio?.municipio]
                .filter(Boolean).join(", ") || "—"}
            />
          )}
          {p.notas && (
            <>
              <hr className="my-3" />
              <p className="text-xs font-semibold text-gray-600 mb-1">Notas</p>
              <p className="text-sm whitespace-pre-wrap">{p.notas}</p>
            </>
          )}
        </section>

        {/* ── Productos y cobro ── */}
        <section className="bg-white shadow rounded-lg p-5">
          <h2 className="font-semibold mb-3">El pedido</h2>
          <table className="w-full text-sm">
            <tbody>
              {(p.items || []).map((it, i) => (
                <tr key={i} className="border-b last:border-0">
                  <td className="py-2">
                    {it.nombre}
                    <span className="text-xs text-gray-400"> × {it.cantidad}</span>
                  </td>
                  <td className="py-2 text-right">{money(it.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 pt-3 border-t text-sm space-y-1">
            <Renglon k="Productos" v={money(p.subtotalProductos)} />
            {p.costoEnvio > 0 && <Renglon k="Envío" v={money(p.costoEnvio)} />}
            <Renglon k="Total" v={money(p.total)} fuerte />
            {abonado > 0 && (
              <Renglon k={`Abonado (${p.anticipo?.metodo || "—"})`} v={`− ${money(abonado)}`} />
            )}
            <Renglon
              k={saldo < 0 ? "Le devuelves" : "Por cobrar"}
              v={money(Math.abs(saldo))}
              fuerte
              color={saldo === 0 ? "#059669" : "#B45309"}
            />
          </div>
          {saldo > 0 && (
            <button
              onClick={registrarPago}
              className="mt-4 w-full px-5 py-2.5 rounded-full text-sm font-semibold text-white"
              style={{ background: "var(--burdeos, #540027)" }}
            >
              Registrar el pago de {money(saldo)}
            </button>
          )}
          {saldo === 0 && (
            <p className="mt-4 text-center text-sm font-semibold text-emerald-600">Pedido pagado</p>
          )}
          {/* Siempre disponible: el error de captura puede aparecer
              después de liquidar, y hasta ahí debe poder arreglarse. */}
          <button
            onClick={corregirAnticipo}
            className="mt-2 w-full text-xs text-gray-500 hover:underline"
          >
            ¿Capturaste mal el anticipo? Corrígelo
          </button>
        </section>
      </div>
    </Marco>
  );
}

function Marco({ children }) {
  return (
    <div className={`text-text ${poppins.className}`}>
      <NavbarAdmin className="fixed top-0 w-full z-50" />
      <div className="flex flex-row mt-16">
        <Asideadmin />
        <main className="flex-grow w-full max-w-screen-xl mx-auto px-4 md:px-8 pb-24 md:pb-8">
          {children}
        </main>
      </div>
      <FooterDashboard />
    </div>
  );
}

const Dato = ({ k, v }) => (
  <p className="text-sm mb-1">
    <span className="text-gray-500">{k}:</span> <b>{v || "—"}</b>
  </p>
);

const Renglon = ({ k, v, fuerte, color }) => (
  <div className="flex justify-between" style={color ? { color } : undefined}>
    <span className={fuerte ? "font-semibold" : "text-gray-500"}>{k}</span>
    <span className={fuerte ? "font-semibold" : ""}>{v}</span>
  </div>
);
