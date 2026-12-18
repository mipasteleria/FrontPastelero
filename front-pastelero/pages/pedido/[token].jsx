import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import Head from "next/head";
import { poppins, sofia } from "@/src/lib/fonts";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

const money = (n) => `$${(Number(n) || 0).toLocaleString("es-MX")} MXN`;
const fLarga = (d) =>
  d
    ? new Date(d).toLocaleDateString("es-MX", {
        timeZone: "UTC", weekday: "long", day: "2-digit", month: "long", year: "numeric",
      })
    : "—";

const ESTADO_TEXTO = {
  pendiente: "Recibido",
  confirmado: "Confirmado",
  en_preparacion: "En preparación",
  listo: "Listo para entregar",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

/**
 * Comprobante público de un pedido. Es lo que se abre desde el enlace que
 * la pastelería manda por WhatsApp: confirma a la clienta que su encargo
 * quedó registrado, sin pedirle cuenta ni contraseña.
 */
export default function ComprobantePedido() {
  const router = useRouter();
  const { token } = router.query;
  const [p, setP] = useState(null);
  const [estado, setEstado] = useState("cargando");

  useEffect(() => {
    if (!token) return;
    // Un solo enlace para los dos tipos de pedido: se busca en postres y,
    // si ahí no está, en galletas. Los tokens son de 32 caracteres al azar,
    // así que no se pisan entre sí. Para la clienta es un enlace y ya.
    (async () => {
      for (const ruta of ["postrePedidos", "galletaPedidos"]) {
        try {
          const r = await fetch(`${API_BASE}/${ruta}/public/${token}`);
          if (!r.ok) continue;
          const j = await r.json();
          setP(j.data);
          setEstado("listo");
          return;
        } catch { /* se intenta con el siguiente */ }
      }
      setEstado("error");
    })();
  }, [token]);

  if (estado === "cargando") {
    return <Centro><p className="text-gray-400">Cargando tu comprobante…</p></Centro>;
  }

  if (estado === "error") {
    return (
      <Centro>
        <h1 className={`text-2xl mb-2 ${sofia.className}`}>No encontramos este pedido</h1>
        <p className="text-sm text-gray-500">
          Revisa que el enlace esté completo, o escríbenos y con gusto lo revisamos.
        </p>
      </Centro>
    );
  }

  const cancelado = p.estado === "cancelado";
  // Los postres traen foto; las galletas no, porque una caja lleva varios
  // sabores. La columna se muestra solo si de verdad hay algo que enseñar.
  const hayFotos = (p.items || []).some((it) => it.imagenUrl);

  return (
    <>
      <Head>
        <title>{`Pedido ${p.numeroOrden} · Pastelería el Ruiseñor`}</title>
        {/* Un comprobante no tiene por qué aparecer en Google. */}
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <div className={`min-h-screen py-8 px-4 ${poppins.className}`} style={{ background: "#fff8f9" }}>
        <div className="max-w-lg mx-auto bg-white shadow-lg rounded-2xl overflow-hidden print:shadow-none">
          <div className="px-6 py-5 text-white" style={{ background: "var(--burdeos, #540027)" }}>
            <p className="text-xs opacity-80">Pastelería el Ruiseñor</p>
            <h1 className={`text-2xl ${sofia.className}`}>
              {cancelado ? "Pedido cancelado" : "¡Tu pedido quedó registrado!"}
            </h1>
            <p className="text-sm opacity-90 mt-1">
              {p.cliente?.nombre ? `Gracias, ${p.cliente.nombre} 🌸` : "Gracias por tu encargo 🌸"}
            </p>
          </div>

          <div className="px-6 py-5 space-y-5">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-xs text-gray-500">Número de orden</p>
                <p className="font-mono font-semibold">{p.numeroOrden}</p>
              </div>
              <span
                className="text-xs font-semibold px-3 py-1 rounded-full"
                style={{
                  background: cancelado ? "#FF6F7D22" : "#6FC9A822",
                  color: cancelado ? "#B91C1C" : "#047857",
                }}
              >
                {ESTADO_TEXTO[p.estado] || p.estado}
              </span>
            </div>

            <div>
              <p className="text-xs text-gray-500 mb-1">
                {p.tipoEntrega === "envio" ? "Te lo llevamos" : "Lo recoges"}
              </p>
              {/* first-letter, no capitalize: en español solo va mayúscula
                  la inicial — "jueves, 24 de diciembre", no "24 De Diciembre De". */}
              <p className="font-semibold first-letter:uppercase">{fLarga(p.fechaEntrega)}</p>
              <p className="text-sm text-gray-600">a las {p.horaEntrega}</p>
              {p.tipoEntrega === "envio" && p.direccionEnvio && (
                <p className="text-sm text-gray-600 mt-1">
                  {[p.direccionEnvio.calleNumero, p.direccionEnvio.colonia, p.direccionEnvio.municipio]
                    .filter(Boolean).join(", ")}
                </p>
              )}
            </div>

            <div>
              <p className="text-xs text-gray-500 mb-2">Tu pedido</p>
              <table className="w-full text-sm">
                <tbody>
                  {(p.items || []).map((it, i) => (
                    <tr key={i} className="border-b last:border-0 align-middle">
                      {/* La columna de foto solo existe si algún renglón
                          tiene imagen. En galletas no hay (una caja lleva
                          varios sabores), y una columna de huecos grises
                          se vería como fotos que no cargaron. */}
                      {hayFotos && (
                        <td className="py-2 pr-2 w-14">
                          {it.imagenUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={it.imagenUrl}
                              alt={it.nombre}
                              className="w-12 h-12 rounded-lg object-cover bg-gray-100"
                              loading="lazy"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-gray-100" />
                          )}
                        </td>
                      )}
                      <td className="py-2">
                        {it.nombre}
                        {/* Con detalle (galletas) la cantidad ya va dentro
                            de él: "Caja de 12 × 12" sobra. */}
                        {!it.detalle && (
                          <span className="text-xs text-gray-400"> × {it.cantidad}</span>
                        )}
                        {it.detalle && (
                          <span className="block text-xs text-gray-500">{it.detalle}</span>
                        )}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        ${Number(it.subtotal || 0).toLocaleString("es-MX")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="text-sm space-y-1 pt-3 border-t">
              {p.costoEnvio > 0 && (
                <div className="flex justify-between text-gray-600">
                  <span>Envío</span><span>${Number(p.costoEnvio).toLocaleString("es-MX")}</span>
                </div>
              )}
              <div className="flex justify-between font-semibold text-base">
                <span>Total</span><span>{money(p.total)}</span>
              </div>
              {p.anticipo > 0 && (
                <div className="flex justify-between text-gray-600">
                  <span>Anticipo recibido</span><span>− {money(p.anticipo)}</span>
                </div>
              )}
              {/* Un saldo negativo pasa cuando el pedido se corrigió a la
                  baja después de que la clienta ya había pagado. Decirlo
                  es mejor que esconderlo: ella ya sabe cuánto dio. */}
              <div
                className="flex justify-between font-semibold"
                // Verde solo cuando ya no hay nada pendiente. Una devolución
                // también está pendiente, aunque le toque a la pastelería.
                style={{ color: p.saldo === 0 ? "#059669" : "#B45309" }}
              >
                <span>
                  {p.saldo > 0
                    ? "Pendiente por pagar"
                    : p.saldo < 0
                    ? "Te devolvemos"
                    : "Pagado"}
                </span>
                <span>{p.saldo === 0 ? "✓" : money(Math.abs(p.saldo))}</span>
              </div>
            </div>

            {p.notas && (
              <div className="pt-3 border-t">
                <p className="text-xs text-gray-500 mb-1">Notas</p>
                <p className="text-sm whitespace-pre-wrap">{p.notas}</p>
              </div>
            )}

            <button
              onClick={() => window.print()}
              className="w-full px-5 py-2.5 rounded-full text-sm font-semibold border print:hidden"
              style={{ color: "var(--burdeos, #540027)", borderColor: "var(--burdeos, #540027)" }}
            >
              Guardar o imprimir
            </button>

            <p className="text-xs text-gray-400 text-center">
              Cualquier cambio en tu pedido, escríbenos por WhatsApp citando tu número de orden.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

function Centro({ children }) {
  return (
    <div
      className={`min-h-screen flex items-center justify-center px-4 text-center ${poppins.className}`}
      style={{ background: "#fff8f9" }}
    >
      <div>{children}</div>
    </div>
  );
}
