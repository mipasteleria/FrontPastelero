/**
 * Datos de contacto de la pastelería, en UN SOLO LUGAR.
 *
 * Antes la dirección estaba escrita a mano en siete archivos (las cuatro
 * vistas de impresión, las dos pantallas de confirmación y el detalle de
 * galletas). Al mudarse el local se actualizaron unas y otras no, y
 * quedaron tickets impresos con la dirección vieja.
 *
 * Si vuelve a cambiar, se cambia aquí y cambia en todos lados.
 */

/** Dirección para mostrar a clientas y en los tickets. */
export const STORE_ADDRESS = "C. Manuel Acuña 1511-2, Santa Tere, 44200 Guadalajara, Jal.";

/** Teléfono de contacto, como se escribe. */
export const STORE_PHONE = "33 2929 5129";

/** El mismo teléfono en el formato que pide WhatsApp (sin signos). */
export const WA_NUMBER = "523329295129";

/**
 * Enlace a la ubicación en Google Maps.
 *
 * Es el enlace corto que comparte Maps: apunta a la ficha del negocio, no
 * a unas coordenadas sueltas, así que al abrirlo la clienta ve el nombre,
 * las fotos y el botón de "Cómo llegar" sin tener que buscar nada.
 */
export const STORE_MAPS_URL = "https://maps.app.goo.gl/4rZaNLABrxaoDWBJ6";

/** Chat de WhatsApp, con un mensaje ya escrito si se le pasa uno. */
export function waLink(texto) {
  return texto
    ? `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(texto)}`
    : `https://wa.me/${WA_NUMBER}`;
}
