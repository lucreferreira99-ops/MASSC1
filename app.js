const API = window.APP_CONFIG.APPS_SCRIPT_URL;

const state = {
  referencia: [],
  cdc: [],
  selectedCdc: "",
  unidad: "Acopio",
  answers: {},
  files: {},
  loading: true
};

const els = {};

document.addEventListener("DOMContentLoaded", () => {
  cacheEls();
  setArgentinaDate();
  bindNavigation();
  bindFormEvents();
  loadData();
});

function cacheEls(){
  els.screens = {
    home: document.getElementById("screen-home"),
    form: document.getElementById("screen-form"),
    dashboards: document.getElementById("screen-dashboards"),
    reports: document.getElementById("screen-reports")
  };
  els.fecha = document.getElementById("fecha");
  els.auditor = document.getElementById("auditor");
  els.cdcSearch = document.getElementById("cdcSearch");
  els.cdcSelect = document.getElementById("cdcSelect");
  els.questions = document.getElementById("questions");
  els.loadStatus = document.getElementById("loadStatus");
  els.counterOk = document.getElementById("counterOk");
  els.counterText = document.getElementById("counterText");
  els.submitBtn = document.getElementById("submitBtn");
  els.reportsLink = document.getElementById("reportsLink");
  els.reportsLink.href = window.APP_CONFIG.DRIVE_INFORMES_URL || "#";
}

function setArgentinaDate(){
  els.fecha.value = new Date().toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function bindNavigation(){
  document.querySelectorAll("[data-go]").forEach(btn => {
    btn.addEventListener("click", () => showScreen(btn.dataset.go));
  });
}

function showScreen(name){
  Object.values(els.screens).forEach(s => s.classList.remove("active"));
  els.screens[name].classList.add("active");
  window.scrollTo({ top:0, behavior:"smooth" });
}

function bindFormEvents(){
  document.querySelectorAll(".unit-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".unit-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      state.unidad = btn.dataset.unit;
      renderQuestions();
    });
  });

  els.cdcSearch.addEventListener("input", () => {
    renderCdcOptions(els.cdcSearch.value);
    els.cdcSelect.classList.add("open");
  });

  els.cdcSearch.addEventListener("focus", () => {
    renderCdcOptions(els.cdcSearch.value);
    els.cdcSelect.classList.add("open");
  });

  els.cdcSelect.addEventListener("change", () => {
    state.selectedCdc = els.cdcSelect.value;
    els.cdcSearch.value = state.selectedCdc;
    els.cdcSelect.classList.remove("open");
    updateSubmitState();
  });

  els.submitBtn.addEventListener("click", submitSurvey);
}

function loadData(){
  setStatus("Cargando datos desde Google Sheets...", "neutral");

  jsonp(API + "?action=getData")
    .then(data => {
      if (!data || data.ok === false) throw new Error(data?.error || "Respuesta inválida");

      // Corrección central:
      // Algunas versiones del Apps Script devuelven "reference" y otras "referencia".
      // La CDC funcionaba porque el nombre era correcto; REFERENCIA fallaba por esta diferencia.
      const rawRef = data.reference || data.referencia || [];
      const rawCdc = data.cdc || data.CDC || [];

      state.referencia = normalizeReference(rawRef);
      state.cdc = normalizeCdc(rawCdc);

      renderCdcOptions("");
      renderQuestions();

      setStatus(`Datos cargados: ${state.referencia.length} ítems y ${state.cdc.length} CDC.`, "ok");
      state.loading = false;
      updateSubmitState();
    })
    .catch(err => {
      console.error(err);
      setStatus("No se pudo cargar la referencia. Revisá URL del Apps Script, permisos o nombres de columnas.", "err");
      state.loading = false;
      renderQuestions();
      updateSubmitState();
    });
}

function jsonp(url){
  return new Promise((resolve, reject) => {
    const callbackName = "acaCallback_" + Date.now() + "_" + Math.round(Math.random()*100000);
    const sep = url.includes("?") ? "&" : "?";
    const script = document.createElement("script");

    window[callbackName] = data => {
      resolve(data);
      cleanup();
    };

    script.onerror = () => {
      reject(new Error("Error JSONP"));
      cleanup();
    };

    function cleanup(){
      delete window[callbackName];
      script.remove();
    }

    script.src = `${url}${sep}callback=${callbackName}`;
    document.body.appendChild(script);
  });
}

function normalizeReference(rows){
  return (rows || [])
    .map((r, idx) => {
      const unidad = clean(r.unidad || r["Unidades de negocio"] || r["Unidad"] || r[0]);
      const riesgoCritico = clean(r.riesgoCritico || r["Riesgo Critico"] || r["Riesgo Crítico"] || r[1]);
      const item1 = clean(r.item1 || r["Item 1"] || r["Item1"] || r[2]);
      const item2 = clean(r.item2 || r["subitem 2"] || r["Subitem 2"] || r["Item 2"] || r[3]);
      const lugarPeso = numberOrOne(r.lugarPeso || r["Lugar (%)"] || r[4]);
      const riesgoPeso = numberOrOne(r.riesgoPeso || r["Riesgo Critico (%)"] || r["Riesgo Crítico (%)"] || r[5]);
      const lugar = clean(r.lugar || r["Lugar"] || r[6]) || "Sin lugar";
      const pesoItem = Number(r.pesoItem || (lugarPeso * riesgoPeso) || 1);

      return {
        id: r.id || `REF-${idx + 2}`,
        unidad,
        riesgoCritico,
        item1,
        item2,
        lugar,
        lugarPeso,
        riesgoPeso,
        pesoItem
      };
    })
    .filter(r => r.unidad && (r.item1 || r.item2));
}

function normalizeCdc(rows){
  return (rows || [])
    .map(x => typeof x === "string" ? x : (x.cdc || x.CDC || x.lugar || x[0] || ""))
    .map(clean)
    .filter(Boolean);
}

function clean(v){
  return String(v ?? "").trim();
}

function numberOrOne(v){
  if (v === "" || v === null || v === undefined) return 1;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function renderCdcOptions(filterText){
  const filter = clean(filterText).toLowerCase();
  const list = state.cdc.filter(x => x.toLowerCase().includes(filter));

  els.cdcSelect.innerHTML = "";
  list.forEach(cdc => {
    const opt = document.createElement("option");
    opt.value = cdc;
    opt.textContent = cdc;
    els.cdcSelect.appendChild(opt);
  });
}

function renderQuestions(){
  const rows = state.referencia.filter(r => sameText(r.unidad, state.unidad));
  state.answers = {};
  state.files = {};

  els.questions.innerHTML = "";

  if (!rows.length){
    els.questions.innerHTML = `<div class="notice warn">No encontré ítems para ${state.unidad}. Revisá que en REFERENCIA la columna "Unidades de negocio" diga exactamente Acopio o Insumos.</div>`;
    updateSummary();
    return;
  }

  const grouped = groupBy(rows, r => r.lugar || "Sin lugar");

  Object.entries(grouped).forEach(([lugar, items]) => {
    const block = document.createElement("article");
    block.className = "place-block";

    const risks = [...new Set(items.map(x => x.riesgoCritico).filter(Boolean))].join(" · ");

    block.innerHTML = `
      <div class="place-head">
        <h3>${escapeHtml(lugar)}</h3>
        <span class="risk-pill">${escapeHtml(risks || "Riesgo no especificado")}</span>
      </div>
    `;

    items.forEach(item => {
      state.answers[item.id] = {
        ...item,
        respuesta: "SI",
        observacion: "",
        fotoNombre: "",
        fotoBase64: ""
      };

      const q = document.createElement("div");
      q.className = "question";
      q.innerHTML = `
        <div class="question-title">
          <strong>${escapeHtml(item.item1 || "Ítem")}</strong>
          <span>${escapeHtml(item.item2 || "")}</span>
        </div>

        <div class="answer-row">
          <button type="button" class="answer-btn si active" data-id="${item.id}" data-answer="SI">SI</button>
          <button type="button" class="answer-btn no" data-id="${item.id}" data-answer="NO">NO</button>
        </div>

        <div class="no-details" id="details-${item.id}">
          <textarea data-id="${item.id}" class="obs" placeholder="Observación obligatoria cuando responde NO"></textarea>
          <input data-id="${item.id}" class="photo-input" type="file" accept="image/*" capture="environment" />
        </div>
      `;
      block.appendChild(q);
    });

    els.questions.appendChild(block);
  });

  bindQuestionEvents();
  updateSummary();
}

function bindQuestionEvents(){
  document.querySelectorAll(".answer-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const answer = btn.dataset.answer;
      state.answers[id].respuesta = answer;

      document.querySelectorAll(`.answer-btn[data-id="${id}"]`).forEach(b => b.classList.remove("active"));
      btn.classList.add("active");

      const details = document.getElementById(`details-${id}`);
      details.classList.toggle("show", answer === "NO");

      updateSummary();
      updateSubmitState();
    });
  });

  document.querySelectorAll(".obs").forEach(input => {
    input.addEventListener("input", () => {
      state.answers[input.dataset.id].observacion = input.value.trim();
      updateSubmitState();
    });
  });

  document.querySelectorAll(".photo-input").forEach(input => {
    input.addEventListener("change", async () => {
      const id = input.dataset.id;
      const file = input.files?.[0];
      if (!file) return;

      const base64 = await fileToBase64Compressed(file);
      state.answers[id].fotoNombre = file.name || `${id}.jpg`;
      state.answers[id].fotoBase64 = base64;
      updateSubmitState();
    });
  });
}

function sameText(a,b){
  return clean(a).toLowerCase() === clean(b).toLowerCase();
}

function groupBy(arr, fn){
  return arr.reduce((acc, item) => {
    const key = fn(item);
    acc[key] ||= [];
    acc[key].push(item);
    return acc;
  }, {});
}

function updateSummary(){
  const arr = Object.values(state.answers);
  const total = arr.length;
  const ok = arr.filter(x => x.respuesta === "SI").length;
  const no = arr.filter(x => x.respuesta === "NO").length;
  const pct = total ? Math.round((ok / total) * 100) : 0;

  els.counterOk.textContent = `${ok} / ${total}`;
  els.counterText.textContent = `${pct}% · ${no} NO`;
}

function updateSubmitState(){
  const arr = Object.values(state.answers);
  const missingNoObs = arr.some(x => x.respuesta === "NO" && !x.observacion);
  const missingCdc = !state.selectedCdc;
  const missingAuditor = !els.auditor.value.trim();

  els.submitBtn.disabled = state.loading || !arr.length || missingNoObs || missingCdc || missingAuditor;
}

async function submitSurvey(){
  updateSubmitState();
  if (els.submitBtn.disabled){
    setStatus("Completá CDC, auditor y observación en todos los ítems marcados como NO.", "warn");
    return;
  }

  const id = createId();
  const auditor = els.auditor.value.trim();

  const respuestas = Object.values(state.answers).map(x => ({
    idReferencia: x.id,
    idRelevamiento: id,
    fecha: els.fecha.value,
    auditor,
    cdc: state.selectedCdc,
    unidad: state.unidad,
    riesgoCritico: x.riesgoCritico,
    lugar: x.lugar,
    item1: x.item1,
    item2: x.item2,
    respuesta: x.respuesta,
    observacion: x.observacion,
    lugarPeso: x.lugarPeso,
    riesgoPeso: x.riesgoPeso,
    pesoItem: x.pesoItem,
    puntajeObtenido: x.respuesta === "SI" ? x.pesoItem : 0,
    fotoNombre: x.fotoNombre,
    fotoBase64: x.fotoBase64
  }));

  const total = respuestas.length;
  const ok = respuestas.filter(x => x.respuesta === "SI").length;
  const no = respuestas.filter(x => x.respuesta === "NO").length;
  const puntajeTotal = respuestas.reduce((a,b) => a + Number(b.pesoItem || 0), 0);
  const puntajeObtenido = respuestas.reduce((a,b) => a + Number(b.puntajeObtenido || 0), 0);
  const calificacion = puntajeTotal ? Math.round((puntajeObtenido / puntajeTotal) * 10000) / 100 : 0;

  const payload = {
    action: "submitSurvey",
    relevamiento: {
      idRelevamiento: id,
      fecha: els.fecha.value,
      auditor,
      cdc: state.selectedCdc,
      unidad: state.unidad,
      totalItems: total,
      itemsOk: ok,
      itemsNo: no,
      puntajeTotal,
      puntajeObtenido,
      calificacion
    },
    respuestas
  };

  els.submitBtn.disabled = true;
  els.submitBtn.textContent = "Enviando...";
  setStatus("Enviando relevamiento. No cierres esta pantalla.", "neutral");

  // Envío por formulario oculto para evitar problemas CORS con Apps Script.
  postToAppsScript(payload);

  setTimeout(() => {
    setStatus("Relevamiento enviado. Revisá las hojas RESPUESTAS y RELEVAMIENTOS.", "ok");
    els.submitBtn.textContent = "Enviado";
  }, 1800);
}

function postToAppsScript(payload){
  const old = document.getElementById("hiddenPostForm");
  if (old) old.remove();

  const form = document.createElement("form");
  form.id = "hiddenPostForm";
  form.method = "POST";
  form.action = API;
  form.target = "submitFrame";
  form.enctype = "application/x-www-form-urlencoded";

  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "payload";
  input.value = JSON.stringify(payload);

  form.appendChild(input);
  document.body.appendChild(form);
  form.submit();
}

function createId(){
  const d = new Date();
  const pad = n => String(n).padStart(2, "0");
  return `ACA-${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function fileToBase64Compressed(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1200;
        let { width, height } = img;

        if (width > height && width > maxSide){
          height = Math.round(height * maxSide / width);
          width = maxSide;
        } else if (height > maxSide){
          width = Math.round(width * maxSide / height);
          height = maxSide;
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function setStatus(text, type){
  els.loadStatus.textContent = text;
  els.loadStatus.className = `notice ${type || "neutral"}`;
}

function escapeHtml(str){
  return String(str ?? "")
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;")
    .replaceAll("'","&#039;");
}
