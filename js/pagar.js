/*
  Finalizar compra.
  - Si el sitio tiene activo el cobro (netlify/functions/crear-pago), paga con Mercado Pago.
  - Si no, arma el mismo pedido y lo envía por WhatsApp.
*/

const WA = "56950375836";
const CART_KEY = "cortarPegarCartV1";
const DIRECTO_KEY = "cortarPegarDirectoV1";
const PAGANDO_KEY = "cortarPegarPagandoV1";
const FUNCION_PAGO = "/.netlify/functions/crear-pago";

const REGIONES = [
  "Arica y Parinacota","Tarapacá","Antofagasta","Atacama","Coquimbo","Valparaíso",
  "Metropolitana de Santiago","O'Higgins","Maule","Ñuble","Biobío","La Araucanía",
  "Los Ríos","Los Lagos","Aysén","Magallanes"
];

const $ = id => document.getElementById(id);
const raiz = $("pagar");
const params = new URLSearchParams(location.search);
const esDirecto = params.get("directo") === "1";

const moneda = v => "$" + Number(v).toLocaleString("es-CL") + " CLP";
const fechaBonita = f => f ? f.split("-").reverse().join("/") : "";
const escapar = t => String(t ?? "")
  .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
  .replaceAll('"',"&quot;").replaceAll("'","&#039;");

function leer(clave){
  try{ return JSON.parse(localStorage.getItem(clave)); }catch{ return null; }
}

function leerCarrito(){
  const d = leer(CART_KEY);
  return Array.isArray(d) ? d : [];
}

/* =========================
   PEDIDO
========================= */

function cargarItems(){
  if(!esDirecto) return leerCarrito();
  const item = leer(DIRECTO_KEY);
  return item ? [item] : [];
}

const esPaquete = item => item.cartMode === "fixed-price";
const cantidad = item => esPaquete(item) ? 1 : Math.max(1,Math.min(99,Number(item.qty) || 1));
const total = item => window.CP_PRECIO_ITEM(item) * cantidad(item);

const ETIQUETAS = {tamano:"Tamaño",tematica:"Temática"};

function detalles(item){
  const partes = Object.entries(item.details || {})
    .filter(([,v]) => v && v !== "-")
    .map(([k,v]) => `${ETIQUETAS[k] || k.charAt(0).toUpperCase()+k.slice(1)}: ${v}`);
  partes.push("Cantidad: " + (esPaquete(item) ? item.fixedUnits + " unidades" : cantidad(item)));
  if(item.date) partes.push("Para el " + fechaBonita(item.date));
  return partes.join(" · ");
}

const items = cargarItems();
const pagables = items.filter(i => total(i) > 0);
const porCotizar = items.filter(i => !total(i));
const totalPagar = pagables.reduce((t,i) => t + total(i),0);

function abrirWhatsApp(texto){
  window.open(`https://wa.me/${WA}?text=${encodeURIComponent(texto)}`,"_blank");
}

function listaTexto(lista){
  return lista.map((i,n) => `${n+1}. ${i.product}\n${detalles(i)}\n${total(i) ? moneda(total(i)) : "Por cotizar"}`).join("\n\n");
}

/* =========================
   AVISOS A PANTALLA COMPLETA
========================= */

function aviso(emoji,titulo,texto,botones){
  raiz.innerHTML = `<section class="pagar-aviso"><div class="emoji">${emoji}</div><h1>${titulo}</h1><p>${texto}</p>${botones}</section>`;
}

const BOTON_CATALOGO = '<a class="boton suave" href="catalogo.html?categoria=todos">Ver catálogo</a>';
const BOTON_WHATSAPP = `<a class="boton suave" href="https://wa.me/${WA}" target="_blank" rel="noopener noreferrer">Escribir por WhatsApp</a>`;

/* Quita del carrito solo lo que se mandó a pagar. */
function limpiarPagado(){
  const pagando = leer(PAGANDO_KEY);
  if(!pagando) return;
  if(pagando.directo) localStorage.removeItem(DIRECTO_KEY);
  else localStorage.setItem(CART_KEY,JSON.stringify(leerCarrito().filter(i => !pagando.ids.includes(i.id))));
  localStorage.removeItem(PAGANDO_KEY);
}

/* =========================
   FORMULARIO
========================= */

function linea(item){
  return `<div class="linea"><div><strong>${escapar(item.product)}</strong><small>${escapar(detalles(item))}</small></div><span>${total(item) ? moneda(total(item)) : "Por cotizar"}</span></div>`;
}

function bloqueCotizar(){
  if(!porCotizar.length) return "";
  return `<section class="custom-box"><h2>Por cotizar</h2>${porCotizar.map(linea).join("")}
    <p class="pagar-nota" style="margin-top:12px">Estos productos no tienen precio fijo, así que se piden aparte por WhatsApp.</p>
    <button class="boton suave" id="cotizar" type="button">Cotizar por WhatsApp</button></section>`;
}

function campo(id,etiqueta,atributos,ayuda = ""){
  return `<div class="field"><label for="${id}">${etiqueta}</label><input id="${id}" name="${id}" ${atributos}>${ayuda ? `<small>${ayuda}</small>` : ""}</div>`;
}

function pintarFormulario(){
  raiz.innerHTML = `
  <h1 class="pagar-title">Finalizar compra</h1>
  <form class="pagar-layout" id="form">
    <div>
      <section class="custom-box">
        <h2>Tus datos</h2>
        ${campo("nombre","Nombre y apellido",'autocomplete="name" maxlength="80" required')}
        <div class="pagar-fila">
          ${campo("telefono","Teléfono",'type="tel" autocomplete="tel" maxlength="20" pattern="[0-9+ ]{8,20}" title="Solo números, por ejemplo 9 1234 5678" placeholder="9 1234 5678" required')}
          ${campo("correo","Correo",'type="email" autocomplete="email" maxlength="100" required')}
        </div>
      </section>

      <section class="custom-box">
        <h2>Entrega</h2>
        <fieldset class="entrega">
          <legend>¿Dónde lo recibes?</legend>
          <label><input type="radio" name="entrega" value="envio" required><span><strong>Envío a otra ciudad</strong><small>El envío se paga al recibir el pedido.</small></span></label>
          <label><input type="radio" name="entrega" value="valdivia"><span><strong>Estoy en Valdivia</strong><small>Coordinamos la entrega contigo.</small></span></label>
        </fieldset>
        <div id="direccionBox" hidden>
          <div class="pagar-fila">
            <div class="field"><label for="region">Región</label><select id="region" name="region" autocomplete="address-level1" required><option value="" disabled selected>Selecciona una región</option>${REGIONES.map(r => `<option>${escapar(r)}</option>`).join("")}</select></div>
            ${campo("comuna","Comuna",'autocomplete="address-level2" maxlength="60" required')}
          </div>
          ${campo("direccion","Dirección",'autocomplete="street-address" maxlength="150" placeholder="Calle, número y departamento" required')}
        </div>
        ${campo("notas","Comentarios",'maxlength="200" placeholder="Ej: referencia para llegar, horario..."',"Opcional.")}
      </section>
    </div>

    <div>
      <section class="custom-box">
        <h2>Tu pedido</h2>
        ${pagables.map(linea).join("")}
        <div class="pagar-total"><span>Total</span><span>${moneda(totalPagar)}</span></div>
        <p class="pagar-nota" id="notaEnvio">Elige cómo lo recibes.</p>
        <button class="boton" id="pagarBtn" type="submit" disabled>Cargando…</button>
        <p class="pagar-error" id="error" role="alert" hidden></p>
        <button class="boton suave" id="porWhatsapp" type="button" hidden>Enviar pedido por WhatsApp</button>
      </section>
      ${bloqueCotizar()}
    </div>
  </form>`;
}

function datosFormulario(){
  const f = new FormData($("form"));
  const v = k => String(f.get(k) ?? "").trim();
  const envio = v("entrega") === "envio";
  return {
    nombre:v("nombre"), telefono:v("telefono"), correo:v("correo"), entrega:v("entrega"),
    region:envio ? v("region") : "", comuna:envio ? v("comuna") : "", direccion:envio ? v("direccion") : "",
    notas:v("notas")
  };
}

function cambiarEntrega(){
  const envio = document.querySelector('[name="entrega"]:checked')?.value === "envio";
  $("direccionBox").hidden = !envio;
  ["region","comuna","direccion"].forEach(id => $(id).disabled = !envio);
  $("notaEnvio").textContent = envio
    ? "No incluye el envío, que se paga al recibir."
    : "La entrega en Valdivia se coordina contigo.";
}

function pedidoPorWhatsApp(){
  if(!$("form").reportValidity()) return;
  const d = datosFormulario();
  const entrega = d.entrega === "envio"
    ? `Envío por pagar a ${d.direccion}, ${d.comuna}, ${d.region}`
    : "Entrega en Valdivia, a coordinar";
  abrirWhatsApp(`Hola Cortar y Pegar! Quiero hacer este pedido:\n\n${listaTexto(pagables)}\n\nTotal: ${moneda(totalPagar)}\n\nNombre: ${d.nombre}\nTeléfono: ${d.telefono}\nCorreo: ${d.correo}\n${entrega}${d.notas ? `\nComentarios: ${d.notas}` : ""}`);
}

function mostrarError(texto){
  $("error").textContent = texto;
  $("error").hidden = false;
  $("porWhatsapp").hidden = false;
}

async function pagarConMercadoPago(){
  const boton = $("pagarBtn");
  const textoBoton = boton.textContent;
  boton.disabled = true;
  boton.textContent = "Abriendo Mercado Pago…";
  $("error").hidden = true;
  try{
    const r = await fetch(FUNCION_PAGO,{
      method:"POST",
      headers:{"content-type":"application/json"},
      body:JSON.stringify({
        cliente:datosFormulario(),
        total:totalPagar,
        items:pagables.map(i => ({productId:i.productId,qty:cantidad(i),fixedUnits:i.fixedUnits,date:i.date,details:i.details}))
      })
    });
    const d = await r.json();
    if(!r.ok || !d.url) throw new Error(d.error || "");
    localStorage.setItem(PAGANDO_KEY,JSON.stringify({directo:esDirecto,ids:pagables.map(i => i.id)}));
    location.href = d.url;
  }catch(e){
    boton.disabled = false;
    boton.textContent = textoBoton;
    mostrarError((e instanceof TypeError || e instanceof SyntaxError || !e.message)
      ? "No pudimos abrir el pago. Inténtalo de nuevo o envía tu pedido por WhatsApp."
      : e.message);
  }
}

async function cobroActivo(){
  try{
    const r = await fetch(FUNCION_PAGO,{signal:AbortSignal.timeout(6000)});
    return r.ok && (await r.json()).activo === true;
  }catch{ return false; }
}

async function iniciarFormulario(){
  pintarFormulario();
  cambiarEntrega();
  $("notaEnvio").textContent = "Elige cómo lo recibes.";
  document.querySelectorAll('[name="entrega"]').forEach(r => r.onchange = cambiarEntrega);
  $("porWhatsapp").onclick = pedidoPorWhatsApp;
  if($("cotizar")) $("cotizar").onclick = cotizar;

  const activo = await cobroActivo();
  $("pagarBtn").disabled = false;
  $("pagarBtn").textContent = activo ? "Pagar con Mercado Pago" : "Enviar pedido por WhatsApp";
  $("form").onsubmit = e => {
    e.preventDefault();
    if(activo) pagarConMercadoPago(); else pedidoPorWhatsApp();
  };
}

function cotizar(){
  abrirWhatsApp(`Hola Cortar y Pegar! Quiero cotizar:\n\n${listaTexto(porCotizar)}`);
}

/* =========================
   INICIO
========================= */

const estado = params.get("estado");

if(estado === "listo"){
  limpiarPagado();
  aviso("💖","¡Gracias por tu compra!","Ya podemos empezar a preparar tu pedido. Si tenemos alguna duda, te escribimos al teléfono que dejaste.",BOTON_CATALOGO + BOTON_WHATSAPP);
}else if(estado === "pendiente"){
  limpiarPagado();
  aviso("⏳","Tu pago está pendiente","Apenas Mercado Pago lo apruebe nos llegará tu pedido. No necesitas pagar de nuevo.",BOTON_CATALOGO + BOTON_WHATSAPP);
}else if(estado === "fallo"){
  const directo = leer(PAGANDO_KEY)?.directo;
  aviso("😕","El pago no se completó","No se registró tu compra y tu pedido sigue guardado. Puedes intentarlo de nuevo.",`<a class="boton" href="pagar.html${directo ? "?directo=1" : ""}">Volver a intentar</a>` + BOTON_WHATSAPP);
}else if(!items.length){
  aviso("🛍️","Tu carrito está vacío","Elige algo del catálogo y vuelve cuando quieras.",BOTON_CATALOGO);
}else if(!pagables.length){
  raiz.innerHTML = `<h1 class="pagar-title">Finalizar compra</h1>${bloqueCotizar()}`;
  $("cotizar").onclick = cotizar;
}else{
  iniciarFormulario();
}
