import { productos, precioItem } from "./catalogo.mjs";

/* Error que se le puede mostrar al cliente. */
export class ErrorPedido extends Error {}

const limpio = (valor, maximo) =>
  String(valor ?? "").replace(/\s+/g, " ").trim().slice(0, maximo);

function leerItem(item) {
  const producto = Object.hasOwn(productos, item?.productId ?? "") ? productos[item.productId] : null;
  if (!producto) throw new ErrorPedido("Uno de los productos ya no está disponible. Quítalo del carrito e inténtalo de nuevo.");

  const details = Object.fromEntries(
    Object.entries(item.details ?? {}).slice(0, 12).map(([k, v]) => [String(k).slice(0, 40), limpio(v, 300)])
  );
  const esPaquete = producto.tipo === "negocio";
  const qty = esPaquete ? 1 : Number(item.qty);
  if (!Number.isInteger(qty) || qty < 1 || qty > 99) throw new ErrorPedido("Revisa las cantidades de tu pedido.");

  /* El precio sale del catálogo, nunca de lo que mande el navegador. */
  const precio = precioItem({ productId: producto.id, fixedUnits: item.fixedUnits, details });
  if (!precio) throw new ErrorPedido(`"${producto.nombre}" se cotiza por WhatsApp y no se puede pagar aquí.`);

  const partes = Object.entries(details)
    .filter(([, v]) => v && v !== "-")
    .map(([k, v]) => `${k.charAt(0).toUpperCase() + k.slice(1)}: ${v}`);
  if (esPaquete) partes.push(`${Number(item.fixedUnits)} unidades`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(item.date ?? "")) partes.push(`Para el ${item.date.split("-").reverse().join("/")}`);

  return { id: producto.id, nombre: producto.nombre, qty, precio, detalle: partes.join(" · ") };
}

function leerCliente(c) {
  const cliente = {
    nombre: limpio(c?.nombre, 80),
    telefono: limpio(c?.telefono, 20),
    correo: limpio(c?.correo, 100),
    entrega: c?.entrega,
    region: limpio(c?.region, 60),
    comuna: limpio(c?.comuna, 60),
    direccion: limpio(c?.direccion, 150),
    notas: limpio(c?.notas, 200),
  };
  if (!cliente.nombre || !cliente.telefono) throw new ErrorPedido("Falta tu nombre o tu teléfono.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cliente.correo)) throw new ErrorPedido("Revisa tu correo.");
  if (!["envio", "valdivia"].includes(cliente.entrega)) throw new ErrorPedido("Elige cómo recibes tu pedido.");
  if (cliente.entrega === "envio" && !(cliente.region && cliente.comuna && cliente.direccion)) {
    throw new ErrorPedido("Completa la dirección de envío.");
  }
  return cliente;
}

export function leerPedido(datos) {
  const lista = Array.isArray(datos?.items) ? datos.items : [];
  if (!lista.length) throw new ErrorPedido("Tu carrito está vacío.");
  if (lista.length > 30) throw new ErrorPedido("Tu pedido es muy grande. Escríbenos por WhatsApp para prepararlo.");

  const cliente = leerCliente(datos.cliente);
  const items = lista.map(leerItem);
  const total = items.reduce((t, i) => t + i.precio * i.qty, 0);
  if (total !== Number(datos.total)) {
    throw new ErrorPedido("Los precios cambiaron. Recarga la página para ver el total actualizado.");
  }
  return { cliente, items, total };
}
