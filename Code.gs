const CONFIG = {
  SPREADSHEET_ID: "1PdPz_Z-KU73jqYat85CQRa66X71gFrDxy3R_zpZUHgU",
  FOLDER_FOTOS_ID: "1NnjxGrlg0c3AtNA_vOopi4mNbuaH7q47",
  FOLDER_PDF_ID: "1Mw7tf_3F89065wQFOX0EnZHQd3lxVkL5",
  SHEET_REFERENCIA: "REFERENCIA",
  SHEET_CDC: "CDC",
  SHEET_RESPUESTAS: "RESPUESTAS",
  SHEET_RELEVAMIENTOS: "RELEVAMIENTOS"
};

function doGet(e) {
  const action = String(e && e.parameter && e.parameter.action || "getData");
  const callback = e && e.parameter && e.parameter.callback;

  let output;
  try {
    if (action === "getData") {
      output = getData_();
    } else {
      output = { ok: false, error: "Acción no reconocida: " + action };
    }
  } catch (err) {
    output = { ok: false, error: String(err && err.message ? err.message : err) };
  }

  const text = callback
    ? callback + "(" + JSON.stringify(output) + ");"
    : JSON.stringify(output);

  return ContentService
    .createTextOutput(text)
    .setMimeType(callback ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON);
}

function doPost(e) {
  let output;
  try {
    const raw = e && e.parameter && e.parameter.payload;
    if (!raw) throw new Error("No llegó payload.");
    const payload = JSON.parse(raw);

    if (payload.action !== "submitSurvey") {
      throw new Error("Acción POST no reconocida.");
    }

    output = submitSurvey_(payload);
  } catch (err) {
    output = { ok: false, error: String(err && err.message ? err.message : err) };
  }

  return ContentService
    .createTextOutput(JSON.stringify(output))
    .setMimeType(ContentService.MimeType.JSON);
}

function getData_() {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);

  const refSheet = ss.getSheetByName(CONFIG.SHEET_REFERENCIA);
  if (!refSheet) throw new Error("No existe la hoja REFERENCIA.");

  const cdcSheet = ss.getSheetByName(CONFIG.SHEET_CDC);
  if (!cdcSheet) throw new Error("No existe la hoja CDC.");

  const refValues = refSheet.getDataRange().getValues();
  const cdcValues = cdcSheet.getDataRange().getValues();

  const reference = parseReference_(refValues);
  const cdc = parseCdc_(cdcValues);

  return {
    ok: true,
    reference: reference,
    referencia: reference,
    cdc: cdc
  };
}

function parseReference_(values) {
  if (!values || values.length < 2) return [];

  const headerRowIndex = findHeaderRow_(values, ["Unidades de negocio", "Riesgo Critico", "Riesgo Crítico", "Item 1", "subitem 2", "Lugar"]);
  const headers = values[headerRowIndex].map(h => normalizeHeader_(h));

  const idxUnidad = findHeaderIndex_(headers, ["unidadesdenegocio", "unidad", "unidaddenegocio"]);
  const idxRiesgo = findHeaderIndex_(headers, ["riesgocritico"]);
  const idxItem1 = findHeaderIndex_(headers, ["item1"]);
  const idxItem2 = findHeaderIndex_(headers, ["subitem2", "item2"]);
  const idxLugarPeso = findHeaderIndex_(headers, ["lugar"]);
  const idxRiesgoPeso = findHeaderIndex_(headers, ["riesgocriticopeso", "riesgocritico"]);
  const idxLugar = findLastHeaderIndex_(headers, ["lugar"]);

  const rows = [];

  for (let r = headerRowIndex + 1; r < values.length; r++) {
    const row = values[r];

    const unidad = clean_(row[idxUnidad]);
    const riesgoCritico = clean_(row[idxRiesgo]);
    const item1 = clean_(row[idxItem1]);
    const item2 = clean_(row[idxItem2]);
    const lugar = clean_(row[idxLugar]);

    if (!unidad && !riesgoCritico && !item1 && !item2 && !lugar) continue;
    if (!unidad || (!item1 && !item2)) continue;

    const lugarPeso = numberOrOne_(row[4]);
    const riesgoPeso = numberOrOne_(row[5]);
    const pesoItem = lugarPeso * riesgoPeso;

    rows.push({
      id: "REF-" + (r + 1),
      unidad: unidad,
      riesgoCritico: riesgoCritico,
      item1: item1,
      item2: item2,
      lugar: lugar || "Sin lugar",
      lugarPeso: lugarPeso,
      riesgoPeso: riesgoPeso,
      pesoItem: pesoItem
    });
  }

  return rows;
}

function parseCdc_(values) {
  const out = [];
  for (let r = 0; r < values.length; r++) {
    const value = clean_(values[r][0]);
    if (!value) continue;
    if (r === 0 && value.toLowerCase() === "cdc") continue;
    out.push(value);
  }
  return out;
}

function submitSurvey_(payload) {
  const ss = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const respuestasSheet = getOrCreateSheet_(ss, CONFIG.SHEET_RESPUESTAS, [
    "ID_Relevamiento", "Fecha", "Auditor", "CDC", "Unidad_Negocio",
    "Riesgo_Critico", "Lugar_Categoria", "Item_1", "Item_2",
    "Respuesta", "Observacion", "Lugar_Peso", "Riesgo_Peso",
    "Peso_Item", "Puntaje_Obtenido", "Cumple", "Foto_URL"
  ]);

  const relevamientosSheet = getOrCreateSheet_(ss, CONFIG.SHEET_RELEVAMIENTOS, [
    "ID_Relevamiento", "Fecha", "Auditor", "CDC", "Unidad_Negocio",
    "Total_Items", "Items_OK", "Items_NO", "Puntaje_Total",
    "Puntaje_Obtenido", "Calificacion_%", "PDF_URL"
  ]);

  const fotosFolder = DriveApp.getFolderById(CONFIG.FOLDER_FOTOS_ID);
  const pdfFolder = DriveApp.getFolderById(CONFIG.FOLDER_PDF_ID);

  const relevamiento = payload.relevamiento;
  const respuestas = payload.respuestas || [];

  const rows = respuestas.map(resp => {
    let fotoUrl = "";
    if (resp.fotoBase64) {
      fotoUrl = savePhoto_(fotosFolder, relevamiento.idRelevamiento, resp);
    }

    resp.fotoUrl = fotoUrl;

    return [
      relevamiento.idRelevamiento,
      relevamiento.fecha,
      relevamiento.auditor,
      relevamiento.cdc,
      relevamiento.unidad,
      resp.riesgoCritico,
      resp.lugar,
      resp.item1,
      resp.item2,
      resp.respuesta,
      resp.observacion,
      resp.lugarPeso,
      resp.riesgoPeso,
      resp.pesoItem,
      resp.puntajeObtenido,
      resp.respuesta === "SI" ? "SI" : "NO",
      fotoUrl
    ];
  });

  if (rows.length) {
    respuestasSheet.getRange(respuestasSheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
  }

  const pdfUrl = createStyledPdf_(pdfFolder, relevamiento, respuestas);

  relevamientosSheet.appendRow([
    relevamiento.idRelevamiento,
    relevamiento.fecha,
    relevamiento.auditor,
    relevamiento.cdc,
    relevamiento.unidad,
    relevamiento.totalItems,
    relevamiento.itemsOk,
    relevamiento.itemsNo,
    relevamiento.puntajeTotal,
    relevamiento.puntajeObtenido,
    relevamiento.calificacion,
    pdfUrl
  ]);

  return {
    ok: true,
    idRelevamiento: relevamiento.idRelevamiento,
    pdfUrl: pdfUrl
  };
}

function savePhoto_(folder, idRelevamiento, resp) {
  const parts = String(resp.fotoBase64).split(",");
  if (parts.length < 2) return "";

  const bytes = Utilities.base64Decode(parts[1]);
  const safeName = sanitizeFileName_(idRelevamiento + "_" + resp.idReferencia + "_" + (resp.fotoNombre || "foto.jpg"));
  const blob = Utilities.newBlob(bytes, "image/jpeg", safeName);
  const file = folder.createFile(blob);
  return file.getUrl();
}

function createStyledPdf_(folder, relevamiento, respuestas) {
  const html = buildPdfHtml_(relevamiento, respuestas);
  const blob = Utilities
    .newBlob(html, "text/html", relevamiento.idRelevamiento + ".html")
    .getAs("application/pdf")
    .setName("Informe_" + sanitizeFileName_(relevamiento.idRelevamiento) + ".pdf");

  const file = folder.createFile(blob);
  return file.getUrl();
}

function buildPdfHtml_(rel, respuestas) {
  const rows = respuestas.map(r => {
    const cls = r.respuesta === "SI" ? "ok" : "no";
    const foto = r.fotoUrl ? '<a href="' + escapeHtml_(r.fotoUrl) + '">Ver foto</a>' : "";
    return `
      <tr>
        <td>${escapeHtml_(r.riesgoCritico)}</td>
        <td>${escapeHtml_(r.lugar)}</td>
        <td>${escapeHtml_(r.item1)}<br><span>${escapeHtml_(r.item2)}</span></td>
        <td class="${cls}">${escapeHtml_(r.respuesta)}</td>
        <td>${escapeHtml_(r.observacion)}</td>
        <td>${escapeHtml_(r.pesoItem)}</td>
        <td>${escapeHtml_(r.puntajeObtenido)}</td>
        <td>${foto}</td>
      </tr>`;
  }).join("");

  const pct = Number(rel.calificacion || 0).toFixed(2);

  return `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="UTF-8">
    <style>
      body{font-family:Arial,sans-serif;color:#17215f;margin:26px;background:#fff}
      .header{border-bottom:5px solid #ff9514;padding-bottom:16px;margin-bottom:18px}
      .brand{display:flex;align-items:center;gap:14px}
      .logoText{font-size:34px;font-weight:900;color:#24339b}
      .tag{color:#ff9514;text-transform:uppercase;font-weight:900;letter-spacing:.12em;font-size:12px}
      h1{font-size:30px;margin:6px 0 0;color:#24339b}
      .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:18px 0}
      .card{border:1px solid #d7ddf4;border-radius:14px;padding:12px;background:#f8f9ff}
      .kpi{font-size:26px;font-weight:900;color:#24339b}
      table{width:100%;border-collapse:collapse;font-size:11px;margin-top:12px}
      th{background:#24339b;color:#fff;padding:8px;text-align:left}
      td{border:1px solid #d7ddf4;padding:7px;vertical-align:top}
      td span{color:#667085}
      .ok{color:#137333;font-weight:900;background:#e8f5ed}
      .no{color:#b42318;font-weight:900;background:#fff1f1}
      .footer{margin-top:20px;font-size:10px;color:#667085;text-align:center}
    </style>
  </head>
  <body>
    <div class="header">
      <div class="brand">
        <div class="logoText">ACA</div>
        <div>
          <div class="tag">Asociación de Cooperativas Argentinas</div>
          <h1>Informe de relevamiento - Riesgos críticos</h1>
        </div>
      </div>
    </div>

    <div class="grid">
      <div class="card"><strong>ID</strong><br>${escapeHtml_(rel.idRelevamiento)}</div>
      <div class="card"><strong>Fecha</strong><br>${escapeHtml_(rel.fecha)}</div>
      <div class="card"><strong>CDC</strong><br>${escapeHtml_(rel.cdc)}</div>
      <div class="card"><strong>Auditor</strong><br>${escapeHtml_(rel.auditor)}</div>
      <div class="card"><strong>Unidad de negocio</strong><br>${escapeHtml_(rel.unidad)}</div>
      <div class="card"><strong>Calificación</strong><br><span class="kpi">${pct}%</span></div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Riesgo crítico</th>
          <th>Lugar</th>
          <th>Ítem</th>
          <th>Resp.</th>
          <th>Observación</th>
          <th>Peso</th>
          <th>Puntaje</th>
          <th>Foto</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="footer">ACA · Relevamientos de seguridad operacional</div>
  </body>
  </html>`;
}

function getOrCreateSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);

  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  }

  return sh;
}

function findHeaderRow_(values, expectedHeaders) {
  for (let r = 0; r < Math.min(values.length, 10); r++) {
    const joined = values[r].map(normalizeHeader_).join("|");
    const matches = expectedHeaders.some(h => joined.indexOf(normalizeHeader_(h)) >= 0);
    if (matches) return r;
  }
  return 0;
}

function findHeaderIndex_(headers, names) {
  for (let i = 0; i < headers.length; i++) {
    if (names.indexOf(headers[i]) >= 0) return i;
  }
  return -1;
}

function findLastHeaderIndex_(headers, names) {
  let found = -1;
  for (let i = 0; i < headers.length; i++) {
    if (names.indexOf(headers[i]) >= 0) found = i;
  }
  return found;
}

function normalizeHeader_(v) {
  return String(v || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\(%\)/g, "peso")
    .replace(/[^a-z0-9]/g, "");
}

function clean_(v) {
  return String(v === null || v === undefined ? "" : v).trim();
}

function numberOrOne_(v) {
  if (v === "" || v === null || v === undefined) return 1;
  const n = Number(String(v).replace(",", "."));
  return isFinite(n) && n > 0 ? n : 1;
}

function sanitizeFileName_(name) {
  return String(name).replace(/[\\/:*?"<>|]/g, "_");
}

function escapeHtml_(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
