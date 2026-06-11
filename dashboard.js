/* ============================================================
   Dashboard - Oferta Pública en la Resolución del Cáncer (2018-2024)
   ============================================================ */
const D = CANCER_DATA;
const TIPO_LABEL = {DIAGNOSTICO:"Diagnóstico", TRATAMIENTO:"Tratamiento", SEGUIMIENTO:"Seguimiento / Rehab."};
const COLORS = {azul:"#0b3d5c", azul2:"#1a6e9c", celeste:"#4fb3d9", verde:"#2e9e5b", naranja:"#e8833a", rojo:"#d6493a", gris:"#9aa6b1", morado:"#7a5cad"};
const SERIE_COLORS = [COLORS.azul2, COLORS.naranja, COLORS.verde, COLORS.rojo, COLORS.morado, COLORS.celeste];

// ---------- formatting helpers ----------
const fmt0 = n => (n===null||n===undefined||isNaN(n)) ? "—" : Math.round(n).toLocaleString("es-CL");
const fmt1 = n => (n===null||n===undefined||isNaN(n)) ? "—" : n.toLocaleString("es-CL",{minimumFractionDigits:1,maximumFractionDigits:1});
const fmt2 = n => (n===null||n===undefined||isNaN(n)) ? "—" : n.toLocaleString("es-CL",{minimumFractionDigits:2,maximumFractionDigits:2});
const fmtPct = n => (n===null||n===undefined||isNaN(n)) ? "—" : (n*100).toLocaleString("es-CL",{minimumFractionDigits:1,maximumFractionDigits:1})+"%";
const $ = id => document.getElementById(id);

// ---------- filter state ----------
const state = {
  anios: new Set(D.anios),
  pat: new Set(D.patologias.map(p=>p.nombre)),
  ss: new Set(D.servicios),
  tipo: new Set(D.tipos),
};

const charts = {}; // registry of Chart.js instances by canvas id
function makeChart(id, config){
  if(charts[id]) charts[id].destroy();
  const ctx = document.getElementById(id);
  if(!ctx) return;
  charts[id] = new Chart(ctx, config);
}

// ---------- data access ----------
function filteredDetalle(){
  return D.detalle.filter(r =>
    state.tipo.has(D.tipos[r[0]]) &&
    state.ss.has(D.servicios[r[1]]) &&
    state.pat.has(D.patologias[r[2]].nombre) &&
    state.anios.has(r[3])
  );
}
// row = [tipoIdx, ssIdx, patIdx, anio, fin, pres, benef]
const METRIC = {fin:4, pres:5, benef:6};

function aggBy(rows, keyFn, metric){
  const m = new Map();
  for(const r of rows){
    const k = keyFn(r);
    const v = r[metric];
    if(v===null) continue;
    m.set(k, (m.get(k)||0) + v);
  }
  return m;
}
function sortedYears(){ return [...state.anios].sort((a,b)=>a-b); }
function lastYear(){ const y = sortedYears(); return y.length? y[y.length-1] : 2024; }
function firstYear(){ const y = sortedYears(); return y.length? y[0] : 2018; }

// ============================================================
// FILTER UI
// ============================================================
function buildFilterUI(){
  const anioBox = $("f-anios");
  D.anios.forEach(a=>{
    const lab = document.createElement("label");
    lab.innerHTML = `<input type="checkbox" value="${a}" checked> ${a}`;
    lab.querySelector("input").addEventListener("change", e=>{
      if(e.target.checked) state.anios.add(a); else state.anios.delete(a);
      renderAll();
    });
    anioBox.appendChild(lab);
  });

  const patSel = $("f-pat");
  D.patologias.forEach(p=>{
    const opt = document.createElement("option");
    opt.value = p.nombre; opt.textContent = `${p.cod} · ${titleCase(p.nombre)}`; opt.selected = true;
    patSel.appendChild(opt);
  });
  patSel.addEventListener("change", ()=>{
    state.pat = new Set([...patSel.selectedOptions].map(o=>o.value));
    renderAll();
  });

  const ssSel = $("f-ss");
  D.servicios.forEach(s=>{
    const opt = document.createElement("option");
    opt.value = s; opt.textContent = titleCase(s); opt.selected = true;
    ssSel.appendChild(opt);
  });
  ssSel.addEventListener("change", ()=>{
    state.ss = new Set([...ssSel.selectedOptions].map(o=>o.value));
    renderAll();
  });

  const tipoBox = $("f-tipo");
  D.tipos.forEach(t=>{
    const lab = document.createElement("label");
    lab.innerHTML = `<input type="checkbox" value="${t}" checked> ${TIPO_LABEL[t]}`;
    lab.querySelector("input").addEventListener("change", e=>{
      if(e.target.checked) state.tipo.add(t); else state.tipo.delete(t);
      renderAll();
    });
    tipoBox.appendChild(lab);
  });

  $("btn-reset").addEventListener("click", ()=>{
    state.anios = new Set(D.anios);
    state.pat = new Set(D.patologias.map(p=>p.nombre));
    state.ss = new Set(D.servicios);
    state.tipo = new Set(D.tipos);
    document.querySelectorAll('#f-anios input, #f-tipo input').forEach(i=>i.checked=true);
    [...patSel.options].forEach(o=>o.selected=true);
    [...ssSel.options].forEach(o=>o.selected=true);
    renderAll();
  });
}
function titleCase(s){
  return s.toLowerCase().replace(/(^|\s|\(|\/)([a-záéíóúñ])/g, (m,p1,p2)=>p1+p2.toUpperCase());
}

// poblacion_ss usa nombres/códigos de Servicio de Salud distintos a D.servicios
// (p.ej. "01 ARICA" vs "ARICA Y PARINACOTA"). Se normaliza y mapea a D.servicios.
function normalizeSSName(s){
  return s.replace(/^\d+\s+/, "")
    .normalize("NFD").replace(/[̀-ͯ]/g,"")
    .replace(/['']/g,"")
    .toUpperCase().trim();
}
const SS_ALIASES = {
  "ARICA": "ARICA Y PARINACOTA",
  "IQUIQUE": "TARAPACA",
  "VALPARAISO": "VALPARAISO SAN ANTONIO",
  "VINA DEL MAR": "VINA DEL MAR QUILLOTA",
  "METROPOLITANO SUR ORIENTE": "METROPOLITANO SURORIENTE",
};
const SS_NORM_MAP = new Map(D.servicios.map(s=>[normalizeSSName(s), s]));
function poblacionSSName(rawName){
  let norm = normalizeSSName(rawName);
  norm = SS_ALIASES[norm] || norm;
  return SS_NORM_MAP.get(norm) || null;
}

// ============================================================
// STATIC SECTION SKELETONS
// ============================================================
function buildSkeleton(){
  const main = $("main-content");
  main.innerHTML = `
  <section id="resumen">
    <h2>0. Resumen ejecutivo</h2>
    <p class="lead">Indicadores nacionales 2018–2024 del programa GES-Cáncer (todas las patologías) y de la selección activa según los filtros superiores.</p>
    <h3>Contexto nacional GES-Cáncer</h3>
    <div class="grid grid-4" id="kpi-nacional"></div>
    <h3>Selección actual (según filtros)</h3>
    <div class="grid grid-4" id="kpi-seleccion"></div>
    <h3>Evolución indexada (2018 = 100) — selección actual</h3>
    <div class="card"><div class="chart-wrap"><canvas id="chart-resumen-idx"></canvas></div></div>
  </section>

  <section id="marco">
    <h2>1. Marco macro: presupuesto MINSAL y participación GES-Cáncer <span class="scope-badge nacional">Contexto nacional</span></h2>
    <p class="lead">Evolución del PIB, el gasto en salud y el presupuesto del MINSAL (Banco Central / DIPRES, $2026), y la participación del financiamiento GES-Cáncer —desagregado por Diagnóstico, Tratamiento y Seguimiento— dentro del presupuesto ajustado del Ministerio. Esta sección presenta cifras nacionales totales y no varía con los filtros superiores.</p>
    <div class="grid grid-2">
      <div class="card"><h3 style="margin-top:0">PIB, gasto en salud y presupuesto MINSAL ($2026)</h3><div class="chart-wrap"><canvas id="chart-macro-presupuesto"></canvas></div></div>
      <div class="card"><h3 style="margin-top:0">Participación GES-Cáncer en presupuesto MINSAL ajustado, por tipo de prestación</h3><div class="chart-wrap"><canvas id="chart-macro-participacion"></canvas></div></div>
    </div>
    <h3>Cuadro resumen (MM$2026)</h3>
    <div class="table-wrap"><table id="tbl-macro"></table></div>
    <p class="source">Fuente: Banco Central de Chile (PIB), DIPRES (Presupuesto MINSAL, IFP 3T2025), elaboración propia con datos de Transparencia FONASA (Financiamiento GES-Cáncer por tipo de prestación). Cifras deflactadas a $2026. El financiamiento GES-Cáncer se presenta desagregado por Diagnóstico/Tratamiento/Seguimiento para no perder esa distinción al sumarlo al presupuesto ministerial.</p>
  </section>

  <section id="poblacion">
    <h2>2. Población beneficiaria <span class="scope-badge nacional">Contexto nacional</span></h2>
    <p class="lead">Evolución de la población beneficiaria FONASA total y de los grupos poblacionales priorizados para el análisis GES-Cáncer. Esta sección no varía con los filtros superiores.</p>
    <div class="grid grid-2">
      <div class="card"><h3 style="margin-top:0">Población FONASA total</h3><div class="chart-wrap"><canvas id="chart-pob-total"></canvas></div></div>
      <div class="card"><h3 style="margin-top:0">Población por grupo GES-Cáncer</h3><div class="chart-wrap"><canvas id="chart-pob-grupo"></canvas></div></div>
    </div>
    <h3>Población beneficiaria por Servicio de Salud</h3>
    <div class="table-wrap"><table id="tbl-pob-ss"></table></div>
    <p class="source">Fuente: Datos Abiertos FONASA / DEIS-MINSAL.</p>
  </section>

  <section id="financiamiento">
    <h2>3. Financiamiento GES-Cáncer <span class="scope-badge filtrable">Filtrable</span></h2>
    <p class="lead">Gasto en MM$2026 según la selección activa de años, patologías, servicios de salud y tipo de prestación.</p>
    <div class="grid grid-4" id="kpi-fin"></div>
    <div class="grid grid-2">
      <div class="card"><h3 style="margin-top:0">Evolución por tipo de prestación</h3><div class="chart-wrap"><canvas id="chart-fin-evol"></canvas></div></div>
      <div class="card"><h3 style="margin-top:0">Financiamiento por patología (año <span class="yr-dyn">2024</span>)</h3><div class="chart-wrap tall"><canvas id="chart-fin-patologia"></canvas></div></div>
    </div>
    <h3>Detalle por patología y tipo de prestación</h3>
    <div class="table-wrap"><table id="tbl-fin-patologia"></table></div>
    <p class="source">Fuente: Elaboración propia con datos de Transparencia FONASA (Glosa GES), $2026. Diagnóstico = Confirmación, etapificación y diagnóstico.</p>
  </section>

  <section id="prestaciones">
    <h2>4. Prestaciones de salud realizadas <span class="scope-badge filtrable">Filtrable</span></h2>
    <p class="lead">Número de prestaciones GES-Cáncer otorgadas según la selección activa.</p>
    <div class="grid grid-4" id="kpi-pres"></div>
    <div class="grid grid-2">
      <div class="card"><h3 style="margin-top:0">Evolución por tipo de prestación</h3><div class="chart-wrap"><canvas id="chart-pres-evol"></canvas></div></div>
      <div class="card"><h3 style="margin-top:0">Prestaciones por patología (año <span class="yr-dyn">2024</span>)</h3><div class="chart-wrap tall"><canvas id="chart-pres-patologia"></canvas></div></div>
    </div>
    <h3>Detalle por patología y tipo de prestación</h3>
    <div class="table-wrap"><table id="tbl-pres-patologia"></table></div>
    <p class="source">Fuente: Elaboración propia con datos de Transparencia FONASA (Glosa GES).</p>
  </section>

  <section id="beneficiarios">
    <h2>5. Personas atendidas (beneficiarios) <span class="scope-badge filtrable">Filtrable</span></h2>
    <p class="lead">Número de personas atendidas por patología GES-Cáncer y tipo de prestación. Una misma persona puede recibir más de un tipo de prestación, por lo que la suma entre tipos puede exceder el total de personas distintas.</p>
    <div class="grid grid-4" id="kpi-benef"></div>
    <div class="grid grid-2">
      <div class="card"><h3 style="margin-top:0">Evolución por tipo de prestación</h3><div class="chart-wrap"><canvas id="chart-benef-evol"></canvas></div></div>
      <div class="card"><h3 style="margin-top:0">Personas atendidas por patología (año <span class="yr-dyn">2024</span>)</h3><div class="chart-wrap tall"><canvas id="chart-benef-patologia"></canvas></div></div>
    </div>
    <h3>Detalle por patología y tipo de prestación</h3>
    <div class="table-wrap"><table id="tbl-benef-patologia"></table></div>
    <p class="source">Fuente: Elaboración propia con datos de Transparencia FONASA (Glosa GES).</p>
  </section>

  <section id="territorial">
    <h2>6. Análisis territorial (inequidad por Servicio de Salud) <span class="scope-badge filtrable">Filtrable</span></h2>
    <p class="lead">Comparación del financiamiento GES-Cáncer por Servicio de Salud, en total y normalizado por cada 100.000 beneficiarios, frente al promedio nacional.</p>
    <div class="grid grid-2">
      <div class="card"><h3 style="margin-top:0">Financiamiento total por SS (año <span class="yr-dyn">2024</span>, MM$2026)</h3><div class="chart-wrap tall"><canvas id="chart-terr-total"></canvas></div></div>
      <div class="card"><h3 style="margin-top:0">Financiamiento por 100.000 beneficiarios (año <span class="yr-dyn">2024</span>)</h3><div class="chart-wrap tall"><canvas id="chart-terr-cap"></canvas></div></div>
    </div>
    <h3>Ranking de Servicios de Salud</h3>
    <div class="table-wrap"><table id="tbl-terr"></table></div>
    <p class="source">El financiamiento por 100.000 beneficiarios usa la población beneficiaria FONASA del Servicio de Salud para el año seleccionado.</p>
  </section>

  <section id="listas">
    <h2>7. Listas de espera <span class="scope-badge filtrable">Filtrable</span></h2>
    <p class="lead">Evolución de la lista de espera GES oficial (garantía vencida) y estimación de la "lista de espera oculta": personas con prevalencia estimada que no figuran como garantía vencida pero tampoco están registradas en tratamiento. Solo se consideran personas en estado de <b>tratamiento</b> (se descartan diagnóstico y seguimiento) para estimar la brecha, corte 2024.</p>
    <div class="grid grid-2">
      <div class="card"><h3 style="margin-top:0">Lista de espera GES oficial por tipo de prestación</h3><div class="chart-wrap"><canvas id="chart-le-nacional"></canvas></div></div>
      <div class="card"><h3 style="margin-top:0">Lista de espera oculta por patología (2024): población total FONASA vs. grupo focalizado</h3><div class="chart-wrap tall"><canvas id="chart-le-oculta"></canvas></div></div>
    </div>
    <h3>Lista de espera oculta — efecto de focalizar por grupo poblacional GES</h3>
    <div class="table-wrap"><table id="tbl-le-oculta"></table></div>
    <div class="note">Al estimar la lista de espera oculta sobre la <b>población total de FONASA</b> (16.752.189 beneficiarios en 2024) se sobreestima fuertemente la brecha en patologías cuyo riesgo se concentra en un grupo específico (sexo y/o edad). Al focalizar el cálculo en la <b>población del grupo GES</b> correspondiente a cada patología, la lista de espera oculta estimada se reduce de forma considerable (ej.: Cáncer Infantil &lt;15 años: de 12.339 a 1.219 personas; Cáncer de Testículo: de 3.793 a 734; Cáncer de Próstata: de 20.693 a 0).</div>
    <h3>Lista de espera por Servicio de Salud y tipo de intervención</h3>
    <div class="table-wrap"><table id="tbl-le-ss"></table></div>
    <div class="note">La lista de espera oficial GES creció de 1.926 personas en 2018 a 15.197 en 2024 (+689%), un crecimiento muy superior al de la población beneficiaria (+19%) o el financiamiento (+89%) en el mismo período.</div>
    <p class="source">Fuente: Elaboración propia con datos DEIS-MINSAL (Lista de espera GES) y estimaciones de incidencia/prevalencia y personas en tratamiento (sección 8). LE oculta (total) = (prevalencia estimada x100k − personas en tratamiento x100k) × población total FONASA / 100.000. LE oculta (grupo) = ídem, usando la población del grupo GES focalizado de cada patología (sexo/tramo etario).</p>
  </section>

  <section id="patologias">
    <h2>8. Detalle por patología GES-Cáncer <span class="scope-badge filtrable">Filtrable</span></h2>
    <p class="lead">Cuadro consolidado por patología: grupo de análisis (sexo y tramo etario priorizado), incidencia y prevalencia estimadas, financiamiento 2018 vs. <span class="yr-dyn">2024</span>, prestaciones, personas atendidas y lista de espera oculta estimada.</p>
    <div class="table-wrap"><table id="tbl-patologias"></table></div>
    <p class="source">Incidencia y prevalencia: tasas estimadas por 100.000 habitantes según grupo poblacional GES asociado. Lista de espera oculta = brecha entre prevalencia estimada y personas en tratamiento (solo tratamiento, no diagnóstico ni seguimiento), corte 2024, calculada sobre la población del grupo focalizado.</p>
  </section>

  <section id="catalogo">
    <h2>9. Catálogo de prestaciones GES-Cáncer</h2>
    <p class="lead">Número de prestaciones garantizadas por el GES para cada patología oncológica, según etapa clínica.</p>
    <div class="table-wrap"><table id="tbl-catalogo"></table></div>
    <p class="source">Fuente: Decreto GES vigente, Listado de Prestaciones Específicas (LPE) por problema de salud.</p>
  </section>

  <section id="fuentes">
    <h2>Fuentes y notas metodológicas</h2>
    <ul>
      <li><b>Presupuesto y PIB:</b> Banco Central de Chile, Informe de Finanzas Públicas (DIPRES) 3T 2025.</li>
      <li><b>Gasto en salud:</b> Ley de Presupuestos del Sector Público, Partida Ministerio de Salud.</li>
      <li><b>Financiamiento, prestaciones y beneficiarios GES-Cáncer:</b> elaboración propia con datos obtenidos por Ley de Transparencia a FONASA, glosa de prestaciones GES, años 2018-2024.</li>
      <li><b>Población beneficiaria:</b> Datos Abiertos FONASA / DEIS-MINSAL.</li>
      <li><b>Listas de espera GES:</b> Repositorios DEIS-MINSAL, corte diciembre de cada año (2024 actualizado a enero 2026 en el informe final).</li>
      <li><b>Incidencia y prevalencia:</b> estimaciones GLOBOCAN / MINSAL ajustadas a la población beneficiaria FONASA por grupo GES.</li>
      <li><b>Deflactor:</b> todas las cifras monetarias se expresan en millones de pesos de 2026 (MM$2026), usando el IPC acumulado proyectado.</li>
    </ul>
  </section>
  `;
}

// ============================================================
// SECTION RENDERERS
// ============================================================

function renderResumen(){
  const rows = filteredDetalle();
  const allRows = D.detalle; // sin filtros: total nacional GES-Cáncer
  const ly = lastYear(), fy = firstYear();
  // National context: totales nacionales GES-Cáncer (todas las patologías/SS/tipos),
  // calculados desde D.detalle para ser consistentes con el PPTX (350.778 MM$ y
  // 1.564.084 prestaciones en 2024).
  const finNacLY = sumMetric(allRows, METRIC.fin, ly), finNacFY = sumMetric(allRows, METRIC.fin, fy);
  const presNacLY = sumMetric(allRows, METRIC.pres, ly), presNacFY = sumMetric(allRows, METRIC.pres, fy);
  // Personas atendidas (RUT distintos): no disponible vía D.detalle (sumarlo
  // implicaría doble conteo entre patologías/SS/tipos). Se usa el indicador
  // rut_distintos de Transparencia FONASA; difiere ~1,4% del valor del PPTX
  // (953.422 vs 939.704 en 2024), diferencia atribuible a cortes de datos distintos.
  const rp = D.resumen_prestaciones;
  const get = (ind,anio)=> { const r = rp.find(x=>x.indicador===ind && x.anio===anio); return r? r.valor : null; };
  const benefNacLY = get("rut_distintos",ly), benefNacFY = get("rut_distintos",fy);
  const leNac = D.lista_espera_nacional.find(x=>x.tipo==="TOTAL" && x.anio===ly);
  const leNacFY = D.lista_espera_nacional.find(x=>x.tipo==="TOTAL" && x.anio===fy);

  const kpiNac = $("kpi-nacional");
  kpiNac.innerHTML = "";
  kpiNac.appendChild(kpiCard("Financiamiento GES-Cáncer "+ly, "$"+fmt0(finNacLY)+" MM", deltaPct(finNacLY,finNacFY,fy), "MM$2026"));
  kpiNac.appendChild(kpiCard("Prestaciones realizadas "+ly, fmt0(presNacLY), deltaPct(presNacLY,presNacFY,fy), ""));
  kpiNac.appendChild(kpiCard("Personas atendidas (RUT) "+ly, fmt0(benefNacLY), deltaPct(benefNacLY,benefNacFY,fy), "≈"+fmtPct(0.014)+" vs. PPTX por corte de datos"));
  kpiNac.appendChild(kpiCard("Lista de espera GES "+ly, fmt0(leNac?leNac.valor:null), deltaPct(leNac?leNac.valor:null, leNacFY?leNacFY.valor:null, fy), "personas"));

  // selection KPIs
  const finLY = sumMetric(rows, METRIC.fin, ly), finFY = sumMetric(rows, METRIC.fin, fy);
  const presLY = sumMetric(rows, METRIC.pres, ly), presFY = sumMetric(rows, METRIC.pres, fy);
  const benefLY = sumMetric(rows, METRIC.benef, ly), benefFY = sumMetric(rows, METRIC.benef, fy);
  const kpiSel = $("kpi-seleccion");
  kpiSel.innerHTML = "";
  kpiSel.appendChild(kpiCard("Financiamiento "+ly+" (selección)", "$"+fmt0(finLY)+" MM", deltaPct(finLY,finFY,fy), "MM$2026 · "+fmtPct(finNacLY?finLY/finNacLY:null)+" del total nacional"));
  kpiSel.appendChild(kpiCard("Prestaciones "+ly+" (selección)", fmt0(presLY), deltaPct(presLY,presFY,fy), ""));
  kpiSel.appendChild(kpiCard("Beneficiarios "+ly+" (selección, suma por tipo)", fmt0(benefLY), deltaPct(benefLY,benefFY,fy), "Puede incluir doble conteo entre tipos"));
  kpiSel.appendChild(kpiCard("N° patologías / SS filtrados", `${state.pat.size} / ${state.ss.size}`, null, "de 16 patologías y 29 SS"));

  // indexed evolution chart
  const years = sortedYears();
  const seriesFin = years.map(y=>sumMetric(rows,METRIC.fin,y));
  const seriesPres = years.map(y=>sumMetric(rows,METRIC.pres,y));
  const seriesBenef = years.map(y=>sumMetric(rows,METRIC.benef,y));
  const idx = arr => { const base = arr.find(v=>v!==null && v!==0); return arr.map(v=> (v===null||base===undefined||base===0)?null: (v/base*100)); };
  makeChart("chart-resumen-idx", {
    type:"line",
    data:{labels:years, datasets:[
      lineDS("Financiamiento ($2026)", idx(seriesFin), COLORS.azul2),
      lineDS("Prestaciones", idx(seriesPres), COLORS.naranja),
      lineDS("Beneficiarios (suma por tipo)", idx(seriesBenef), COLORS.verde),
    ]},
    options: lineOptions("Índice (primer año filtrado = 100)")
  });
}

function kpiCard(label, val, delta, sub){
  const div = document.createElement("div");
  div.className = "card kpi";
  let deltaHtml = "";
  if(delta!==null && delta!==undefined && !isNaN(delta)){
    const cls = delta>=0 ? "up":"down";
    const sign = delta>=0?"+":"";
    deltaHtml = `<div class="delta ${cls}">${sign}${fmtPct(delta)} vs. primer año filtrado</div>`;
  }
  div.innerHTML = `<div class="lbl">${label}</div><div class="val">${val}</div>${deltaHtml}<div class="lbl" style="text-transform:none;font-weight:400">${sub||""}</div>`;
  return div;
}
function deltaPct(a,b,fy){
  if(a===null||b===null||b===0||a===undefined||b===undefined) return null;
  return (a-b)/b;
}
function sumMetric(rows, metric, anio){
  let s=0, has=false;
  for(const r of rows){ if(r[3]===anio && r[metric]!==null){ s+=r[metric]; has=true; } }
  return has? s : null;
}
function lineDS(label, data, color, fill=false){
  return {label, data, borderColor:color, backgroundColor:color+"33", tension:.25, fill, pointRadius:3};
}
function lineOptions(yTitle){
  return {responsive:true, maintainAspectRatio:false,
    plugins:{legend:{position:"bottom"}},
    scales:{y:{title:{display:!!yTitle,text:yTitle}}}};
}
function barOptions(yTitle, indexAxis){
  return {responsive:true, maintainAspectRatio:false, indexAxis: indexAxis||"x",
    plugins:{legend:{position:"bottom"}},
    scales:{ [indexAxis==="y"?"x":"y"]:{title:{display:!!yTitle,text:yTitle}} }};
}

// ---------- Section 1: Marco macro ----------
// Financiamiento GES-Cáncer por tipo de prestación, a nivel nacional (todas las
// patologías y SS), independiente de los filtros activos. D.detalle.fin ya está
// expresado en MM$2026 (la suma de las 3 categorías para 2024 = 350.778 MM$,
// cifra que coincide con el PPTX de referencia).
function finNacionalPorTipo(anio){
  if(!D.anios.includes(anio)){
    const out = {}; D.tipos.forEach(t=>out[t]=null); return out;
  }
  const out = {}; D.tipos.forEach(t=>out[t]=0);
  for(const r of D.detalle){
    if(r[3]===anio && r[4]!==null) out[D.tipos[r[0]]] += r[4];
  }
  return out;
}

function renderMacro(){
  const pres = D.presupuesto_minsal.filter(r=>r.unidad==="2026");
  const years = pres.map(r=>r.anio);
  makeChart("chart-macro-presupuesto",{
    type:"line",
    data:{labels:years, datasets:[
      lineDS("PIB", pres.map(r=>r.pib_mm), COLORS.gris),
      lineDS("Gasto en Salud (Ley Presupuestos)", pres.map(r=>r.gasto_salud_mm), COLORS.azul2),
      lineDS("Presupuesto MINSAL total", pres.map(r=>r.presupuesto_total_mm), COLORS.verde),
      lineDS("Presupuesto MINSAL ajustado", pres.map(r=>r.presupuesto_ajustado_mm), COLORS.naranja),
    ]},
    options: lineOptions("MM$2026")
  });

  // financiamiento GES-Cáncer por tipo de prestación (Diagnóstico/Tratamiento/Seguimiento)
  const finPorTipo = years.map(y=>finNacionalPorTipo(y));
  // participación de cada tipo en el presupuesto MINSAL ajustado (% apilado)
  const participacionPorTipo = years.map((y,i)=> D.tipos.map(t=>
    (pres[i].presupuesto_ajustado_mm && finPorTipo[i][t]!==null) ? finPorTipo[i][t]/pres[i].presupuesto_ajustado_mm*100 : null
  ));
  makeChart("chart-macro-participacion",{
    type:"bar",
    data:{labels:years, datasets: D.tipos.map((t,ti)=>({
      label: TIPO_LABEL[t],
      data: participacionPorTipo.map(p=>p[ti]),
      backgroundColor: SERIE_COLORS[ti],
    }))},
    options:{responsive:true, maintainAspectRatio:false, plugins:{legend:{position:"bottom"}, tooltip:{callbacks:{label:c=>`${c.dataset.label}: ${fmtPct((c.raw||0)/100)}`}}},
      scales:{x:{stacked:true}, y:{stacked:true, title:{display:true,text:"% del presupuesto MINSAL ajustado"}}}}
  });

  // table: PIB / gasto salud / presupuesto + financiamiento GES-Cáncer desagregado por tipo
  let html = "<thead><tr><th>Año</th><th>PIB</th><th>Gasto en Salud</th><th>% PIB</th><th>Presup. MINSAL total</th><th>Presup. ajustado</th>"
    + D.tipos.map(t=>`<th>Financ. GES-Cáncer · ${TIPO_LABEL[t]}</th>`).join("")
    + "<th>% Presup. ajustado (suma)</th></tr></thead><tbody>";
  pres.forEach((r,i)=>{
    const pctPib = r.gasto_salud_mm/r.pib_mm;
    const vals = participacionPorTipo[i];
    const totalPart = vals.some(v=>v===null) ? null : vals.reduce((a,b)=>a+b,0)/100;
    html += `<tr><td>${r.anio}</td><td>${fmt0(r.pib_mm)}</td><td>${fmt0(r.gasto_salud_mm)}</td><td>${fmtPct(pctPib)}</td><td>${fmt0(r.presupuesto_total_mm)}</td><td>${fmt0(r.presupuesto_ajustado_mm)}</td>`
      + D.tipos.map(t=>`<td>${fmt1(finPorTipo[i][t])}</td>`).join("")
      + `<td>${fmtPct(totalPart)}</td></tr>`;
  });
  html += "</tbody>";
  $("tbl-macro").innerHTML = html;
  makeSortable("tbl-macro");
}

// ---------- Section 2: Población ----------
function renderPoblacion(){
  const pt = D.poblacion_total;
  const years = D.anios;
  const byCat = cat => years.map(y=>{ const r=pt.find(x=>x.sexo===cat && x.anio===y); return r?r.beneficiarios:null; });
  makeChart("chart-pob-total",{
    type:"line",
    data:{labels:years, datasets:[
      lineDS("Hombres", byCat("Hombres"), COLORS.azul2),
      lineDS("Mujeres", byCat("Mujeres"), COLORS.naranja),
      lineDS("Total", byCat("Total"), COLORS.verde),
    ]},
    options: lineOptions("Beneficiarios FONASA")
  });

  const pg = D.poblacion_grupo_ges;
  const grupos = [...new Set(pg.map(r=>r.grupo))];
  makeChart("chart-pob-grupo",{
    type:"line",
    data:{labels:years, datasets: grupos.map((g,i)=>lineDS(titleCase(g), years.map(y=>{const r=pg.find(x=>x.grupo===g && x.anio===y); return r?r.poblacion:null;}), SERIE_COLORS[i%SERIE_COLORS.length]))},
    options: lineOptions("Beneficiarios")
  });

  // table by SS
  const ss = D.poblacion_ss;
  let html = "<thead><tr><th>Servicio de Salud</th>"+years.map(y=>`<th>${y}</th>`).join("")+"<th>Var. 2018-2024</th></tr></thead><tbody>";
  [...D.servicios].sort().forEach(name=>{
    const vals = years.map(y=>{const r=ss.find(x=>poblacionSSName(x.servicio_salud)===name && x.anio===y); return r?r.poblacion:null;});
    const v0=vals[0], v1=vals[vals.length-1];
    const varr = (v0&&v1)?(v1-v0)/v0:null;
    html += `<tr><td>${titleCase(name)}</td>`+vals.map(v=>`<td>${fmt0(v)}</td>`).join("")+`<td>${fmtPct(varr)}</td></tr>`;
  });
  html += "</tbody>";
  $("tbl-pob-ss").innerHTML = html;
  makeSortable("tbl-pob-ss");
}

// ---------- Sections 3-5: Financiamiento / Prestaciones / Beneficiarios ----------
function renderMetricSection(metricKey, cfg){
  const rows = filteredDetalle();
  const years = sortedYears();
  const ly = lastYear(), fy = firstYear();

  // KPI cards
  const totalLY = sumMetric(rows, metricKey, ly);
  const totalFY = sumMetric(rows, metricKey, fy);
  const byTipoLY = D.tipos.map(t=>sumMetric(rows.filter(r=>D.tipos[r[0]]===t), metricKey, ly));
  const kpiBox = $(cfg.kpiId);
  kpiBox.innerHTML = "";
  kpiBox.appendChild(kpiCard(`Total ${ly}`, cfg.fmtTotal(totalLY), deltaPct(totalLY,totalFY,fy), cfg.unit));
  D.tipos.forEach((t,i)=>{
    kpiBox.appendChild(kpiCard(TIPO_LABEL[t]+" "+ly, cfg.fmtTotal(byTipoLY[i]), null, cfg.unit));
  });

  // evolution by tipo
  makeChart(cfg.chartEvolId,{
    type:"line",
    data:{labels:years, datasets: D.tipos.map((t,i)=>lineDS(TIPO_LABEL[t], years.map(y=>sumMetric(rows.filter(r=>D.tipos[r[0]]===t), metricKey, y)), SERIE_COLORS[i], true))},
    options: {...lineOptions(cfg.unit), scales:{...lineOptions(cfg.unit).scales, y:{...lineOptions(cfg.unit).scales.y, stacked:true}}}
  });

  // by patologia, last year
  const byPat = aggBy(rows.filter(r=>r[3]===ly), r=>D.patologias[r[2]].nombre, metricKey);
  const patEntries = [...byPat.entries()].sort((a,b)=>b[1]-a[1]);
  makeChart(cfg.chartPatId,{
    type:"bar",
    data:{labels: patEntries.map(e=>titleCase(e[0])), datasets:[{label:cfg.unit, data:patEntries.map(e=>e[1]), backgroundColor:COLORS.azul2}]},
    options: barOptions(cfg.unit,"y")
  });

  // table by patología x tipo for last year + var vs first year
  let html = "<thead><tr><th>Patología</th>";
  D.tipos.forEach(t=>html+=`<th>${TIPO_LABEL[t]} ${ly}</th>`);
  html += `<th>Total ${ly}</th><th>Total ${fy}</th><th>Var.</th></tr></thead><tbody>`;
  [...state.pat].sort().forEach(patName=>{
    const patRows = rows.filter(r=>D.patologias[r[2]].nombre===patName);
    const cells = D.tipos.map(t=>sumMetric(patRows.filter(r=>D.tipos[r[0]]===t), metricKey, ly));
    const totLY = sumMetric(patRows, metricKey, ly);
    const totFY = sumMetric(patRows, metricKey, fy);
    const varr = deltaPct(totLY,totFY,fy);
    html += `<tr><td>${titleCase(patName)}</td>`+cells.map(c=>`<td>${cfg.fmtCell(c)}</td>`).join("")+`<td><b>${cfg.fmtCell(totLY)}</b></td><td>${cfg.fmtCell(totFY)}</td><td>${fmtPct(varr)}</td></tr>`;
  });
  html += "</tbody>";
  $(cfg.tblId).innerHTML = html;
  makeSortable(cfg.tblId);
}

function renderFinanciamiento(){
  renderMetricSection(METRIC.fin, {
    kpiId:"kpi-fin", chartEvolId:"chart-fin-evol", chartPatId:"chart-fin-patologia", tblId:"tbl-fin-patologia",
    unit:"MM$2026", fmtTotal:v=>"$"+fmt0(v)+" MM", fmtCell:fmt1
  });
}
function renderPrestaciones(){
  renderMetricSection(METRIC.pres, {
    kpiId:"kpi-pres", chartEvolId:"chart-pres-evol", chartPatId:"chart-pres-patologia", tblId:"tbl-pres-patologia",
    unit:"prestaciones", fmtTotal:fmt0, fmtCell:fmt0
  });
}
function renderBeneficiarios(){
  renderMetricSection(METRIC.benef, {
    kpiId:"kpi-benef", chartEvolId:"chart-benef-evol", chartPatId:"chart-benef-patologia", tblId:"tbl-benef-patologia",
    unit:"personas", fmtTotal:fmt0, fmtCell:fmt0
  });
}

// ---------- Section 6: Territorial ----------
function renderTerritorial(){
  const rows = filteredDetalle();
  const ly = lastYear();
  const byPobSS = new Map(D.poblacion_ss.filter(r=>r.anio===ly).map(r=>[poblacionSSName(r.servicio_salud), r.poblacion]).filter(([k])=>k!==null));
  const byFinSS = aggBy(rows.filter(r=>r[3]===ly), r=>D.servicios[r[1]], METRIC.fin);
  const ssNames = [...state.ss];
  const totalFin = [...byFinSS.values()].reduce((a,b)=>a+b,0);
  const totalPob = ssNames.reduce((a,s)=>a+(byPobSS.get(s)||0),0);
  const nacionalCap = totalPob? totalFin/totalPob*100000 : 0;

  const entries = ssNames.map(s=>({
    ss:s, fin: byFinSS.get(s)||0, pob: byPobSS.get(s)||0,
    cap: byPobSS.get(s) ? (byFinSS.get(s)||0)/byPobSS.get(s)*100000 : 0
  })).sort((a,b)=>b.fin-a.fin);

  makeChart("chart-terr-total",{
    type:"bar",
    data:{labels:entries.map(e=>titleCase(e.ss)), datasets:[{label:"MM$2026", data:entries.map(e=>e.fin), backgroundColor:COLORS.azul2}]},
    options: barOptions("MM$2026","y")
  });

  const entriesCap = [...entries].sort((a,b)=>b.cap-a.cap);
  makeChart("chart-terr-cap",{
    type:"bar",
    data:{labels:entriesCap.map(e=>titleCase(e.ss)), datasets:[
      {label:"MM$2026 / 100k benef.", data:entriesCap.map(e=>e.cap), backgroundColor: entriesCap.map(e=> e.cap < nacionalCap ? COLORS.rojo : COLORS.verde)},
    ]},
    options: barOptions("MM$2026 por 100.000 beneficiarios","y")
  });

  let html = `<thead><tr><th>Servicio de Salud</th><th>Financiamiento ${ly} (MM$2026)</th><th>Población benef. ${ly}</th><th>MM$2026 / 100k benef.</th><th>vs. promedio nacional (${fmt1(nacionalCap)})</th></tr></thead><tbody>`;
  entries.forEach(e=>{
    const rel = nacionalCap? (e.cap-nacionalCap)/nacionalCap : null;
    html += `<tr><td>${titleCase(e.ss)}</td><td>${fmt1(e.fin)}</td><td>${fmt0(e.pob)}</td><td>${fmt1(e.cap)}</td><td>${fmtPct(rel)}</td></tr>`;
  });
  html += "</tbody>";
  $("tbl-terr").innerHTML = html;
  makeSortable("tbl-terr");
}

// ---------- Section 7: Listas de espera ----------
function renderListas(){
  const years = D.anios;
  const tipos = ["DIAGNOSTICO","TRATAMIENTO","SEGUIMIENTO"];
  makeChart("chart-le-nacional",{
    type:"line",
    data:{labels:years, datasets: tipos.map((t,i)=>lineDS(TIPO_LABEL[t], years.map(y=>{const r=D.lista_espera_nacional.find(x=>x.tipo===t && x.anio===y); return r?r.valor:null;}), SERIE_COLORS[i], true)).concat([
      lineDS("Total", years.map(y=>{const r=D.lista_espera_nacional.find(x=>x.tipo==="TOTAL" && x.anio===y); return r?r.valor:null;}), COLORS.gris)
    ])},
    options: {...lineOptions("Personas"), scales:{...lineOptions().scales, y:{...lineOptions().scales.y, stacked:false}}}
  });

  // Lista de espera oculta: solo personas en TRATAMIENTO vs. prevalencia estimada,
  // comparando dos denominadores poblacionales: total FONASA vs. grupo GES focalizado
  // (sexo / tramo etario) de cada patología. Filtrado por la selección de patologías.
  const oc = D.lista_espera_oculta.filter(r=> patNameByNGes(r.n_ges) && state.pat.has(patNameByNGes(r.n_ges)));
  const sorted = [...oc].sort((a,b)=>(b.le_oculta_total||0)-(a.le_oculta_total||0));
  makeChart("chart-le-oculta",{
    type:"bar",
    data:{labels:sorted.map(r=>titleCase(r.patologia.replace(/^\d+\.\s*/,""))), datasets:[
      {label:"Población total FONASA", data:sorted.map(r=>r.le_oculta_total), backgroundColor:COLORS.naranja},
      {label:"Población grupo GES focalizado", data:sorted.map(r=>r.le_oculta_grupo), backgroundColor:COLORS.celeste},
    ]},
    options: barOptions("Personas","y")
  });

  // table: efecto de focalizar la lista de espera oculta por grupo poblacional
  let htmlOc = `<thead><tr><th>Patología</th><th>Grupo de análisis (GES)</th><th>Población grupo</th><th>LE oculta (Total FONASA)</th><th>LE oculta (Grupo focalizado)</th><th>Reducción</th></tr></thead><tbody>`;
  sorted.forEach(r=>{
    const reduccion = (r.le_oculta_total>0) ? (r.le_oculta_total - r.le_oculta_grupo)/r.le_oculta_total : null;
    htmlOc += `<tr><td>${titleCase(r.patologia.replace(/^\d+\.\s*/,""))}</td><td style="text-align:left">${r.grupo_label}</td><td>${fmt0(r.poblacion_grupo)}</td><td>${fmt0(r.le_oculta_total)}</td><td>${fmt0(r.le_oculta_grupo)}</td><td>${fmtPct(reduccion)}</td></tr>`;
  });
  htmlOc += "</tbody>";
  $("tbl-le-oculta").innerHTML = htmlOc;
  makeSortable("tbl-le-oculta");

  // table by SS
  const le = D.lista_espera_ss.filter(r=>state.ss.has(r.servicio_salud));
  const tipoOrder = [...new Set(le.map(r=>r.tipo_intervencion))];
  let html = `<thead><tr><th>Servicio de Salud</th><th>Tipo de intervención</th>`+years.map(y=>`<th>${y}</th>`).join("")+`</tr></thead><tbody>`;
  [...state.ss].sort().forEach(ss=>{
    tipoOrder.forEach(tipo=>{
      const recs = le.filter(r=>r.servicio_salud===ss && r.tipo_intervencion===tipo);
      if(!recs.length) return;
      const vals = years.map(y=>{const r=recs.find(x=>x.anio===y); return r?r.valor:null;});
      html += `<tr><td>${titleCase(ss)}</td><td style="text-align:left">${tipo}</td>`+vals.map(v=>`<td>${fmt0(v)}</td>`).join("")+`</tr>`;
    });
  });
  html += "</tbody>";
  $("tbl-le-ss").innerHTML = html;
  makeSortable("tbl-le-ss");
}
// Mapea n_ges (código GES, ej. 14) al nombre de patología usado en D.patologias / state.pat
function patNameByNGes(n_ges){
  const p = D.patologias.find(p=>p.cod===String(n_ges));
  return p ? p.nombre : null;
}

// ---------- Section 8: Detalle por patología ----------
function renderPatologias(){
  const rows = D.detalle; // not filtered by SS/tipo, only by patología selection (full national picture)
  const ly = lastYear(), fy = firstYear();
  let html = `<thead><tr><th>N° GES</th><th>Patología</th><th>Grupo de análisis (GES)</th><th>Incidencia x100k</th><th>Prevalencia x100k (5a)</th>
    <th>Financ. ${fy} (MM$)</th><th>Financ. ${ly} (MM$)</th><th>Var. financ.</th><th>Prestaciones ${ly}</th><th>Personas atendidas ${ly}</th><th>LE oculta · Total FONASA</th><th>LE oculta · Grupo focalizado</th></tr></thead><tbody>`;
  D.incidencia_prevalencia.forEach(ip=>{
    const patName = D.patologias.find(p=>p.cod===String(ip.n_ges));
    if(!patName || !state.pat.has(patName.nombre)) return;
    const pr = rows.filter(r=>D.patologias[r[2]].nombre===patName.nombre);
    const finFY = sumMetric(pr, METRIC.fin, fy);
    const finLY = sumMetric(pr, METRIC.fin, ly);
    const presLY = sumMetric(pr, METRIC.pres, ly);
    const benefLY = sumMetric(pr, METRIC.benef, ly);
    const oc = D.lista_espera_oculta.find(o=>o.n_ges===ip.n_ges);
    html += `<tr><td>${ip.n_ges}</td><td>${titleCase(ip.problema_salud)}</td><td style="text-align:left">${ip.grupo_label}</td><td>${fmt1(ip.incidencia_2024)}</td><td>${fmt1(ip.prevalencia_5anios_x100k)}</td>
      <td>${fmt1(finFY)}</td><td>${fmt1(finLY)}</td><td>${fmtPct(deltaPct(finLY,finFY,fy))}</td><td>${fmt0(presLY)}</td><td>${fmt0(benefLY)}</td><td>${fmt0(oc?oc.le_oculta_total:null)}</td><td>${fmt0(oc?oc.le_oculta_grupo:null)}</td></tr>`;
  });
  html += "</tbody>";
  $("tbl-patologias").innerHTML = html;
  makeSortable("tbl-patologias");
}

// ---------- Section 9: Catálogo ----------
function renderCatalogo(){
  let html = "<thead><tr><th>N° GES</th><th>Problema de salud</th><th>Diagnóstico</th><th>Tratamiento</th><th>Seguimiento</th><th>Total prestaciones</th></tr></thead><tbody>";
  D.ges_catalogo.forEach(r=>{
    if(r.problema_salud==="TOTALES") return;
    html += `<tr><td>${r.n_ges}</td><td>${titleCase(r.problema_salud)}</td><td>${r.n_diagnostico}</td><td>${r.n_tratamiento}</td><td>${r.n_seguimiento}</td><td><b>${r.n_total}</b></td></tr>`;
  });
  html += "</tbody>";
  $("tbl-catalogo").innerHTML = html;
}

// ---------- sortable tables ----------
function makeSortable(tableId){
  const table = $(tableId);
  const ths = table.querySelectorAll("th");
  ths.forEach((th,colIdx)=>{
    th.addEventListener("click", ()=>{
      const tbody = table.querySelector("tbody");
      const rows = [...tbody.querySelectorAll("tr")];
      const asc = th.dataset.asc !== "true";
      ths.forEach(t=>delete t.dataset.asc);
      th.dataset.asc = asc;
      rows.sort((a,b)=>{
        let av = a.children[colIdx].textContent.replace(/\./g,"").replace(",",".").replace("%","").replace("$","").trim();
        let bv = b.children[colIdx].textContent.replace(/\./g,"").replace(",",".").replace("%","").replace("$","").trim();
        const an = parseFloat(av), bn = parseFloat(bv);
        if(!isNaN(an) && !isNaN(bn)) return asc? an-bn : bn-an;
        return asc? av.localeCompare(bv) : bv.localeCompare(av);
      });
      rows.forEach(r=>tbody.appendChild(r));
    });
  });
}

// ============================================================
// MAIN RENDER
// ============================================================
function updateYearLabels(){
  const ly = lastYear();
  document.querySelectorAll(".yr-dyn").forEach(el=> el.textContent = ly);
}

function renderAll(){
  updateYearLabels();
  renderResumen();
  renderMacro();
  renderPoblacion();
  renderFinanciamiento();
  renderPrestaciones();
  renderBeneficiarios();
  renderTerritorial();
  renderListas();
  renderPatologias();
  renderCatalogo();
}

// ---------- nav active state ----------
function setupNavScrollSpy(){
  const links = document.querySelectorAll(".nav-link");
  const sections = [...document.querySelectorAll("main section")];
  const obs = new IntersectionObserver(entries=>{
    entries.forEach(e=>{
      if(e.isIntersecting){
        links.forEach(l=>l.classList.remove("active"));
        const link = document.querySelector(`.nav-link[href="#${e.target.id}"]`);
        if(link) link.classList.add("active");
      }
    });
  }, {rootMargin:"-20% 0px -70% 0px"});
  sections.forEach(s=>obs.observe(s));
}

// ---------- init ----------
document.addEventListener("DOMContentLoaded", ()=>{
  buildFilterUI();
  buildSkeleton();
  renderAll();
  setupNavScrollSpy();
});
