(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const form = $("#form");
  const PESSOA = ["nome", "funcao", "atividade", "operadora", "whatsapp", "codigo_expedicao"];
  const photos = [null, null, null];
  let gpsMeta = null;
  let editando = null; // registro pendente aberto para alteração

  // ---------- armazenamento local (IndexedDB) ----------
  const dbp = new Promise((res, rej) => {
    const r = indexedDB.open("peixe-leao", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("registros", { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const tx = async (mode, fn) => {
    const db = await dbp;
    return new Promise((res, rej) => {
      const t = db.transaction("registros", mode);
      const out = fn(t.objectStore("registros"));
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  };
  const putRec = (r) => tx("readwrite", (s) => s.put(r));
  const allRecs = () => tx("readonly", (s) => s.getAll());

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } },
  };

  // ---------- abas ----------
  $$(".tabs button").forEach((b) =>
    b.addEventListener("click", () => {
      $$(".tabs button").forEach((x) => x.setAttribute("aria-selected", x === b));
      $$(".tab").forEach((t) => (t.hidden = t.id !== `tab-${b.dataset.tab}`));
      if (b.dataset.tab === "meus") renderLista();
    })
  );

  // ---------- conexão ----------
  const net = $("#net");
  const updNet = () => {
    net.textContent = navigator.onLine ? "Online" : "Sem internet";
    net.classList.toggle("off", !navigator.onLine);
    if (navigator.onLine) sync(true);
  };
  window.addEventListener("online", updNet);
  window.addEventListener("offline", updNet);

  // ---------- mapa da grade ----------
  const NS = "http://www.w3.org/2000/svg";
  const sel = $("#celula");
  GRID.cells
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, "pt", { numeric: true }))
    .forEach((c) => sel.add(new Option(`${c.name} · ${c.area.toFixed(1).replace(".", ",")} mn²`, c.name)));
  sel.add(new Option("Fora da grade / não sei", "FORA"));

  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "-0.4 -0.4 11.8 26.8");
  svg.setAttribute("role", "img");
  const P = ([x, y]) => `${y},${x}`; // leste para a direita, sul para baixo
  const cellEls = {};
  GRID.cells.forEach((c, i) => {
    const poly = document.createElementNS(NS, "polygon");
    poly.setAttribute("points", c.pts.map(P).join(" "));
    poly.setAttribute("class", `cel ${"ACE".includes(c.name[0]) !== (+c.name.slice(1) % 2 === 0) ? "B" : "A"}`);
    poly.addEventListener("click", () => pickCell(c.name, true));
    let { lx, ly } = c;
    if (c.name === "B15") { lx = 14.3; ly = 2.75; }
    if (c.name === "B16") { lx = 15.6; ly = 1.95; }
    const t = document.createElementNS(NS, "text");
    t.setAttribute("x", ly);
    t.setAttribute("y", lx);
    t.textContent = c.name;
    svg.append(poly, t);
    cellEls[c.name] = { poly, t };
  });
  const lim = document.createElementNS(NS, "polygon");
  lim.setAttribute("points", [[0, 0], [11, 11], [26, 11], [26, 0]].map(P).join(" "));
  lim.setAttribute("class", "limite");
  svg.append(lim);
  GRID.islands.forEach((i) => {
    const { x, y } = GRID.toXY(i.lat, i.lon);
    const c = document.createElementNS(NS, "circle");
    c.setAttribute("cx", y); c.setAttribute("cy", x); c.setAttribute("r", 0.09);
    c.setAttribute("class", "ilha");
    svg.append(c);
  });
  // marcador da posição do GPS: anel pulsando + alfinete com a ponta no ponto exato
  const eu = document.createElementNS(NS, "g");
  eu.setAttribute("class", "eu"); eu.style.display = "none";
  eu.innerHTML = `<circle class="pulso" r="0.35"/><circle class="base" r="0.12"/>
    <path class="pino" d="M0 0 C-0.12 -0.3 -0.42 -0.5 -0.42 -0.82 A0.42 0.42 0 1 1 0.42 -0.82 C0.42 -0.5 0.12 -0.3 0 0 Z"/>
    <circle class="miolo" cy="-0.82" r="0.16"/>`;
  svg.append(eu);
  $("#map").append(svg);

  const pickCell = (name, fromMap) => {
    Object.values(cellEls).forEach(({ poly, t }) => { poly.classList.remove("sel"); t.classList.remove("sel"); });
    if (cellEls[name]) { cellEls[name].poly.classList.add("sel"); cellEls[name].t.classList.add("sel"); }
    sel.value = name || "";
    if (fromMap) clearErr("celula");
  };
  sel.addEventListener("change", () => { pickCell(sel.value); clearErr("celula"); });

  const markCellsWithRecords = async () => {
    const recs = await allRecs();
    const com = new Set(recs.filter((r) => +r.qtd_avistados > 0).map((r) => r.celula));
    Object.entries(cellEls).forEach(([n, { poly }]) => poly.classList.toggle("tem", com.has(n)));
  };

  // ---------- localização ----------
  const parseCoord = (v, neg) => {
    if (v == null || String(v).trim() === "") return null;
    const n = parseFloat(String(v).replace(",", "."));
    if (Number.isNaN(n)) return null;
    return neg && n > 0 ? -n : n; // Abrolhos fica no hemisfério sul e a oeste de Greenwich
  };
  const fromCoords = () => {
    const lat = parseCoord(form.lat.value, true);
    const lon = parseCoord(form.lon.value, true);
    const info = $("#gps-info");
    if (lat == null || lon == null) { eu.style.display = "none"; return; }
    const { x, y } = GRID.toXY(lat, lon);
    eu.setAttribute("transform", `translate(${y} ${x})`);
    const noMapa = x > -0.4 && x < 26.4 && y > -0.4 && y < 11.4;
    eu.style.display = noMapa ? "" : "none";
    const c = GRID.cellAt(lat, lon);
    if (c) { pickCell(c); info.textContent = `Você está no setor ${c}. O alfinete vermelho no mapa mostra o ponto.` + (gpsMeta ? ` Precisão do GPS: ${gpsMeta} m.` : ""); }
    else { pickCell("FORA"); info.textContent = "Essa posição fica fora da grade do parque. Confira as coordenadas."; }
    return noMapa;
  };
  const mostrarNoMapa = (noMapa) => {
    const alvo = noMapa ? eu : $("#map");
    alvo.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  form.lat.addEventListener("change", () => { gpsMeta = null; fromCoords(); });
  form.lon.addEventListener("change", () => { gpsMeta = null; fromCoords(); });

  $("#btn-gps").addEventListener("click", () => {
    const info = $("#gps-info");
    if (!navigator.geolocation) { info.textContent = "Este celular não permite pegar a localização. Escolha o setor no mapa."; return; }
    info.textContent = "Buscando o sinal do GPS…";
    navigator.geolocation.getCurrentPosition(
      (p) => {
        form.lat.value = p.coords.latitude.toFixed(6);
        form.lon.value = p.coords.longitude.toFixed(6);
        gpsMeta = Math.round(p.coords.accuracy);
        mostrarNoMapa(fromCoords());
      },
      (e) => { info.textContent = e.code === 1 ? "A localização foi negada. Libere nas configurações do navegador ou escolha o setor no mapa." : "Não deu para pegar o GPS agora. Tente de novo em área aberta ou escolha no mapa."; },
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 60000 }
    );
  });

  // ---------- fotos ----------
  const compress = (file) => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const max = 1600, s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      res(c.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
  $$(".photo-slot input").forEach((inp) =>
    inp.addEventListener("change", async () => {
      const f = inp.files[0]; if (!f) return;
      const slot = inp.closest(".photo-slot");
      try {
        const d = await compress(f);
        photos[+inp.dataset.slot] = d;
        $("img", slot).src = d; slot.classList.add("has");
      } catch { alert("Não deu para abrir essa foto. Tente outra."); }
    })
  );

  // ---------- regras do formulário ----------
  const fish = $("#fs-peixes");
  const showFish = () => { fish.hidden = form.tipo.value === "Sem avistamento"; };
  const onTipo = () => {
    const t = form.tipo.value;
    showFish();
    if (t === "Sem avistamento") {
      form.qtd_avistados.value = 0; form.qtd_removidos.value = 0;
      ["t_menor10", "t_10a20", "t_20a30", "t_maior30", "comportamento"].forEach((k) => (form[k].value = ""));
      clearErr("tipo"); clearErr("qtd");
      return;
    }
    if (+form.qtd_avistados.value === 0) form.qtd_avistados.value = 1;
    if (t === "Captura" && +form.qtd_removidos.value === 0) form.qtd_removidos.value = form.qtd_avistados.value || 1;
    clearErr("tipo"); clearErr("qtd");
  };
  $$("input[name=tipo]").forEach((r) => r.addEventListener("change", onTipo));

  // ---------- biometria: uma linha por peixe removido ----------
  const SEXO = ["Não examinado", "Macho", "Fêmea", "Indeterminado"];
  const ESTADIO = ["Não examinado", "Imaturo", "Em maturação", "Maduro", "Desovado"];
  const ESTOMAGO = ["Não analisado", "Vazio", "Peixes", "Crustáceos", "Peixes e crustáceos", "Outros"];
  const bioList = $("#bio-list");
  const opts = (l) => l.map((o) => `<option>${o}</option>`).join("");
  const renderBio = () => {
    const show = form.tipo.value === "Captura";
    $("#fs-bio").hidden = !show;
    const n = show ? Math.min(Math.max(+form.qtd_removidos.value || 0, 0), 30) : 0;
    while (bioList.children.length > n) bioList.lastElementChild.remove();
    while (bioList.children.length < n) {
      const i = bioList.children.length + 1;
      const d = document.createElement("div");
      d.className = "bio";
      d.innerHTML = `<h3>Peixe ${i}</h3>
        <div class="row">
          <label>Comprimento total (cm) <input type="number" data-k="comprimento_cm" inputmode="decimal" min="1" max="60" step="0.1"></label>
          <label>Peso (g) <input type="number" data-k="peso_g" inputmode="decimal" min="1" max="3000" step="1"></label>
        </div>
        <div class="row">
          <label>Sexo <select data-k="sexo">${opts(SEXO)}</select></label>
          <label>Estádio reprodutivo <select data-k="estadio">${opts(ESTADIO)}</select></label>
        </div>
        <label>Conteúdo estomacal <select data-k="estomago">${opts(ESTOMAGO)}</select></label>`;
      bioList.append(d);
    }
  };
  const readBio = () => $$(".bio", bioList).map((d, i) => {
    const o = { peixe: i + 1 };
    $$("[data-k]", d).forEach((el) => (o[el.dataset.k] = el.value));
    return o;
  });
  $$("input[name=tipo]").forEach((r) => r.addEventListener("change", renderBio));
  form.qtd_removidos.addEventListener("input", renderBio);

  const setErr = (k, m) => { const e = $(`.err[data-for="${k}"]`); if (e) e.textContent = m; };
  const clearErr = (k) => setErr(k, "");
  ["nome", "consentimento"].forEach((k) => form[k].addEventListener("input", () => clearErr(k)));
  ["qtd_avistados", "qtd_removidos"].forEach((k) => form[k].addEventListener("input", () => clearErr("qtd")));

  const validate = () => {
    let ok = true, first = null;
    const fail = (k, m, el) => { setErr(k, m); ok = false; first = first || el; };
    if (!form.tipo.value) fail("tipo", "Escolha o que aconteceu.", $(".choices"));
    if (!sel.value) fail("celula", "Escolha o setor no mapa ou use o GPS.", sel);
    const v = +form.qtd_avistados.value || 0, r = +form.qtd_removidos.value || 0;
    if (form.tipo.value === "Avistamento" && v < 1) fail("qtd", "Informe quantos peixes-leão você avistou.", form.qtd_avistados);
    if (form.tipo.value === "Captura" && r < 1) fail("qtd", "Informe quantos foram removidos.", form.qtd_removidos);
    if (r > v) fail("qtd", "Removidos não pode ser maior que avistados.", form.qtd_removidos);
    if (!form.nome.value.trim()) fail("nome", "Escreva seu nome.", form.nome);
    if (!form.consentimento.checked) fail("consentimento", "Marque a autorização para salvar.", form.consentimento);
    if (first) first.scrollIntoView({ behavior: "smooth", block: "center" });
    return ok;
  };

  const resetForm = () => {
    const keep = Object.fromEntries(PESSOA.map((k) => [k, editando ? store.get(`pl_${k}`) || "" : form[k].value]));
    form.reset();
    PESSOA.forEach((k) => (form[k].value = keep[k]));
    editando = null; $("#editando").hidden = true; showFish();
    form.data.value = hoje();
    form.tempo_fundo.value = 10;
    photos.fill(null);
    $$(".photo-slot").forEach((s) => { s.classList.remove("has"); $("img", s).removeAttribute("src"); });
    $$(".photo-slot input").forEach((i) => (i.value = ""));
    pickCell(""); eu.style.display = "none"; $("#gps-info").textContent = ""; gpsMeta = null;
    form.n_mergulhadores.value = 2;
    bioList.innerHTML = ""; renderBio();
  };

  const hoje = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    $("#saved").textContent = "";
    if (!validate()) return;
    const fd = new FormData(form);
    const rec = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string"));
    rec.coral_sol = form.coral_sol.checked ? "sim" : "não";
    rec.biometria = rec.tipo === "Captura" ? readBio() : [];
    rec.n_biometria = rec.biometria.filter((b) => b.comprimento_cm || b.peso_g).length;
    rec.codigo_expedicao = (rec.codigo_expedicao || "").trim().toUpperCase();
    rec.origem = rec.codigo_expedicao ? "Expedição" : "Público";
    rec.consentimento = "sim";
    rec.lat = parseCoord(form.lat.value, true) ?? "";
    rec.lon = parseCoord(form.lon.value, true) ?? "";
    rec.gps_precisao_m = gpsMeta ?? "";
    rec.celula_gps = rec.lat !== "" && rec.lon !== "" ? GRID.cellAt(rec.lat, rec.lon) || "FORA" : "";
    const alterado = editando;
    rec.id = alterado ? alterado.id : uuid();
    rec.criado_em = alterado ? alterado.criado_em : new Date().toISOString();
    if (alterado) rec.alterado_em = new Date().toISOString();
    rec.fotos = photos.filter(Boolean);
    rec.n_fotos = rec.fotos.length;
    rec.status = "pendente";
    rec.app_versao = "3.3";
    if (!alterado) PESSOA.forEach((k) => store.set(`pl_${k}`, form[k].value));
    try {
      await putRec(rec);
    } catch {
      $("#saved").textContent = "";
      alert("O celular está sem espaço para guardar o registro. Envie os pendentes ou apague fotos antigas.");
      return;
    }
    resetForm();
    $("#saved").textContent = alterado ? `Registro alterado (setor ${rec.celula}).` : `Registro salvo no setor ${rec.celula}. Obrigado!`;
    window.scrollTo({ top: 0, behavior: "smooth" });
    updPend(); markCellsWithRecords(); sync(true);
  });

  // ---------- envio para a planilha ----------
  let syncing = false;
  const sync = async (silent) => {
    const info = $("#sync-info");
    if (syncing) return;
    if (!CONFIG.SCRIPT_URL) { if (!silent) info.textContent = "O endereço da planilha ainda não foi configurado. Os registros estão guardados no celular."; return; }
    if (!navigator.onLine) { if (!silent) info.textContent = "Sem internet. Os registros serão enviados quando o sinal voltar."; return; }
    const pend = (await allRecs()).filter((r) => r.status === "pendente");
    if (!pend.length) { if (!silent) info.textContent = "Nada pendente."; return; }
    syncing = true;
    let ok = 0, falha = 0;
    for (const r of pend) {
      try {
        const resp = await fetch(CONFIG.SCRIPT_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(r) });
        const j = await resp.json();
        if (!j.ok) throw new Error(j.erro || "erro");
        r.status = "enviado"; r.enviado_em = new Date().toISOString(); r.fotos = []; // libera espaço
        await putRec(r); ok++;
      } catch { falha++; }
    }
    syncing = false;
    info.textContent = `${ok} enviado(s)` + (falha ? `, ${falha} com falha. Tente de novo mais tarde.` : ".");
    updPend(); renderLista();
  };
  $("#btn-sync").addEventListener("click", () => sync(false));

  const updPend = async () => {
    const n = (await allRecs()).filter((r) => r.status !== "enviado").length;
    const b = $("#pend"); b.textContent = n; b.hidden = n === 0;
  };

  // ---------- lista e CSV ----------
  const COLS = ["id", "criado_em", "tipo", "data", "hora", "hora_saida", "tempo_fundo", "n_mergulhadores", "celula", "celula_gps", "lat", "lon", "gps_precisao_m", "ponto",
    "qtd_avistados", "qtd_removidos", "t_menor10", "t_10a20", "t_20a30", "t_maior30", "comportamento", "profundidade", "profundidade_media", "ambiente",
    "visibilidade", "temperatura", "coral_sol", "destinacao", "n_biometria", "biometria", "n_fotos", "nome", "funcao", "atividade", "operadora", "whatsapp", "origem", "codigo_expedicao", "obs", "status"];

  const renderLista = async () => {
    const ul = $("#lista");
    const recs = (await allRecs()).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
    ul.innerHTML = "";
    if (!recs.length) { ul.innerHTML = '<p class="vazio">Nenhum registro ainda.</p>'; return; }
    recs.forEach((r) => {
      const li = document.createElement("li");
      const d = r.data ? r.data.split("-").reverse().join("/") : "";
      li.innerHTML = `<span class="st ${r.status}">${r.status}</span><b></b><br><span class="m"></span>`;
      $("b", li).textContent = `${r.celula} · ${r.tipo}` + (r.codigo_expedicao ? ` · Expedição ${r.codigo_expedicao}` : "");
      $(".m", li).textContent = `${d} ${r.hora || ""} · ${r.qtd_avistados || 0} avistado(s), ${r.qtd_removidos || 0} removido(s) · ${r.n_fotos} foto(s)`;
      if (r.status === "pendente") {
        const b = document.createElement("button");
        b.type = "button"; b.className = "btn secondary editar"; b.textContent = "Alterar";
        b.addEventListener("click", () => abrirEdicao(r.id));
        li.append(b);
      }
      ul.append(li);
    });
  };

  // ---------- alterar registro ainda não enviado ----------
  const setStatus = async (id, status) => {
    const r = (await allRecs()).find((x) => x.id === id);
    if (r && r.status !== "enviado") { r.status = status; await putRec(r); }
  };
  const abrirEdicao = async (id) => {
    if (editando) await setStatus(editando.id, "pendente");
    const r = (await allRecs()).find((x) => x.id === id);
    if (!r || r.status !== "pendente") { alert("Este registro já foi enviado e não pode mais ser alterado."); renderLista(); return; }
    await setStatus(id, "editando"); // o envio automático pula registros em alteração
    resetForm();
    editando = r;
    Object.entries(r).forEach(([k, v]) => {
      const el = form.elements.namedItem(k);
      if (!el || typeof v === "object" || el.type === "checkbox" || el.type === "file") return;
      el.value = v ?? "";
    });
    form.coral_sol.checked = r.coral_sol === "sim";
    form.consentimento.checked = true;
    gpsMeta = r.gps_precisao_m || null;
    fromCoords();
    if (!r.lat && !r.lon) $("#gps-info").textContent = "";
    pickCell(r.celula);
    showFish();
    renderBio();
    $$(".bio", bioList).forEach((d, i) => {
      const b = (r.biometria || [])[i] || {};
      $$("[data-k]", d).forEach((el) => { if (b[el.dataset.k] != null) el.value = b[el.dataset.k]; });
    });
    (r.fotos || []).slice(0, 3).forEach((f, i) => {
      photos[i] = f;
      const slot = $$(".photo-slot")[i];
      $("img", slot).src = f; slot.classList.add("has");
    });
    $("#editando").hidden = false;
    $("#saved").textContent = "";
    $(".tabs button[data-tab=novo]").click();
    window.scrollTo({ top: 0, behavior: "smooth" });
    updPend();
  };
  $("#btn-cancelar").addEventListener("click", async () => {
    if (editando) await setStatus(editando.id, "pendente");
    resetForm();
    $("#saved").textContent = "Alteração cancelada. O registro continua como estava.";
    updPend();
  });

  $("#btn-csv").addEventListener("click", async () => {
    const recs = await allRecs();
    const esc = (v) => `"${String(Array.isArray(v) ? v.map((b) => [b.peixe, b.comprimento_cm, b.peso_g, b.sexo, b.estadio, b.estomago].join("/")).join(" | ") : v ?? "").replace(/"/g, '""')}"`;
    const csv = [COLS.join(";"), ...recs.map((r) => COLS.map((c) => esc(r[c])).join(";"))].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `peixe-leao-registros-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  });

  // ---------- início ----------
  form.data.value = hoje();
  PESSOA.forEach((k) => { const v = store.get(`pl_${k}`); if (v) form[k].value = v; });
  // se o app foi fechado no meio de uma alteração, o registro volta a ser pendente
  allRecs().then((rs) => Promise.all(rs.filter((r) => r.status === "editando").map((r) => { r.status = "pendente"; return putRec(r); })))
    .finally(() => { updNet(); updPend(); markCellsWithRecords(); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
