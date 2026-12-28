/* Datos que se configuran en Netlify, nunca en el código. Se limpian por si se pegaron con espacios. */
const leer = (nombre) => (process.env[nombre] ?? "").trim();

export const claves = () => ({
  mercadoPago: leer("MP_ACCESS_TOKEN"),
  resend: leer("RESEND_API_KEY"),
  correo: leer("AVISO_CORREO"),
});

/* Crea el cobro en Mercado Pago. La respuesta trae el enlace para pagar en init_point. */
export function crearCobro({ mercadoPago }, sitio, cobro) {
  const vuelta = (estado) => `${sitio}/pagar.html?estado=${estado}`;
  return fetch("https://api.mercadopago.com/checkout/preferences", {
    method: "POST",
    headers: { authorization: `Bearer ${mercadoPago}`, "content-type": "application/json" },
    body: JSON.stringify({
      back_urls: { success: vuelta("listo"), pending: vuelta("pendiente"), failure: vuelta("fallo") },
      auto_return: "approved",
      notification_url: `${sitio}/.netlify/functions/aviso-pago`,
      ...cobro,
    }),
  });
}

export const enviarCorreo = ({ resend, correo }, idUnico, mensaje) =>
  fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${resend}`,
      "content-type": "application/json",
      /* Si se repite el mismo envío, solo sale un correo. */
      "idempotency-key": idUnico,
    },
    body: JSON.stringify({ from: "Cortar & Pegar <onboarding@resend.dev>", to: [correo], ...mensaje }),
  });
