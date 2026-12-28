/*
  Revisa si la tienda quedó bien instalada. La usa revisar.html.
  Solo responde palabras como "ok" o "falta": nunca muestra las claves.
*/
import { createHash } from "node:crypto";
import { claves, crearCobro, enviarCorreo } from "../lib/servicios.mjs";

async function revisarPagina(sitio) {
  /* Desde afuera, como la vería un cliente. */
  const r = await fetch(`${sitio}/pagar.html`);
  return r.ok && (await r.text()).includes("js/pagar.js") ? "ok" : "privada";
}

async function revisarMercadoPago(datos, sitio) {
  const { mercadoPago } = datos;
  if (!mercadoPago) return "falta";
  if (mercadoPago.startsWith("TEST-")) return "prueba";
  const r = await fetch("https://api.mercadopago.com/users/me", { headers: { authorization: `Bearer ${mercadoPago}` } });
  if (r.status === 401 || r.status === 403) return "clave";
  if (!r.ok) return "error";
  const cuenta = await r.json();
  if (cuenta.tags?.includes("test_user")) return "prueba";
  if (cuenta.site_id !== "MLC") return "pais";
  /* Prepara un cobro igual a los de la tienda. Nadie lo paga: solo confirma que se puede crear. */
  const cobro = await crearCobro(datos, sitio, {
    items: [{ title: "Revisión de la tienda", quantity: 1, unit_price: 1000, currency_id: "CLP" }],
    external_reference: "REVISION",
  });
  return cobro.ok && (await cobro.json()).init_point ? "ok" : "cobro";
}

async function revisarCorreo(datos) {
  if (!datos.resend || !datos.correo) return "falta";
  /* Un solo correo de prueba por día para los mismos datos, aunque se recargue la página. */
  const hoy = new Date().toISOString().slice(0, 10);
  const huella = createHash("sha256").update(`${hoy}|${datos.resend}|${datos.correo}`).digest("hex").slice(0, 32);
  const r = await enviarCorreo(datos, `prueba-${huella}`, {
    subject: "Los avisos de Cortar & Pegar funcionan",
    text: "Este es un correo de prueba. Cuando alguien pague en la página, aquí llegará el pedido con sus datos.",
  });
  if (r.ok) return "ok";
  if (r.status === 401) return "clave";
  return r.status === 403 || r.status === 422 ? "destinatario" : "error";
}

export default async (req) => {
  if (req.method !== "GET") return new Response(null, { status: 405 });
  const datos = claves();
  const sitio = new URL(req.url).origin;
  const seguro = (revision) => revision.catch(() => "error");
  const [pagina, mercadoPago, correo] = await Promise.all([
    seguro(revisarPagina(sitio)),
    seguro(revisarMercadoPago(datos, sitio)),
    seguro(revisarCorreo(datos)),
  ]);
  return Response.json({ pagina, mercadoPago, correo }, { headers: { "cache-control": "no-store" } });
};
