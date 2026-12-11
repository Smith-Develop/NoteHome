// Superadmin: pestañas «Planes e ingresos» y «Web y SEO».
// Usa api(), toast(), esc() y $() del script principal de admin.html.

const card = (inner, extra = '') => `<section class="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden mb-6 ${extra}">${inner}</section>`
const head = (title, hint = '', right = '') => `
  <div class="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100">
    <div><h2 class="font-extrabold">${title}</h2>${hint ? `<p class="text-xs text-slate-500 mt-0.5">${hint}</p>` : ''}</div>${right}
  </div>`
const input = (id, label, value = '', { type = 'text', hint = '', placeholder = '', max = '' } = {}) => `
  <label class="block">
    <span class="text-xs font-bold text-slate-600">${label}</span>
    <input id="${id}" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${max ? `maxlength="${max}"` : ''} class="mt-1 w-full bg-slate-100 rounded-xl px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-slate-900" />
    ${hint ? `<span class="block text-[11px] text-slate-500 mt-1">${hint}</span>` : ''}
  </label>`
const area = (id, label, value = '', { rows = 3, hint = '', max = '' } = {}) => `
  <label class="block">
    <span class="text-xs font-bold text-slate-600">${label}</span>
    <textarea id="${id}" rows="${rows}" ${max ? `maxlength="${max}"` : ''} class="mt-1 w-full bg-slate-100 rounded-xl px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-slate-900">${esc(value)}</textarea>
    ${hint ? `<span class="block text-[11px] text-slate-500 mt-1">${hint}</span>` : ''}
  </label>`
const btn = (label, onclick, dark = true) => `<button type="button" onclick="${onclick}" class="px-4 py-2 rounded-xl font-bold text-sm whitespace-nowrap ${dark ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-800'}">${label}</button>`
const val = (id) => (document.getElementById(id)?.value || '').trim()
const money = (cents, currency) => (cents / 100).toLocaleString('es-ES', { style: 'currency', currency: String(currency || 'eur').toUpperCase() })

function showTab(tab) {
  for (const name of ['casas', 'planes', 'seo']) document.getElementById('tab-' + name).classList.toggle('hidden', name !== tab)
  document.querySelectorAll('.admin-tab').forEach((b) => {
    const on = b.dataset.tab === tab
    b.className = 'admin-tab px-4 py-2 rounded-xl font-bold text-sm ' + (on ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200')
  })
  if (tab === 'planes') loadPlans()
  if (tab === 'seo') loadSeo()
}

async function toggleHousePlan(id, plan) {
  if (!confirm(plan === 'full' ? '¿Activar el plan Completo a esta casa sin pago?' : '¿Pasar esta casa al plan Gratis?')) return
  try {
    await api(`/households/${id}/plan`, { method: 'POST', body: { plan } })
    toast(plan === 'full' ? 'Plan Completo activado.' : 'Casa pasada a Gratis.', false)
    load()
  } catch (e) { toast(e.message, true) }
}

/* ---------------- Planes e ingresos ---------------- */

async function loadPlans() {
  try {
    const d = await api('/plans')
    const count = (plan, source) => d.counts.filter((c) => c.plan === plan && (source === undefined || c.source === source)).reduce((n, c) => n + c.n, 0)
    const s = d.settings
    $('#tab-planes').innerHTML = `
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        ${[['⭐', count('full'), 'Casas Completo'], ['🏠', count('free'), 'Casas Gratis'], ['🎖️', count('full', 'fundador'), 'Fundadoras (regalo)'],
           ['💶', d.revenue.map((r) => money(r.cents, r.currency)).join(' + ') || money(0, s.currency), `Ingresos (${d.revenue.reduce((n, r) => n + r.n, 0)} pagos)`]]
          .map(([i, n, l]) => `<div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-4"><div class="text-2xl">${i}</div><div class="text-xl font-extrabold mt-1">${n}</div><div class="text-xs text-slate-500">${l}</div></div>`).join('')}
      </div>
      ${card(head('Cobro en línea', d.stripe ? 'Stripe está activo: los administradores de cada casa pueden pagar desde Ajustes.' : 'Stripe no está configurado: el botón de pago no aparece en la app.') + `
        <div class="px-5 py-4 text-sm space-y-2">
          ${d.stripe ? '<p>✅ Pagos activos.</p>' : `<p>Para activarlo, en Coolify define <code>STRIPE_SECRET_KEY</code> y <code>STRIPE_WEBHOOK_SECRET</code> y vuelve a desplegar.</p>`}
          <p>En Stripe, crea un webhook a <code class="bg-slate-100 rounded px-1">${esc(location.origin)}/api/billing/webhook</code> con el evento <code>checkout.session.completed</code>.</p>
        </div>`)}
      ${card(head('Precio y límites', 'Se aplican al momento en la app y en la web pública.') + `
        <div class="px-5 py-4 grid sm:grid-cols-4 gap-3">
          ${input('planPrice', 'Precio del plan Completo', (s.priceCents / 100).toFixed(2), { type: 'number', hint: 'Pago único por hogar.' })}
          <label class="block"><span class="text-xs font-bold text-slate-600">Moneda</span>
            <select id="planCurrency" class="mt-1 w-full bg-slate-100 rounded-xl px-3 py-2.5 text-sm font-medium">${['eur', 'usd', 'gbp', 'mxn', 'cop', 'ars', 'clp'].map((c) => `<option ${c === s.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          ${input('planLimit', 'Personas en el plan Gratis', s.freeMemberLimit, { type: 'number' })}
          ${input('planNote', 'Nota de lanzamiento (opcional)', s.launchNote, { placeholder: 'Ej. Precio de lanzamiento hasta enero', max: 140 })}
        </div>
        <div class="px-5 pb-4">${btn('Guardar precio', 'savePlans()')}</div>`)}
      ${card(head('Pagos recibidos') + `
        <div class="overflow-x-auto"><table class="w-full text-sm">
          <thead class="bg-slate-50 text-slate-500 text-left"><tr><th class="px-5 py-2.5">Fecha</th><th class="px-4 py-2.5">Casa</th><th class="px-4 py-2.5">Correo</th><th class="px-4 py-2.5 text-right">Importe</th></tr></thead>
          <tbody>${d.payments.map((p) => `<tr class="border-t border-slate-100"><td class="px-5 py-2.5">${new Date(p.createdAt).toLocaleString('es-ES')}</td><td class="px-4 py-2.5 font-bold">${esc(p.household)} <span class="font-mono text-xs text-slate-400">${esc(p.code || '')}</span></td><td class="px-4 py-2.5">${esc(p.email || '—')}</td><td class="px-4 py-2.5 text-right font-bold">${money(p.amountCents, p.currency)}</td></tr>`).join('')
            || '<tr><td colspan="4" class="px-5 py-6 text-center text-slate-400">Todavía no hay pagos.</td></tr>'}</tbody>
        </table></div>`)}
      ${card(head('Precios de supermercados', 'Mercadona, Dia y Ahorramas para el comparador de la lista de la compra.', btn('Importar ahora', 'importPricesNow()', false)) + '<div id="priceStatus" class="px-5 py-4 text-sm space-y-1">Cargando…</div>')}
    `
    loadPriceStatus()
  } catch (e) { toast(e.message, true) }
}

async function loadPriceStatus() {
  try {
    const p = await api('/prices')
    const counts = Object.entries(p.counts || {}).map(([k, n]) => `${esc(k)}: ${n}`).join(' · ')
    document.getElementById('priceStatus').innerHTML = `
      <p>${p.capturedAt ? `✅ Precios del ${new Date(p.capturedAt + 'T12:00:00').toLocaleDateString('es-ES')} (paquete <code>${esc(p.tag)}</code>, importado ${new Date(p.importedAt).toLocaleString('es-ES')}).` : '⚠️ Todavía no se ha importado ningún paquete.'}</p>
      ${counts ? `<p class="text-xs text-slate-500">${counts}</p>` : ''}
      ${p.error ? `<p class="text-rose-600 text-xs">Último error: ${esc(p.error)}</p>` : ''}
      <p class="text-xs text-slate-500">Fuente: <a class="underline" href="${esc(p.source.url)}" target="_blank" rel="noopener">${esc(p.source.name)}</a> (licencia ${esc(p.source.license)}). Se comprueba cada 3 horas y se importa cuando hay un paquete nuevo.</p>`
  } catch (e) { document.getElementById('priceStatus').textContent = e.message }
}
async function importPricesNow() {
  toast('Importando precios…', false)
  try { await api('/prices/import', { method: 'POST' }); toast('Precios importados.', false); loadPriceStatus() } catch (e) { toast(e.message, true) }
}

async function savePlans() {
  try {
    await api('/plans', { method: 'PUT', body: {
      priceCents: Math.round(Number(val('planPrice').replace(',', '.')) * 100),
      currency: val('planCurrency'),
      freeMemberLimit: Number(val('planLimit')),
      launchNote: val('planNote'),
    } })
    toast('Precio guardado.', false)
    loadPlans()
  } catch (e) { toast(e.message, true) }
}

/* ---------------- Web y SEO ---------------- */

let SEO = null
const VERIFY = [
  ['google', 'Google Search Console', 'https://search.google.com/search-console', 'google-site-verification'],
  ['bing', 'Bing Webmaster Tools (también Copilot y ChatGPT)', 'https://www.bing.com/webmasters', 'msvalidate.01'],
  ['yandex', 'Yandex Webmaster', 'https://webmaster.yandex.com', 'yandex-verification'],
  ['baidu', 'Baidu', 'https://ziyuan.baidu.com', 'baidu-site-verification'],
  ['pinterest', 'Pinterest', 'https://www.pinterest.com/settings/claim', 'p:domain_verify'],
  ['facebook', 'Meta (Facebook)', 'https://business.facebook.com/settings/owned-domains', 'facebook-domain-verification'],
]

async function loadSeo() {
  try {
    SEO = await api('/site')
    renderSeo()
    loadAudit()
  } catch (e) { toast(e.message, true) }
}

function renderSeo() {
  const s = SEO.site
  const origin = s.siteUrl || location.origin
  $('#tab-seo').innerHTML = `
    ${card(head('Auditoría SEO y E-E-A-T', 'Comprueba lo que los buscadores y asistentes de IA tienen en cuenta.', btn('Volver a comprobar', 'loadAudit()', false)) + '<div id="auditBody" class="px-5 py-4 text-sm text-slate-500">Comprobando…</div>')}

    ${card(head('Conectar con los buscadores', 'Pega el código de verificación que te da cada buscador (solo el código, no la etiqueta entera).') + `
      <div class="px-5 py-4 grid sm:grid-cols-2 gap-3">
        ${VERIFY.map(([k, name, url, meta]) => input('ver_' + k, `${name}`, s.verification[k], { hint: `Etiqueta «${meta}». <a class="underline" href="${url}" target="_blank" rel="noopener">Abrir consola</a>` })).join('')}
      </div>
      <div class="px-5 pb-4 space-y-2 text-sm">
        <p><strong>Sitemap</strong> para enviar en Google Search Console y Bing: <code class="bg-slate-100 rounded px-1">${esc(origin)}/sitemap.xml</code></p>
        <p>Archivos públicos: <a class="underline" href="/sitemap.xml" target="_blank">sitemap.xml</a> · <a class="underline" href="/robots.txt" target="_blank">robots.txt</a> · <a class="underline" href="/llms.txt" target="_blank">llms.txt</a> (resumen para asistentes de IA)</p>
        <p><strong>IndexNow</strong> avisa al momento a Bing, Yandex, Seznam y Naver de que hay cambios. ${SEO.indexNow?.lastAt ? `Último aviso: ${new Date(SEO.indexNow.lastAt).toLocaleString('es-ES')} (${SEO.indexNow.urls} páginas).` : 'Aún no se ha enviado ninguno.'}</p>
        <div class="flex flex-wrap gap-2">${btn('Guardar verificaciones', 'saveSite()')} ${btn('Avisar a los buscadores (IndexNow)', 'pingIndexNow()', false)}</div>
        <p class="text-xs text-slate-500">Google ya no acepta avisos automáticos de sitemap: envíalo una vez en Search Console y él lo vuelve a leer solo.</p>
      </div>`)}

    ${card(head('Ajustes del sitio y autoría (E-E-A-T)', 'Quién está detrás, cómo contactar y la dirección pública. Aparecen en la web, en los datos estructurados y en privacidad y términos.') + `
      <div class="px-5 py-4 grid sm:grid-cols-2 gap-3">
        ${input('siteUrl', 'Dirección pública', s.siteUrl, { placeholder: 'https://panelhogar.app', hint: 'Con https://. Se usa en canonical, sitemap y datos estructurados.' })}
        ${input('brand', 'Nombre de la marca', s.brand, { max: 60 })}
        <div class="sm:col-span-2">${input('tagline', 'Frase que la describe', s.tagline, { max: 160 })}</div>
        ${input('ownerName', 'Responsable (nombre real)', s.ownerName, { max: 80, hint: 'Clave para la confianza: una persona real detrás.' })}
        ${input('ownerRole', 'Cargo', s.ownerRole, { max: 120 })}
        <div class="sm:col-span-2">${area('ownerBio', 'Biografía del responsable', s.ownerBio, { rows: 4, max: 1200, hint: 'Experiencia, por qué creaste la app, qué te hace saber del tema. Deja una línea en blanco para separar párrafos.' })}</div>
        ${input('ownerUrl', 'Perfil profesional', s.ownerUrl, { placeholder: 'https://www.linkedin.com/in/…' })}
        ${input('contactEmail', 'Correo de contacto', s.contactEmail, { type: 'email' })}
        ${input('legalName', 'Titular legal (persona o empresa)', s.legalName, { max: 120 })}
        ${input('taxId', 'NIF / CIF / RUT', s.taxId, { max: 40 })}
        ${input('address', 'Dirección postal (opcional)', s.address, { max: 200 })}
        ${input('country', 'País', s.country, { max: 60 })}
        <div class="sm:col-span-2">${area('sameAs', 'Perfiles de la marca en redes (uno por línea)', (s.sameAs || []).join('\n'), { rows: 3 })}</div>
        ${input('ogImage', 'Imagen al compartir en redes', s.ogImage, { hint: 'Ruta (/icons/icon-512.png) o enlace https://' })}
        ${input('launchedAt', 'Fecha de lanzamiento', s.launchedAt, { type: 'date' })}
      </div>
      <div class="px-5 pb-4">${btn('Guardar ajustes del sitio', 'saveSite()')}</div>`)}

    ${card(head('SEO de cada página', 'Título y descripción que salen en Google. Déjalos vacíos para usar los de serie.') + `
      <div class="divide-y divide-slate-100">${Object.entries(SEO.pages).map(([path, p]) => pageEditor(path, p, origin)).join('')}</div>
      <div class="px-5 py-4">${btn('Guardar SEO de las páginas', 'savePages()')}</div>`)}

    ${card(head('Preguntas frecuentes', 'Responde en la primera frase, de forma directa: es lo que citan los buscadores y asistentes de IA.', btn('+ Nueva pregunta', 'editFaq()')) + `<div id="faqList" class="divide-y divide-slate-100">${faqRows()}</div>`)}
    <div id="faqForm"></div>
  `
}

function pageEditor(path, p, origin) {
  const key = path.replace(/[^a-z0-9]/gi, '_')
  const d = SEO.defaults[path]
  return `
    <div class="px-5 py-4 grid gap-3">
      <div class="flex items-center justify-between gap-3">
        <p class="font-bold">${esc(p.name)} <a class="font-mono text-xs text-slate-400 underline" href="${esc(path)}" target="_blank">${esc(path)}</a></p>
        <label class="text-xs font-bold text-slate-600 flex items-center gap-1.5"><input type="checkbox" id="noidx${key}" ${p.noindex ? 'checked' : ''} /> No indexar</label>
      </div>
      ${input('t' + key, `Título (${p.title.length} caracteres; ideal 30-65)`, p.title === d.title ? '' : p.title, { placeholder: d.title, max: 90 })}
      ${area('d' + key, `Descripción (${p.description.length} caracteres; ideal 70-165)`, p.description === d.description ? '' : p.description, { rows: 2, max: 200 })}
      <div class="rounded-xl border border-slate-200 p-3 text-sm">
        <p class="text-xs text-slate-500">${esc(origin.replace(/^https?:\/\//, ''))}${esc(path === '/' ? '' : path)}</p>
        <p class="text-[#1a0dab] font-medium">${esc(p.title)}</p>
        <p class="text-slate-600 text-xs">${esc(p.description)}</p>
      </div>
    </div>`
}

function faqRows() {
  return SEO.faqs.map((f, i) => `
    <div class="px-5 py-3 flex items-start gap-3 ${f.published ? '' : 'opacity-50'}">
      <div class="flex flex-col gap-1">
        <button onclick="moveFaq(${i}, -1)" class="w-7 h-7 rounded-lg bg-slate-100 text-xs" aria-label="Subir">▲</button>
        <button onclick="moveFaq(${i}, 1)" class="w-7 h-7 rounded-lg bg-slate-100 text-xs" aria-label="Bajar">▼</button>
      </div>
      <div class="flex-1 min-w-0">
        <p class="font-bold text-sm">${esc(f.question)}</p>
        <p class="text-xs text-slate-500">${esc(f.category || 'Sin tema')}${f.published ? '' : ' (oculta)'}</p>
        <p class="text-xs text-slate-600 mt-1 line-clamp-2">${esc(f.answer)}</p>
      </div>
      <div class="flex gap-1">${btn('Editar', `editFaq('${f.id}')`, false)}<button onclick="removeFaq('${f.id}')" class="px-3 py-2 rounded-xl bg-rose-50 text-rose-600 font-bold text-sm">Borrar</button></div>
    </div>`).join('') || '<p class="px-5 py-6 text-center text-slate-400 text-sm">No hay preguntas.</p>'
}

async function loadAudit() {
  try {
    const a = await api('/seo/audit')
    const all = [...a.global, ...a.pages.flatMap((p) => p.checks)]
    const score = Math.round((all.filter((c) => c.ok).length / all.length) * 100)
    const row = (c) => `<li class="flex gap-2 py-1"><span>${c.ok ? '✅' : '⚠️'}</span><span><strong class="text-slate-800">${esc(c.label)}</strong>${!c.ok && c.help ? `<span class="block text-xs text-slate-500">${esc(c.help)}</span>` : ''}</span></li>`
    $('#auditBody').innerHTML = `
      <p class="text-3xl font-extrabold text-slate-900">${score}%<span class="text-sm font-bold text-slate-500"> de comprobaciones superadas</span></p>
      <div class="grid sm:grid-cols-2 gap-6 mt-3">
        <div><p class="font-bold text-slate-800 mb-1">Sitio y confianza</p><ul>${a.global.map(row).join('')}</ul></div>
        <div>${a.pages.map((p) => `<details class="mb-2"><summary class="cursor-pointer font-bold text-slate-800">${p.checks.every((c) => c.ok) ? '✅' : '⚠️'} ${esc(p.name)}</summary><ul class="mt-1 ml-1">${p.checks.map(row).join('')}</ul></details>`).join('')}</div>
      </div>`
  } catch (e) { $('#auditBody').textContent = e.message }
}

async function saveSite() {
  const s = SEO.site
  const body = {
    siteUrl: val('siteUrl'), brand: val('brand'), tagline: val('tagline'), ownerName: val('ownerName'), ownerRole: val('ownerRole'),
    ownerBio: document.getElementById('ownerBio').value.trim(), ownerUrl: val('ownerUrl'), contactEmail: val('contactEmail'),
    legalName: val('legalName'), taxId: val('taxId'), address: val('address'), country: val('country'),
    sameAs: val('sameAs').split(/\s+/).filter(Boolean), ogImage: val('ogImage'), launchedAt: val('launchedAt') || s.launchedAt,
    verification: Object.fromEntries(VERIFY.map(([k]) => [k, val('ver_' + k)])),
  }
  try {
    await api('/site', { method: 'PUT', body })
    toast('Ajustes guardados.', false)
    loadSeo()
  } catch (e) { toast(e.message, true) }
}

async function savePages() {
  const body = {}
  for (const path of Object.keys(SEO.pages)) {
    const key = path.replace(/[^a-z0-9]/gi, '_')
    body[path] = { title: val('t' + key), description: val('d' + key), noindex: document.getElementById('noidx' + key).checked }
  }
  try {
    await api('/seo/pages', { method: 'PUT', body })
    toast('SEO de las páginas guardado.', false)
    loadSeo()
  } catch (e) { toast(e.message, true) }
}

async function pingIndexNow() {
  try {
    const r = await api('/seo/indexnow', { method: 'POST' })
    toast(`Aviso enviado (${r.count} páginas).`, false)
    loadSeo()
  } catch (e) { toast(e.message, true) }
}

function editFaq(id) {
  const f = SEO.faqs.find((x) => x.id === id) || { question: '', answer: '', category: '', published: true }
  const cats = [...new Set(SEO.faqs.map((x) => x.category).filter(Boolean))]
  $('#faqForm').innerHTML = card(head(id ? 'Editar pregunta' : 'Nueva pregunta') + `
    <div class="px-5 py-4 grid gap-3">
      ${input('faqQ', 'Pregunta (como la escribiría alguien en Google)', f.question, { max: 200 })}
      ${area('faqA', 'Respuesta (la primera frase responde directamente)', f.answer, { rows: 6, max: 3000 })}
      ${input('faqC', 'Tema', f.category, { max: 60, hint: cats.length ? 'Temas usados: ' + cats.map(esc).join(', ') : '' })}
      <label class="text-sm font-bold text-slate-700 flex items-center gap-2"><input type="checkbox" id="faqP" ${f.published ? 'checked' : ''} /> Publicada</label>
      <div class="flex gap-2">${btn('Guardar pregunta', `saveFaq(${id ? `'${id}'` : 'null'})`)} ${btn('Cancelar', "document.getElementById('faqForm').innerHTML=''", false)}</div>
    </div>`)
  document.getElementById('faqForm').scrollIntoView({ behavior: 'smooth' })
  document.getElementById('faqQ').focus()
}

async function saveFaq(id) {
  const body = { question: val('faqQ'), answer: document.getElementById('faqA').value.trim(), category: val('faqC'), published: document.getElementById('faqP').checked }
  try {
    if (id) await api('/faqs/' + id, { method: 'PATCH', body })
    else await api('/faqs', { method: 'POST', body })
    toast('Pregunta guardada.', false)
    loadSeo()
  } catch (e) { toast(e.message, true) }
}

async function removeFaq(id) {
  const f = SEO.faqs.find((x) => x.id === id)
  if (!confirm(`¿Borrar «${f ? f.question : 'esta pregunta'}»?`)) return
  try { await api('/faqs/' + id, { method: 'DELETE' }); loadSeo() } catch (e) { toast(e.message, true) }
}

async function moveFaq(index, dir) {
  const ids = SEO.faqs.map((f) => f.id)
  const to = index + dir
  if (to < 0 || to >= ids.length) return
  ;[ids[index], ids[to]] = [ids[to], ids[index]]
  try { await api('/faqs/order', { method: 'POST', body: { ids } }); loadSeo() } catch (e) { toast(e.message, true) }
}
