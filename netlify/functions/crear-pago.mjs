/*
  GET  → dice si el cobro está activo.
  POST → crea el cobro en Mercado Pago y devuelve el enlace para pagar.

  Variables que se configuran en Netlify (nunca en el código):
    MP_ACCESS_TOKEN  clave privada de Mercado Pago
    RESEND_API_KEY   clave para enviar correos
    AVISO_CORREO     correo que recibe los pedidos
*/
import { randomBytes } from "node:crypto";
import { ErrorPedido, leerPedido } from "../lib/pedido.mjs";
import { claves, crearCobro } from "../lib/servicios.mjs";

const json = (datos, status = 200) => Response.json(datos, { status, headers: { "cache-control": "no-store" } });

/* Solo se cobra si también se puede avisar: así no queda un pago sin pedido. */
const activo = () => Object.values(claves()).every(Boolean);

export default async (req) => {
  if (req.method === "GET") return json({ activo: activo() });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  if (!activo()) return json({ error: "El pago en línea no está disponible. Envía tu pedido por WhatsApp." }, 503);

  let pedido;
  try {
    pedido = leerPedido(await req.json());
  } catch (e) {
    return json({ error: e instanceof ErrorPedido ? e.message : "No pudimos leer tu pedido." }, 400);
  }

  const { cliente, items } = pedido;
  const r = await crearCobro(claves(), new URL(req.url).origin, {
    items: items.map((i) => ({
      id: i.id,
      title: i.nombre,
      description: i.detalle.slice(0, 250),
      quantity: i.qty,
      unit_price: i.precio,
      currency_id: "CLP",
    })),
    payer: { name: cliente.nombre, email: cliente.correo },
    external_reference: `CP-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`.toUpperCase(),
    /* Vuelve junto con el pago aprobado; con esto se arma el correo del pedido. */
    metadata: {
      cliente,
      productos: items.map((i) => ({ nombre: i.nombre, cantidad: i.qty, precio: i.precio, detalle: i.detalle })),
    },
  });

  const preferencia = await r.json().catch(() => null);
  if (!r.ok || !preferencia?.init_point) {
    console.error("Mercado Pago no creó el cobro", r.status, preferencia?.message);
    return json({ error: "No pudimos abrir el pago. Inténtalo de nuevo o envía tu pedido por WhatsApp." }, 502);
  }
  return json({ url: preferencia.init_point });
};
