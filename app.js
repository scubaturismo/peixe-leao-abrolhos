(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const form = $("#form");
  const PESSOA = ["nome", "funcao", "atividade", "operadora", "whatsapp"];
  const photos = [null, null, null];
  let gpsMeta = null;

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
  GRID.cells.forEach((c) => {
    const poly = document.createElementNS(NS, "polygon");
    poly.setAttribute("points", c.pts.map(P).join(" "));
    poly.setAttribute("class", `cel ${c.sector}`);
    poly.addEventListener("click", () => pickCell(c.name, true));
    const cx = c.pts.reduce((s, p) => s + p[0], 0) / c.pts.length;
    let cy = c.pts.reduce((s, p) => s + p[1], 0) / c.pts.length;
    if (c.sector === "B" && c.name !== "B1-2" && +c.name.slice(1) >= 6) cy = 2.75;
    if (c.sector === "A" && c.name !== "A6-8" && +c.name.slice(1) >= 12) cy = 8.25;
    if (c.name === "B15" || c.name === "B16") cy = 1.2;
    const t = document.createElementNS(NS, "text");
    t.setAttribute("x", cy);
    t.setAttribute("y", cx);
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
  const eu = document.createElementNS(NS, "circle");
  eu.setAttribute("r", 0.22); eu.setAttribute("class", "eu"); eu.style.display = "none";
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
    eu.setAttribute("cx", y); eu.setAttribute("cy", x);
    eu.style.display = x > -0.4 && x < 26.4 && y > -0.4 && y < 11.4 ? "" : "none";
    const c = GRID.cellAt(lat, lon);
    if (c) { pickCell(c); info.textContent = `Você está na célula ${c}.` + (gpsMeta ? ` Precisão do GPS: ${gpsMeta} m.` : ""); }
    else { pickCell("FORA"); info.textContent = "Essa posição fica fora da grade do parque. Confira as coordenadas."; }
  };
  form.lat.addEventListener("change", () => { gpsMeta = null; fromCoords(); });
  form.lon.addEventListener("change", () => { gpsMeta = null; fromCoords(); });

  $("#btn-gps").addEventListener("click", () => {
    const info = $("#gps-info");
    if (!navigator.geolocation) { info.textContent = "Este celular não permite pegar a localização. Escolha a célula no mapa."; return; }
    info.textContent = "Buscando o sinal do GPS…";
    navigator.geolocation.getCurrentPosition(
      (p) => {
        form.lat.value = p.coords.latitude.toFixed(6);
        form.lon.value = p.coords.longitude.toFixed(6);
        gpsMeta = Math.round(p.coords.accuracy);
        fromCoords();
      },
      (e) => { info.textContent = e.code === 1 ? "A localização foi negada. Libere nas configurações do navegador ou escolha a célula no mapa." : "Não deu para pegar o GPS agora. Tente de novo em área aberta ou escolha no mapa."; },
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
  const onTipo = () => {
    const t = form.tipo.value;
    if (+form.qtd_avistados.value === 0) form.qtd_avistados.value = 1;
    if (t === "Captura" && +form.qtd_removidos.value === 0) form.qtd_removidos.value = form.qtd_avistados.value || 1;
    clearErr("tipo"); clearErr("qtd");
  };
  $$("input[name=tipo]").forEach((r) => r.addEventListener("change", onTipo));

  const setErr = (k, m) => { const e = $(`.err[data-for="${k}"]`); if (e) e.textContent = m; };
  const clearErr = (k) => setErr(k, "");
  ["nome", "consentimento"].forEach((k) => form[k].addEventListener("input", () => clearErr(k)));
  ["qtd_avistados", "qtd_removidos"].forEach((k) => form[k].addEventListener("input", () => clearErr("qtd")));

  const validate = () => {
    let ok = true, first = null;
    const fail = (k, m, el) => { setErr(k, m); ok = false; first = first || el; };
    if (!form.tipo.value) fail("tipo", "Escolha o que aconteceu.", $(".choices"));
    if (!sel.value) fail("celula", "Escolha a célula no mapa ou use o GPS.", sel);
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
    const keep = Object.fromEntries(PESSOA.map((k) => [k, form[k].value]));
    form.reset();
    PESSOA.forEach((k) => (form[k].value = keep[k]));
    form.data.value = hoje();
    photos.fill(null);
    $$(".photo-slot").forEach((s) => { s.classList.remove("has"); $("img", s).removeAttribute("src"); });
    $$(".photo-slot input").forEach((i) => (i.value = ""));
    pickCell(""); eu.style.display = "none"; $("#gps-info").textContent = ""; gpsMeta = null;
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
    rec.consentimento = "sim";
    rec.lat = parseCoord(form.lat.value, true) ?? "";
    rec.lon = parseCoord(form.lon.value, true) ?? "";
    rec.gps_precisao_m = gpsMeta ?? "";
    rec.celula_gps = rec.lat !== "" && rec.lon !== "" ? GRID.cellAt(rec.lat, rec.lon) || "FORA" : "";
    rec.id = uuid();
    rec.criado_em = new Date().toISOString();
    rec.fotos = photos.filter(Boolean);
    rec.n_fotos = rec.fotos.length;
    rec.status = "pendente";
    rec.app_versao = "1.0";
    PESSOA.forEach((k) => store.set(`pl_${k}`, form[k].value));
    try {
      await putRec(rec);
    } catch {
      $("#saved").textContent = "";
      alert("O celular está sem espaço para guardar o registro. Envie os pendentes ou apague fotos antigas.");
      return;
    }
    resetForm();
    $("#saved").textContent = `Registro salvo na célula ${rec.celula}. Obrigado!`;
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
    const n = (await allRecs()).filter((r) => r.status === "pendente").length;
    const b = $("#pend"); b.textContent = n; b.hidden = n === 0;
  };

  // ---------- lista e CSV ----------
  const COLS = ["id", "criado_em", "tipo", "data", "hora", "tempo_fundo", "celula", "celula_gps", "lat", "lon", "gps_precisao_m", "ponto",
    "qtd_avistados", "qtd_removidos", "t_menor10", "t_10a20", "t_20a30", "t_maior30", "comportamento", "profundidade", "ambiente",
    "visibilidade", "coral_sol", "n_fotos", "nome", "funcao", "atividade", "operadora", "whatsapp", "obs", "status"];

  const renderLista = async () => {
    const ul = $("#lista");
    const recs = (await allRecs()).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
    ul.innerHTML = "";
    if (!recs.length) { ul.innerHTML = '<p class="vazio">Nenhum registro ainda.</p>'; return; }
    recs.forEach((r) => {
      const li = document.createElement("li");
      const d = r.data ? r.data.split("-").reverse().join("/") : "";
      li.innerHTML = `<span class="st ${r.status}">${r.status}</span><b></b><br><span class="m"></span>`;
      $("b", li).textContent = `${r.celula} · ${r.tipo}`;
      $(".m", li).textContent = `${d} ${r.hora || ""} · ${r.qtd_avistados || 0} avistado(s), ${r.qtd_removidos || 0} removido(s) · ${r.n_fotos} foto(s)`;
      ul.append(li);
    });
  };

  $("#btn-csv").addEventListener("click", async () => {
    const recs = await allRecs();
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [COLS.join(";"), ...recs.map((r) => COLS.map((c) => esc(r[c])).join(";"))].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `peixe-leao-registros-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  });

  // ---------- início ----------
  form.data.value = hoje();
  PESSOA.forEach((k) => { const v = store.get(`pl_${k}`); if (v) form[k].value = v; });
  updNet(); updPend(); markCellsWithRecords();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
