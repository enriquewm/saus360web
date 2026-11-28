(() => {
  // src/supa.js
  var SUPA_URL = "https://ojnjfrqzwjbyhmjqxirl.supabase.co";
  var SUPA_KEY = "sb_publishable_ItdXRy3sCa040UKmvU2FVQ_aRyF3FPT";
  var SITE = location.origin + location.pathname.replace(/[^/]*$/, "");
  var CHAVE = "s360eq-sessao";
  var ErroApi = class extends Error {
    constructor(msg, status, codigo) {
      super(msg);
      this.status = status;
      this.codigo = codigo || "";
    }
  };
  var sessao = ler();
  var aoExpirar = null;
  function quandoExpirar(fn) {
    aoExpirar = fn;
  }
  function ler() {
    try {
      return JSON.parse(localStorage.getItem(CHAVE) || "null");
    } catch (e) {
      return null;
    }
  }
  function gravar(s) {
    sessao = s;
    try {
      s ? localStorage.setItem(CHAVE, JSON.stringify(s)) : localStorage.removeItem(CHAVE);
    } catch (e) {
    }
  }
  function guardarSessao(d) {
    gravar({
      access_token: d.access_token,
      refresh_token: d.refresh_token,
      expires_at: Number(d.expires_at) || Math.floor(Date.now() / 1e3) + (Number(d.expires_in) || 3600),
      user: d.user || sessao && sessao.user || null
    });
  }
  var temSessao = () => !!(sessao && sessao.refresh_token);
  var esquecerSessao = () => gravar(null);
  function claims() {
    try {
      const p = sessao.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(decodeURIComponent(atob(p).split("").map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join("")));
    } catch (e) {
      return {};
    }
  }
  var aal = () => claims().aal || "aal1";
  async function req(caminho, o = {}) {
    const h = { apikey: SUPA_KEY, "Content-Type": "application/json" };
    if (o.token !== false) {
      const t = await tokenValido();
      if (t) h.Authorization = "Bearer " + t;
    }
    let r;
    try {
      r = await fetch(SUPA_URL + caminho, { method: o.metodo || "POST", headers: h, body: o.corpo === void 0 ? void 0 : JSON.stringify(o.corpo) });
    } catch (e) {
      throw new ErroApi("Sem conexão. Confira a internet e tente de novo.", 0, "rede");
    }
    const txt = await r.text();
    let d = null;
    try {
      d = txt ? JSON.parse(txt) : null;
    } catch (e) {
      d = txt;
    }
    if (!r.ok) {
      const msg = d && typeof d === "object" && (d.message || d.msg || d.error_description || (typeof d.erro === "string" && d.erro.length > 12 ? d.erro : "")) || "";
      throw new ErroApi(msg || "Algo deu errado (" + r.status + "). Tente de novo.", r.status, d && typeof d === "object" ? d.error_code || d.erro || d.code || "" : "");
    }
    return d;
  }
  var renovando = null;
  async function tokenValido() {
    if (!sessao) return null;
    if (sessao.expires_at - 60 > Date.now() / 1e3) return sessao.access_token;
    if (!renovando) renovando = renovar().finally(() => {
      renovando = null;
    });
    return renovando;
  }
  async function renovar() {
    try {
      const d = await req("/auth/v1/token?grant_type=refresh_token", { corpo: { refresh_token: sessao.refresh_token }, token: false });
      guardarSessao(d);
      return d.access_token;
    } catch (e) {
      if (e.status >= 400 && e.status < 500) {
        gravar(null);
        if (aoExpirar) aoExpirar();
      }
      throw e;
    }
  }
  var tokenAtual = () => tokenValido();
  var forcarRenovacao = async () => {
    if (sessao) {
      sessao.expires_at = 0;
      await tokenValido();
    }
  };
  var comVolta = (caminho) => caminho + (caminho.includes("?") ? "&" : "?") + "redirect_to=" + encodeURIComponent(SITE);
  var rpc = (fn, args) => req("/rest/v1/rpc/" + fn, { corpo: args || {} });
  var funcao = (nome, corpo) => req("/functions/v1/" + nome, { corpo });
  var auth = {
    entrar: async (email, senha) => {
      const d = await req("/functions/v1/equipe-entrar", { corpo: { email, senha }, token: false });
      guardarSessao(d);
      return d;
    },
    conferirSenha: (email, senha) => req("/functions/v1/equipe-entrar", { corpo: { email, senha, modo: "verificar" }, token: false }),
    criarConta: (email, senha, nome) => req(comVolta("/auth/v1/signup"), { corpo: { email, password: senha, data: { nome } }, token: false }),
    reenviarConfirmacao: (email) => req(comVolta("/auth/v1/resend"), { corpo: { type: "signup", email }, token: false }),
    confirmarCodigo: async (email, codigo, tipo) => {
      const d = await req("/auth/v1/verify", { corpo: { type: tipo || "signup", email, token: codigo }, token: false });
      if (d && d.access_token) guardarSessao(d);
      return d;
    },
    esqueci: (email) => req(comVolta("/auth/v1/recover"), { corpo: { email }, token: false }),
    definirSenha: (senha) => req("/auth/v1/user", { metodo: "PUT", corpo: { password: senha } }),
    usuario: () => req("/auth/v1/user", { metodo: "GET" }),
    sair: async (escopo) => {
      try {
        await req("/auth/v1/logout?scope=" + (escopo || "local"), {});
      } catch (e) {
      }
      gravar(null);
    },
    microsoft: () => {
      location.href = SUPA_URL + "/auth/v1/authorize?provider=azure&scopes=email&redirect_to=" + encodeURIComponent(SITE);
    },
    /* Verificação em duas etapas (TOTP) */
    fatores: async () => (await req("/auth/v1/user", { metodo: "GET" })).factors || [],
    inscrever: () => req("/auth/v1/factors", { corpo: { factor_type: "totp", friendly_name: "Saus360 Equipe " + Date.now().toString(36), issuer: "Saus360 Equipe" } }),
    confirmarFator: async (id, codigo) => {
      const c = await req("/auth/v1/factors/" + id + "/challenge", { corpo: {} });
      const d = await req("/auth/v1/factors/" + id + "/verify", { corpo: { challenge_id: c.id, code: codigo } });
      guardarSessao(d);
      return d;
    },
    removerFator: (id) => req("/auth/v1/factors/" + id, { metodo: "DELETE" })
  };
  function lerRetornoDoLink() {
    const h = new URLSearchParams(location.hash.replace(/^#/, ""));
    const q = new URLSearchParams(location.search);
    const erro2 = h.get("error_description") || q.get("error_description");
    const codigoErro = h.get("error_code") || q.get("error_code") || "";
    const limpar = () => history.replaceState(null, "", location.pathname);
    if (erro2) {
      limpar();
      return { erro: codigoErro === "otp_expired" ? "expirado" : "invalido" };
    }
    if (h.get("access_token") && h.get("refresh_token")) {
      guardarSessao({ access_token: h.get("access_token"), refresh_token: h.get("refresh_token"), expires_at: h.get("expires_at"), expires_in: h.get("expires_in") });
      limpar();
      return { tipo: h.get("type") || (h.get("provider_token") || h.get("provider_refresh_token") ? "oauth" : "link") };
    }
    return null;
  }

  // src/util.js
  var esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var lang = () => document.documentElement.lang === "es" ? "es" : "pt-BR";
  function horas(n) {
    const v = Math.round((Number(n) || 0) * 10) / 10;
    return v.toLocaleString(lang(), { maximumFractionDigits: 1 }) + " h";
  }
  var numero = (v) => {
    const n = Number(String(v == null ? "" : v).replace(",", "."));
    return Number.isFinite(n) ? n : NaN;
  };
  function dataHora(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    return d.toLocaleDateString(lang(), { day: "2-digit", month: "short" }) + " " + d.toLocaleTimeString(lang(), { hour: "2-digit", minute: "2-digit" });
  }
  function data(iso) {
    if (!iso) return "—";
    const d = new Date(String(iso).length === 10 ? iso + "T12:00:00" : iso);
    return d.toLocaleDateString(lang(), { day: "2-digit", month: "short", year: "numeric" });
  }
  function haQuanto(iso) {
    if (!iso) return "nunca";
    const s = (Date.now() - new Date(iso).getTime()) / 1e3;
    if (s < 90) return "agora há pouco";
    if (s < 3600) return "há " + Math.round(s / 60) + " min";
    if (s < 86400) return "há " + Math.round(s / 3600) + " h";
    return dataHora(iso);
  }
  function segundaDe(d) {
    const x = new Date(d || Date.now());
    x.setHours(12, 0, 0, 0);
    const dia = (x.getDay() + 6) % 7;
    x.setDate(x.getDate() - dia);
    return x;
  }
  function rotuloSemana(seg) {
    const fim = new Date(seg);
    fim.setDate(fim.getDate() + 4);
    const o = { day: "numeric", month: "short" };
    return seg.toLocaleDateString(lang(), o) + " – " + fim.toLocaleDateString(lang(), o);
  }
  var isoData = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  var dataIso = (iso) => /* @__PURE__ */ new Date(String(iso).slice(0, 10) + "T12:00:00");
  var semanaAtual = () => isoData(segundaDe());
  var somaSemanas = (iso, n) => {
    const d = dataIso(iso);
    d.setDate(d.getDate() + 7 * n);
    return isoData(d);
  };
  var rotuloSemanaIso = (iso) => rotuloSemana(dataIso(iso));
  var diaMes = (iso) => dataIso(iso).toLocaleDateString(lang(), { day: "numeric", month: "short" });
  var somaDias = (iso, n) => {
    const d = dataIso(iso);
    d.setDate(d.getDate() + n);
    return isoData(d);
  };
  var hojeIso = () => isoData(/* @__PURE__ */ new Date());
  var segundaIso = (iso) => isoData(segundaDe(dataIso(iso)));
  var diaUtil = (iso) => {
    const w = dataIso(iso).getDay();
    return w === 6 ? somaDias(iso, 2) : w === 0 ? somaDias(iso, 1) : iso;
  };
  var rotuloPeriodo = (i, f) => !i ? "" : i === f ? diaMes(i) : `${diaMes(i)} – ${diaMes(f)}`;
  var primeiroNome = (n) => String(n || "").trim().split(/\s+/)[0] || "";
  function regrasSenha(s) {
    s = s || "";
    return { tamanho: s.length >= 10, letra: /[A-Za-zÀ-ÿ]/.test(s), numero: /\d/.test(s) };
  }
  var senhaOk = (s) => {
    const r = regrasSenha(s);
    return r.tamanho && r.letra && r.numero;
  };
  function forcaSenha(s) {
    s = s || "";
    if (!s) return 0;
    let p = 0;
    if (s.length >= 10) p++;
    if (s.length >= 14) p++;
    if (/[a-z]/.test(s) && /[A-Z]/.test(s)) p++;
    if (/\d/.test(s)) p++;
    if (/[^A-Za-z0-9]/.test(s)) p++;
    return Math.min(3, Math.max(1, Math.round(p * 3 / 5)));
  }
  function aparelho(ua) {
    ua = ua || "";
    if (!ua) return "—";
    const nav = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Deno|node|curl/i.test(ua) ? "Servidor" : "Navegador";
    const so = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
    return so ? nav + " no " + so : nav;
  }
  function aplicarMedidas(raiz) {
    raiz.querySelectorAll("[data-w]").forEach((el) => {
      el.style.width = Math.max(0, Math.min(100, Number(el.dataset.w) || 0)) + "%";
    });
    raiz.querySelectorAll("[data-x]").forEach((el) => {
      el.style.left = Math.max(0, Math.min(100, Number(el.dataset.x) || 0)) + "%";
    });
    raiz.querySelectorAll("[data-cap]").forEach((el) => {
      el.style.setProperty("--passo", 100 / Math.max(1, Number(el.dataset.cap) || 1) + "%");
    });
  }
  var P = {
    semana: '<path d="M4 6.5h16M4 6.5v12h16v-12M8 3.5v4M16 3.5v4M7.5 11h3M13.5 11h3M7.5 14.5h3"/>',
    lista: '<path d="M8.5 7h11M8.5 12h11M8.5 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01"/>',
    caixa: '<path d="M4 13.5l2.4-7.2A1.5 1.5 0 017.8 5.3h8.4a1.5 1.5 0 011.4 1L20 13.5M4 13.5v4.5a1 1 0 001 1h14a1 1 0 001-1v-4.5M4 13.5h4.5l1.2 2.2h4.6l1.2-2.2H20"/>',
    equipe: '<path d="M9 11a3.2 3.2 0 100-6.4A3.2 3.2 0 009 11zM3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8M16 11.2a2.8 2.8 0 100-5.6M17.4 14.4c1.7.5 2.8 2 3.1 4.6"/>',
    projetos: '<path d="M3.5 7.5a1.5 1.5 0 011.5-1.5h4.2l1.8 2h8a1.5 1.5 0 011.5 1.5v8a1.5 1.5 0 01-1.5 1.5H5a1.5 1.5 0 01-1.5-1.5z"/>',
    auditoria: '<path d="M12 3.5l7 3v5c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9v-5zM9 12l2.2 2.2L15.5 10"/>',
    admin: '<path d="M12 15a3 3 0 100-6 3 3 0 000 6z"/><path d="M19.4 13.5l1.4 1.1-1.8 3.1-1.7-.6a7 7 0 01-2 1.2l-.3 1.7h-3.6l-.3-1.7a7 7 0 01-2-1.2l-1.7.6-1.8-3.1 1.4-1.1a7 7 0 010-2.4L3.6 9.4l1.8-3.1 1.7.6a7 7 0 012-1.2l.3-1.7H13l.3 1.7a7 7 0 012 1.2l1.7-.6 1.8 3.1-1.4 1.1a7 7 0 010 2.4z"/>',
    saus: '<path d="M4 20V9l8-5 8 5v11M9 20v-6h6v6"/>',
    conta: '<path d="M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20c.9-3.6 3.9-5.5 7.5-5.5s6.6 1.9 7.5 5.5"/>',
    sair: '<path d="M14 4.5h4.5a1 1 0 011 1v13a1 1 0 01-1 1H14M10 8l-4 4 4 4M6 12h10"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
    mais: '<path d="M12 5v14M5 12h14"/>',
    escudo: '<path d="M12 3.5l7 3v5c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9v-5z"/>',
    copiar: '<path d="M9 9h10v10H9zM5 15V5h10"/>',
    sino: '<path d="M6 16.5V11a6 6 0 1112 0v5.5l1.5 2h-15zM10 20.5h4"/>',
    seta: '<path d="M14.5 6l-6 6 6 6"/>'
  };
  var ico = (n, cls) => `<svg class="ico${cls ? " " + cls : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ""}</svg>`;

  // src/regua.js
  function regua(o) {
    const cap = Math.max(0, Number(o.capacidade) || 0);
    const rotina = Math.max(0, Number(o.rotina) || 0), aus = Math.max(0, Number(o.ausencias) || 0);
    const apr = Math.max(0, Number(o.aprovadas) || 0), pend = Math.max(0, Number(o.pendentes) || 0);
    const usado = rotina + aus + apr, livre = cap - usado;
    const escala = Math.max(cap, usado + pend, 1);
    const p = (v) => v / escala * 100;
    const dentro = Math.max(0, Math.min(apr, cap - rotina - aus)), fora = apr - dentro;
    const marcas = [];
    const passo = escala > 60 ? 20 : 10;
    for (let h = 0; h < escala - passo / 3; h += passo) marcas.push(h);
    marcas.push(escala);
    const resumo = `${o.titulo ? o.titulo + ": " : ""}capacidade ${horas(cap)}, rotina fixa ${horas(rotina)}, ausências ${horas(aus)}, aprovadas ${horas(apr)}, pendentes ${horas(pend)}, ${livre >= 0 ? "livres " + horas(livre) : "acima da capacidade " + horas(-livre)}`;
    return `<div class="regua" role="img" aria-label="${esc(resumo)}">
  <div class="regua-topo"><b>${esc(o.titulo || "")}</b><span class="livre${livre <= 0 ? " zero" : ""}">${livre >= 0 ? horas(livre) + " livres" : horas(-livre) + " acima da capacidade"}</span></div>
  <div class="regua-trilho">
    <span class="seg seg-rotina" data-w="${p(rotina)}"></span><span class="seg seg-ausencia" data-w="${p(aus)}"></span><span class="seg seg-aprovada" data-w="${p(dentro)}"></span><span class="seg seg-excesso" data-w="${p(fora)}"></span><span class="seg seg-pendente" data-w="${p(pend)}"></span>
  </div>
  <div class="regua-escala" data-cap="${escala}">${marcas.map((h) => `<span data-x="${p(h)}">${horas(h)}</span>`).join("")}</div>
  <div class="regua-legenda">
    <span><i class="seg-rotina"></i>Rotina fixa ${horas(rotina)}</span>
    <span><i class="seg-ausencia"></i>Ausências ${horas(aus)}</span>
    <span><i class="seg-aprovada"></i>Aprovadas ${horas(apr)}</span>
    <span><i class="seg-pendente"></i>Pendentes ${horas(pend)}</span>
    <span><i class="livre-ic"></i>Livre ${horas(Math.max(0, livre))}</span>
  </div>
</div>`;
  }

  // src/marca.js
  function marcaSaus(v, fundo, tam) {
    const T = {
      claro: { a1: "#464B71", a2: "#118AB2", b1: "#118AB2", b2: "#7CD5C7", top: "#6A70A0", esq: "#464B71", dir: "#33385C", linha: "#FFFFFF", halo: "#FFFFFF" },
      escuro: { a1: "#2B9FCB", a2: "#47BEDD", b1: "#47BEDD", b2: "#7CD5C7", top: "#FFFFFF", esq: "#E4E7EF", dir: "#C3C9DA", linha: "#464B71", halo: "#464B71" },
      branco: { a1: "#FFFFFF", a2: "#F2F2ED", b1: "#F2F2ED", b2: "#C9F0EA", top: "#6A70A0", esq: "#464B71", dir: "#33385C", linha: "#FFFFFF", halo: "#118AB2" }
    };
    const c = T[v] || T.claro, h = fundo || c.halo, id = "ms" + (T[v] ? v : "claro"), s = tam ? ` width="${tam}" height="${tam}"` : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"${s} aria-hidden="true">
<defs><linearGradient id="${id}a" gradientUnits="userSpaceOnUse" x1="30" y1="16" x2="62" y2="50"><stop offset="0" stop-color="${c.a1}"/><stop offset="1" stop-color="${c.a2}"/></linearGradient>
<linearGradient id="${id}b" gradientUnits="userSpaceOnUse" x1="50" y1="50" x2="40" y2="84"><stop offset="0" stop-color="${c.b1}"/><stop offset="1" stop-color="${c.b2}"/></linearGradient></defs>
<g fill="none" stroke-width="15" stroke-linejoin="miter" stroke-miterlimit="4">
<path d="M71.2 28.24 L50 16 L20.56 33 L20.56 50 L52 50" stroke="url(#${id}a)"/>
<path d="M48 50 L79.44 50 L79.44 67 L50 84 L28.8 71.76" stroke="url(#${id}b)"/></g>
<path d="M50 33.5 L64.3 41.75 L64.3 58.25 L50 66.5 L35.7 58.25 L35.7 41.75 Z" fill="${h}" stroke="${h}" stroke-width="3" stroke-linejoin="round"/>
<path d="M50 36 L62.1 43 L50 50 L37.9 43 Z" fill="${c.top}"/><path d="M37.9 43 L50 50 L50 64 L37.9 57 Z" fill="${c.esq}"/><path d="M50 50 L62.1 43 L62.1 57 L50 64 Z" fill="${c.dir}"/>
<path d="M50 36 L62.1 43 L62.1 57 L50 64 L37.9 57 L37.9 43 Z M37.9 43 L50 50 L62.1 43 M50 50 L50 64" fill="none" stroke="${c.linha}" stroke-width="1.3" stroke-linejoin="round"/>
<path d="M43.9 39.5 L56 46.5 L56 50.8" fill="none" stroke="${c.linha}" stroke-width="1.3" stroke-linejoin="round" opacity=".85"/>
</svg>`;
  }

  // src/telas2.js
  var msgHtml = (S2) => S2.msg ? `<div class="msg ${esc(S2.msg.tipo)}" role="${S2.msg.tipo === "erro" ? "alert" : "status"}">${esc(S2.msg.texto)}</div>` : "";
  var carregando = `<p class="mudo">Carregando…</p>`;
  var PRIORIDADES = { alta: "Alta", media: "Média", baixa: "Baixa" };
  var SITUACOES = { ativo: "Ativo", pausado: "Pausado", concluido: "Concluído" };
  var TIPOS_AUS = { ferias: "Férias", saude: "Saúde", capacitacao: "Capacitação", outro: "Outro" };
  function pilulaEstado(s) {
    if (s.estado === "pendente") return `<span class="pilula aviso">Aguardando ${esc(primeiroNome(s.decisor) || "decisão")}</span>`;
    if (s.estado === "contraproposta") return `<span class="pilula info">Contraproposta</span>`;
    if (s.estado === "aprovada") return s.horas_reais != null ? `<span class="pilula ok">Concluída</span>` : `<span class="pilula ok">Aprovada</span>`;
    if (s.estado === "rejeitada") return `<span class="pilula erro">Recusada</span>`;
    return `<span class="pilula">Cancelada</span>`;
  }
  var rotuloHoras = (x) => x.modo === "semanal" && x.horas_semana != null ? `${horas(x.horas_semana)} por semana · ${horas(x.horas)}` : horas(x.horas);
  var periodoCurto = (x) => rotuloPeriodo(x.inicio || x.semana, x.fim || x.semana);
  var pilulaPrioridade = (p) => `<span class="pilula ${p === "alta" ? "erro" : p === "media" ? "aviso" : ""}">${esc(PRIORIDADES[p] || p)}</span>`;
  function semanaNav(S2, rota) {
    const s = S2.semana, atual = semanaAtual();
    return `<div class="semana-nav" role="group" aria-label="Semana">
    <button class="icobtn" data-a="semana" data-v="${esc(somaSemanas(s, -1))}" aria-label="Semana anterior">${ico("seta")}</button>
    <b class="num">${esc(rotuloSemanaIso(s))}</b>
    <button class="icobtn gira" data-a="semana" data-v="${esc(somaSemanas(s, 1))}" aria-label="Próxima semana">${ico("seta")}</button>
    ${s !== atual ? `<button class="btn texto" data-a="semana" data-v="${esc(atual)}">Esta semana</button>` : ""}
  </div>`;
  }
  function linhaPedido(s, quem) {
    return `<li class="pedido clica" data-a="abrir-sol" data-id="${esc(s.id)}" tabindex="0">
    <div><b>${esc(s.projeto_codigo)}</b> ${esc(s.descricao)}<span class="mudo pequeno">${quem === "executor" ? "Pedido por " + esc(s.solicitante) : "Para " + esc(s.executor)} · ${esc(periodoCurto(s))}</span></div>
    <span class="num">${s.horas_na_semana != null && Number(s.horas_na_semana) !== Number(s.horas) ? `${horas(s.horas_na_semana)} <span class="mudo pequeno">nesta semana, de ${horas(s.horas)}</span>` : horas(s.horas)}${s.horas_reais != null ? ` <span class="mudo pequeno">(real ${horas(s.horas_reais)})</span>` : ""}</span>${pilulaEstado(s)}</li>`;
  }
  function telaSemana(S2) {
    const d = S2.dados.semana;
    const cab = `<div class="cabeca"><div><h1>Minha semana</h1>${semanaNav(S2)}</div>
    <div class="acoes"><button class="btn" data-a="nova-ausencia">Registrar ausência</button><button class="btn prim" data-a="nova-sol">${ico("mais")}Pedir horas</button></div></div>${msgHtml(S2)}`;
    if (!d) return cab + carregando;
    const c = d.carga, livre = Number(c.livre);
    return cab + `<div class="semana-grade">
    <div class="painel"><div class="painel-corpo">${regua({ titulo: "Sua capacidade nesta semana", capacidade: c.capacidade, rotina: c.rotina, ausencias: c.ausencias, aprovadas: c.aprovadas, pendentes: c.pendentes })}</div>
      <dl class="numeros">
        <div><dt>Capacidade semanal</dt><dd class="num">${horas(c.capacidade)}</dd></div>
        <div><dt>Comprometido</dt><dd class="num">${horas(Number(c.rotina) + Number(c.ausencias) + Number(c.aprovadas))}</dd></div>
        <div><dt>${livre >= 0 ? "Livre" : "Acima da capacidade"}</dt><dd class="num${livre < 0 ? " excesso" : ""}">${horas(Math.abs(livre))}</dd></div>
        <div><dt>Pendentes (não descontam)</dt><dd class="num">${horas(c.pendentes)}</dd></div>
      </dl>
    </div>
    <div class="painel"><div class="painel-cab"><h3>Quem decide seus pedidos</h3></div>
      <ul class="lista-simples">
        <li><span class="mudo">Chefe direto</span><b>${esc(d.chefe || "Nenhum")}</b></li>
        <li><span class="mudo">Você aprova sozinho até</span><b class="num">${horas(d.limite)}</b></li>
      </ul>
      <div class="painel-corpo pequeno mudo">Pedidos de até ${horas(d.limite)} que cabem na sua semana, você mesmo aprova. Acima disso, ${d.chefe ? "decide " + esc(d.chefe) : "você decide, porque não tem chefe direto cadastrado"}.</div>
    </div>
  </div>
  <div class="painel"><div class="painel-cab"><h3>Pedidos para você</h3><span class="mudo pequeno">${d.para_mim.length}</span></div>
    ${d.para_mim.length ? `<ul class="lista-pedidos">${d.para_mim.map((s) => linhaPedido(s, "executor")).join("")}</ul>` : `<div class="vazio"><p>Ninguém pediu horas suas nesta semana.</p></div>`}</div>
  <div class="painel"><div class="painel-cab"><h3>Seus pedidos</h3><span class="mudo pequeno">${d.meus_pedidos.length}</span></div>
    ${d.meus_pedidos.length ? `<ul class="lista-pedidos">${d.meus_pedidos.map((s) => linhaPedido(s, "solicitante")).join("")}</ul>` : `<div class="vazio"><p>Você não pediu horas para esta semana.</p><button class="btn" data-a="nova-sol">Pedir horas</button></div>`}</div>
  <div class="painel"><div class="painel-cab"><h3>Suas ausências</h3></div>
    ${d.ausencias.length ? `<ul class="lista-simples">${d.ausencias.map((a) => `<li><span>${esc(TIPOS_AUS[a.tipo] || a.tipo)}${a.obs ? ` <span class="mudo pequeno">${esc(a.obs)}</span>` : ""}</span><span class="acoes"><b class="num">${horas(a.horas)}</b><button class="btn texto" data-a="remover-ausencia" data-id="${esc(a.id)}">Remover</button></span></li>`).join("")}</ul>` : `<div class="vazio"><p>Nenhuma ausência registrada nesta semana.</p></div>`}</div>`;
  }
  var GRUPOS = [
    { id: "pendente", t: "Aguardando decisão", f: (s) => s.estado === "pendente", cor: "aviso" },
    { id: "contraproposta", t: "Em negociação", f: (s) => s.estado === "contraproposta", cor: "info" },
    { id: "aprovada", t: "Aprovadas", f: (s) => s.estado === "aprovada", cor: "ok" },
    { id: "fechada", t: "Recusadas e canceladas", f: (s) => s.estado === "rejeitada" || s.estado === "cancelada", cor: "neutro" }
  ];
  function opcoesSemanas(sel, incluiTodas, desde, n) {
    const out = incluiTodas ? [`<option value="">Todas as semanas</option>`] : [];
    for (let i = 0; i < n; i++) {
      const w = somaSemanas(desde, i);
      out.push(`<option value="${w}" ${w === sel ? "selected" : ""}>${esc(rotuloSemanaIso(w))}</option>`);
    }
    return out.join("");
  }
  function telaSolicitacoes(S2) {
    const d = S2.dados.quadro, f = S2.filtros;
    const cab = `<div class="cabeca"><div><h1>Solicitações</h1><p>Pedidos de horas em que você está envolvido${S2.emp.papel === "admin" ? " (como admin, você vê todos)" : ""}.</p></div><button class="btn prim" data-a="nova-sol">${ico("mais")}Nova solicitação</button></div>${msgHtml(S2)}`;
    if (!d) return cab + carregando;
    const filtros = `<form class="filtros" data-form="filtros" role="search">
    <label class="sr" for="fBusca">Buscar</label><input id="fBusca" class="entrada" name="busca" placeholder="Buscar por descrição ou projeto" value="${esc(f.busca || "")}">
    <label class="sr" for="fProj">Projeto</label><select id="fProj" class="entrada" name="projeto" data-filtro="1"><option value="">Todos os projetos</option>${(S2.dados.projetos || []).map((p) => `<option value="${esc(p.id)}" ${p.id === f.projeto ? "selected" : ""}>${esc(p.codigo)} ${esc(p.nome)}</option>`).join("")}</select>
    <label class="sr" for="fPessoa">Pessoa</label><select id="fPessoa" class="entrada" name="pessoa" data-filtro="1"><option value="">Todas as pessoas</option>${(S2.dados.pessoas || []).map((p) => `<option value="${esc(p.user_id)}" ${p.user_id === f.pessoa ? "selected" : ""}>${esc(p.nome)}</option>`).join("")}</select>
    <label class="sr" for="fSemana">Semana</label><select id="fSemana" class="entrada" name="semana" data-filtro="1">${opcoesSemanas(f.semana, true, somaSemanas(semanaAtual(), -8), 21)}</select>
  </form>`;
    if (!d.length) return cab + filtros + `<div class="painel"><div class="vazio"><h3>Nenhuma solicitação ${f.busca || f.projeto || f.pessoa || f.semana ? "com esses filtros" : "ainda"}</h3><p>Peça horas a alguém da equipe e acompanhe a negociação aqui.</p><button class="btn prim" data-a="nova-sol">Nova solicitação</button></div></div>`;
    return cab + filtros + GRUPOS.map((g) => {
      const itens = d.filter(g.f);
      if (!itens.length) return "";
      const fechado = S2.gruposFechados[g.id];
      return `<section class="grupo grupo-${g.cor}">
      <button class="grupo-cab" data-a="grupo" data-v="${g.id}" aria-expanded="${!fechado}"><span class="seta-g${fechado ? "" : " aberta"}">${ico("seta")}</span><b>${esc(g.t)}</b><span class="mudo num">${itens.length}</span><span class="mudo num grupo-soma">${horas(itens.reduce((a, s) => a + Number(s.horas), 0))}</span></button>
      ${fechado ? "" : `<div class="rolar"><table class="tabela empilha quadro"><thead><tr><th>Pedido</th><th>Projeto</th><th>Quem pede</th><th>Quem faz</th><th>Período</th><th class="dir">Horas</th><th>Status</th></tr></thead><tbody>
      ${itens.map((s) => `<tr class="clica" data-a="abrir-sol" data-id="${esc(s.id)}" tabindex="0">
        <td class="pessoa"><b>${esc(s.descricao)}</b></td><td data-rot="Projeto"><span class="cod">${esc(s.projeto_codigo)}</span></td>
        <td data-rot="Pede">${esc(s.solicitante)}</td><td data-rot="Faz">${esc(s.executor)}</td>
        <td data-rot="Período" class="num">${esc(periodoCurto(s))}</td><td data-rot="Horas" class="num dir">${esc(rotuloHoras(s))}${s.horas_reais != null ? `<span class="mudo pequeno"> / ${horas(s.horas_reais)}</span>` : ""}</td>
        <td>${pilulaEstado(s)}</td></tr>`).join("")}
      </tbody></table></div>`}</section>`;
    }).join("");
  }
  function gavetaNovaSol(S2, gaveta2) {
    const f = S2.f, pessoas = (S2.dados.pessoas || []).filter((p) => p.user_id !== S2.ctx.user_id), projetos = (S2.dados.projetos || []).filter((p) => p.status === "ativo");
    if (!projetos.length) return gaveta2("Nova solicitação", `<div class="msg aviso">Ainda não há projetos ativos. ${S2.emp.papel === "admin" ? "Cadastre um em Projetos." : "Peça ao administrador para cadastrar um."}</div>`, `<button class="btn" data-a="fechar">Fechar</button>`);
    if (!pessoas.length) return gaveta2("Nova solicitação", `<div class="msg aviso">Você ainda é a única pessoa da empresa. ${S2.emp.papel === "admin" ? "Convide a equipe em Admin." : ""}</div>`, `<button class="btn" data-a="fechar">Fechar</button>`);
    return gaveta2(
      "Nova solicitação",
      `${msgHtml(S2)}<form data-form="solicitar" id="formSol" novalidate>
    <label class="campo"><span>Quem vai fazer</span><select class="entrada" name="executor" data-disp="1"><option value="">Escolha a pessoa</option>${pessoas.map((p) => `<option value="${esc(p.user_id)}" ${p.user_id === f.executor ? "selected" : ""}>${esc(p.nome)}${p.cargo ? " — " + esc(p.cargo) : ""}</option>`).join("")}</select></label>
    <label class="campo"><span>Projeto</span><select class="entrada" name="projeto"><option value="">Escolha o projeto</option>${projetos.map((p) => `<option value="${esc(p.id)}" ${p.id === f.projeto ? "selected" : ""}>${esc(p.codigo)} ${esc(p.nome)}</option>`).join("")}</select></label>
    ${camposPeriodo(f, "Ex.: 6 ou 2,5")}
    <label class="campo"><span>O que precisa ser feito</span><textarea class="entrada" name="descricao" rows="3" maxlength="500">${esc(f.descricao || "")}</textarea></label>
  </form>
  <div class="disp" aria-live="polite">${dispHtml(S2)}</div>`,
      `<button class="btn" data-a="fechar">Cancelar</button><button class="btn prim" type="submit" form="formSol" ${S2.ocupado ? "disabled" : ""}>${S2.ocupado ? "Enviando…" : "Enviar pedido"}</button>`,
      "larga"
    );
  }
  var MIN_DATA = () => semanaAtual();
  var MAX_DATA = () => somaDias(semanaAtual(), 7 * 26 + 4);
  function camposPeriodo(f, exemplo) {
    const modo = f.modo === "semanal" ? "semanal" : "total";
    return `<fieldset class="periodo"><legend>Período</legend>
    <div class="duas">
      <label class="campo"><span>De</span><input class="entrada" type="date" name="inicio" min="${MIN_DATA()}" max="${MAX_DATA()}" value="${esc(f.inicio || "")}" data-disp="1" required></label>
      <label class="campo"><span>Até</span><input class="entrada" type="date" name="fim" min="${esc(f.inicio || MIN_DATA())}" max="${MAX_DATA()}" value="${esc(f.fim || "")}" data-disp="1" required></label>
    </div>
    <div class="atalhos" role="group" aria-label="Atalhos de período"><button type="button" class="btn texto" data-a="periodo-rapido" data-v="0">Esta semana</button><button type="button" class="btn texto" data-a="periodo-rapido" data-v="1">Próxima semana</button><button type="button" class="btn texto" data-a="periodo-rapido" data-v="2">2 semanas</button><button type="button" class="btn texto" data-a="periodo-rapido" data-v="4">4 semanas</button></div>
  </fieldset>
  <div class="campo horas-modo"><label for="hPed">Horas</label>
    <div class="linha-campo"><input id="hPed" class="entrada" name="horas" inputmode="decimal" placeholder="${esc(modo === "semanal" ? "Ex.: 8" : exemplo)}" value="${esc(f.horas || "")}" data-disp="1">
      <div class="segmento" role="radiogroup" aria-label="Como contar as horas">
        <label><input type="radio" name="modo" value="total" data-disp="1" ${modo === "total" ? "checked" : ""}><span>no total</span></label>
        <label><input type="radio" name="modo" value="semanal" data-disp="1" ${modo === "semanal" ? "checked" : ""}><span>por semana</span></label>
      </div></div>
    <small>${modo === "semanal" ? "Cada semana do período recebe essas horas; semanas incompletas recebem a parte dos dias úteis." : "O total se reparte pelos dias úteis (segunda a sexta) do período."}</small></div>`;
  }
  function listaSemanas(semanas, emProva) {
    return `<ul class="semanas-carga">${semanas.map((x) => {
      const cap = Number(x.capacidade), usado = Number(x.rotina) + Number(x.ausencias) + Number(x.aprovadas), hp = Number(x.horas_pedido || 0), livre = Number(x.livre);
      const naoCabe = hp > 0 && hp > livre;
      const pU = cap ? Math.min(100, Math.round(usado * 100 / cap)) : 0, pP = cap ? Math.min(100 - pU, Math.round(hp * 100 / cap)) : 0;
      return `<li class="${naoCabe ? "nao-cabe" : ""}"><span class="sc-sem num">${esc(diaMes(x.semana))}</span>
      <span class="cel-barra"><i data-w="${pU}"></i>${pP ? `<em data-x="${pU}" data-w="${pP}"></em>` : ""}</span>
      <span class="sc-txt num">${hp ? `<b>${horas(hp)}</b> ${emProva ? "deste pedido" : "do pedido"} · ` : ""}${livre >= 0 ? horas(livre) + " livres" : horas(-livre) + " acima"}</span></li>`;
    }).join("")}</ul>`;
  }
  function dispHtml(S2) {
    return !S2.f.executor ? `<p class="mudo pequeno">Escolha a pessoa para ver a disponibilidade dela.</p>` : !S2.disp ? carregando : blocoDisp(S2, S2.disp);
  }
  function blocoDisp(S2, d) {
    const h = Number(String(S2.f.horas || "").replace(",", ".")) || 0, nome = esc(primeiroNome(d.nome_executor)), sem = d.semanas || [];
    const tot = Number(d.total || 0), varias = sem.length > 1;
    const quem = !h ? "" : d.decide_executor ? `<p class="disp-quem ok">${nome} decide sozinho: ${horas(tot)} está dentro do limite de ${horas(d.limite)} e cabe ${varias ? "em todas as semanas" : "na semana"}.</p>` : `<p class="disp-quem">Quem decide: <b>${esc(d.decisor)}</b>, porque ${d.passa_limite ? `${varias ? "o total " : ""}passa do limite de ${horas(d.limite)}` : varias ? "não cabe em todas as semanas" : "não cabe na semana"}.</p>`;
    const um = sem[0] || {};
    const carga = !varias ? regua({ titulo: "Semana de " + d.nome_executor, capacidade: um.capacidade, rotina: um.rotina, ausencias: um.ausencias, aprovadas: um.aprovadas, pendentes: Number(um.pendentes || 0) + Number(um.horas_pedido || 0) }) + (h ? `<p class="pequeno mudo">A parte riscada inclui este pedido (${horas(um.horas_pedido || 0)}). Pendentes não descontam até serem aprovados.</p>` : "") : `<div class="disp-cab"><b>Semanas de ${esc(d.nome_executor)}</b>${h ? `<span class="num">${horas(tot)} em ${sem.filter((x) => Number(x.horas_pedido) > 0).length} semanas</span>` : ""}</div>${listaSemanas(sem, true)}`;
    return `${carga}
    ${quem}
    ${h && d.cabe === false ? `<div class="msg aviso">Não cabe: ${varias ? `em pelo menos uma semana ${nome} não tem horas livres suficientes.` : `${nome} tem ${horas(Math.max(0, Number(um.livre)))} livres nesta semana.`}${d.proximo_inicio ? ` O próximo período com espaço é ${esc(rotuloPeriodo(d.proximo_inicio, d.proximo_fim))}.` : " Nas próximas 12 semanas também não há espaço."}</div>
      ${d.proximo_inicio ? `<button class="btn" data-a="usar-periodo" data-i="${esc(d.proximo_inicio)}" data-f="${esc(d.proximo_fim)}">Usar ${esc(rotuloPeriodo(d.proximo_inicio, d.proximo_fim))}</button>` : ""}` : ""}`;
  }
  function gavetaAusencia(S2, gaveta2) {
    const f = S2.f;
    return gaveta2("Registrar ausência", `${msgHtml(S2)}<form data-form="ausencia" id="formAus" novalidate>
    <div class="duas">
      <label class="campo"><span>Semana</span><select class="entrada" name="semana">${opcoesSemanas(f.semana || S2.semana, false, somaSemanas(semanaAtual(), -4), 20)}</select></label>
      <label class="campo"><span>Horas</span><input class="entrada" name="horas" inputmode="decimal" placeholder="Ex.: 8" value="${esc(f.horas || "")}"></label>
    </div>
    <label class="campo"><span>Tipo</span><select class="entrada" name="tipo">${Object.keys(TIPOS_AUS).map((k) => `<option value="${k}" ${k === f.tipo ? "selected" : ""}>${esc(TIPOS_AUS[k])}</option>`).join("")}</select></label>
    <label class="campo"><span>Observação (opcional)</span><input class="entrada" name="obs" maxlength="200" value="${esc(f.obs || "")}"></label>
    <p class="pequeno mudo">A ausência desconta da sua capacidade nessa semana. Quem for pedir horas suas já vê o espaço certo.</p>
  </form>`, `<button class="btn" data-a="fechar">Cancelar</button><button class="btn prim" type="submit" form="formAus" ${S2.ocupado ? "disabled" : ""}>Registrar</button>`);
  }
  function gavetaSol(S2, gaveta2) {
    const s = S2.detalhe;
    if (!s) return gaveta2("Solicitação", carregando, `<button class="btn" data-a="fechar">Fechar</button>`, "larga");
    const p = s.pode || {}, c = s.carga, ultimaCp = (s.contrapropostas || []).filter((x) => x.resposta === "pendente").slice(-1)[0];
    const acao2 = S2.acaoDet;
    let decisao = "";
    if (p.responder && ultimaCp) {
      decisao = `<div class="decisao"><h3>${esc(ultimaCp.autor)} propôs outra coisa</h3>
      <p><b class="num">${esc(rotuloHoras(ultimaCp))}</b> em <b>${esc(periodoCurto(ultimaCp))}</b>, em vez de ${esc(rotuloHoras(s))} em ${esc(periodoCurto(s))}.</p>
      ${ultimaCp.mensagem ? `<blockquote>${esc(ultimaCp.mensagem)}</blockquote>` : ""}
      <p class="pequeno mudo">${ultimaCp.autor_papel === "chefe" ? "Vem do chefe direto: se você aceitar, o pedido fica aprovado." : "Vem de quem vai fazer: se você aceitar e couber no limite dessa pessoa, fica aprovado; senão vai para o chefe direto."}</p>
      <div class="acoes"><button class="btn prim" data-a="cp-aceitar">Aceitar</button><button class="btn" data-a="cp-recusar">Manter o pedido original</button></div></div>`;
    } else if (acao2 === "recusar") {
      decisao = `<form class="decisao" data-form="recusar" novalidate><h3>Recusar</h3>
      <label class="campo"><span>Motivo (obrigatório)</span><textarea class="entrada" name="motivo" rows="2" maxlength="500" autofocus></textarea></label>
      <div class="acoes"><button class="btn perigo">Recusar pedido</button><button type="button" class="btn texto" data-a="acao-det" data-v="">Voltar</button></div></form>`;
    } else if (acao2 === "contrapropor") {
      decisao = `<form class="decisao" data-form="contrapropor" novalidate><h3>Contrapropor</h3>
      ${camposPeriodo(S2.fcp || {
        inicio: s.inicio >= semanaAtual() ? s.inicio : hojeIso(),
        fim: s.fim >= semanaAtual() ? s.fim : hojeIso(),
        modo: s.modo,
        horas: String(s.modo === "semanal" ? s.horas_semana : s.horas).replace(".", ",")
      }, "Ex.: 6")}
      <label class="campo"><span>Mensagem</span><textarea class="entrada" name="mensagem" rows="2" maxlength="500" placeholder="Ex.: Essa semana estou cheio; na próxima consigo."></textarea></label>
      <div class="acoes"><button class="btn prim">Enviar contraproposta</button><button type="button" class="btn texto" data-a="acao-det" data-v="">Voltar</button></div></form>`;
    } else if (p.aprovar || p.recusar || p.contrapropor) {
      decisao = `<div class="decisao">
      ${p.aprovar ? `<form data-form="aprovar" novalidate>${p.precisa_justificativa ? `<div class="msg aviso">Aprovar passa da capacidade de ${esc(s.executor)} ${(s.semanas || []).length > 1 ? "em pelo menos uma semana" : "nesta semana"}. Precisa de uma justificativa.</div>
        <label class="campo"><span>Justificativa (obrigatória)</span><textarea class="entrada" name="justificativa" rows="2" maxlength="500"></textarea></label>` : ""}
        <div class="acoes"><button class="btn prim">Aprovar ${horas(s.horas)}</button>${p.contrapropor ? `<button type="button" class="btn" data-a="acao-det" data-v="contrapropor">Contrapropor</button>` : ""}${p.recusar ? `<button type="button" class="btn perigo" data-a="acao-det" data-v="recusar">Recusar</button>` : ""}</div></form>` : `${s.decisor_id && s.decisor_id !== S2.ctx.user_id ? `<p class="pequeno mudo">Quem aprova é ${esc(s.decisor)}: ${p.passa_limite ? `o total (${horas(s.horas)}) passa do seu limite de ${horas(s.limite)}` : "o pedido não cabe nas suas semanas"}. Você ainda pode contrapropor ou recusar.</p>` : ""}
        <div class="acoes">${p.contrapropor ? `<button class="btn" data-a="acao-det" data-v="contrapropor">Contrapropor</button>` : ""}${p.recusar ? `<button class="btn perigo" data-a="acao-det" data-v="recusar">Recusar</button>` : ""}</div>`}
    </div>`;
    }
    if (p.horas_reais) {
      decisao += `<form class="decisao" data-form="horas-reais" novalidate><h3>Horas reais</h3>
      <div class="linha-campo"><label class="campo"><span>Quantas horas você usou de fato?</span><input class="entrada" name="horas" inputmode="decimal" value="${s.horas_reais != null ? esc(String(s.horas_reais).replace(".", ",")) : ""}"></label><button class="btn prim">${s.horas_reais != null ? "Atualizar" : "Registrar"}</button></div></form>`;
    }
    const linhaTempo = [
      ...(s.historico || []).map((h) => ({ em: h.em, f: fraseHistorico(h) })).filter((x) => x.f).map((x) => ({ em: x.em, html: `<span class="ev-txt">${esc(x.f)}</span>` })),
      ...(s.contrapropostas || []).map((x) => ({ em: x.criado_em, html: `<span class="ev-txt"><b>${esc(x.autor)}</b> contrapropôs ${esc(rotuloHoras(x))} em ${esc(periodoCurto(x))}${x.mensagem ? `: “${esc(x.mensagem)}”` : ""} <span class="pilula ${x.resposta === "aceita" ? "ok" : x.resposta === "recusada" ? "erro" : "info"}">${esc({ pendente: "Esperando resposta", aceita: "Aceita", recusada: "Não aceita" }[x.resposta])}</span></span>` })),
      ...(s.comentarios || []).map((x) => ({ em: x.criado_em, html: `<div class="balao${x.meu ? " meu" : ""}"><b>${esc(x.autor)}</b><p>${esc(x.texto)}</p></div>`, comentario: true }))
    ].sort((a, b) => String(a.em).localeCompare(String(b.em)));
    return gaveta2(
      s.projeto_codigo + " · " + s.descricao,
      `${msgHtml(S2)}
    <div class="det-topo">${pilulaEstado(s)}<span class="mudo pequeno">Criada ${esc(haQuanto(s.criado_em))}</span></div>
    <dl class="det-dados">
      <div><dt>Quem pede</dt><dd>${esc(s.solicitante)}</dd></div><div><dt>Quem faz</dt><dd>${esc(s.executor)}</dd></div>
      <div><dt>Período</dt><dd>${esc(periodoCurto(s))}${Number(s.n_semanas) > 1 ? ` <span class="mudo">(${esc(s.n_semanas)} semanas)</span>` : ""}</dd></div><div><dt>Horas</dt><dd class="num">${esc(rotuloHoras(s))}${s.horas_reais != null ? ` <span class="mudo">(real ${horas(s.horas_reais)})</span>` : ""}</dd></div>
      <div><dt>Projeto</dt><dd>${esc(s.projeto_codigo)} ${esc(s.projeto)}</dd></div>
      ${s.aprovado_por ? `<div><dt>${s.estado === "rejeitada" ? "Recusado por" : "Aprovado por"}</dt><dd>${esc(s.aprovado_por)}</dd></div>` : s.estado === "pendente" ? `<div><dt>Quem decide</dt><dd>${esc(s.decisor)}</dd></div>` : ""}
    </dl>
    ${s.justificativa ? `<p class="pequeno"><b>Justificativa:</b> ${esc(s.justificativa)}</p>` : ""}${s.motivo_rejeicao ? `<p class="pequeno"><b>Motivo da recusa:</b> ${esc(s.motivo_rejeicao)}</p>` : ""}
    <div class="det-carga">${(s.semanas || []).length > 1 ? `<div class="disp-cab"><b>Semanas de ${esc(s.executor)}</b></div>${listaSemanas(s.semanas, s.estado === "pendente" || s.estado === "contraproposta")}` : regua({ titulo: "Semana de " + s.executor, capacidade: c.capacidade, rotina: c.rotina, ausencias: c.ausencias, aprovadas: c.aprovadas, pendentes: c.pendentes })}</div>
    ${decisao}
    <h3 class="det-titulo">Negociação</h3>
    <div class="linha-tempo">${linhaTempo.map((x) => `<div class="ev${x.comentario ? " ev-com" : ""}"><span class="ev-quando num">${esc(dataHora(x.em))}</span>${x.html}</div>`).join("")}</div>
    <form class="comentar" data-form="comentar" novalidate><label class="sr" for="txtCom">Comentário</label><textarea id="txtCom" class="entrada" name="texto" rows="2" maxlength="1000" placeholder="Escreva para combinar os detalhes"></textarea><button class="btn">Comentar</button></form>`,
      `${p.cancelar ? `<button class="btn perigo" data-a="cancelar-sol">Cancelar pedido</button>` : ""}<button class="btn" data-a="fechar">Fechar</button>`,
      "larga"
    );
  }
  function fraseHistorico(h) {
    if (h.acao === "INSERT") return h.ator + " criou o pedido";
    const de = h.estado_antes, para = h.estado_depois;
    if (de === para) return para === "aprovada" ? h.ator + " registrou as horas reais" : h.ator + " atualizou o pedido";
    if (para === "contraproposta") return null;
    if (de === "contraproposta" && para === "aprovada") return h.ator + " aceitou a contraproposta e o pedido ficou aprovado";
    if (de === "contraproposta" && para === "pendente") return h.ator + " respondeu a contraproposta; o pedido voltou a esperar decisão";
    if (para === "aprovada") return h.ator + " aprovou";
    if (para === "rejeitada") return h.ator + " recusou";
    if (para === "cancelada") return h.ator + " cancelou";
    if (para === "pendente") return "Voltou a esperar decisão";
    return h.ator + " mudou o pedido";
  }
  function telaCaixa(S2) {
    const d = S2.dados.caixa;
    const cab = `<div class="cabeca"><div><h1>Caixa de aprovação</h1><p>O que espera uma resposta sua.</p></div></div>${msgHtml(S2)}`;
    if (!d) return cab + carregando;
    if (!d.length) return cab + `<div class="painel"><div class="vazio"><h3>Nada esperando você</h3><p>Quando alguém pedir horas suas, ou o pedido de alguém da sua equipe precisar da sua aprovação, aparece aqui.</p></div></div>`;
    const blocos = [
      ["decidir", "Para você decidir"],
      ["responder", "Contrapropostas para responder"],
      ["acompanhar", "Pedidos para você que estão com o chefe"]
    ];
    return cab + blocos.map(([k, t]) => {
      const itens = d.filter((x) => x.motivo_caixa === k);
      if (!itens.length) return "";
      return `<div class="painel"><div class="painel-cab"><h3>${esc(t)}</h3><span class="mudo pequeno">${itens.length}</span></div><ul class="lista-pedidos">
      ${itens.map((s) => `<li class="pedido clica" data-a="abrir-sol" data-id="${esc(s.id)}" tabindex="0"><div><b>${esc(s.projeto_codigo)}</b> ${esc(s.descricao)}
        <span class="mudo pequeno">${s.solicitante_id === S2.ctx.user_id ? "Você pediu a " + esc(s.executor) : esc(s.solicitante) + (s.executor_id === S2.ctx.user_id ? " pede a você" : " pede a " + esc(s.executor))} · ${esc(periodoCurto(s))}</span></div>
        <span class="num">${esc(rotuloHoras(s))}</span>${pilulaEstado(s)}</li>`).join("")}</ul></div>`;
    }).join("");
  }
  function telaProjetos(S2) {
    const d = S2.dados.projetos, admin = S2.emp.papel === "admin";
    const cab = `<div class="cabeca"><div><h1>Projetos</h1><p>Todo pedido de horas aponta para um projeto.${admin ? "" : " Quem cadastra é o administrador."}</p></div>${admin ? `<button class="btn prim" data-a="novo-projeto">${ico("mais")}Novo projeto</button>` : ""}</div>${msgHtml(S2)}`;
    if (!d) return cab + carregando;
    if (!d.length) return cab + `<div class="painel"><div class="vazio"><h3>Nenhum projeto ainda</h3><p>${admin ? "Cadastre o primeiro para a equipe começar a pedir horas." : "Peça ao administrador para cadastrar os projetos."}</p>${admin ? `<button class="btn prim" data-a="novo-projeto">Novo projeto</button>` : ""}</div></div>`;
    return cab + `<div class="painel"><div class="rolar"><table class="tabela empilha"><thead><tr><th>Código</th><th>Projeto</th><th>Prioridade</th><th>Responsável</th><th>Situação</th><th class="dir">Aprovadas</th><th class="dir">Reais</th><th class="dir">Em aberto</th></tr></thead><tbody>
  ${d.map((p) => `<tr ${admin ? `class="clica" data-a="editar-projeto" data-id="${esc(p.id)}" tabindex="0"` : ""}><td><span class="cod">${esc(p.codigo)}</span></td><td class="pessoa"><b>${esc(p.nome)}</b></td>
    <td data-rot="Prioridade">${pilulaPrioridade(p.prioridade)}</td><td data-rot="Responsável">${esc(p.responsavel || "—")}</td>
    <td data-rot="Situação">${p.status === "ativo" ? `<span class="pilula ok">Ativo</span>` : `<span class="pilula">${esc(SITUACOES[p.status])}</span>`}</td>
    <td data-rot="Aprovadas" class="num dir">${horas(p.horas_aprovadas)}</td><td data-rot="Reais" class="num dir">${horas(p.horas_reais)}</td><td data-rot="Em aberto" class="num dir">${esc(p.pendentes)}</td></tr>`).join("")}
  </tbody></table></div></div>`;
  }
  function gavetaProjeto(S2, gaveta2) {
    const p = (S2.dados.projetos || []).find((x) => x.id === S2.editando) || { prioridade: "media", status: "ativo" }, f = S2.f;
    const v = (k) => f[k] != null ? f[k] : p[k] || "";
    return gaveta2(p.id ? "Editar projeto" : "Novo projeto", `${msgHtml(S2)}<form data-form="projeto" id="formProj" novalidate>
    <input type="hidden" name="id" value="${esc(p.id || "")}">
    <div class="duas"><label class="campo"><span>Código</span><input class="entrada" name="codigo" maxlength="20" placeholder="Ex.: ERP-01" value="${esc(v("codigo"))}"></label>
    <label class="campo"><span>Prioridade</span><select class="entrada" name="prioridade">${Object.keys(PRIORIDADES).map((k) => `<option value="${k}" ${k === v("prioridade") ? "selected" : ""}>${esc(PRIORIDADES[k])}</option>`).join("")}</select></label></div>
    <label class="campo"><span>Nome</span><input class="entrada" name="nome" maxlength="120" value="${esc(v("nome"))}"></label>
    <div class="duas"><label class="campo"><span>Responsável</span><select class="entrada" name="responsavel"><option value="">Ninguém</option>${(S2.dados.pessoas || []).map((x) => `<option value="${esc(x.user_id)}" ${x.user_id === v("responsavel_id") ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</select></label>
    <label class="campo"><span>Situação</span><select class="entrada" name="status">${Object.keys(SITUACOES).map((k) => `<option value="${k}" ${k === v("status") ? "selected" : ""}>${esc(SITUACOES[k])}</option>`).join("")}</select><small>Só projetos ativos recebem pedidos novos.</small></label></div>
  </form>`, `<button class="btn" data-a="fechar">Cancelar</button><button class="btn prim" type="submit" form="formProj" ${S2.ocupado ? "disabled" : ""}>Salvar</button>`);
  }
  function telaEquipe(S2) {
    const c = S2.dados.carga, pn = S2.dados.painel;
    const cab = `<div class="cabeca"><div><h1>Equipe</h1><p>Carga de quem está abaixo de você${S2.emp.papel === "admin" ? " (como admin, toda a empresa)" : ""}.</p></div></div>${msgHtml(S2)}`;
    if (!c || !pn) return cab + carregando;
    const pctReal = Number(pn.planejado_com_real_4s) > 0 ? Math.round(Number(pn.real_4s) * 100 / Number(pn.planejado_com_real_4s)) : null;
    const painel = `<dl class="painel indicadores">
    <div><dt>Esperando você</dt><dd class="num">${esc(pn.esperando_voce)}</dd><a class="pequeno" href="#/aprovacao">Abrir a caixa</a></div>
    <div><dt>Pedidos em aberto na equipe</dt><dd class="num">${esc(pn.pendentes_equipe)}</dd></div>
    <div><dt>Acima de 100% (4 semanas)</dt><dd class="num${pn.acima.length ? " excesso" : ""}">${esc(pn.acima.length)}</dd><span class="pequeno mudo">${pn.acima.length === 1 ? "pessoa-semana" : "pessoas-semana"}</span></div>
    <div><dt>Real × planejado (4 semanas)</dt><dd class="num">${pctReal == null ? "—" : pctReal + "%"}</dd><span class="pequeno mudo">${horas(pn.real_4s)} de ${horas(pn.planejado_com_real_4s)}${Number(pn.sem_real_4s) ? `; ${esc(pn.sem_real_4s)} sem horas reais` : ""}</span></div>
  </dl>`;
    const alerta = pn.acima.length ? `<div class="painel alerta"><div class="painel-cab"><h3>Acima da capacidade</h3></div><ul class="lista-simples">${pn.acima.map((a) => `<li><span><b>${esc(a.nome)}</b> <span class="mudo">semana de ${esc(diaMes(a.semana))}</span></span><span class="num excesso">${esc(a.pct)}% <span class="mudo pequeno">(${horas(a.usado)} de ${horas(a.capacidade)})</span></span></li>`).join("")}</ul></div>` : "";
    const grade = `<div class="painel"><div class="painel-cab"><h3>Carga por semana</h3>
    <div class="semana-nav"><button class="icobtn" data-a="carga-semanas" data-v="-4" aria-label="Semanas anteriores">${ico("seta")}</button><button class="btn texto" data-a="carga-semanas" data-v="0">Hoje</button><button class="icobtn gira" data-a="carga-semanas" data-v="4" aria-label="Próximas semanas">${ico("seta")}</button></div></div>
    <div class="rolar"><table class="tabela carga"><thead><tr><th>Pessoa</th>${c.semanas.map((w) => `<th class="num${w === semanaAtual() ? " hoje" : ""}">${esc(diaMes(w))}</th>`).join("")}</tr></thead><tbody>
    ${c.pessoas.map((p) => `<tr><td class="pessoa"><b>${esc(p.nome)}</b><span>${esc(p.cargo || "")}</span></td>${p.semanas.map((x, i) => celulaCarga(x, c.semanas[i])).join("")}</tr>`).join("")}
    </tbody></table></div>
    <div class="painel-corpo pequeno mudo legenda-carga"><span><i class="cel-ok"></i>Até 85%</span><span><i class="cel-cheio"></i>De 85% a 100%</span><span><i class="cel-excesso"></i>Acima de 100%</span><span><i class="seg-pendente"></i>Pendentes (não contam)</span></div></div>`;
    return cab + painel + alerta + grade;
  }
  function celulaCarga(x, semana) {
    const cap = Number(x.capacidade), usado = Number(x.rotina) + Number(x.ausencias) + Number(x.aprovadas), pend = Number(x.pendentes);
    if (!cap) return `<td class="mudo">—</td>`;
    const pct = Math.round(usado * 100 / cap), cls = pct > 100 ? "cel-excesso" : pct >= 85 ? "cel-cheio" : "cel-ok";
    return `<td class="cel ${cls}" title="${esc(horas(usado))} de ${esc(horas(cap))}${pend ? ", mais " + esc(horas(pend)) + " pendentes" : ""}">
    <span class="cel-pct num">${pct}%</span><span class="cel-barra"><i data-w="${Math.min(100, pct)}"></i>${pend ? `<em data-w="${Math.min(100, Math.round(pend * 100 / cap))}"></em>` : ""}</span></td>`;
  }
  function painelAvisos(S2) {
    const d = S2.avisos;
    if (!S2.avisosAbertos) return "";
    return `<div class="avisos" role="dialog" aria-label="Avisos"><div class="avisos-cab"><b>Avisos</b>${d && d.nao_lidas ? `<button class="btn texto" data-a="avisos-lidos">Marcar todos como lidos</button>` : ""}</div>
    ${!d ? carregando : !d.itens.length ? `<p class="mudo avisos-vazio">Nenhum aviso ainda.</p>` : `<ul>${d.itens.map((a) => `<li class="${a.lida ? "" : "nova"}"><button data-a="aviso" data-id="${esc(a.id)}" data-sol="${esc(a.solicitacao_id || "")}"><span>${esc(a.texto)}</span><span class="mudo pequeno">${esc(haQuanto(a.criado_em))}</span></button></li>`).join("")}</ul>`}</div>`;
  }

  // src/telas.js
  var semanaCurta = (iso) => iso ? diaMes(iso) : "";
  var MICROSOFT_ATIVO = false;
  var PAPEIS = { colaborador: "Colaborador", gestor: "Gestor", admin: "Administrador" };
  var nomePapel = (p) => PAPEIS[p] || p;
  var PRODUTO = "Saus360 Equipe";
  var marca = (sufixo) => `<span class="marca">${marcaSaus("escuro", "#1C2733")}<span>Saus360 <em>${esc(sufixo || PRODUTO.slice(8))}</em></span></span>`;
  var mensagem = (S2) => S2.msg ? `<div class="msg ${esc(S2.msg.tipo)}" role="${S2.msg.tipo === "erro" ? "alert" : "status"}">${esc(S2.msg.texto)}</div>` : "";
  var ocupado = (S2, txt, padrao) => S2.ocupado ? `${esc(txt)}…` : esc(padrao);
  function porta(S2, miolo2) {
    const ex = regua({ titulo: "Marina Alves, analista de processos", capacidade: 40, rotina: 8, ausencias: 4, aprovadas: 14, pendentes: 6 });
    return `<div class="porta">
  <aside class="porta-lado">
    ${marca()}
    <div><p class="porta-tese">Quem tem horas livres esta semana?</p>
    <p>Cada pessoa tem uma capacidade semanal. Quem precisa de ajuda vê a disponibilidade, pede as horas e a própria pessoa ou o chefe direto aprova. Tudo fica registrado.</p></div>
    <div class="porta-exemplo">${ex}</div>
    <p class="porta-rodape">Saus360 Equipe, versão piloto.</p>
  </aside>
  <main class="porta-form"><div class="cartao">${miolo2}</div></main>
</div>`;
  }
  function campoSenha(nome, rotulo, auto, valor, comRegras) {
    const r = regrasSenha(valor), f = forcaSenha(valor);
    return `<label class="campo"><span>${esc(rotulo)}</span><input class="entrada" type="password" name="${nome}" autocomplete="${auto}" required maxlength="200" value="${esc(valor || "")}" data-senha="${comRegras ? 1 : 0}"></label>
  ${comRegras ? `<div class="forca" data-n="${f}" aria-hidden="true"><i></i><i></i><i></i></div>
  <ul class="regras" aria-live="polite"><li class="${r.tamanho ? "ok" : ""}">Pelo menos 10 caracteres</li><li class="${r.letra ? "ok" : ""}">Letras</li><li class="${r.numero ? "ok" : ""}">Números</li></ul>` : ""}`;
  }
  function telaEntrar(S2) {
    return porta(S2, `<h1>Entrar</h1><p class="mudo">Use o e-mail cadastrado na sua empresa.</p>${mensagem(S2)}
  <form data-form="entrar" novalidate>
    <label class="campo"><span>E-mail</span><input class="entrada" type="email" name="email" autocomplete="username" required maxlength="254" value="${esc(S2.f.email || "")}"></label>
    ${campoSenha("senha", "Senha", "current-password", "", false)}
    <button class="btn prim cheio" ${S2.ocupado ? "disabled" : ""}>${ocupado(S2, "Entrando", "Entrar")}</button>
  </form>
  <p class="acoes"><button type="button" class="btn texto" data-a="ir" data-v="esqueci">Esqueci a senha</button></p>
  ${MICROSOFT_ATIVO ? `<div class="ou">ou</div><button type="button" class="btn cheio" data-a="microsoft">Entrar com Microsoft</button>` : ""}
  <div class="rodape">Sua empresa ainda não usa o Saus360 Equipe? <button type="button" class="btn texto" data-a="ir" data-v="criar">Criar conta</button></div>`);
  }
  function telaCriar(S2) {
    return porta(S2, `<h1>Criar conta</h1><p class="mudo">Depois de confirmar o e-mail, você cadastra a sua empresa. Para entrar numa empresa que já usa o Saus360 Equipe, peça um convite ao administrador.</p>${mensagem(S2)}
  <form data-form="criar" novalidate>
    <label class="campo"><span>Seu nome</span><input class="entrada" name="nome" autocomplete="name" required maxlength="120" value="${esc(S2.f.nome || "")}"></label>
    <label class="campo"><span>E-mail de trabalho</span><input class="entrada" type="email" name="email" autocomplete="email" required maxlength="254" value="${esc(S2.f.email || "")}"></label>
    ${campoSenha("senha", "Senha", "new-password", S2.f.senha, true)}
    ${campoSenha("senha2", "Repita a senha", "new-password", "", false)}
    <button class="btn prim cheio" ${S2.ocupado ? "disabled" : ""}>${ocupado(S2, "Criando", "Criar conta")}</button>
  </form>
  <div class="rodape">Já tem conta? <button type="button" class="btn texto" data-a="ir" data-v="entrar">Entrar</button></div>`);
  }
  function telaConfirme(S2) {
    const espera = Math.max(0, Math.ceil(((S2.reenvioAte || 0) - Date.now()) / 1e3));
    return porta(S2, `<h1>Confirme seu e-mail</h1>
  <p class="mudo">Enviamos um link para <b>${esc(S2.f.email || "")}</b>. Abra o link para ativar a conta. Se não aparecer em alguns minutos, olhe também no spam.</p>${mensagem(S2)}
  <form data-form="codigo" novalidate>
    <label class="campo"><span>Recebeu um código de 6 dígitos?</span><input class="entrada codigo" name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="000000"></label>
    <button class="btn prim cheio" ${S2.ocupado ? "disabled" : ""}>${ocupado(S2, "Confirmando", "Confirmar código")}</button>
  </form>
  <p class="acoes"><button type="button" class="btn texto" data-a="reenviar" data-espera="${espera}" ${espera ? "disabled" : ""}>${espera ? `Reenviar em ${espera} s` : "Reenviar e-mail"}</button>
  <button type="button" class="btn texto" data-a="ir" data-v="criar">Errei o e-mail</button></p>
  <div class="rodape">Se esse e-mail já tem conta, <button type="button" class="btn texto" data-a="ir" data-v="entrar">entre</button> ou <button type="button" class="btn texto" data-a="ir" data-v="esqueci">crie uma nova senha</button>.</div>`);
  }
  function telaEsqueci(S2) {
    return porta(S2, `<h1>Criar nova senha</h1><p class="mudo">Informe seu e-mail. Se houver uma conta com ele, mandamos um link para criar uma senha nova.</p>${mensagem(S2)}
  ${S2.enviado ? "" : `<form data-form="esqueci" novalidate>
    <label class="campo"><span>E-mail</span><input class="entrada" type="email" name="email" autocomplete="username" required maxlength="254" value="${esc(S2.f.email || "")}"></label>
    <button class="btn prim cheio" ${S2.ocupado ? "disabled" : ""}>${ocupado(S2, "Enviando", "Enviar link")}</button>
  </form>`}
  <div class="rodape"><button type="button" class="btn texto" data-a="ir" data-v="entrar">Voltar para entrar</button></div>`);
  }
  function telaNovaSenha(S2) {
    return porta(S2, `<h1>Nova senha</h1><p class="mudo">Escolha a senha que você vai usar a partir de agora.</p>${mensagem(S2)}
  <form data-form="nova-senha" novalidate>
    ${campoSenha("senha", "Nova senha", "new-password", S2.f.senha, true)}
    ${campoSenha("senha2", "Repita a senha", "new-password", "", false)}
    <button class="btn prim cheio" ${S2.ocupado ? "disabled" : ""}>${ocupado(S2, "Salvando", "Salvar e entrar")}</button>
  </form>`);
  }
  function telaConvite(S2) {
    const cv = (S2.ctx && S2.ctx.convites || [])[0];
    if (!cv) return porta(S2, `<h1>Convite</h1>${mensagem(S2)}<div class="msg aviso">Este convite não vale mais: ele venceu ou foi cancelado. Peça um novo ao administrador da empresa.</div>
    <button class="btn cheio" data-a="sair">Voltar para entrar</button>`);
    return porta(S2, `<h1>Você foi convidado</h1>
  <p class="mudo">Para entrar em <b>${esc(cv.empresa)}</b> como ${esc(nomePapel(cv.papel).toLowerCase())}, confirme seu nome e crie a senha.</p>${mensagem(S2)}
  <form data-form="aceitar-convite" novalidate>
    <input type="hidden" name="convite" value="${esc(cv.id)}">
    <label class="campo"><span>Seu nome</span><input class="entrada" name="nome" autocomplete="name" required maxlength="120" value="${esc(S2.f.nome != null ? S2.f.nome : cv.nome)}"></label>
    ${campoSenha("senha", "Senha", "new-password", S2.f.senha, true)}
    ${campoSenha("senha2", "Repita a senha", "new-password", "", false)}
    <button class="btn prim cheio" ${S2.ocupado ? "disabled" : ""}>${ocupado(S2, "Entrando", "Criar senha e entrar")}</button>
  </form>`);
  }
  function telaMfaVerificar(S2) {
    return porta(S2, `<h1>Verificação em duas etapas</h1><p class="mudo">Abra o app autenticador no celular (Google ou Microsoft Authenticator) e digite os 6 números que aparecem em "Saus360 Equipe". O código não chega por e-mail.</p>${mensagem(S2)}
  <form data-form="mfa-verificar" novalidate>
    <label class="campo"><span>Código</span><input class="entrada codigo" name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" autofocus></label>
    <button class="btn prim cheio" ${S2.ocupado ? "disabled" : ""}>${ocupado(S2, "Conferindo", "Confirmar")}</button>
  </form>
  <div class="rodape">Perdeu o celular? Peça ao administrador da empresa para falar com a Saus360. <button type="button" class="btn texto" data-a="sair">Sair</button></div>`);
  }
  function qrSeguro(q) {
    const t = String(q || "").trim();
    if (/^<svg[\s>]/i.test(t) || /^<\?xml/i.test(t)) return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(t);
    const m = /^data:image\/svg\+xml;(?:charset=)?utf-?8,(.*)$/is.exec(t);
    if (m) return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(/^%3Csvg/i.test(m[1]) ? decodeURIComponent(m[1]) : m[1]);
    return t;
  }
  function blocoQr(S2) {
    if (!S2.fator) return `<p class="mudo">Gerando o código…</p>`;
    return `<div class="qr"><img src="${esc(qrSeguro(S2.fator.qr))}" alt="Código QR para o app autenticador"><div><b>Não consegue ler?</b><p class="pequeno mudo">Digite esta chave no app:</p><code>${esc(S2.fator.segredo)}</code></div></div>`;
  }
  function telaMfaAtivar(S2, obrigatoria) {
    return porta(S2, `<h1>Ative a verificação em duas etapas</h1>
  <p class="mudo">${obrigatoria ? "É obrigatória para administradores: eles mexem em pessoas e permissões, e o código no celular protege a empresa mesmo se a senha vazar." : "Além da senha, o Saus360 Equipe vai pedir um código do seu celular."}</p>${mensagem(S2)}
  <div class="msg info">O código não chega por e-mail nem por SMS: ele aparece no app autenticador do seu celular e muda a cada 30 segundos.</div>
  <p class="pequeno"><b>1.</b> Instale no celular o Google Authenticator ou o Microsoft Authenticator (grátis na Play Store e na App Store). No app, toque em "+" e leia este código QR.</p>
  ${blocoQr(S2)}
  <p class="pequeno"><b>2.</b> O app passa a mostrar "Saus360 Equipe" com 6 números. Digite esses números aqui.</p>
  <form data-form="mfa-ativar" novalidate>
    <label class="campo"><span class="sr">Código</span><input class="entrada codigo" name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000"></label>
    <button class="btn prim cheio" ${S2.ocupado || !S2.fator ? "disabled" : ""}>${ocupado(S2, "Ativando", "Ativar")}</button>
  </form>
  <div class="rodape"><button type="button" class="btn texto" data-a="sair">Sair</button></div>`);
  }
  function telaSemEmpresa(S2) {
    const cvs = S2.ctx && S2.ctx.convites || [];
    return porta(S2, `<h1>${cvs.length ? "Convites para você" : "Cadastre sua empresa"}</h1>${mensagem(S2)}
  ${cvs.map((c) => `<div class="painel"><div class="painel-corpo"><b>${esc(c.empresa)}</b><p class="mudo pequeno">Como ${esc(nomePapel(c.papel).toLowerCase())}. Vale até ${esc(data(c.expira_em))}.</p>
    <p class="acoes" ><button class="btn prim" data-a="aceitar" data-id="${esc(c.id)}">Entrar nesta empresa</button></p></div></div>`).join("")}
  ${cvs.length ? `<div class="ou">ou</div>` : `<p class="mudo">Você ainda não faz parte de nenhuma empresa. Cadastre a sua e convide a equipe. Para entrar numa empresa que já usa o Saus360 Equipe, peça um convite ao administrador.</p><br>`}
  <form data-form="criar-empresa" novalidate>
    <label class="campo"><span>Nome da empresa</span><input class="entrada" name="empresa" required maxlength="120" value="${esc(S2.f.empresa || "")}"></label>
    <label class="campo"><span>Seu nome</span><input class="entrada" name="nome" required maxlength="120" value="${esc(S2.f.nome || S2.nomeConta || "")}"></label>
    <button class="btn ${cvs.length ? "" : "prim"} cheio" ${S2.ocupado ? "disabled" : ""}>${ocupado(S2, "Cadastrando", "Cadastrar empresa")}</button>
  </form>
  <p class="pequeno mudo">A empresa começa com 30 dias de teste e até 15 pessoas.</p>
  <div class="rodape"><button type="button" class="btn texto" data-a="sair">Sair</button></div>`);
  }
  var NAV = [
    { r: "semana", t: "Minha semana", i: "semana" },
    { r: "solicitacoes", t: "Solicitações", i: "lista" },
    { r: "aprovacao", t: "Caixa de aprovação", i: "caixa", conta: "caixa" },
    { r: "equipe", t: "Equipe", i: "equipe", papel: ["gestor", "admin"] },
    { r: "projetos", t: "Projetos", i: "projetos" },
    { r: "auditoria", t: "Auditoria", i: "auditoria", papel: ["admin"] },
    { r: "admin", t: "Admin", i: "admin", papel: ["admin"] }
  ];
  function navVisivel(S2) {
    const papel = S2.emp && S2.emp.papel;
    return NAV.filter((n) => !n.papel || n.papel.includes(papel));
  }
  function shell(S2, miolo2) {
    const emp = S2.emp, emps = S2.ctx.empresas || [], raiz = S2.rota.split("/")[0];
    const iniciais = (emp && emp.nome_membro || S2.ctx.email || "?").trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
    return `<div class="app">
  <aside class="lateral${S2.menu ? " aberta" : ""}" aria-label="Menu">
    ${marca()}
    <nav class="nav">
      ${navVisivel(S2).map((n) => `<a href="#/${n.r}" ${raiz === n.r ? 'aria-current="page"' : ""}>${ico(n.i)}<span>${esc(n.t)}</span>${n.conta && S2.contaCaixa ? `<span class="conta num">${esc(S2.contaCaixa)}</span>` : ""}</a>`).join("")}
      ${S2.ctx.super ? `<p class="nav-titulo">Saus360</p><a href="#/saus360" ${raiz === "saus360" ? 'aria-current="page"' : ""}>${ico("saus")}<span>Empresas e planos</span></a>` : ""}
    </nav>
    <div class="lateral-pe"><b>${esc(emp ? emp.nome_membro : S2.ctx.email)}</b>${esc(emp ? nomePapel(emp.papel) : "")}</div>
  </aside>
  <div>
    <header class="topo">
      <button class="icobtn so-celular" data-a="menu" aria-label="Abrir menu">${ico("menu")}</button>
      <div class="empresa">${emps.length > 1 ? `<label class="sr" for="trocaEmp">Empresa</label><select id="trocaEmp" class="entrada" data-a="trocar-empresa">${emps.map((e) => `<option value="${esc(e.id)}" ${emp && e.id === emp.id ? "selected" : ""}>${esc(e.nome)}</option>`).join("")}</select>` : esc(emp ? emp.nome : "")}</div>
      <div class="topo-dir">
        <div class="sino-caixa"><button class="icobtn sino" data-a="avisos" aria-label="Avisos${S2.avisos && S2.avisos.nao_lidas ? ": " + S2.avisos.nao_lidas + " novos" : ""}" aria-expanded="${!!S2.avisosAbertos}">${ico("sino")}${S2.avisos && S2.avisos.nao_lidas ? `<span class="bolinha num">${S2.avisos.nao_lidas > 9 ? "9+" : S2.avisos.nao_lidas}</span>` : ""}</button>${painelAvisos(S2)}</div>
        <a class="icobtn" href="#/conta" aria-label="Minha conta" title="Minha conta"><span class="avatar">${esc(iniciais)}</span></a>
        <button class="icobtn" data-a="sair" aria-label="Sair" title="Sair">${ico("sair")}</button>
      </div>
    </header>
    <main class="conteudo" id="conteudo">${miolo2}</main>
  </div>
  ${S2.menu ? `<div class="veu so-celular" data-a="menu"></div>` : ""}
</div>`;
  }
  function telaModuloOff(S2) {
    return `<div class="cabeca"><div><h1>${esc(S2.emp.nome)}</h1></div></div>
  <div class="painel"><div class="vazio"><h3>O Saus360 Equipe está desativado para esta empresa</h3><p>${S2.emp.valido_ate ? `O período ${S2.emp.plano === "teste" ? "de teste" : "contratado"} terminou em ${esc(data(S2.emp.valido_ate))}. ` : ""}Fale com a Saus360 para reativar.</p></div></div>`;
  }
  var abasAdmin = (S2) => `<nav class="abas">${[["usuarios", "Pessoas"], ["config", "Configurações"], ["logins", "Registro de logins"]].map(([r, t]) => `<a href="#/admin/${r}" ${S2.rota === "admin/" + r || r === "usuarios" && S2.rota === "admin" ? 'aria-current="page"' : ""}>${esc(t)}</a>`).join("")}</nav>`;
  function telaAdminUsuarios(S2) {
    const d = S2.dados.usuarios;
    const cab = `<div class="cabeca"><div><h1>Admin</h1><p>Pessoas, chefe direto, capacidade e acesso.</p></div><button class="btn prim" data-a="convidar">${ico("mais")}Convidar pessoa</button></div>${abasAdmin(S2)}`;
    if (!d) return cab + `<p class="mudo">Carregando…</p>`;
    const ativos = d.membros.filter((m) => m.ativo).length + d.convites.filter((c) => !c.vencido).length;
    return cab + `${mensagem(S2)}
  <div class="painel"><div class="painel-cab"><h3>Pessoas</h3><span class="mudo pequeno num">${ativos} de ${d.limite_usuarios} no plano</span></div>
  <div class="rolar"><table class="tabela empilha"><thead><tr><th>Pessoa</th><th>Papel</th><th>Chefe direto</th><th>Capacidade</th><th>Duas etapas</th><th>Último acesso</th></tr></thead><tbody>
  ${d.membros.map((m) => `<tr class="clica${m.ativo ? "" : " inativo"}" data-a="editar" data-id="${esc(m.user_id)}" tabindex="0">
    <td class="pessoa"><b>${esc(m.nome)}</b><span>${esc(m.email)}${m.cargo ? " — " + esc(m.cargo) : ""}</span></td>
    <td>${m.ativo ? `<span class="pilula ${m.papel === "admin" ? "aco" : m.papel === "gestor" ? "info" : ""}">${esc(nomePapel(m.papel))}</span>` : `<span class="pilula erro">Sem acesso</span>`}</td>
    <td data-rot="Chefe" class="oculta-cel">${esc(m.chefe_nome || "—")}</td>
    <td data-rot="Capacidade" class="num">${horas(m.capacidade_semanal)}${Number(m.rotina_fixa) ? ` <span class="mudo pequeno">(rotina ${horas(m.rotina_fixa)})</span>` : ""}</td>
    <td data-rot="Duas etapas">${m.tem_mfa ? `<span class="pilula ok">Ativa</span>` : m.papel === "admin" ? `<span class="pilula aviso">Pendente</span>` : `<span class="mudo">Não</span>`}</td>
    <td data-rot="Acesso" class="oculta-cel mudo">${esc(haQuanto(m.ultimo_login))}</td>
  </tr>`).join("")}
  </tbody></table></div></div>
  ${d.convites.length ? `<div class="painel"><div class="painel-cab"><h3>Convites pendentes</h3></div>
  <div class="rolar"><table class="tabela empilha"><thead><tr><th>Pessoa</th><th>Papel</th><th>Enviado</th><th>Vale até</th><th></th></tr></thead><tbody>
  ${d.convites.map((c) => `<tr><td class="pessoa"><b>${esc(c.nome)}</b><span>${esc(c.email)}</span></td><td>${esc(nomePapel(c.papel))}</td>
    <td data-rot="Enviado" class="mudo">${esc(dataHora(c.criado_em))}</td><td data-rot="Vale até">${c.vencido ? `<span class="pilula erro">Venceu</span>` : esc(data(c.expira_em))}</td>
    <td><div class="acoes fim"><button class="btn" data-a="reenviar-convite" data-id="${esc(c.id)}">Reenviar</button><button class="btn perigo" data-a="cancelar-convite" data-id="${esc(c.id)}">Cancelar</button></div></td></tr>`).join("")}
  </tbody></table></div></div>` : ""}`;
  }
  function opcoesChefe(S2, atual, excluir) {
    const ms = (S2.dados.usuarios && S2.dados.usuarios.membros || []).filter((m) => m.ativo && m.user_id !== excluir);
    return `<option value="">Sem chefe direto</option>` + ms.map((m) => `<option value="${esc(m.user_id)}" ${m.user_id === atual ? "selected" : ""}>${esc(m.nome)}</option>`).join("");
  }
  var opcoesPapel = (atual) => Object.keys(PAPEIS).map((p) => `<option value="${p}" ${p === atual ? "selected" : ""}>${esc(PAPEIS[p])}</option>`).join("");
  function gavetaConvidar(S2) {
    const f = S2.f;
    if (S2.convite) {
      const c = S2.convite;
      return gaveta(
        "Convite criado",
        `${c.enviado ? `<div class="msg ok">Mandamos o convite para <b>${esc(c.email)}</b>. Ele vale 7 dias.</div>` : c.ja_tem_conta ? `<div class="msg info"><b>${esc(c.email)}</b> já tem conta no Saus360 Equipe. O convite aparece quando a pessoa entrar.</div>` : `<div class="msg aviso">O e-mail não saiu porque o envio de e-mails ainda não está configurado. Mande este link só para <b>${esc(c.email)}</b>: ele vale 1 hora e entra na conta dela.</div>
        <div class="link-convite"><input class="entrada" readonly value="${esc(c.link)}" id="linkConvite" aria-label="Link do convite"><button class="btn" data-a="copiar-link">${ico("copiar")}Copiar</button></div>`}`,
        `<button class="btn" data-a="convidar">Convidar outra pessoa</button><button class="btn prim" data-a="fechar">Concluir</button>`
      );
    }
    return gaveta("Convidar pessoa", `${mensagem(S2)}<form data-form="convidar" id="formConvidar" novalidate>
    <label class="campo"><span>E-mail</span><input class="entrada" type="email" name="email" required maxlength="254" value="${esc(f.email || "")}"></label>
    <label class="campo"><span>Nome</span><input class="entrada" name="nome" required maxlength="120" value="${esc(f.nome || "")}"></label>
    <div class="duas">
      <label class="campo"><span>Papel</span><select class="entrada" name="papel">${opcoesPapel(f.papel || "colaborador")}</select></label>
      <label class="campo"><span>Chefe direto</span><select class="entrada" name="chefe">${opcoesChefe(S2, f.chefe || S2.ctx.user_id)}</select></label>
    </div>
    <label class="campo"><span>Cargo</span><input class="entrada" name="cargo" maxlength="80" value="${esc(f.cargo || "")}"></label>
    <div class="duas">
      <label class="campo"><span>Capacidade semanal (h)</span><input class="entrada" name="capacidade" inputmode="decimal" value="${esc(f.capacidade != null ? f.capacidade : 40)}"></label>
      <label class="campo"><span>Rotina fixa (h)</span><input class="entrada" name="rotina" inputmode="decimal" value="${esc(f.rotina != null ? f.rotina : 0)}"><small>Horas da semana que já têm dono: reuniões, rotinas, atendimento.</small></label>
    </div>
  </form>`, `<button class="btn" data-a="fechar">Cancelar</button><button class="btn prim" type="submit" form="formConvidar" ${S2.ocupado ? "disabled" : ""}>${ocupado(S2, "Enviando", "Enviar convite")}</button>`);
  }
  function gavetaEditar(S2) {
    const m = (S2.dados.usuarios.membros || []).find((x) => x.user_id === S2.editando);
    if (!m) return "";
    const eu = m.user_id === S2.ctx.user_id;
    return gaveta(m.nome, `${mensagem(S2)}<p class="mudo pequeno">${esc(m.email)}. Entrou em ${esc(data(m.entrou_em))}. Verificação em duas etapas: ${m.tem_mfa ? "ativa" : "não ativada"}.</p><br>
  <form data-form="salvar-membro" id="formMembro" novalidate>
    <input type="hidden" name="user" value="${esc(m.user_id)}">
    <label class="campo"><span>Nome</span><input class="entrada" name="nome" required maxlength="120" value="${esc(m.nome)}"></label>
    <div class="duas">
      <label class="campo"><span>Papel</span><select class="entrada" name="papel">${opcoesPapel(m.papel)}</select></label>
      <label class="campo"><span>Chefe direto</span><select class="entrada" name="chefe">${opcoesChefe(S2, m.chefe_id, m.user_id)}</select></label>
    </div>
    <label class="campo"><span>Cargo</span><input class="entrada" name="cargo" maxlength="80" value="${esc(m.cargo)}"></label>
    <div class="duas">
      <label class="campo"><span>Capacidade semanal (h)</span><input class="entrada" name="capacidade" inputmode="decimal" value="${esc(m.capacidade_semanal)}"></label>
      <label class="campo"><span>Rotina fixa (h)</span><input class="entrada" name="rotina" inputmode="decimal" value="${esc(m.rotina_fixa)}"></label>
    </div>
    <label class="marcar"><input type="checkbox" name="ativo" ${m.ativo ? "checked" : ""} ${eu ? "disabled" : ""}><span><b>Tem acesso</b><br><span class="mudo pequeno">${eu ? "Você não pode tirar o seu próprio acesso." : "Sem acesso, a pessoa sai na hora. O histórico dela continua na auditoria."}</span></span></label>
  </form>`, `<button class="btn" data-a="fechar">Cancelar</button><button class="btn prim" type="submit" form="formMembro" ${S2.ocupado ? "disabled" : ""}>${ocupado(S2, "Salvando", "Salvar")}</button>`);
  }
  function gaveta(titulo, corpo, pe, variante) {
    return `<div class="veu" data-a="fechar-fora"><section class="gaveta${variante ? " " + variante : ""}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
  <div class="gaveta-cab"><h2>${esc(titulo)}</h2><button class="icobtn" data-a="fechar" aria-label="Fechar">${ico("fechar")}</button></div>
  <div class="gaveta-corpo">${corpo}</div><div class="gaveta-pe">${pe}</div></section></div>`;
  }
  function telaAdminConfig(S2) {
    const e = S2.emp;
    return `<div class="cabeca"><div><h1>Admin</h1><p>Pessoas, chefe direto, capacidade e acesso.</p></div></div>${abasAdmin(S2)}${mensagem(S2)}
  <div class="painel"><div class="painel-cab"><h3>Regras da empresa</h3></div><div class="painel-corpo">
  <form data-form="config" novalidate>
    <div class="duas">
      <label class="campo"><span>Limite de aprovação (h)</span><input class="entrada" name="limite" inputmode="decimal" value="${esc(e.limite_aprovacao)}"><small>Até quantas horas cada pessoa aprova sozinha o que pedem para ela, se couber na semana. Acima disso, vai para o chefe direto.</small></label>
      <label class="campo"><span>Encerrar sessão sem uso depois de (min)</span><input class="entrada" name="minutos" inputmode="numeric" value="${esc(e.minutos_inatividade)}"><small>Vale para todos da empresa.</small></label>
    </div>
    <button class="btn prim" ${S2.ocupado ? "disabled" : ""}>${ocupado(S2, "Salvando", "Salvar regras")}</button>
  </form></div></div>
  <div class="painel"><div class="painel-cab"><h3>Plano</h3></div><ul class="lista-simples">
    <li><span class="mudo">Plano</span><b>${esc({ teste: "Teste", equipe: "Equipe", corporativo: "Corporativo" }[e.plano] || e.plano)}</b></li>
    <li><span class="mudo">Válido até</span><b>${e.valido_ate ? esc(data(e.valido_ate)) : "Sem prazo"}</b></li>
    <li><span class="mudo">Login com Microsoft</span><b>${e.sso_microsoft ? "Liberado" : "Não liberado"}</b></li>
  </ul></div>`;
  }
  var MOTIVOS = { senha: "Senha", confirmou_senha: "Confirmou a senha", convite: "Link de convite", recuperacao: "Link de nova senha", confirmacao: "Link de confirmação", microsoft: "Microsoft", bloqueado: "Conta bloqueada por 15 min", nao_confirmado: "E-mail não confirmado", limite: "Muitas tentativas" };
  function telaAdminLogins(S2) {
    const d = S2.dados.logins;
    const cab = `<div class="cabeca"><div><h1>Admin</h1><p>Pessoas, chefe direto, capacidade e acesso.</p></div></div>${abasAdmin(S2)}`;
    if (!d) return cab + `<p class="mudo">Carregando…</p>`;
    return cab + `<div class="painel"><div class="painel-cab"><h3>Registro de logins</h3><span class="mudo pequeno">Últimos ${d.length}</span></div>
  ${d.length ? `<div class="rolar"><table class="tabela empilha"><thead><tr><th>Quando</th><th>Pessoa</th><th>Resultado</th><th>Como</th><th>IP</th><th>Aparelho</th></tr></thead><tbody>
  ${d.map((l) => `<tr><td class="num">${esc(dataHora(l.em))}</td><td class="pessoa"><b>${esc(l.nome)}</b><span>${esc(l.email)}</span></td>
    <td>${l.sucesso ? `<span class="pilula ok">Entrou</span>` : `<span class="pilula erro">${l.motivo === "senha" ? "Senha errada" : "Não entrou"}</span>`}</td>
    <td data-rot="Como">${esc(l.sucesso ? MOTIVOS[l.motivo] || l.motivo : l.motivo === "senha" ? "Senha" : MOTIVOS[l.motivo] || l.motivo)}</td>
    <td data-rot="IP" class="num mudo">${esc(l.ip || "—")}</td><td data-rot="Aparelho" class="mudo">${esc(aparelho(l.agente))}</td></tr>`).join("")}
  </tbody></table></div>` : `<div class="vazio"><p>Nenhum login registrado ainda.</p></div>`}</div>`;
  }
  var CAMPOS = { prioridade: "prioridade", responsavel_id: "responsável", codigo: "código", papel: "papel", ativo: "acesso", nome: "nome", chefe_id: "chefe direto", cargo: "cargo", capacidade_semanal: "capacidade", rotina_fixa: "rotina fixa", limite_aprovacao: "limite de aprovação", minutos_inatividade: "tempo sem uso", status: "situação", plano: "plano", valido_ate: "validade", sso_microsoft: "login Microsoft" };
  var IGNORAR = /* @__PURE__ */ new Set(["atualizado_em", "atualizado_por", "entrou_em", "criado_em", "aceito_em", "aceito_por", "expira_em", "convidado_por", "email"]);
  function valorLegivel(k, v, nomes) {
    if (v == null || v === "") return "vazio";
    if (k === "chefe_id" || k === "responsavel_id") return nomes[v] || "outra pessoa";
    if (k === "prioridade") return { alta: "alta", media: "média", baixa: "baixa" }[v] || v;
    if (k === "papel") return nomePapel(v);
    if (k === "ativo" || k === "sso_microsoft") return v ? "sim" : "não";
    if (k === "capacidade_semanal" || k === "rotina_fixa" || k === "limite_aprovacao") return horas(v);
    if (k === "status") return { pendente: "pendente", aceito: "aceito", cancelado: "cancelado", ativo: "ativo", pausado: "pausado", concluido: "concluído" }[v] || v;
    return String(v);
  }
  function frasesAuditoria(a, nomes) {
    const d = a.depois || {}, x = a.antes || {};
    const quem = d.nome || x.nome || nomes[a.registro] || "";
    if (a.tabela === "empresas") return a.acao === "INSERT" ? [`Criou a empresa ${d.nome}`] : [`Alterou a empresa`];
    if (a.tabela === "convites") {
      if (a.acao === "INSERT") return [`Convidou ${d.email} como ${nomePapel(d.papel).toLowerCase()}`];
      if (d.status === "aceito" && x.status === "pendente") return [`${d.email} aceitou o convite`];
      if (d.status === "cancelado" && x.status === "pendente") return [`Cancelou o convite de ${d.email}`];
    }
    if (a.tabela === "membros" && a.acao === "INSERT") return [`${d.nome} entrou na empresa como ${nomePapel(d.papel).toLowerCase()}`];
    if (a.tabela === "perfis_equipe" && a.acao === "INSERT") return [`Cadastrou capacidade de ${quem || "uma pessoa"}: ${horas(d.capacidade_semanal)}, rotina ${horas(d.rotina_fixa)}`];
    if (a.tabela === "modulos_empresa" && a.acao === "INSERT") return [`Ativou o Saus360 Equipe (plano ${d.plano})`];
    if (a.tabela === "config_equipe" && a.acao === "INSERT") return [`Criou as regras da empresa: limite ${horas(d.limite_aprovacao)}`];
    const nomeDe = (id) => nomes[id] || "alguém";
    if (a.tabela === "solicitacoes") {
      if (a.acao === "INSERT") return [`Pediu ${horas(d.horas)} de ${nomeDe(d.executor_id)} (semana de ${semanaCurta(d.semana)})`];
      if (a.acao === "UPDATE") {
        const out = [];
        if (d.estado !== x.estado) {
          if (d.estado === "aprovada") out.push(`Aprovou ${horas(d.horas)} de ${nomeDe(d.executor_id)} (semana de ${semanaCurta(d.semana)})${d.justificativa ? ": " + d.justificativa : ""}`);
          else if (d.estado === "rejeitada") out.push(`Recusou o pedido de ${nomeDe(d.solicitante_id)} para ${nomeDe(d.executor_id)}: ${d.motivo_rejeicao}`);
          else if (d.estado === "cancelada") out.push(`Cancelou o pedido de ${horas(d.horas)} para ${nomeDe(d.executor_id)}`);
          else if (d.estado === "contraproposta") out.push(`Fez uma contraproposta no pedido de ${nomeDe(d.solicitante_id)}`);
          else if (d.estado === "pendente") out.push(`Pedido de ${nomeDe(d.solicitante_id)} para ${nomeDe(d.executor_id)} voltou a esperar decisão (${horas(d.horas)})`);
        }
        if (d.horas_reais !== x.horas_reais && d.horas_reais != null) out.push(`Registrou ${horas(d.horas_reais)} reais (de ${horas(d.horas)} aprovadas)`);
        return out;
      }
    }
    if (a.tabela === "contrapropostas") {
      if (a.acao === "INSERT") return [`Contrapropôs ${horas(d.horas)} na semana de ${semanaCurta(d.semana)}${d.mensagem ? ": " + d.mensagem : ""}`];
      if (a.acao === "UPDATE" && d.resposta !== x.resposta) return [d.resposta === "aceita" ? `Aceitou a contraproposta de ${nomeDe(d.autor_id)}` : `Não aceitou a contraproposta de ${nomeDe(d.autor_id)}`];
      return [];
    }
    if (a.tabela === "projetos" && a.acao === "INSERT") return [`Criou o projeto ${d.codigo} ${d.nome}`];
    if (a.tabela === "ausencias") return a.acao === "INSERT" ? [`Registrou ausência de ${horas(d.horas)} na semana de ${semanaCurta(d.semana)}`] : a.acao === "DELETE" ? [`Removeu uma ausência de ${horas(x.horas)} (semana de ${semanaCurta(x.semana)})`] : [];
    if (a.tabela === "comentarios") return a.acao === "INSERT" ? [`Comentou num pedido: ${String(d.texto || "").slice(0, 80)}`] : [];
    if (a.acao === "UPDATE") {
      const mud = Object.keys(d).filter((k) => !IGNORAR.has(k) && CAMPOS[k] && JSON.stringify(d[k]) !== JSON.stringify(x[k]));
      if (!mud.length) return [];
      const alvo = a.tabela === "membros" || a.tabela === "perfis_equipe" ? ` de ${quem || nomes[a.registro] || "uma pessoa"}` : "";
      return mud.map((k) => `Mudou ${CAMPOS[k]}${alvo}: ${valorLegivel(k, x[k], nomes)} para ${valorLegivel(k, d[k], nomes)}`);
    }
    if (a.acao === "DELETE") return [`Removeu um registro de ${a.tabela}`];
    return [`${a.acao} em ${a.tabela}`];
  }
  function telaAuditoria(S2) {
    const d = S2.dados.auditoria;
    const cab = `<div class="cabeca"><div><h1>Auditoria</h1><p>Tudo o que muda fica registrado aqui. Ninguém altera nem apaga este registro.</p></div></div>`;
    if (!d) return cab + `<p class="mudo">Carregando…</p>`;
    const nomes = {};
    (S2.dados.usuarios && S2.dados.usuarios.membros || []).forEach((m) => {
      nomes[m.user_id] = m.nome;
    });
    d.forEach((a) => {
      const v = a.depois || a.antes || {};
      if (a.tabela === "membros" && v.user_id && v.nome) nomes[v.user_id] = nomes[v.user_id] || v.nome;
    });
    const linhas = d.flatMap((a) => frasesAuditoria(a, nomes).map((f) => ({ a, f })));
    return cab + `<div class="painel"><div class="painel-cab"><h3>Últimas mudanças</h3><span class="mudo pequeno">${linhas.length}</span></div>
  ${linhas.length ? `<div class="rolar"><table class="tabela empilha"><thead><tr><th>Quando</th><th>Quem</th><th>O quê</th></tr></thead><tbody>
  ${linhas.map(({ a, f }) => `<tr><td class="num mudo">${esc(dataHora(a.em))}</td><td><b>${esc(a.ator)}</b></td><td>${esc(f)}</td></tr>`).join("")}
  </tbody></table></div>` : `<div class="vazio"><p>Nada registrado ainda.</p></div>`}</div>`;
  }
  function telaConta(S2) {
    const fatores = S2.dados.fatores;
    const admin = S2.ctx.super || (S2.ctx.empresas || []).some((e) => e.papel === "admin");
    const fat = (fatores || []).find((f) => f.status === "verified");
    return `<div class="cabeca"><div><h1>Minha conta</h1><p>${esc(S2.ctx.email)}</p></div></div>${mensagem(S2)}
  <div class="painel"><div class="painel-cab"><h3>Trocar senha</h3></div><div class="painel-corpo">
  <form data-form="trocar-senha" novalidate>
    ${campoSenha("atual", "Senha atual", "current-password", "", false)}
    ${campoSenha("senha", "Nova senha", "new-password", S2.f.senha, true)}
    ${campoSenha("senha2", "Repita a nova senha", "new-password", "", false)}
    <button class="btn prim" ${S2.ocupado ? "disabled" : ""}>${ocupado(S2, "Salvando", "Trocar senha")}</button>
  </form></div></div>
  <div class="painel"><div class="painel-cab"><h3>Verificação em duas etapas</h3>${fat ? `<span class="pilula ok">Ativa</span>` : `<span class="pilula">Desativada</span>`}</div><div class="painel-corpo">
    ${fatores == null ? `<p class="mudo">Carregando…</p>` : fat ? `<p class="mudo">Ao entrar, pedimos o código do app autenticador.${admin ? " Para administradores ela é obrigatória." : ""}</p>${admin ? "" : `<br><button class="btn perigo" data-a="mfa-desativar" data-id="${esc(fat.id)}">Desativar</button>`}` : S2.ativandoMfa ? `${blocoQr(S2)}<form data-form="mfa-ativar" novalidate><label class="campo"><span>Código de 6 dígitos</span><input class="entrada codigo" name="codigo" inputmode="numeric" maxlength="6" placeholder="000000"></label><div class="acoes"><button class="btn prim" ${S2.fator ? "" : "disabled"}>Ativar</button><button type="button" class="btn" data-a="mfa-cancelar">Cancelar</button></div></form>` : `<p class="mudo">Além da senha, pedimos um código do seu celular. Protege a conta se a senha vazar.</p><br><button class="btn prim" data-a="mfa-comecar">Ativar</button>`}
  </div></div>
  <div class="painel"><div class="painel-cab"><h3>Sessões</h3></div><div class="painel-corpo">
    <p class="mudo">Sai deste e de todos os outros aparelhos e navegadores onde você entrou.</p><br>
    <button class="btn perigo" data-a="sair-todos">Sair de todos os aparelhos</button>
  </div></div>
  <div class="painel"><div class="painel-cab"><h3>Idioma</h3></div><div class="painel-corpo acoes">
    <button class="btn ${document.documentElement.lang === "es" ? "" : "prim"}" data-a="idioma" data-v="pt">Português</button>
    <button class="btn ${document.documentElement.lang === "es" ? "prim" : ""}" data-a="idioma" data-v="es">Español</button>
  </div></div>`;
  }
  function telaSaus360(S2) {
    const d = S2.dados.empresas;
    const cab = `<div class="cabeca"><div><h1>Empresas e planos</h1><p>Ative ou desative o Saus360 Equipe por empresa.</p></div></div>${mensagem(S2)}`;
    if (!d) return cab + `<p class="mudo">Carregando…</p>`;
    return cab + `<div class="painel"><div class="rolar"><table class="tabela empilha"><thead><tr><th>Empresa</th><th>Situação</th><th>Plano</th><th>Válido até</th><th>Pessoas</th></tr></thead><tbody>
  ${d.map((e) => `<tr class="clica" data-a="editar-modulo" data-id="${esc(e.id)}" tabindex="0"><td class="pessoa"><b>${esc(e.nome)}</b><span>${esc(e.admin || "")}</span></td>
    <td>${e.modulo_ok ? `<span class="pilula ok">Ativo</span>` : `<span class="pilula erro">Desativado</span>`}</td>
    <td data-rot="Plano">${esc(e.plano)}</td><td data-rot="Até">${e.valido_ate ? esc(data(e.valido_ate)) : "Sem prazo"}</td><td data-rot="Pessoas" class="num">${esc(e.pessoas)}</td></tr>`).join("")}
  </tbody></table></div></div>`;
  }
  function gavetaModulo(S2) {
    const e = (S2.dados.empresas || []).find((x) => x.id === S2.editando);
    if (!e) return "";
    return gaveta(e.nome, `${mensagem(S2)}<form data-form="salvar-modulo" id="formModulo" novalidate>
    <input type="hidden" name="id" value="${esc(e.id)}">
    <label class="marcar"><input type="checkbox" name="ativo" ${e.ativo ? "checked" : ""}><span><b>Saus360 Equipe ativo</b></span></label>
    <div class="duas">
      <label class="campo"><span>Plano</span><select class="entrada" name="plano">${["teste", "equipe", "corporativo"].map((p) => `<option ${p === e.plano ? "selected" : ""} value="${p}">${esc({ teste: "Teste (15 pessoas)", equipe: "Equipe (60 pessoas)", corporativo: "Corporativo" }[p])}</option>`).join("")}</select></label>
      <label class="campo"><span>Válido até</span><input class="entrada" type="date" name="ate" value="${esc(e.valido_ate || "")}"><small>Vazio: sem prazo.</small></label>
    </div>
    <label class="marcar"><input type="checkbox" name="sso" ${e.sso_microsoft ? "checked" : ""}><span><b>Liberar login com Microsoft</b><br><span class="mudo pequeno">Precisa do Azure configurado no Supabase.</span></span></label>
  </form>`, `<button class="btn" data-a="fechar">Cancelar</button><button class="btn prim" type="submit" form="formModulo">Salvar</button>`);
  }

  // src/tempo-real.js
  function conectarAvisos(userId, aoChegar) {
    let ws = null, batida = null, renovar2 = null, ref = 0, fechado = false, tentativas = 0;
    const topico = "realtime:avisos-" + userId;
    const enviar2 = (o) => {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify(o));
    };
    async function abrir() {
      if (fechado) return;
      try {
        ws = new WebSocket(SUPA_URL.replace(/^http/, "ws") + "/realtime/v1/websocket?apikey=" + encodeURIComponent(SUPA_KEY) + "&vsn=1.0.0");
      } catch (e) {
        return;
      }
      ws.onopen = async () => {
        tentativas = 0;
        let token = null;
        try {
          token = await tokenAtual();
        } catch (e) {
        }
        ref++;
        enviar2({ topic: topico, event: "phx_join", ref: String(ref), join_ref: String(ref), payload: {
          config: {
            broadcast: { self: false },
            presence: { key: "" },
            private: false,
            postgres_changes: [{ event: "INSERT", schema: "public", table: "notificacoes", filter: "user_id=eq." + userId }]
          },
          access_token: token
        } });
        batida = setInterval(() => enviar2({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(++ref) }), 25e3);
        renovar2 = setInterval(async () => {
          try {
            enviar2({ topic: topico, event: "access_token", payload: { access_token: await tokenAtual() }, ref: String(++ref) });
          } catch (e) {
          }
        }, 10 * 6e4);
      };
      ws.onmessage = (ev) => {
        let m;
        try {
          m = JSON.parse(ev.data);
        } catch (e) {
          return;
        }
        if (m.event === "postgres_changes" && m.payload && m.payload.data && m.payload.data.record) aoChegar(m.payload.data.record);
      };
      ws.onclose = () => {
        clearInterval(batida);
        clearInterval(renovar2);
        if (!fechado) setTimeout(abrir, Math.min(6e4, 2e3 * Math.pow(2, tentativas++)));
      };
      ws.onerror = () => {
        try {
          ws.close();
        } catch (e) {
        }
      };
    }
    abrir();
    return { fechar() {
      fechado = true;
      clearInterval(batida);
      clearInterval(renovar2);
      try {
        ws && ws.close();
      } catch (e) {
      }
    } };
  }

  // src/app.js
  var ERROS_ES = JSON.parse("{}");
  var GOTRUE = [
    [/sending .*email|email address not authorized|error sending/i, "Não conseguimos mandar o e-mail agora. O envio de e-mails do piloto ainda está sendo configurado."],
    [/rate limit|too many/i, "Muitos pedidos seguidos. Espere alguns minutos e tente de novo."],
    [/only request this after/i, "Espere alguns segundos para pedir de novo."],
    [/expired or is invalid|otp.?expired|invalid.*(otp|token)/i, "Código incorreto ou vencido."],
    [/password should|weak.?password|password is known/i, "A senha precisa de pelo menos 10 caracteres, com letras e números."],
    [/same password|should be different/i, "A senha nova precisa ser diferente da atual."],
    [/aal2/i, "Confirme a verificação em duas etapas para continuar."],
    [/invalid login credentials/i, "E-mail ou senha não conferem."],
    [/user not found/i, "Conta não encontrada."]
  ];
  var traduzErro = (m) => {
    const g = GOTRUE.find(([re]) => re.test(m || ""));
    if (g) return g[1];
    if (document.documentElement.lang !== "es" || !m) return m;
    if (ERROS_ES[m]) return ERROS_ES[m];
    for (const k in ERROS_ES) {
      if (!k.includes("%")) continue;
      const r = m.match(new RegExp("^" + k.split("%").map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.+)") + "$"));
      if (r) {
        let i = 1;
        return ERROS_ES[k].replace(/%/g, () => r[i++]);
      }
    }
    return m;
  };
  var S = {
    tela: "carregando",
    rota: "semana",
    ctx: null,
    emp: null,
    dados: {},
    f: {},
    msg: null,
    ocupado: false,
    gaveta: null,
    editando: null,
    convite: null,
    fator: null,
    ativandoMfa: false,
    menu: false,
    enviado: false,
    retorno: null,
    semana: semanaAtual(),
    filtros: {},
    gruposFechados: { fechada: true },
    detalhe: null,
    acaoDet: null,
    disp: null,
    avisos: null,
    avisosAbertos: false,
    contaCaixa: 0,
    cargaDesde: semanaAtual()
  };
  var app = document.getElementById("app");
  var CHAVE_EMP = "s360eq-empresa";
  function render() {
    let h;
    switch (S.tela) {
      case "entrar":
        h = telaEntrar(S);
        break;
      case "criar":
        h = telaCriar(S);
        break;
      case "confirme":
        h = telaConfirme(S);
        break;
      case "esqueci":
        h = telaEsqueci(S);
        break;
      case "nova-senha":
        h = telaNovaSenha(S);
        break;
      case "convite":
        h = telaConvite(S);
        break;
      case "mfa-verificar":
        h = telaMfaVerificar(S);
        break;
      case "mfa-obrigatoria":
        h = telaMfaAtivar(S, true);
        break;
      case "sem-empresa":
        h = telaSemEmpresa(S);
        break;
      case "app":
        h = shell(S, miolo()) + gavetaAtual();
        break;
      default:
        h = `<div class="carregando">Carregando…</div>`;
    }
    const ativo = document.activeElement, foco = ativo && ativo.name, cursor = ativo && typeof ativo.selectionStart === "number" ? ativo.selectionStart : null;
    const chave = (el) => {
      const f = el.closest("form");
      return (f ? f.dataset.form || f.id || "" : "") + ":" + el.name + (el.type === "radio" ? "=" + el.value : "");
    };
    const campos = "input[name]:not([type=hidden]):not([type=file]), textarea[name], select[name]";
    const mudados = /* @__PURE__ */ new Map();
    app.querySelectorAll(campos).forEach((el) => {
      if (el.type === "checkbox" || el.type === "radio") {
        if (el.checked !== el.defaultChecked) mudados.set(chave(el), el.checked);
      } else if (el.tagName === "SELECT") {
        const o = el.options[el.selectedIndex];
        if (o && !o.defaultSelected) mudados.set(chave(el), el.value);
      } else if (el.value !== el.defaultValue) mudados.set(chave(el), el.value);
    });
    app.innerHTML = h;
    aplicarMedidas(app);
    if (mudados.size) app.querySelectorAll(campos).forEach((el) => {
      const k = chave(el);
      if (!mudados.has(k)) return;
      if (el.type === "checkbox" || el.type === "radio") el.checked = mudados.get(k);
      else el.value = mudados.get(k);
    });
    if (foco) {
      const el = app.querySelector(`[name="${foco}"]`);
      if (el && el.type !== "hidden") {
        el.focus();
        if (cursor != null && typeof el.setSelectionRange === "function") {
          try {
            el.setSelectionRange(cursor, cursor);
          } catch (e) {
          }
        }
      }
    }
  }
  function miolo() {
    if (!S.emp.modulo_ok) return telaModuloOff(S);
    const r = S.rota;
    if (r === "semana") return telaSemana(S);
    if (r === "solicitacoes") return telaSolicitacoes(S);
    if (r === "aprovacao") return telaCaixa(S);
    if (r === "equipe") return telaEquipe(S);
    if (r === "projetos") return telaProjetos(S);
    if (r === "auditoria") return telaAuditoria(S);
    if (r === "admin" || r === "admin/usuarios") return telaAdminUsuarios(S);
    if (r === "admin/config") return telaAdminConfig(S);
    if (r === "admin/logins") return telaAdminLogins(S);
    if (r === "conta") return telaConta(S);
    if (r === "saus360") return telaSaus360(S);
    return telaSemana(S);
  }
  function gavetaAtual() {
    if (S.gaveta === "convidar") return gavetaConvidar(S);
    if (S.gaveta === "editar") return gavetaEditar(S);
    if (S.gaveta === "modulo") return gavetaModulo(S);
    if (S.gaveta === "nova-sol") return gavetaNovaSol(S, gaveta);
    if (S.gaveta === "ausencia") return gavetaAusencia(S, gaveta);
    if (S.gaveta === "sol") return gavetaSol(S, gaveta);
    if (S.gaveta === "projeto") return gavetaProjeto(S, gaveta);
    return "";
  }
  var toastT;
  function toast(txt) {
    clearTimeout(toastT);
    let el = document.querySelector(".toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.textContent = txt;
    toastT = setTimeout(() => el.remove(), 3200);
  }
  var erro = (e) => {
    S.msg = { tipo: "erro", texto: traduzErro(e && e.message || String(e)) };
  };
  var limparMsg = () => {
    S.msg = null;
  };
  async function boot() {
    quandoExpirar(() => {
      irPara("entrar", { tipo: "info", texto: "Sua sessão terminou. Entre de novo." });
    });
    S.retorno = lerRetornoDoLink();
    if (S.retorno && S.retorno.erro) {
      S.tela = "entrar";
      S.msg = { tipo: "erro", texto: S.retorno.erro === "expirado" ? "Esse link venceu ou já foi usado. Peça um novo." : "Esse link não é válido. Peça um novo." };
      return render();
    }
    if (!temSessao()) {
      S.tela = /criar-conta/.test(location.hash) ? "criar" : "entrar";
      return render();
    }
    await carregar();
  }
  async function carregar() {
    try {
      S.ctx = await rpc("eq_contexto");
    } catch (e) {
      if (e.status === 401 || e.status === 403) {
        esquecerSessao();
        S.tela = "entrar";
        return render();
      }
      S.tela = "entrar";
      erro(e);
      return render();
    }
    const tipo = S.retorno && S.retorno.tipo;
    if (tipo && !S.retornoRegistrado) {
      S.retornoRegistrado = true;
      const m = { invite: "convite", recovery: "recuperacao", signup: "confirmacao", magiclink: "confirmacao", oauth: "microsoft" }[tipo];
      if (m) rpc("eq_registrar_entrada", { p_metodo: m }).catch(() => {
      });
    }
    if (tipo === "recovery") {
      S.retorno = null;
      if (S.ctx.tem_mfa && aal() !== "aal2") {
        S.depoisMfa = "nova-senha";
        return irPara("mfa-verificar");
      }
      return irPara("nova-senha");
    }
    if (tipo === "invite") {
      S.retorno = null;
      S.f = {};
      return irPara("convite");
    }
    return decidir();
  }
  async function decidir() {
    const c = S.ctx;
    if (c.tem_mfa && aal() !== "aal2") return irPara("mfa-verificar");
    const precisaMfa = c.super || (c.empresas || []).some((e) => e.papel === "admin");
    if (precisaMfa && !c.tem_mfa) {
      irPara("mfa-obrigatoria");
      return prepararFator();
    }
    if (!(c.empresas || []).length) {
      if (!S.nomeConta) {
        try {
          const u = await auth.usuario();
          S.nomeConta = u.user_metadata && u.user_metadata.nome || "";
        } catch (e) {
        }
      }
      return irPara("sem-empresa");
    }
    const salvo = localStorage.getItem(CHAVE_EMP);
    S.emp = c.empresas.find((e) => e.id === salvo) || c.empresas[0];
    try {
      localStorage.setItem(CHAVE_EMP, S.emp.id);
    } catch (e) {
    }
    vigiarInatividade();
    iniciarAvisos();
    S.tela = "app";
    if (!location.hash.startsWith("#/")) history.replaceState(null, "", "#/semana");
    return abrirRota();
  }
  function irPara(tela, msg) {
    S.tela = tela;
    S.msg = msg || null;
    S.ocupado = false;
    S.enviado = false;
    render();
  }
  async function abrirRota() {
    S.rota = (location.hash.replace(/^#\/?/, "") || "semana").replace(/\/$/, "");
    S.menu = false;
    S.gaveta = null;
    limparMsg();
    const r = S.rota, admin = S.emp && S.emp.papel === "admin";
    if ((r.startsWith("admin") || r === "auditoria") && !admin) {
      history.replaceState(null, "", "#/semana");
      S.rota = "semana";
    }
    if (r === "saus360" && !S.ctx.super) {
      history.replaceState(null, "", "#/semana");
      S.rota = "semana";
    }
    if (r === "equipe" && !["gestor", "admin"].includes(S.emp.papel)) {
      history.replaceState(null, "", "#/semana");
      S.rota = "semana";
    }
    render();
    await carregarRota();
  }
  async function carregarRota(semDesenhar) {
    try {
      if (!S.emp || !S.emp.modulo_ok) return;
      const e = S.emp.id;
      if (S.rota === "semana") S.dados.semana = await rpc("eq_minha_semana", { e, s: S.semana });
      else if (S.rota === "solicitacoes") {
        const f = S.filtros;
        const [q, pr, ps] = await Promise.all([
          rpc("eq_solicitacoes", { e, p_semana: f.semana || null, p_projeto: f.projeto || null, p_pessoa: f.pessoa || null, p_busca: f.busca || null }),
          S.dados.projetos ? S.dados.projetos : rpc("eq_projetos", { e }),
          S.dados.pessoas ? S.dados.pessoas : rpc("eq_pessoas", { e })
        ]);
        S.dados.quadro = q;
        S.dados.projetos = pr;
        S.dados.pessoas = ps;
      } else if (S.rota === "aprovacao") S.dados.caixa = await rpc("eq_caixa", { e });
      else if (S.rota === "projetos") {
        const [pr, ps] = await Promise.all([rpc("eq_projetos", { e }), rpc("eq_pessoas", { e })]);
        S.dados.projetos = pr;
        S.dados.pessoas = ps;
      } else if (S.rota === "equipe") {
        const [c, p] = await Promise.all([rpc("eq_carga_equipe", { e, p_desde: S.cargaDesde, p_semanas: 6 }), rpc("eq_painel", { e })]);
        S.dados.carga = c;
        S.dados.painel = p;
      } else if (S.rota === "admin" || S.rota === "admin/usuarios") S.dados.usuarios = await rpc("eq_admin_usuarios", { e: S.emp.id });
      else if (S.rota === "admin/logins") S.dados.logins = await rpc("eq_admin_logins", { e: S.emp.id, p_limite: 300 });
      else if (S.rota === "auditoria") {
        const [aud, us] = await Promise.all([rpc("eq_admin_auditoria", { e: S.emp.id, p_limite: 400 }), rpc("eq_admin_usuarios", { e: S.emp.id })]);
        S.dados.auditoria = aud;
        S.dados.usuarios = us;
      } else if (S.rota === "conta") S.dados.fatores = await auth.fatores();
      else if (S.rota === "saus360") S.dados.empresas = await rpc("eq_super_empresas");
    } catch (e) {
      if (semDesenhar) return;
      erro(e);
    }
    if (!semDesenhar) render();
  }
  var conexaoAvisos = null;
  var sondagem = null;
  async function atualizarAvisos() {
    if (!S.emp || !S.emp.modulo_ok) return;
    try {
      const [n, cx] = await Promise.all([rpc("eq_notificacoes", { e: S.emp.id, p_limite: 30 }), rpc("eq_caixa", { e: S.emp.id })]);
      S.avisos = n;
      S.contaCaixa = cx.filter((x) => x.motivo_caixa !== "acompanhar").length;
    } catch (e) {
    }
  }
  function iniciarAvisos() {
    pararAvisos();
    atualizarAvisos().then(render);
    conexaoAvisos = conectarAvisos(S.ctx.user_id, async (reg) => {
      if (!S.emp || reg.empresa_id !== S.emp.id) return;
      toast(reg.texto);
      await atualizarAvisos();
      if (S.gaveta === "sol" && S.detalhe && reg.solicitacao_id === S.detalhe.id) await abrirSolicitacao(S.detalhe.id, true);
      if (!S.gaveta) await carregarRota();
      else {
        await carregarRota(true);
        render();
      }
    });
    sondagem = setInterval(async () => {
      const antes = S.avisos ? S.avisos.nao_lidas : 0;
      await atualizarAvisos();
      if (S.avisos && S.avisos.nao_lidas !== antes) {
        if (!S.gaveta) await carregarRota();
        else {
          await carregarRota(true);
          render();
        }
      }
    }, 6e4);
  }
  function pararAvisos() {
    if (conexaoAvisos) conexaoAvisos.fechar();
    conexaoAvisos = null;
    clearInterval(sondagem);
    S.avisos = null;
    S.avisosAbertos = false;
  }
  async function abrirSolicitacao(id, silencioso) {
    if (!silencioso) {
      S.gaveta = "sol";
      S.detalhe = null;
      S.acaoDet = null;
      limparMsg();
      render();
    }
    try {
      S.detalhe = await rpc("eq_solicitacao", { p_id: id });
    } catch (e) {
      erro(e);
    }
    render();
  }
  async function depoisDeAgir(msgToast) {
    S.acaoDet = null;
    if (msgToast) toast(msgToast);
    const id = S.detalhe && S.detalhe.id;
    await Promise.all([id ? rpc("eq_solicitacao", { p_id: id }).then((d) => {
      S.detalhe = d;
    }) : null, atualizarAvisos(), carregarRota()]);
  }
  var dispT = null;
  var dispSeq = 0;
  function pedirDisp() {
    clearTimeout(dispT);
    dispT = setTimeout(async () => {
      const f = S.f, seq = ++dispSeq;
      if (!f.executor || !f.inicio || !f.fim || f.fim < f.inicio) {
        S.disp = null;
        return atualizarDisp();
      }
      const h = numero(f.horas);
      try {
        const d = await rpc("eq_disponibilidade", { e: S.emp.id, u: f.executor, p_inicio: f.inicio, p_fim: f.fim, p_modo: f.modo === "semanal" ? "semanal" : "total", p_valor: h > 0 ? h : 0 });
        if (seq !== dispSeq) return;
        const p = (S.dados.pessoas || []).find((x) => x.user_id === f.executor);
        S.disp = { ...d, nome_executor: p ? p.nome : "" };
      } catch (e) {
        erro(e);
      }
      atualizarDisp();
    }, 250);
  }
  function periodoRapido(n) {
    const base = diaUtil(hojeIso());
    if (n === 1) {
      const i = somaDias(segundaIso(base), 7);
      return [i, somaDias(i, 4)];
    }
    const semanas = n === 0 ? 1 : n;
    return [base, somaDias(segundaIso(base), 7 * (semanas - 1) + 4)];
  }
  function erroPeriodo(v) {
    const h = numero(v.horas), semanal = v.modo === "semanal";
    if (!v.inicio || !v.fim) return "Informe o início e o fim do período.";
    if (v.fim < v.inicio) return "O fim do período precisa ser depois do início.";
    if (!(h > 0 && h * 2 === Math.floor(h * 2) && h <= (semanal ? 80 : 2e3))) return semanal ? "Informe as horas por semana em passos de meia hora (de 0,5 a 80)." : "Informe o total de horas em passos de meia hora.";
    return null;
  }
  function ajustarTextoModo(form, modo) {
    const inp = form.querySelector('[name="horas"]'), dica = form.querySelector(".horas-modo small");
    if (inp) inp.placeholder = modo === "semanal" ? "Ex.: 8" : "Ex.: 6 ou 2,5";
    if (dica) dica.textContent = modo === "semanal" ? "Cada semana do período recebe essas horas; semanas incompletas recebem a parte dos dias úteis." : "O total se reparte pelos dias úteis (segunda a sexta) do período.";
  }
  function atualizarDisp() {
    const box = app.querySelector(".gaveta .disp");
    if (S.gaveta !== "nova-sol" || !box) return;
    if (!S.f.executor || !S.f.inicio || !S.f.fim) S.disp = null;
    box.innerHTML = dispHtml(S);
    aplicarMedidas(box);
  }
  async function garantirListas() {
    const e = S.emp.id;
    const [pr, ps] = await Promise.all([S.dados.projetos || rpc("eq_projetos", { e }), S.dados.pessoas || rpc("eq_pessoas", { e })]);
    S.dados.projetos = pr;
    S.dados.pessoas = ps;
  }
  window.addEventListener("hashchange", () => {
    if (S.tela === "app") abrirRota();
  });
  async function prepararFator() {
    S.fator = null;
    render();
    try {
      const fs = await auth.fatores();
      for (const f of fs.filter((x) => x.status !== "verified")) {
        try {
          await auth.removerFator(f.id);
        } catch (e) {
        }
      }
      const d = await auth.inscrever();
      S.fator = { id: d.id, qr: d.totp.qr_code, segredo: d.totp.secret };
    } catch (e) {
      erro(e);
    }
    render();
  }
  var ultimoUso = Date.now();
  var vigia = null;
  ["pointerdown", "keydown", "scroll", "touchstart"].forEach((ev) => window.addEventListener(ev, () => {
    ultimoUso = Date.now();
  }, { passive: true }));
  function vigiarInatividade() {
    clearInterval(vigia);
    vigia = setInterval(async () => {
      const min = S.emp && S.emp.minutos_inatividade || 30;
      if (temSessao() && Date.now() - ultimoUso > min * 6e4) {
        clearInterval(vigia);
        await auth.sair("local");
        S.ctx = null;
        S.emp = null;
        S.dados = {};
        irPara("entrar", { tipo: "info", texto: "Sua sessão terminou porque ficou " + min + " minutos sem uso." });
      }
    }, 2e4);
  }
  var dadosForm = (f) => Object.fromEntries(new FormData(f).entries());
  var conferirSenhas = (a, b) => {
    if (!senhaOk(a)) return "A senha precisa de pelo menos 10 caracteres, com letras e números.";
    if (a !== b) return "As duas senhas não são iguais.";
    return null;
  };
  var emailValido = (s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s || "");
  async function enviar(form) {
    const tipo = form.dataset.form, v = dadosForm(form);
    const passo = async (fn) => {
      S.ocupado = true;
      limparMsg();
      render();
      try {
        await fn();
      } catch (e) {
        erro(e);
      }
      S.ocupado = false;
      render();
    };
    if (tipo === "entrar") {
      S.f.email = (v.email || "").trim();
      if (!emailValido(S.f.email) || !v.senha) {
        S.msg = { tipo: "erro", texto: "Informe o e-mail e a senha." };
        return render();
      }
      return passo(async () => {
        try {
          await auth.entrar(S.f.email, v.senha);
        } catch (e) {
          if (e.codigo === "nao_confirmado") {
            S.tela = "confirme";
            S.msg = { tipo: "info", texto: "Falta confirmar o e-mail desta conta." };
            return;
          }
          if (e.codigo === "bloqueado") throw new Error("Muitas tentativas com senha errada. Por segurança, a conta fica bloqueada por 15 minutos.");
          if (e.codigo === "limite") throw new Error("Muitas tentativas agora. Espere alguns minutos e tente de novo.");
          if (e.codigo === "senha" || e.status === 401) throw new Error("E-mail ou senha não conferem.");
          throw e;
        }
        await carregar();
      });
    }
    if (tipo === "criar") {
      S.f.nome = (v.nome || "").trim();
      S.f.email = (v.email || "").trim();
      if (!S.f.nome) {
        S.msg = { tipo: "erro", texto: "Informe seu nome." };
        return render();
      }
      if (!emailValido(S.f.email)) {
        S.msg = { tipo: "erro", texto: "Confira o e-mail." };
        return render();
      }
      const p = conferirSenhas(v.senha, v.senha2);
      if (p) {
        S.msg = { tipo: "erro", texto: p };
        return render();
      }
      return passo(async () => {
        const d = await auth.criarConta(S.f.email, v.senha, S.f.nome);
        S.nomeConta = S.f.nome;
        S.f.senha = "";
        if (d && d.access_token) {
          await carregar();
          return;
        }
        if (d && Array.isArray(d.identities) && d.identities.length === 0) {
          S.tela = "entrar";
          S.msg = { tipo: "aviso", texto: 'Este e-mail já tem conta. Entre com sua senha ou use "Esqueci a senha".' };
          return;
        }
        S.reenvioAte = Date.now() + 6e4;
        S.tela = "confirme";
        tickReenvio();
      });
    }
    if (tipo === "codigo") {
      const cod = (v.codigo || "").replace(/\D/g, "");
      if (cod.length < 6) {
        S.msg = { tipo: "erro", texto: "Digite o código de 6 dígitos do e-mail." };
        return render();
      }
      return passo(async () => {
        await auth.confirmarCodigo(S.f.email, cod, "signup");
        S.retorno = { tipo: "signup" };
        await carregar();
      });
    }
    if (tipo === "esqueci") {
      S.f.email = (v.email || "").trim();
      if (!emailValido(S.f.email)) {
        S.msg = { tipo: "erro", texto: "Confira o e-mail." };
        return render();
      }
      return passo(async () => {
        await auth.esqueci(S.f.email);
        S.enviado = true;
        S.msg = { tipo: "ok", texto: "Se houver uma conta com esse e-mail, o link já está a caminho. Ele vale 1 hora." };
      });
    }
    if (tipo === "nova-senha") {
      const p = conferirSenhas(v.senha, v.senha2);
      if (p) {
        S.msg = { tipo: "erro", texto: p };
        return render();
      }
      return passo(async () => {
        await auth.definirSenha(v.senha);
        S.f = {};
        toast("Senha nova salva.");
        await carregar();
      });
    }
    if (tipo === "aceitar-convite") {
      S.f.nome = v.nome;
      if (!(v.nome || "").trim()) {
        S.msg = { tipo: "erro", texto: "Informe seu nome." };
        return render();
      }
      const p = conferirSenhas(v.senha, v.senha2);
      if (p) {
        S.msg = { tipo: "erro", texto: p };
        return render();
      }
      return passo(async () => {
        await auth.definirSenha(v.senha);
        const e = await rpc("eq_aceitar_convite", { p_convite: v.convite, p_nome: v.nome.trim() });
        try {
          localStorage.setItem(CHAVE_EMP, e);
        } catch (x) {
        }
        S.f = {};
        await carregar();
      });
    }
    if (tipo === "mfa-verificar") {
      const cod = (v.codigo || "").replace(/\D/g, "");
      if (cod.length !== 6) {
        S.msg = { tipo: "erro", texto: "Digite os 6 dígitos do app autenticador." };
        return render();
      }
      return passo(async () => {
        const f = (await auth.fatores()).find((x) => x.status === "verified");
        if (!f) throw new Error("Nenhum app autenticador ativo nesta conta.");
        try {
          await auth.confirmarFator(f.id, cod);
        } catch (e) {
          throw new Error("Código incorreto ou vencido. Confira no app e tente de novo.");
        }
        S.ctx = await rpc("eq_contexto");
        if (S.depoisMfa === "nova-senha") {
          S.depoisMfa = null;
          S.tela = "nova-senha";
          return;
        }
        await decidir();
      });
    }
    if (tipo === "mfa-ativar") {
      const cod = (v.codigo || "").replace(/\D/g, "");
      if (cod.length !== 6 || !S.fator) {
        S.msg = { tipo: "erro", texto: "Digite os 6 dígitos do app autenticador." };
        return render();
      }
      return passo(async () => {
        try {
          await auth.confirmarFator(S.fator.id, cod);
        } catch (e) {
          throw new Error("Código incorreto ou vencido. Confira no app e tente de novo.");
        }
        S.fator = null;
        S.ativandoMfa = false;
        S.ctx = await rpc("eq_contexto");
        toast("Verificação em duas etapas ativada.");
        if (S.tela === "app") {
          S.dados.fatores = await auth.fatores();
          return;
        }
        await decidir();
      });
    }
    if (tipo === "criar-empresa") {
      S.f.empresa = v.empresa;
      S.f.nome = v.nome;
      if ((v.empresa || "").trim().length < 2) {
        S.msg = { tipo: "erro", texto: "Informe o nome da empresa." };
        return render();
      }
      if (!(v.nome || "").trim()) {
        S.msg = { tipo: "erro", texto: "Informe seu nome." };
        return render();
      }
      return passo(async () => {
        const e = await rpc("eq_criar_empresa", { p_nome: v.empresa.trim(), p_seu_nome: v.nome.trim() });
        try {
          localStorage.setItem(CHAVE_EMP, e);
        } catch (x) {
        }
        S.f = {};
        S.ctx = await rpc("eq_contexto");
        await decidir();
      });
    }
    if (tipo === "convidar") {
      Object.assign(S.f, { email: (v.email || "").trim(), nome: (v.nome || "").trim(), papel: v.papel, chefe: v.chefe, cargo: v.cargo, capacidade: v.capacidade, rotina: v.rotina });
      const cap = numero(v.capacidade), rot = numero(v.rotina);
      const p = !emailValido(S.f.email) ? "Confira o e-mail." : !S.f.nome ? "Informe o nome da pessoa." : !(cap >= 0 && cap <= 80) ? "A capacidade semanal vai de 0 a 80 horas." : !(rot >= 0 && rot <= cap) ? "A rotina fixa não pode passar da capacidade." : null;
      if (p) {
        S.msg = { tipo: "erro", texto: p };
        return render();
      }
      return passo(async () => {
        const r = await funcao("equipe-convidar", { empresa_id: S.emp.id, email: S.f.email, nome: S.f.nome, papel: S.f.papel, chefe_id: S.f.chefe || null, cargo: S.f.cargo, capacidade: cap, rotina: rot });
        S.convite = { ...r, email: S.f.email.toLowerCase() };
        S.f = {};
        S.dados.usuarios = await rpc("eq_admin_usuarios", { e: S.emp.id });
      });
    }
    if (tipo === "salvar-membro") {
      const cap = numero(v.capacidade), rot = numero(v.rotina);
      if (!(cap >= 0 && cap <= 80)) {
        S.msg = { tipo: "erro", texto: "A capacidade semanal vai de 0 a 80 horas." };
        return render();
      }
      if (!(rot >= 0 && rot <= cap)) {
        S.msg = { tipo: "erro", texto: "A rotina fixa não pode passar da capacidade." };
        return render();
      }
      const m = S.dados.usuarios.membros.find((x) => x.user_id === v.user);
      const ativo = m.user_id === S.ctx.user_id ? true : !!form.querySelector('[name="ativo"]').checked;
      return passo(async () => {
        await rpc("eq_admin_salvar_membro", { e: S.emp.id, p_user: v.user, p_nome: v.nome, p_papel: v.papel, p_chefe: v.chefe || null, p_cargo: v.cargo, p_capacidade: cap, p_rotina: rot, p_ativo: ativo });
        S.dados.usuarios = await rpc("eq_admin_usuarios", { e: S.emp.id });
        S.gaveta = null;
        toast("Alterações salvas.");
        if (v.user === S.ctx.user_id) {
          S.ctx = await rpc("eq_contexto");
          S.emp = S.ctx.empresas.find((e) => e.id === S.emp.id) || S.emp;
        }
      });
    }
    if (tipo === "config") {
      const lim = numero(v.limite), min = Math.round(numero(v.minutos));
      if (!(lim >= 0 && lim <= 80)) {
        S.msg = { tipo: "erro", texto: "O limite de aprovação vai de 0 a 80 horas." };
        return render();
      }
      if (!(min >= 5 && min <= 480)) {
        S.msg = { tipo: "erro", texto: "O tempo sem uso vai de 5 a 480 minutos." };
        return render();
      }
      return passo(async () => {
        await rpc("eq_admin_config", { e: S.emp.id, p_limite: lim, p_minutos: min });
        S.ctx = await rpc("eq_contexto");
        S.emp = S.ctx.empresas.find((e) => e.id === S.emp.id) || S.emp;
        toast("Regras salvas.");
      });
    }
    if (tipo === "trocar-senha") {
      if (!v.atual) {
        S.msg = { tipo: "erro", texto: "Informe a senha atual." };
        return render();
      }
      const p = conferirSenhas(v.senha, v.senha2);
      if (p) {
        S.msg = { tipo: "erro", texto: p };
        return render();
      }
      if (v.senha === v.atual) {
        S.msg = { tipo: "erro", texto: "A senha nova precisa ser diferente da atual." };
        return render();
      }
      return passo(async () => {
        try {
          await auth.conferirSenha(S.ctx.email, v.atual);
        } catch (e) {
          throw new Error(e.codigo === "bloqueado" ? "Muitas tentativas com senha errada. Espere 15 minutos." : "A senha atual não confere.");
        }
        await auth.definirSenha(v.senha);
        S.f = {};
        S.msg = { tipo: "ok", texto: "Senha trocada." };
      });
    }
    if (tipo === "salvar-modulo") {
      return passo(async () => {
        await rpc("eq_super_modulo", { e: v.id, p_ativo: !!form.querySelector('[name="ativo"]').checked, p_plano: v.plano, p_valido_ate: v.ate || null, p_sso: !!form.querySelector('[name="sso"]').checked });
        S.dados.empresas = await rpc("eq_super_empresas");
        S.gaveta = null;
        toast("Empresa atualizada.");
      });
    }
    if (tipo === "filtros") {
      S.filtros.busca = (v.busca || "").trim();
      return carregarRota();
    }
    if (tipo === "solicitar") {
      Object.assign(S.f, v);
      const h = numero(v.horas);
      const p = !v.executor ? "Escolha quem vai fazer." : !v.projeto ? "Escolha o projeto." : erroPeriodo(v) || ((v.descricao || "").trim().length < 3 ? "Descreva o que precisa ser feito." : null);
      if (p) {
        S.msg = { tipo: "erro", texto: p };
        return render();
      }
      return passo(async () => {
        const id = await rpc("eq_solicitar", {
          e: S.emp.id,
          p_executor: v.executor,
          p_projeto: v.projeto,
          p_inicio: v.inicio,
          p_fim: v.fim,
          p_modo: v.modo === "semanal" ? "semanal" : "total",
          p_valor: h,
          p_descricao: v.descricao.trim()
        });
        S.f = {};
        S.disp = null;
        toast("Pedido enviado.");
        await Promise.all([atualizarAvisos(), carregarRota()]);
        await abrirSolicitacao(id);
      });
    }
    if (tipo === "ausencia") {
      const h = numero(v.horas);
      Object.assign(S.f, v);
      if (!(h > 0 && h * 2 === Math.floor(h * 2))) {
        S.msg = { tipo: "erro", texto: "Informe as horas em passos de meia hora." };
        return render();
      }
      return passo(async () => {
        await rpc("eq_registrar_ausencia", { e: S.emp.id, p_semana: v.semana, p_horas: h, p_tipo: v.tipo, p_obs: v.obs || "" });
        S.f = {};
        S.gaveta = null;
        S.semana = v.semana;
        toast("Ausência registrada.");
        await carregarRota();
      });
    }
    if (tipo === "aprovar") {
      return passo(async () => {
        await rpc("eq_aprovar", { p_id: S.detalhe.id, p_justificativa: (v.justificativa || "").trim() });
        await depoisDeAgir("Pedido aprovado.");
      });
    }
    if (tipo === "recusar") {
      if ((v.motivo || "").trim().length < 3) {
        S.msg = { tipo: "erro", texto: "Recusar exige um motivo." };
        return render();
      }
      return passo(async () => {
        await rpc("eq_rejeitar", { p_id: S.detalhe.id, p_motivo: v.motivo.trim() });
        await depoisDeAgir("Pedido recusado.");
      });
    }
    if (tipo === "contrapropor") {
      const h = numero(v.horas), p = erroPeriodo(v);
      if (p) {
        S.msg = { tipo: "erro", texto: p };
        return render();
      }
      return passo(async () => {
        await rpc("eq_contrapropor", { p_id: S.detalhe.id, p_inicio: v.inicio, p_fim: v.fim, p_modo: v.modo === "semanal" ? "semanal" : "total", p_valor: h, p_mensagem: (v.mensagem || "").trim() });
        await depoisDeAgir("Contraproposta enviada.");
      });
    }
    if (tipo === "horas-reais") {
      const h = numero(v.horas);
      if (!(h >= 0 && h <= 2e3 && h * 2 === Math.floor(h * 2))) {
        S.msg = { tipo: "erro", texto: "Informe as horas em passos de meia hora." };
        return render();
      }
      return passo(async () => {
        await rpc("eq_registrar_horas_reais", { p_id: S.detalhe.id, p_horas: h });
        await depoisDeAgir("Horas reais registradas.");
      });
    }
    if (tipo === "comentar") {
      const t = (v.texto || "").trim();
      if (!t) return;
      return passo(async () => {
        await rpc("eq_comentar", { p_id: S.detalhe.id, p_texto: t });
        form.querySelector("textarea").value = "";
        S.detalhe = await rpc("eq_solicitacao", { p_id: S.detalhe.id });
      });
    }
    if (tipo === "projeto") {
      Object.assign(S.f, v);
      if (!(v.codigo || "").trim()) {
        S.msg = { tipo: "erro", texto: "Informe o código do projeto." };
        return render();
      }
      if ((v.nome || "").trim().length < 2) {
        S.msg = { tipo: "erro", texto: "Informe o nome do projeto." };
        return render();
      }
      return passo(async () => {
        await rpc("eq_admin_salvar_projeto", { e: S.emp.id, p_id: v.id || null, p_codigo: v.codigo, p_nome: v.nome, p_prioridade: v.prioridade, p_responsavel: v.responsavel || null, p_status: v.status });
        S.f = {};
        S.gaveta = null;
        toast("Projeto salvo.");
        S.dados.projetos = null;
        await carregarRota();
      });
    }
  }
  async function acao(el, ev) {
    const a = el.dataset.a;
    if (a === "ir") {
      S.f = { email: S.f.email };
      return irPara(el.dataset.v);
    }
    if (a === "sair") {
      pararAvisos();
      await auth.sair("local");
      S.ctx = null;
      S.emp = null;
      S.dados = {};
      clearInterval(vigia);
      history.replaceState(null, "", location.pathname);
      return irPara("entrar");
    }
    if (a === "sair-todos") {
      if (!confirm("Sair de todos os aparelhos? Você vai precisar entrar de novo em cada um.")) return;
      pararAvisos();
      await auth.sair("global");
      S.ctx = null;
      S.emp = null;
      S.dados = {};
      clearInterval(vigia);
      history.replaceState(null, "", location.pathname);
      return irPara("entrar", { tipo: "ok", texto: "Você saiu de todos os aparelhos." });
    }
    if (a === "microsoft") return auth.microsoft();
    if (a === "reenviar") {
      S.ocupado = true;
      render();
      try {
        await auth.reenviarConfirmacao(S.f.email);
        S.msg = { tipo: "ok", texto: "Mandamos de novo. Olhe também no spam." };
        S.reenvioAte = Date.now() + 6e4;
        tickReenvio();
      } catch (e) {
        erro(e);
      }
      S.ocupado = false;
      return render();
    }
    if (a === "aceitar") {
      S.ocupado = true;
      render();
      try {
        const e = await rpc("eq_aceitar_convite", { p_convite: el.dataset.id, p_nome: null });
        try {
          localStorage.setItem(CHAVE_EMP, e);
        } catch (x) {
        }
        S.ctx = await rpc("eq_contexto");
        S.ocupado = false;
        return decidir();
      } catch (e) {
        erro(e);
        S.ocupado = false;
        return render();
      }
    }
    if (a === "menu") {
      S.menu = !S.menu;
      return render();
    }
    if (a === "convidar") {
      S.gaveta = "convidar";
      S.convite = null;
      S.f = {};
      limparMsg();
      return render();
    }
    if (a === "editar") {
      S.gaveta = "editar";
      S.editando = el.dataset.id;
      limparMsg();
      return render();
    }
    if (a === "editar-modulo") {
      S.gaveta = "modulo";
      S.editando = el.dataset.id;
      limparMsg();
      return render();
    }
    if (a === "fechar") {
      S.gaveta = null;
      S.convite = null;
      S.detalhe = null;
      limparMsg();
      return render();
    }
    if (a === "fechar-fora") {
      if (ev.target === el) {
        S.gaveta = null;
        S.convite = null;
        S.detalhe = null;
        limparMsg();
        render();
      }
      return;
    }
    if (a === "semana") {
      S.semana = el.dataset.v;
      S.dados.semana = null;
      render();
      return carregarRota();
    }
    if (a === "nova-sol") {
      let [i, f] = periodoRapido(0);
      if (S.rota === "semana" && S.semana > semanaAtual()) {
        i = S.semana;
        f = somaDias(S.semana, 4);
      }
      S.gaveta = "nova-sol";
      S.f = { inicio: i, fim: f, modo: "total" };
      S.disp = null;
      limparMsg();
      render();
      await garantirListas();
      return render();
    }
    if (a === "periodo-rapido" || a === "usar-periodo") {
      const [i, f] = a === "usar-periodo" ? [el.dataset.i, el.dataset.f] : periodoRapido(Number(el.dataset.v));
      const form = el.closest(".gaveta").querySelector("form#formSol, form[data-form=contrapropor]");
      if (!form) return;
      form.querySelector('[name="inicio"]').value = i;
      const fi = form.querySelector('[name="fim"]');
      fi.value = f;
      fi.min = i;
      if (form.id === "formSol") {
        S.f.inicio = i;
        S.f.fim = f;
        S.disp = null;
        atualizarDisp();
        pedirDisp();
      } else S.fcp = Object.fromEntries(new FormData(form));
      return;
    }
    if (a === "nova-ausencia") {
      S.gaveta = "ausencia";
      S.f = { semana: S.semana, tipo: "ferias" };
      limparMsg();
      return render();
    }
    if (a === "remover-ausencia") {
      if (!confirm("Remover esta ausência?")) return;
      try {
        await rpc("eq_remover_ausencia", { p_id: el.dataset.id });
        toast("Ausência removida.");
        await carregarRota();
      } catch (e) {
        erro(e);
        render();
      }
      return;
    }
    if (a === "abrir-sol") return abrirSolicitacao(el.dataset.id);
    if (a === "acao-det") {
      S.acaoDet = el.dataset.v || null;
      S.fcp = null;
      limparMsg();
      return render();
    }
    if (a === "cp-aceitar" || a === "cp-recusar") {
      S.ocupado = true;
      render();
      try {
        const r = await rpc("eq_responder_contraproposta", { p_id: S.detalhe.id, p_aceitar: a === "cp-aceitar" });
        await depoisDeAgir(a === "cp-recusar" ? "Pedido original mantido." : r === "aprovada" ? "Contraproposta aceita: pedido aprovado." : "Contraproposta aceita: agora espera a decisão do chefe.");
      } catch (e) {
        erro(e);
      }
      S.ocupado = false;
      return render();
    }
    if (a === "cancelar-sol") {
      if (!confirm("Cancelar este pedido?")) return;
      try {
        await rpc("eq_cancelar", { p_id: S.detalhe.id });
        await depoisDeAgir("Pedido cancelado.");
      } catch (e) {
        erro(e);
      }
      return render();
    }
    if (a === "grupo") {
      S.gruposFechados[el.dataset.v] = !S.gruposFechados[el.dataset.v];
      return render();
    }
    if (a === "novo-projeto") {
      S.gaveta = "projeto";
      S.editando = null;
      S.f = {};
      limparMsg();
      return render();
    }
    if (a === "editar-projeto") {
      S.gaveta = "projeto";
      S.editando = el.dataset.id;
      S.f = {};
      limparMsg();
      return render();
    }
    if (a === "carga-semanas") {
      const n = Number(el.dataset.v);
      const d = /* @__PURE__ */ new Date(S.cargaDesde + "T12:00:00");
      d.setDate(d.getDate() + 7 * n);
      S.cargaDesde = n === 0 ? semanaAtual() : d.toISOString().slice(0, 10);
      S.dados.carga = null;
      render();
      return carregarRota();
    }
    if (a === "avisos") {
      S.avisosAbertos = !S.avisosAbertos;
      render();
      if (S.avisosAbertos) {
        await atualizarAvisos();
        render();
      }
      return;
    }
    if (a === "avisos-lidos") {
      try {
        await rpc("eq_marcar_lidas", { e: S.emp.id, p_ids: null });
        await atualizarAvisos();
      } catch (e) {
      }
      return render();
    }
    if (a === "aviso") {
      S.avisosAbertos = false;
      rpc("eq_marcar_lidas", { e: S.emp.id, p_ids: [Number(el.dataset.id)] }).then(atualizarAvisos).then(render).catch(() => {
      });
      if (el.dataset.sol) return abrirSolicitacao(el.dataset.sol);
      return render();
    }
    if (a === "copiar-link") {
      const i = document.getElementById("linkConvite");
      i.select();
      try {
        await navigator.clipboard.writeText(i.value);
        toast("Link copiado.");
      } catch (e) {
        document.execCommand && document.execCommand("copy");
        toast("Link copiado.");
      }
      return;
    }
    if (a === "cancelar-convite") {
      if (!confirm("Cancelar este convite? O link deixa de funcionar.")) return;
      try {
        await rpc("eq_admin_cancelar_convite", { p_convite: el.dataset.id });
        S.dados.usuarios = await rpc("eq_admin_usuarios", { e: S.emp.id });
        toast("Convite cancelado.");
      } catch (e) {
        erro(e);
      }
      return render();
    }
    if (a === "reenviar-convite") {
      const c = S.dados.usuarios.convites.find((x) => x.id === el.dataset.id);
      S.gaveta = "convidar";
      S.convite = null;
      S.f = { email: c.email, nome: c.nome, papel: c.papel, chefe: c.chefe_id || "", cargo: c.cargo || "", capacidade: c.capacidade_semanal != null ? c.capacidade_semanal : 40, rotina: c.rotina_fixa != null ? c.rotina_fixa : 0 };
      S.msg = { tipo: "info", texto: "Confira os dados e envie de novo. O convite anterior deixa de valer." };
      return render();
    }
    if (a === "mfa-comecar") {
      S.ativandoMfa = true;
      limparMsg();
      return prepararFator();
    }
    if (a === "mfa-cancelar") {
      S.ativandoMfa = false;
      S.fator = null;
      return render();
    }
    if (a === "mfa-desativar") {
      if (!confirm("Desativar a verificação em duas etapas? A conta fica protegida só pela senha.")) return;
      try {
        await auth.removerFator(el.dataset.id);
        await forcarRenovacao();
        S.ctx = await rpc("eq_contexto");
        S.dados.fatores = await auth.fatores();
        toast("Verificação em duas etapas desativada.");
      } catch (e) {
        erro(e);
      }
      return render();
    }
    if (a === "idioma") {
      try {
        localStorage.setItem("s360eq-idioma", el.dataset.v);
      } catch (e) {
      }
      return location.reload();
    }
  }
  app.addEventListener("click", (ev) => {
    const el = ev.target.closest("[data-a]");
    if (!el || el.disabled || el.tagName === "SELECT") return;
    if (el.tagName === "A" && el.getAttribute("href")) return;
    if (el.dataset.a === "fechar-fora" && ev.target !== el) return;
    ev.preventDefault();
    acao(el, ev);
  });
  app.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && S.avisosAbertos) {
      S.avisosAbertos = false;
      return render();
    }
    if (ev.key === "Escape" && S.gaveta) {
      S.gaveta = null;
      S.convite = null;
      S.detalhe = null;
      render();
    }
    if (ev.key === "Enter" && ev.target.matches("tr[data-a], li[data-a]")) {
      ev.preventDefault();
      acao(ev.target, ev);
    }
  });
  app.addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (!S.ocupado) enviar(ev.target);
  });
  app.addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.dataset.a === "trocar-empresa") {
      const e = S.ctx.empresas.find((x) => x.id === t.value);
      if (e) {
        S.emp = e;
        S.dados = {};
        try {
          localStorage.setItem(CHAVE_EMP, e.id);
        } catch (x) {
        }
        iniciarAvisos();
        abrirRota();
      }
    }
    if (t.dataset.filtro) {
      S.filtros[t.name] = t.value;
      S.dados.quadro = null;
      render();
      carregarRota();
    }
    if (t.name === "inicio" && t.type === "date" && t.form) {
      const fi = t.form.querySelector('[name="fim"]');
      if (fi) {
        fi.min = t.value;
        if (t.value && (!fi.value || fi.value < t.value)) {
          const sex = somaDias(segundaIso(t.value), 4);
          fi.value = sex >= t.value ? sex : somaDias(sex, 7);
          if (t.form.id === "formSol") S.f.fim = fi.value;
        }
      }
    }
    if (t.name === "modo" && t.type === "radio" && t.form) ajustarTextoModo(t.form, t.value);
    guardarContraproposta(t);
    if (t.closest && t.closest("#formSol")) {
      if (t.type === "radio" && !t.checked) return;
      const mudou = S.f[t.name] !== t.value;
      S.f[t.name] = t.value;
      if (t.dataset.disp && (t.tagName === "SELECT" || t.type === "date" || t.type === "radio") && mudou) {
        S.disp = null;
        atualizarDisp();
        pedirDisp();
      } else if (t.dataset.disp && t.type === "date") pedirDisp();
    }
  });
  app.addEventListener("input", (ev) => {
    const i = ev.target;
    if (i.dataset && i.dataset.senha === "1") {
      S.f.senha = i.value;
      const r = regrasSenha(i.value), lis = i.closest("form").querySelectorAll(".regras li"), fz = i.closest("form").querySelector(".forca");
      [r.tamanho, r.letra, r.numero].forEach((ok, k) => lis[k] && lis[k].classList.toggle("ok", ok));
      if (fz) fz.dataset.n = forcaSenha(i.value);
    }
    if (i.name === "busca" && i.closest(".filtros")) {
      clearTimeout(buscaT);
      buscaT = setTimeout(() => {
        S.filtros.busca = i.value.trim();
        carregarRota();
      }, 350);
    }
    guardarContraproposta(i);
    if (i.tagName !== "SELECT" && i.type !== "radio" && i.closest && i.closest("#formSol")) {
      S.f[i.name] = i.value;
      if (i.name === "horas" || i.type === "date") pedirDisp();
    }
  });
  var buscaT = null;
  function guardarContraproposta(t) {
    const form = t.closest && t.closest("form[data-form=contrapropor]");
    if (!form || !t.name || t.type === "radio" && !t.checked) return;
    if (!S.fcp) S.fcp = Object.fromEntries(new FormData(form));
    S.fcp[t.name] = t.value;
  }
  document.addEventListener("click", (ev) => {
    if (S.avisosAbertos && !ev.target.closest(".sino-caixa")) {
      S.avisosAbertos = false;
      render();
    }
  });
  var tick;
  function tickReenvio() {
    clearInterval(tick);
    tick = setInterval(() => {
      const b = app.querySelector('[data-a="reenviar"]');
      if (!b || S.tela !== "confirme") return clearInterval(tick);
      const s = Math.max(0, Math.ceil(((S.reenvioAte || 0) - Date.now()) / 1e3));
      b.disabled = s > 0;
      b.textContent = s > 0 ? `Reenviar em ${s} s` : "Reenviar e-mail";
      if (!s) clearInterval(tick);
    }, 1e3);
  }
  boot();
})();
