/*
  Mercado Pago llama aquí cada vez que cambia un pago.
  Cuando está aprobado, envía el pedido por correo a AVISO_CORREO.

  El aviso solo trae el número de pago: los datos se piden siempre a Mercado Pago,
  así que un aviso falso no puede inventar un pedido.
*/
import { claves, enviarCorreo } from "../lib/servicios.mjs";

const escapar = (t) =>
  String(t ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const moneda = (v) => "$" + Number(v).toLocaleString("es-CL");

async function idDelPago(req) {
  const url = new URL(req.url);
  const cuerpo = await req.json().catch(() => ({}));
  const tipo = url.searchParams.get("type") ?? url.searchParams.get("topic") ?? cuerpo.type;
  const id = url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? cuerpo.data?.id;
  return tipo === "payment" && /^\d+$/.test(String(id)) ? String(id) : null;
}

export function armarCorreo(pago) {
  const { cliente = {}, productos = [] } = pago.metadata ?? {};
  const entrega =
    cliente.entrega === "envio"
      ? `Envío por pagar a ${cliente.direccion}, ${cliente.comuna}, ${cliente.region}`
      : cliente.entrega === "valdivia"
        ? "Entrega en Valdivia, a acordar"
        : "Sin datos de entrega. Revisa el pago en Mercado Pago.";

  const datos = [
    ["Nombre", cliente.nombre],
    ["Teléfono", cliente.telefono],
    ["Correo", cliente.correo],
    ["Entrega", entrega],
    ["Comentarios", cliente.notas],
    ["Pedido", pago.external_reference],
    ["Pago en Mercado Pago", pago.id],
  ].filter(([, v]) => v);

  const filas = productos.map((p) => ({ ...p, total: moneda(p.precio * p.cantidad) }));

  return {
    asunto: `Nueva compra de ${cliente.nombre || "un cliente"} por ${moneda(pago.transaction_amount)}`.replace(/\s+/g, " "),
    texto: [
      ...filas.map((p) => `${p.cantidad} x ${p.nombre} (${p.total})\n${p.detalle}`),
      `Total pagado: ${moneda(pago.transaction_amount)}`,
      datos.map(([k, v]) => `${k}: ${v}`).join("\n"),
    ].join("\n\n"),
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;color:#25193A">
<h2 style="color:#E0338A">Nueva compra pagada</h2>
<table style="width:100%;border-collapse:collapse">${filas
      .map(
        (p) => `<tr><td style="padding:10px 0;border-bottom:1px solid #F6C3D8"><strong>${escapar(p.cantidad)} x ${escapar(p.nombre)}</strong><br><span style="color:#6B5B76">${escapar(p.detalle)}</span></td><td style="padding:10px 0;border-bottom:1px solid #F6C3D8;text-align:right;vertical-align:top">${p.total}</td></tr>`,
      )
      .join("")}
<tr><td style="padding:12px 0"><strong>Total pagado</strong></td><td style="padding:12px 0;text-align:right"><strong>${moneda(pago.transaction_amount)}</strong></td></tr></table>
<p style="line-height:1.7">${datos.map(([k, v]) => `<strong>${k}:</strong> ${escapar(v)}`).join("<br>")}</p></div>`,
  };
}

export default async (req) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });

  const id = await idDelPago(req);
  if (!id) return new Response("ok");

  const r = await fetch(`https://api.mercadopago.com/v1/payments/${id}`, {
    headers: { authorization: `Bearer ${claves().mercadoPago}` },
  });
  if (r.status === 404) return new Response("ok");
  if (!r.ok) {
    console.error("No se pudo leer el pago", id, r.status);
    return new Response("reintentar", { status: 500 });
  }

  const pago = await r.json();
  const esDeLaPagina = String(pago.external_reference ?? "").startsWith("CP-");
  if (pago.status !== "approved" || !esDeLaPagina) return new Response("ok");

  const correo = armarCorreo(pago);
  /* Mercado Pago puede avisar varias veces del mismo pago: el número evita correos repetidos. */
  const envio = await enviarCorreo(claves(), `pago-${id}`, {
    reply_to: pago.metadata?.cliente?.correo || undefined,
    subject: correo.asunto,
    text: correo.texto,
    html: correo.html,
  });
  if (!envio.ok) {
    /* Al responder con error, Mercado Pago vuelve a avisar más tarde. */
    console.error("No se pudo enviar el correo del pago", id, envio.status);
    return new Response("reintentar", { status: 500 });
  }
  return new Response("ok");
};
