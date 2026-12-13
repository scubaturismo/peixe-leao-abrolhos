/**
 * Abas de resultados da planilha: "Resumo por setor", "Mapa" e "Por campanha".
 * Tudo é feito com fórmulas que leem a aba "Registros"; elas se atualizam sozinhas a cada registro novo.
 * Para criar as abas, abra o endereço do app da Web com ?acao=resultados no fim.
 * Para criar uma planilha separada com dados simulados (para apresentar), use ?acao=demonstracao.
 */
const RES = "Resumo por setor";
const MAPA = "Mapa";
const CAMP = "Por campanha";
const BASE = "Base";
const INICIO_COLUNA = { A: 2, B: 4, C: 6, D: 7, E: 9, F: 11 }; // primeira linha de cada coluna da grade
const SETORES = Object.keys(INICIO_COLUNA).reduce(function (l, c) {
  for (let n = INICIO_COLUNA[c]; n <= 26; n++) l.push(c + n);
  return l;
}, []); // 123 setores
const L1 = 9, LN = L1 + SETORES.length - 1; // linhas dos setores na aba de resumo

function montarResultados(ss, refazer, aviso) {
  const reg = ss.getSheetByName(ABA) || pegarAba(ABA, COLUNAS);
  if (reg.getMaxColumns() < 60) reg.insertColumnsAfter(reg.getMaxColumns(), 60 - reg.getMaxColumns());
  const feitas = [];
  [BASE, RES, MAPA, CAMP].forEach(function (nome) {
    let aba = ss.getSheetByName(nome);
    if (aba && !refazer) return;
    if (aba) ss.deleteSheet(aba);
    aba = ss.insertSheet(nome);
    ({ Base: montarBase, "Resumo por setor": montarResumo, Mapa: montarMapa, "Por campanha": montarCampanhas })[nome](aba, aviso);
    feitas.push(nome);
  });
  ss.setActiveSheet(ss.getSheetByName(MAPA));
  ss.moveActiveSheet(1);
  ss.setActiveSheet(ss.getSheetByName(RES));
  ss.moveActiveSheet(2);
  ss.setActiveSheet(ss.getSheetByName(CAMP));
  ss.moveActiveSheet(3);
  return { ok: true, criadas: feitas, url: ss.getUrl() };
}

/** Aba escondida: uma linha por registro, só com o que os cálculos usam, achando cada coluna pelo nome. */
function montarBase(aba) {
  aba.getRange("A1:I1").setValues([["setor", "origem", "codigo", "data", "avistados", "removidos", "mergulhadores", "minutos", "esforco"]]);
  aba.getRange("A2").setFormula(
    '=ARRAYFORMULA(LET(h,Registros!A1:BH1,d,Registros!A2:BH,' +
    'c,LAMBDA(n,IFERROR(INDEX(d,0,MATCH(n,h,0)),IF(SEQUENCE(ROWS(d)),""))),' +
    'cel,c("celula"),o,c("origem"),nm,c("n_mergulhadores"),tf,c("tempo_fundo"),' +
    'm,IF(nm="",1,IFERROR(--nm,1)),t,IF(tf="",10,IFERROR(--tf,10)),' +
    'IFERROR(FILTER(HSTACK(cel,IF(o="","Público",o),UPPER(TRIM(c("codigo_expedicao"))),c("data"),' +
    'IFERROR(--c("qtd_avistados"),0),IFERROR(--c("qtd_removidos"),0),m,t,m*t),cel<>"",cel<>"FORA"),"")))');
  aba.setFrozenRows(1);
  aba.hideSheet();
}

function montarResumo(aba, aviso) {
  const filtro = '$J$2,Base!$C:$C,$J$3';
  aba.getRange("A1").setValue("Resultados por setor").setFontSize(14).setFontWeight("bold");
  aba.getRange("A2:A3").setValues([["Origem dos dados"], ["Código da campanha"]]).setFontWeight("bold");
  aba.getRange("B2").setValue("Expedição").setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(["Expedição", "Público", "Todos"], true).build());
  aba.getRange("B2:B3").setBackground("#fff7e0").setBorder(true, true, true, true, true, true);
  aba.getRange("C3").setValue("Em branco = todas as campanhas. Ex.: FT-01").setFontColor("#5f6b70");
  aba.getRange("J2:J3").setFormulas([['=IF(B2="Todos","<>#",B2)'], ['=IF(TRIM(B3)="","<>#",UPPER(TRIM(B3)))']]);
  aba.getRange("A4").setFormula('="Setores vistoriados: "&COUNTIF(B' + L1 + ':B' + LN + ',">0")&" de 123"').setFontWeight("bold");
  aba.getRange("A5").setValue("CPUE = peixes removidos por mergulhador a cada 10 minutos de busca. Ocorrência = % dos mergulhos com peixe-leão. " +
    "Para comparar setores e campanhas, use só Expedição: os registros do público não têm esforço padronizado.")
    .setFontColor("#5f6b70").setWrap(false);
  if (aviso) aba.getRange("E1").setValue(aviso).setFontColor("#b3261e").setFontWeight("bold");

  aba.getRange("A7:I7").setValues([["Setor", "Mergulhos", "Com peixe-leão", "Ocorrência", "Avistados", "Removidos",
    "Esforço (mergulhador·min)", "CPUE", "Avistados por mergulhador·10 min"]])
    .setFontWeight("bold").setBackground("#0b4f6c").setFontColor("#ffffff").setWrap(true).setVerticalAlignment("middle");
  const linhas = SETORES.map(function (s, i) {
    const r = L1 + i, crit = 'Base!$A:$A,$A' + r + ',Base!$B:$B,' + filtro;
    return [s, '=COUNTIFS(' + crit + ')', '=COUNTIFS(' + crit + ',Base!$E:$E,">0")', '=IF(B' + r + '=0,"",C' + r + '/B' + r + ')',
      '=SUMIFS(Base!$E:$E,' + crit + ')', '=SUMIFS(Base!$F:$F,' + crit + ')', '=SUMIFS(Base!$I:$I,' + crit + ')',
      '=IF(G' + r + '=0,"",F' + r + '/(G' + r + '/10))', '=IF(G' + r + '=0,"",E' + r + '/(G' + r + '/10))'];
  });
  aba.getRange(L1, 1, linhas.length, 9).setValues(linhas);
  const t = 8, rg = function (c) { return c + L1 + ':' + c + LN; };
  aba.getRange("A8:I8").setValues([["Total", '=SUM(' + rg("B") + ')', '=SUM(' + rg("C") + ')', '=IF(B8=0,"",C8/B8)',
    '=SUM(' + rg("E") + ')', '=SUM(' + rg("F") + ')', '=SUM(' + rg("G") + ')', '=IF(G8=0,"",F8/(G8/10))', '=IF(G8=0,"",E8/(G8/10))']])
    .setFontWeight("bold").setBackground("#e3f0f6");
  aba.getRange("D8:D" + LN).setNumberFormat("0%");
  aba.getRange("H8:I" + LN).setNumberFormat("0.00");
  aba.getRange("B8:I" + LN).setHorizontalAlignment("center");
  aba.setColumnWidth(1, 150);
  aba.setColumnWidths(2, 8, 105);
  aba.setRowHeight(7, 42);
  aba.setFrozenRows(8);
  aba.hideColumns(10);
  const cpue = aba.getRange("H" + L1 + ":H" + LN);
  aba.setConditionalFormatRules([SpreadsheetApp.newConditionalFormatRule().setRanges([cpue])
    .setGradientMinpoint("#fff3c4").setGradientMidpointWithValue("#f39c3d", SpreadsheetApp.InterpolationType.PERCENTILE, "50")
    .setGradientMaxpoint("#b3261e").build()]);
}

function montarMapa(aba, aviso) {
  aba.getRange("A1").setValue("Mapa de calor por setor").setFontSize(14).setFontWeight("bold");
  aba.getRange("A2").setValue("Mostrar").setFontWeight("bold");
  aba.getRange("B2:D2").merge().setValue("CPUE").setBackground("#fff7e0").setBorder(true, true, true, true, false, false)
    .setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(["CPUE", "Ocorrência (%)", "Avistados", "Removidos", "Mergulhos"], true).build());
  aba.getRange("A3").setFormula('="Dados: "&\'' + RES + '\'!B2&IF(\'' + RES + '\'!B3="",", todas as campanhas",", campanha "&UPPER(\'' + RES + '\'!B3))&". Para mudar, use a aba Resumo por setor."')
    .setFontColor("#5f6b70");
  if (aviso) aba.getRange("F1").setValue(aviso).setFontColor("#b3261e").setFontWeight("bold");
  aba.getRange("L1:L2").setFormulas([['=SWITCH(B2,"Mergulhos",2,"Ocorrência (%)",4,"Avistados",5,"Removidos",6,"CPUE",8)'],
    ['=IF(B2="Ocorrência (%)",100,1)']]);

  const cols = Object.keys(INICIO_COLUNA);
  aba.getRange(5, 2, 1, 6).setValues([cols]).setFontWeight("bold").setHorizontalAlignment("center");
  aba.getRange("A4").setValue("Oeste ← → Leste").setFontColor("#5f6b70");
  const grade = [], fundos = [];
  for (let n = 1; n <= 26; n++) {
    const linha = [], fundo = [];
    cols.forEach(function (c) {
      const s = c + n;
      if (SETORES.indexOf(s) === -1) { linha.push(""); fundo.push("#8d9a9f"); return; }
      linha.push('=LET(r,MATCH("' + s + '",\'' + RES + '\'!$A$' + L1 + ':$A$' + LN + ',0),IF(INDEX(\'' + RES + '\'!$B$' + L1 + ':$B$' + LN +
        ',r)=0,"",LET(v,INDEX(\'' + RES + '\'!$A$' + L1 + ':$I$' + LN + ',r,$L$1),IF(v="","",ROUND(v*$L$2,2)))))');
      fundo.push("#eef2f3");
    });
    grade.push(linha); fundos.push(fundo);
  }
  aba.getRange(6, 1, 26, 1).setValues(Array.from({ length: 26 }, function (_, i) { return [i + 1]; }))
    .setFontWeight("bold").setHorizontalAlignment("center");
  const g = aba.getRange(6, 2, 26, 6);
  g.setFormulas(grade).setBackgrounds(fundos).setHorizontalAlignment("center").setVerticalAlignment("middle")
    .setBorder(true, true, true, true, true, true, "#ffffff", SpreadsheetApp.BorderStyle.SOLID_THICK);
  aba.getRange("C20:C21").setBorder(true, true, true, true, false, false, "#1d2a30", SpreadsheetApp.BorderStyle.SOLID_THICK); // arquipélago
  aba.setColumnWidth(1, 40);
  aba.setColumnWidths(2, 6, 64);
  aba.setRowHeights(6, 26, 26);
  aba.setColumnWidth(8, 24);
  aba.setColumnWidth(9, 330);
  aba.getRange("I6:I12").setValues([["Como ler"], ["Cada quadrado é um setor da grade (coluna A–F, linha 1–26)."],
    ["Quanto mais escuro, maior o valor escolhido em Mostrar."], ["Cinza claro: setor ainda sem mergulho registrado."],
    ["Cinza escuro: fora da grade do parque."], ["Contorno preto: arquipélago (B15 e B16)."],
    ["CPUE: peixes removidos por mergulhador a cada 10 min."]]).setWrap(false).setFontColor("#1d2a30");
  aba.getRange("I6").setFontWeight("bold");
  aba.setConditionalFormatRules([SpreadsheetApp.newConditionalFormatRule().setRanges([g])
    .setGradientMinpoint("#fff3c4").setGradientMidpointWithValue("#f39c3d", SpreadsheetApp.InterpolationType.PERCENTILE, "50")
    .setGradientMaxpoint("#b3261e").build()]);
  aba.setHiddenGridlines(true);
  aba.hideColumns(12);
}

function montarCampanhas(aba, aviso) {
  aba.getRange("A1").setValue("Resultados por campanha (só Expedição)").setFontSize(14).setFontWeight("bold");
  aba.getRange("A2").setValue("Cada código de expedição é uma campanha. Se a CPUE cai de uma campanha para a outra, a remoção está funcionando.")
    .setFontColor("#5f6b70");
  if (aviso) aba.getRange("E1").setValue(aviso).setFontColor("#b3261e").setFontWeight("bold");
  aba.getRange("A4:H4").setValues([["Campanha", "Mergulhos", "Setores", "Com peixe-leão", "Ocorrência", "Removidos", "Esforço (mergulhador·min)", "CPUE"]])
    .setFontWeight("bold").setBackground("#0b4f6c").setFontColor("#ffffff").setWrap(true);
  aba.getRange("A5").setFormula('=IFERROR(SORT(UNIQUE(FILTER(Base!C2:C,Base!B2:B="Expedição",Base!C2:C<>""))),"")');
  const f = [];
  for (let r = 5; r <= 70; r++) {
    const k = 'Base!$C:$C,$A' + r + ',Base!$B:$B,"Expedição"';
    f.push(['=IF($A' + r + '="","",COUNTIFS(' + k + '))',
      '=IF($A' + r + '="","",COUNTUNIQUE(FILTER(Base!$A:$A,Base!$C:$C=$A' + r + ',Base!$B:$B="Expedição")))',
      '=IF($A' + r + '="","",COUNTIFS(' + k + ',Base!$E:$E,">0"))',
      '=IF($A' + r + '="","",D' + r + '/B' + r + ')',
      '=IF($A' + r + '="","",SUMIFS(Base!$F:$F,' + k + '))',
      '=IF($A' + r + '="","",SUMIFS(Base!$I:$I,' + k + '))',
      '=IF(OR($A' + r + '="",G' + r + '=0),"",F' + r + '/(G' + r + '/10))']);
  }
  aba.getRange(5, 2, f.length, 7).setFormulas(f).setHorizontalAlignment("center");
  aba.getRange("E5:E70").setNumberFormat("0%");
  aba.getRange("H5:H70").setNumberFormat("0.00");
  aba.setColumnWidths(1, 8, 110);
  aba.setRowHeight(4, 42);
  aba.setFrozenRows(4);
  aba.insertChart(aba.newChart().asColumnChart().addRange(aba.getRange("A4:A70")).addRange(aba.getRange("H4:H70"))
    .setNumHeaders(1).setPosition(4, 10, 0, 0)
    .setOption("title", "CPUE por campanha").setOption("legend", { position: "none" })
    .setOption("colors", ["#0b4f6c"]).setOption("vAxis", { title: "removidos por mergulhador·10 min", minValue: 0 })
    .setOption("width", 520).setOption("height", 320).build());
}

/**
 * Planilha separada, com dados SIMULADOS, para mostrar como os resultados vão ficar.
 * Não mexe na planilha de registros de verdade.
 */
function criarDemonstracao() {
  const props = PropertiesService.getScriptProperties();
  let ss = null;
  const id = props.getProperty("DEMO_ID");
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create("Peixe-leão Abrolhos – DEMONSTRAÇÃO (dados simulados)");
    props.setProperty("DEMO_ID", ss.getId());
  }
  ss.setSpreadsheetLocale("en_GB"); // as fórmulas usam vírgula como separador, igual à planilha principal
  SpreadsheetApp.flush();
  let reg = ss.getSheetByName(ABA);
  if (reg) ss.deleteSheet(reg);
  reg = ss.insertSheet(ABA);
  reg.appendRow(COLUNAS);
  reg.setFrozenRows(1);
  const sobra = ss.getSheetByName("Sheet1") || ss.getSheetByName("Página1");
  if (sobra) ss.deleteSheet(sobra);

  let semente = 17;
  const rnd = function () { semente = (semente * 16807) % 2147483647; return (semente - 1) / 2147483646; };
  const poisson = function (l) { let k = 0, p = 1; const L = Math.exp(-l); do { k++; p *= rnd(); } while (p > L); return k - 1; };
  const pos = function (s) { return { x: "ABCDEF".indexOf(s[0]), y: +s.slice(1) }; };
  const media = function (s) { // mais peixe perto do arquipélago e num segundo foco a nordeste (inventado)
    const p = pos(s), d1 = Math.pow(p.x - 1, 2) + Math.pow(p.y - 15.5, 2), d2 = Math.pow(p.x - 4, 2) + Math.pow(p.y - 10, 2);
    return 4 * Math.exp(-d1 / 14) + 2.5 * Math.exp(-d2 / 8) + 0.15;
  };
  const linhas = [];
  const linha = function (o) { return COLUNAS.map(function (c) { return o[c] === undefined ? "" : o[c]; }); };
  [["FT-01", "2027-02-15", 1], ["FT-02", "2027-03-15", 0.65], ["FT-03", "2027-04-15", 0.45]].forEach(function (camp) {
    SETORES.forEach(function (s) {
      const av = poisson(media(s) * camp[2]), rem = av - (av > 2 && rnd() < 0.3 ? 1 : 0);
      linhas.push(linha({ id: "demo-" + camp[0] + "-" + s, recebido_em: camp[1], criado_em: camp[1], data: camp[1],
        tipo: rem > 0 ? "Captura" : av > 0 ? "Avistamento" : "Sem avistamento", tempo_fundo: 30 + Math.round(rnd() * 20),
        n_mergulhadores: 2, celula: s, qtd_avistados: av, qtd_removidos: rem, origem: "Expedição", codigo_expedicao: camp[0],
        nome: "Simulação", obs: "DADO SIMULADO", app_versao: "demo" }));
    });
  });
  for (let i = 0; i < 25; i++) {
    const s = ["B15", "B16", "A15", "C15", "B14", "A16", "C16", "B17"][Math.floor(rnd() * 8)];
    const av = poisson(1.2);
    linhas.push(linha({ id: "demo-publico-" + i, data: "2027-03-0" + (1 + (i % 9)), tipo: av ? "Avistamento" : "Sem avistamento",
      tempo_fundo: 45, celula: s, qtd_avistados: av, qtd_removidos: 0, origem: "Público", nome: "Simulação", obs: "DADO SIMULADO" }));
  }
  reg.getRange(2, 1, linhas.length, COLUNAS.length).setValues(linhas);
  const r = montarResultados(ss, true, "DADOS SIMULADOS · só para demonstração");
  SpreadsheetApp.flush();
  r.mapa = ss.getSheetByName(MAPA).getRange(6, 1, 26, 7).getDisplayValues().map(function (l) { return l.join("|"); });
  r.campanhas = ss.getSheetByName(CAMP).getRange("A5:H8").getDisplayValues();
  r.total = ss.getSheetByName(RES).getRange("A4:I4").getDisplayValues()[0][0] + " / " + ss.getSheetByName(RES).getRange("A8:I8").getDisplayValues()[0].join("|");
  return r;
}
