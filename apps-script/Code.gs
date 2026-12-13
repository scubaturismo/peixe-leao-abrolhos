/**
 * Recebe os registros do app Peixe-leão Abrolhos e grava numa planilha Google.
 * As fotos vão para uma pasta do Google Drive, e o link de cada uma fica na planilha.
 * A biometria de cada peixe removido vai para a aba "Biometria", uma linha por peixe.
 * Instalação: veja o README, passo 1.
 */
const ABA = "Registros";
const ABA_BIO = "Biometria";
const PASTA_FOTOS = "Peixe-leão Abrolhos - fotos";

const COLUNAS = [
  "id", "recebido_em", "criado_em", "tipo", "data", "hora", "tempo_fundo",
  "celula", "celula_gps", "lat", "lon", "gps_precisao_m", "ponto",
  "qtd_avistados", "qtd_removidos", "t_menor10", "t_10a20", "t_20a30", "t_maior30",
  "comportamento", "profundidade", "ambiente", "visibilidade", "coral_sol",
  "n_fotos", "foto_1", "foto_2", "foto_3",
  "nome", "funcao", "atividade", "operadora", "whatsapp", "obs",
  "consentimento", "app_versao", "validacao",
  // versão 3.1 do app (protocolo de dados da força-tarefa)
  "hora_saida", "n_mergulhadores", "profundidade_media", "temperatura", "destinacao", "n_biometria",
  // versão 3.3: registros da expedição (com código) e do público (sem código)
  "origem", "codigo_expedicao"
];
const COLUNAS_BIO = ["id_registro", "data", "celula", "peixe", "comprimento_cm", "peso_g", "sexo", "estadio", "estomago"];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const r = JSON.parse(e.postData.contents);
    if (!r.id) return resposta({ ok: false, erro: "registro sem id" });
    const aba = pegarAba(ABA, COLUNAS);

    // Não grava duas vezes o mesmo registro (o app pode reenviar se a conexão cair).
    const ids = aba.getRange(1, 1, Math.max(aba.getLastRow(), 1), 1).getValues().flat();
    if (ids.indexOf(r.id) !== -1) return resposta({ ok: true, repetido: true });

    const links = (r.fotos || []).slice(0, 3).map(function (dataUrl, i) {
      const base64 = String(dataUrl).split(",")[1];
      const blob = Utilities.newBlob(Utilities.base64Decode(base64), "image/jpeg",
        (r.data || "sem-data") + "_" + (r.celula || "sem-celula") + "_" + r.id.slice(0, 8) + "_" + (i + 1) + ".jpg");
      return pegarPasta().createFile(blob).getUrl();
    });

    r.recebido_em = new Date().toISOString();
    r.codigo_expedicao = String(r.codigo_expedicao || "").trim().toUpperCase();
    r.origem = r.codigo_expedicao ? "Expedição" : "Público";
    r.foto_1 = links[0] || "";
    r.foto_2 = links[1] || "";
    r.foto_3 = links[2] || "";
    r.validacao = links.length ? "a conferir (com foto)" : "não confirmado (sem foto)";

    // Grava pela ordem do cabeçalho da aba, para funcionar mesmo com colunas novas no fim.
    const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];
    aba.appendRow(cab.map(function (c) { return r[c] === undefined || r[c] === null ? "" : r[c]; }));

    const bio = Array.isArray(r.biometria) ? r.biometria : [];
    if (bio.length) {
      const abaBio = pegarAba(ABA_BIO, COLUNAS_BIO);
      bio.forEach(function (b) {
        abaBio.appendRow([r.id, r.data || "", r.celula || "", b.peixe, b.comprimento_cm || "", b.peso_g || "",
          b.sexo || "", b.estadio || "", b.estomago || ""]);
      });
    }
    return resposta({ ok: true });
  } catch (err) {
    return resposta({ ok: false, erro: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  const acao = e && e.parameter ? e.parameter.acao : "";
  try {
    if (acao === "resultados") return resposta(montarResultados(pegarPlanilha(), e.parameter.refazer === "1"));
    if (acao === "demonstracao") return resposta(criarDemonstracao());
  } catch (err) {
    return resposta({ ok: false, erro: String(err) });
  }
  return resposta({ ok: true, servico: "Peixe-leão Abrolhos" });
}

/** Rode uma vez no editor para criar a planilha, as abas e a pasta e autorizar o script. */
function configurar() {
  const ss = pegarPlanilha();
  pegarAba(ABA, COLUNAS);
  pegarAba(ABA_BIO, COLUNAS_BIO);
  pegarPasta();
  Logger.log("Planilha: " + ss.getUrl());
}

function pegarPlanilha() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("PLANILHA_ID");
  if (id) return SpreadsheetApp.openById(id);
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
  if (!ss) ss = SpreadsheetApp.create("Peixe-leão Abrolhos – registros");
  props.setProperty("PLANILHA_ID", ss.getId());
  return ss;
}

/** Abre a aba e acrescenta no fim do cabeçalho as colunas que ainda não existem. */
function pegarAba(nome, colunas) {
  const ss = pegarPlanilha();
  let aba = ss.getSheetByName(nome);
  if (!aba) aba = ss.insertSheet(nome);
  if (aba.getLastRow() === 0) {
    aba.appendRow(colunas);
    aba.setFrozenRows(1);
  } else {
    const cab = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];
    const faltam = colunas.filter(function (c) { return cab.indexOf(c) === -1; });
    if (faltam.length) aba.getRange(1, cab.length + 1, 1, faltam.length).setValues([faltam]);
  }
  aba.getRange(1, 1, 1, aba.getLastColumn()).setFontWeight("bold");
  return aba;
}

function pegarPasta() {
  const it = DriveApp.getFoldersByName(PASTA_FOTOS);
  return it.hasNext() ? it.next() : DriveApp.createFolder(PASTA_FOTOS);
}

function resposta(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
