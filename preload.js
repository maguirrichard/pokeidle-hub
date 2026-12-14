const { webFrame } = require("electron");

const INJECTED_SCRIPT = `
(function(root) {
  'use strict';
  if (root.__pokeidleHub) return;

  const Hub = (root.__pokeidleHub = {
    socket: null,
    welcome: null,
    eu: null,
    jogo: null,
    ritmo: root.__pokeidleHunt?.ritmo || null,
    desvioRelogio: 0,
    ultimoServidorAgora: null,
    vivos: new Map(),
    viuSelvagem: false,
    entrouEm: 0,
    huntAtual: null,
    enviados: [],
    cacheSprites: new Map()
  });

  // 1. Reconstrução do estado delta oficial do jogo
  let mesclar = null;
  const filaDelta = [];

  import(location.origin + '/shared/estado-delta.mjs')
    .then((m) => {
      mesclar = m.criarMescladorDeEstado();
      for (const parcial of filaDelta.splice(0)) aplicarDelta(parcial);
    })
    .catch((err) => console.error('[Hub] Erro ao carregar estado-delta:', err));

  function aplicarDelta(parcial) {
    if (!mesclar) {
      filaDelta.push(parcial);
      return;
    }
    const estadoAtualizado = mesclar(parcial);
    if (estadoAtualizado) {
      Hub.eu = estadoAtualizado;
      if (estadoAtualizado.servidorAgora && estadoAtualizado.servidorAgora !== Hub.ultimoServidorAgora) {
        Hub.ultimoServidorAgora = estadoAtualizado.servidorAgora;
        Hub.desvioRelogio = estadoAtualizado.servidorAgora - Date.now();
      }
      if ((estadoAtualizado.huntSlug ?? null) !== Hub.huntAtual) {
        Hub.huntAtual = estadoAtualizado.huntSlug ?? null;
        Hub.entrouEm = Date.now();
      }
    }
  }

  // 2. Controle de mobs vivos no campo
  const naoSelvagem = (m) => m.bn || m.ti !== undefined || m.cura || m.tm || m.depot || m.tr;
  function atualizarCampo(m) {
    for (const x of m?.mobs ?? []) {
      if (naoSelvagem(x)) continue;
      Hub.viuSelvagem = true;
      if (x.x) Hub.vivos.set(x.s, false);
      else if (x.x === false || !Hub.vivos.has(x.s)) Hub.vivos.set(x.s, true);
    }
    for (const slot of m?.fora ?? []) Hub.vivos.delete(slot);
  }

  function aoReceberMensagem(ev) {
    if (typeof ev.data !== 'string') return;
    const cab = ev.data.slice(0, 45);
    let tipo = null;
    if (cab.includes('"t":"welcome"')) tipo = 'welcome';
    else if (cab.includes('"t":"estado"')) tipo = 'estado';
    else if (cab.includes('"t":"campo.init"')) tipo = 'campo.init';
    else if (cab.includes('"t":"campo"')) tipo = 'campo';
    if (!tipo) return;

    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }

    if (tipo === 'welcome') {
      Hub.welcome = msg;
      if (msg.estado) aplicarDelta({ ...msg.estado, cheio: true });
    } else if (tipo === 'estado') {
      if (msg.estado) aplicarDelta(msg.estado);
    } else if (tipo === 'campo.init') {
      Hub.vivos.clear();
      Hub.viuSelvagem = false;
      atualizarCampo(msg);
    } else if (tipo === 'campo') {
      atualizarCampo(msg);
    }
  }

  // 3. Hook no WebSocket nativo
  const OriginalWS = root.WebSocket;
  function WebSocketHub(...args) {
    const ws = new OriginalWS(...args);
    try {
      const alvo = new URL(String(args[0]), location.href);
      if (alvo.host === location.host) {
        ws.addEventListener('message', aoReceberMensagem);
        Hub.socket = ws;
      }
    } catch {}
    return ws;
  }
  WebSocketHub.prototype = OriginalWS.prototype;
  for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) WebSocketHub[k] = OriginalWS[k];
  root.WebSocket = WebSocketHub;

  // 4. Envio seguro de comandos com rate-limit (máx 180/hora, intervalo mín 1.2s)
  Hub.enviar = function(payload) {
    const ws = Hub.socket;
    if (!ws || ws.readyState !== OriginalWS.OPEN) return false;
    const agora = Date.now();
    while (Hub.enviados.length && agora - Hub.enviados[0] > 3600000) Hub.enviados.shift();
    if (Hub.enviados.length >= 180) return false;
    if (Hub.enviados.length && agora - Hub.enviados[Hub.enviados.length - 1] < 1200) return false;
    ws.send(JSON.stringify(payload));
    Hub.enviados.push(agora);
    return true;
  };

  // 5. Carregamento dos catálogos e módulos oficiais do servidor
  let promessaJogo = null;
  Hub.carregarJogo = function() {
    if (promessaJogo) return promessaJogo;
    promessaJogo = (async () => {
      const url = (p) => location.origin + '/' + p;
      const safeImport = (p) => import(url(p)).catch((e) => { console.warn('[Hub] Módulo opcional falhou:', p, e); return {}; });
      const getJson = (p) => fetch(url(p), { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);

      const [
        cooldown, especiais, planilhas, outland, baseOutland, golpesOrre,
        megas, evolucoes, alias, tm, recompensa, ajustes, vendaNpc,
        analyser, ginasios, sazonal, prey, bestiario, bicicletas, desmoralizado,
        cr, novos, outlandNovos, overrides, itens
      ] = await Promise.all([
        safeImport('shared/cooldown-golpes.mjs'),
        safeImport('shared/golpes-especiais.mjs'),
        safeImport('shared/golpes-planilhas.mjs'),
        safeImport('shared/outland.mjs'),
        safeImport('shared/herdar-base-outland.mjs'),
        safeImport('shared/herdar-golpes-orre.mjs'),
        safeImport('shared/megas.mjs'),
        safeImport('shared/evolucoes-cruzadas.mjs'),
        safeImport('shared/alias-item.mjs'),
        safeImport('shared/tm-elemental.mjs'),
        safeImport('shared/recompensa-hunt.mjs'),
        safeImport('shared/ajustes-especie-espelho.mjs'),
        safeImport('shared/venda-npc-item.mjs'),
        safeImport('hunt-analyser.mjs'),
        safeImport('shared/ginasios.mjs'),
        safeImport('shared/dia-sazonal.mjs'),
        safeImport('shared/prey.mjs'),
        safeImport('shared/bestiario.mjs'),
        safeImport('shared/bicicletas.mjs'),
        safeImport('shared/desmoralizado.mjs'),
        getJson('assets/creatures.json'),
        getJson('assets/creatures-novos.json'),
        getJson('assets/creatures-outland-novos.json'),
        getJson('assets/creatures-audit-overrides.json'),
        getJson('assets/items.json'),
      ]);

      const lista = [...(cr?.creatures ?? []), ...(novos?.creatures ?? []), ...(outlandNovos?.creatures ?? [])];
      outland.aplicarRemapOutlandLista?.(lista);
      for (const o of overrides?.overrides ?? []) {
        const c = lista.find(x => x.pokeId === o.pokeId);
        if (!c) continue;
        for (const k of ['baseHp', 'baseAtk', 'baseDef', 'baseSpAtk', 'baseSpDef', 'baseSpeed']) {
          if (typeof o[k] === 'number') c[k] = o[k];
        }
        if (Array.isArray(o.attacks)) c.attacks = o.attacks.map(a => ({ ...a }));
      }
      planilhas.aplicarGolpesDasPlanilhas?.((id) => lista.filter(c => c.pokeId === id));
      baseOutland.herdarBaseOutland?.(lista);
      evolucoes.aplicarCadeiasTruncadas?.(lista);
      evolucoes.normalizarEvolveLevel600?.(lista);
      ajustes.aplicarAjustesHuntLevel?.((id) => lista.find(c => c.pokeId === id));

      const especies = new Map();
      for (const c of lista) {
        if (outland.isEspelhoFantasmaPokeId?.(c.pokeId)) continue;
        for (const l of c.loot ?? []) {
          if (alias.resolverNomeItem) l.name = alias.resolverNomeItem(l.name);
        }
        if (c.loot?.length && vendaNpc.itemMortoPorNome) {
          c.loot = c.loot.filter(l => !vendaNpc.itemMortoPorNome(l.name));
        }
        especies.injetarGolpesEspeciais?.(c);
        especies.set(c.pokeId, c);
      }
      golpesOrre.herdarGolpesOrre?.(lista);
      if (megas.criarEspeciesMega) {
        for (const mega of megas.criarEspeciesMega(lista)) especies.set(mega.pokeId, mega);
      }

      const precoItem = new Map();
      for (const i of itens?.items ?? []) {
        if (i?.name) precoItem.set(i.name, Number(i.npcPrice) || 0);
      }

      Hub.jogo = {
        mod: { cooldown, especiais, tm, recompensa, analyser, ginasios, sazonal, prey, bestiario, bicicletas, desmoralizado },
        especies, precoItem, itens: itens?.items ?? []
      };
      return Hub.jogo;
    })().catch((err) => { promessaJogo = null; console.error('[Hub] Falha em carregarJogo:', err); throw err; });
    return promessaJogo;
  };

  // 5.1 Extrator oficial de Sprites do atlas do PokeIdle
  async function recortarSpriteAtlas({ img, x, y, w, h }) {
    const atlas = new Image();
    atlas.src = img;
    await atlas.decode();
    const janela = document.createElement('canvas');
    janela.width = w;
    janela.height = h;
    const g = janela.getContext('2d', { willReadFrequently: true });
    g.drawImage(atlas, x, y, w, h, 0, 0, w, h);
    const { data } = g.getImageData(0, 0, w, h);
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        if (data[(py * w + px) * 4 + 3] <= 16) continue;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px);
        y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
    }
    if (x1 < 0) return null;
    const largura = x1 - x0 + 1;
    const altura = y1 - y0 + 1;
    const lado = 72;
    const saida = document.createElement('canvas');
    saida.width = saida.height = lado;
    const k = lado / Math.max(largura, altura);
    const ctx = saida.getContext('2d');
    ctx.imageSmoothingEnabled = k < 1;
    ctx.drawImage(janela, x0, y0, largura, altura, (lado - largura * k) / 2, (lado - altura * k) / 2, largura * k, altura * k);
    return saida.toDataURL();
  }

  Hub.obterSprites = async function(looktypes) {
    const ids = [...new Set((looktypes || []).map(Number).filter(n => n > 0))];
    const faltam = ids.filter(lt => !Hub.cacheSprites.has(lt));
    for (let i = 0; i < faltam.length; i += 40) {
      const lote = faltam.slice(i, i + 40);
      try {
        const r = await fetch(location.origin + '/tracker/api/sprites?lt=' + lote.join(','));
        if (!r.ok) continue;
        const { retratos = {} } = await r.json();
        await Promise.all(lote.map(async (lt) => {
          const dataUrl = retratos[lt]?.img ? await recortarSpriteAtlas(retratos[lt]).catch(() => null) : null;
          if (dataUrl) Hub.cacheSprites.set(lt, dataUrl);
        }));
      } catch (e) {
        console.warn('[Hub] Erro ao carregar sprites:', e);
      }
    }
    const mapa = {};
    for (const lt of ids) {
      if (Hub.cacheSprites.has(lt)) mapa[lt] = Hub.cacheSprites.get(lt);
    }
    return mapa;
  };

  function formatarRegiaoHunt(h, espPrincipal) {
    const raw = String(h.regiao ?? h.region ?? h.area ?? '').trim().toLowerCase();
    const slug = String(h.slug ?? '').toLowerCase();
    const nivel = Number(h.nivel ?? 0);

    // 1. Outland (tem prioridade mesmo se area vier como 'kanto')
    if (
      raw === 'outland' ||
      slug.includes('outland') ||
      h.outland ||
      /^(brave|tribal|ancient|war|furious|enigmatic|charged|magnetic|evil|freezing|psy|heavy|roll|milch|hard|brute|dark|trickmaster|banshee|enraged|taekwondo|magma|toxic)_/.test(slug)
    ) {
      return 'Outland';
    }

    // 2. Sufixos explícitos no slug
    if (slug.endsWith('_johto')) return 'Johto';
    if (slug.endsWith('_hoenn')) return 'Hoenn';
    if (slug.endsWith('_sinnoh')) return 'Sinnoh';
    if (slug.endsWith('_unova')) return 'Unova';
    if (slug.endsWith('_kalos')) return 'Kalos';
    if (slug.endsWith('_alola')) return 'Alola';
    if (slug.endsWith('_galar')) return 'Galar';
    if (slug.endsWith('_hisui')) return 'Hisui';
    if (slug.endsWith('_paldea')) return 'Paldea';

    // 3. Desempate Kanto vs Johto (o servidor envia area: 'kanto' para ambos)
    if (raw === 'kanto') {
      return nivel >= 200 ? 'Johto' : 'Kanto';
    }

    // 4. Demais regiões enviadas pelo servidor
    const mapaNomes = {
      johto: 'Johto',
      hoenn: 'Hoenn',
      sinnoh: 'Sinnoh',
      unova: 'Unova',
      kalos: 'Kalos',
      alola: 'Alola',
      galar: 'Galar',
      hisui: 'Hisui',
      paldea: 'Paldea',
      orre: 'Orre',
      sevii: 'Ilhas Sevii'
    };

    if (raw && mapaNomes[raw]) return mapaNomes[raw];
    if (raw) return raw.charAt(0).toUpperCase() + raw.slice(1);

    // 5. Fallback por nível mínimo da aba do mapa
    if (nivel >= 75000) return 'Paldea';
    if (nivel >= 40000) return 'Galar';
    if (nivel >= 25000) return 'Alola';
    if (nivel >= 10000) return 'Kalos';
    if (nivel >= 5000) return 'Unova';
    if (nivel >= 1000) return 'Sinnoh';
    if (nivel >= 500) return 'Hoenn';
    if (nivel >= 200) return 'Johto';
    if (nivel >= 150) return 'Outland';

    return 'Kanto';
  }

  // 6. Simulador Oficial de Hunts
  Hub.avaliarHunts = async function(ordem = 'xp', tipoOverride = null) {
    if (!Hub.welcome || !Hub.eu) return null;
    const jogo = await Hub.carregarJogo();
    const eu = Hub.eu;
    const mod = jogo.mod;
    const agora = Date.now() + Hub.desvioRelogio;
    const pk = (eu.pokemons ?? []).find(p => p.id === eu.activeId);
    if (!pk || !pk.stats) return null;

    const esp = jogo.especies.get(pk.speciesId);
    if (!esp) return null;

    const tiposPk = pk.tipos?.length ? pk.tipos : [esp.type1, esp.type2].filter(Boolean);
    const tabela = Hub.welcome.tabelaTipos ?? {};
    const fatorHunt = Hub.welcome.ampliacaoHunt ?? 1.5;
    const multDanoSelvagem = Hub.welcome.multDanoSelvagem ?? 1.8;
    const ef = (atq, d1, d2) => {
      const v = mod.analyser.efetividade(atq, d1, d2 ?? null, tabela);
      return v === 0 || v === 1 ? v : v > 1 ? 1 + (v - 1) * fatorHunt : v / fatorHunt;
    };

    let multXpPk = 1;
    if (eu.bonusXp && Array.isArray(eu.bonusXp.partes)) {
      const fator = (x, k) => Number(x?.[k]) || 1;
      const resto = fator(eu.bonusXp, 'pk') / eu.bonusXp.partes.reduce((m, x) => m * fator(x, 'pk'), 1);
      const partesValidas = eu.bonusXp.partes.filter(x => !(Number(x.ate) > 0) || x.ate > agora);
      multXpPk = partesValidas.reduce((m, x) => m * fator(x, 'pk'), 1) * (Math.abs(resto - 1) < 1e-4 ? 1 : resto);
    } else {
      multXpPk = mod.analyser.multXpPokemon?.(eu, agora, Hub.welcome.tiposBoost ?? []) ?? 1;
    }

    const tipoServidor = eu.diaSazonal?.tipo ?? null;
    const tipoDoDia = tipoOverride === 'NONE' ? null : (tipoOverride || tipoServidor);
    const escudo = !!tipoDoDia && (mod.sazonal?.escudoSazonal
      ? mod.sazonal.escudoSazonal(eu.level, eu.loja?.medianaServidor)
      : (Number(eu.loja?.medianaServidor) > 1 && Number(eu.level) < Number(eu.loja?.medianaServidor)));

    const podio = mod.ginasios?.buffGinasioDoPokemon?.(tiposPk, eu.ginasiosPodio ?? eu.ginasios ?? null);
    const multPodio = (podio ? 1 + podio.pct / 100 : 1) * (pk.desmoralizado ? (mod.desmoralizado?.DANO_DESMORALIZADO ?? 0.9) : 1);

    const efeitosPrey = (mod.prey?.efeitosDoPrey && mod.sazonal?.chaveDoDiaSazonal)
      ? mod.prey.efeitosDoPrey(eu.automation, mod.sazonal.chaveDoDiaSazonal(agora))
      : [];

    let bpBestiario = null;
    if (mod.bestiario?.bonusPorTipo && eu.pokedex) {
      const listaBst = mod.bestiario.especiesDoBestiario(Hub.welcome.hunts ?? [], (id) => jogo.especies.get(id));
      const abates = new Map(listaBst.map(e => [e.chave, (Number(eu.pokedex[e.chave]?.k) || 0) + (e.pokeId !== e.chave ? Number(eu.pokedex[e.pokeId]?.k) || 0 : 0)]));
      bpBestiario = mod.bestiario.bonusPorTipo(listaBst, (chave) => abates.get(chave));
    }

    const rarBike = eu.bicicleta?.equipadaRar;
    const velBike = (rarBike && eu.bicicleta?.equipada != null)
      ? (Number(Hub.welcome.bicicletas?.raridades?.find(r => r.id === rarBike)?.velocidade ?? mod.bicicletas?.velocidadeDaRaridade?.(rarBike)) || 0)
      : 0;

    const comSpeed = (cd) => mod.cooldown.cooldownGolpeComSpeed(cd, esp.baseSpeed, pk.ivs?.speed);
    const golpesPk = (esp.attacks ?? [])
      .filter(a => (a.learnLevel ?? 1) <= (pk.level ?? 1))
      .map(a => ({ ...a, cooldownMs: comSpeed(a.cooldownMs) }));

    const ivSpd = Math.min(32, Math.max(1, Math.round(Number(pk.ivs?.speed) || 1)));
    const gapS = Math.max(400, 900 - ivSpd * 10) / 1000;
    const cdInvS = Math.max(400, 2000 - ivSpd * 10) / 1000;
    const hpPk = pk.maxHp ?? Math.max(24, Math.round(pk.stats.hp * 12));
    const aoe = !!pk.tmAoe;
    const nivelTr = Number(eu.level) || 1;
    const ritmo = Hub.ritmo;

    function simAbate(golpes, investida, hps, mortoS) {
      const ord = golpes.map((_, i) => i).filter(i => golpes[i].d > 0).sort((a, b) => golpes[b].d - golpes[a].d);
      const pronto = golpes.map(() => 0);
      let proxInv = 0, t = 0, luta = 0;
      for (const hp of hps) {
        let feito = 0, ini = t, ultimo = t, atqs = 0;
        while (feito < hp) {
          if (++atqs > 4000) return Infinity;
          let i = -1;
          for (const j of ord) if (pronto[j] <= t) { i = j; break; }
          if (i >= 0) { feito += golpes[i].d; pronto[i] = t + golpes[i].cdS; ultimo = t; t += gapS; }
          else if (investida.d > 0 && proxInv <= t) { feito += investida.d; proxInv = t + investida.cdS; ultimo = t; t += gapS; }
          else {
            let prox = investida.d > 0 ? proxInv : Infinity;
            for (const j of ord) if (pronto[j] < prox) prox = pronto[j];
            if (!Number.isFinite(prox)) return Infinity;
            t = Math.max(t, prox);
          }
        }
        luta += ultimo - ini;
        t = ultimo + mortoS;
      }
      return luta / hps.length;
    }

    const resultados = [];
    for (const h of Hub.welcome.hunts ?? []) {
      const nivel = h.nivel ?? 1;
      if (nivel > nivelTr) continue;

      const especiesHunt = (h.especies ?? [])
        .map(e => ({ esp: jogo.especies.get(e.pokeId), pontos: Number(e.pontos) || 0 }))
        .filter(e => e.esp && e.pontos > 0);
      const total = especiesHunt.reduce((s, e) => s + e.pontos, 0);
      if (!total) continue;

      const isOutland = h.area === 'outland' || h.regiao === 'outland' || String(h.slug ?? '').includes('outland');
      const tipoHunt = isOutland ? null : tipoDoDia;
      const multSazonal = (atq, def) => (tipoHunt && mod.sazonal?.multDanoSazonal ? mod.sazonal.multDanoSazonal(tipoHunt, atq, def) : 1);

      let sMapa = 3.41, sAoeMapa = 3.41, fixo = 3.41 * 0.493, fixoAoe = 3.41 * 0.381, onda = 12;
      if (ritmo) {
        const mapKey = ritmo.hunts?.[h.slug];
        const m = mapKey ? ritmo.mapas?.[mapKey] : null;
        if (m) {
          sMapa = m.s;
          sAoeMapa = m.sAoe ?? sMapa / (ritmo.ganhoAoe ?? 1.096);
          fixo = m.sBike > 0 ? Math.min(sMapa, Math.max(0, 2 * m.sBike - sMapa)) : sMapa * (ritmo.fixoBike ?? 0.493);
          fixoAoe = m.sAoeBike > 0 ? Math.min(sAoeMapa, Math.max(0, 2 * m.sAoeBike - sAoeMapa)) : sAoeMapa * (ritmo.fixoBikeAoe ?? 0.381);
          onda = m.onda ?? ritmo.onda ?? 12;
        } else {
          const tipoTroca = ritmo.trocados?.[h.slug];
          const fTipo = tipoTroca ? ritmo.faixasPorTipo?.[tipoTroca] : null;
          sMapa = fTipo?.mediana ?? ritmo.faixa?.mediana ?? 3.41;
          sAoeMapa = sMapa / (ritmo.ganhoAoe ?? 1.096);
          fixo = sMapa * (ritmo.fixoBike ?? 0.493);
          fixoAoe = sAoeMapa * (ritmo.fixoBikeAoe ?? 0.381);
          onda = fTipo?.onda ?? ritmo.onda ?? 12;
        }
      }
      if (velBike > 0) {
        sMapa = fixo + (sMapa - fixo) / (1 + velBike);
        sAoeMapa = fixoAoe + (sAoeMapa - fixoAoe) / (1 + velBike);
      }

      let ttk = 0, dps = 0, hitMax = 0, xpKill = 0, ouroKill = 0, extras = 0, inviavel = false;
      const lutas = [];

      for (const { esp: alvo, pontos } of especiesHunt) {
        const w = pontos / total;
        const tiposAlvo = [alvo.type1, alvo.type2].filter(Boolean);
        const tiposAlvoDia = escudo ? [] : tiposAlvo;
        const atkS = ((alvo.baseAtk ?? 0) + 32) * nivel / 100;
        const defS = ((alvo.baseDef ?? 0) + 32) * nivel / 100;
        const spAtkS = ((alvo.baseSpAtk ?? 0) + 32) * nivel / 100;
        const spDefS = ((alvo.baseSpDef ?? 0) + 32) * nivel / 100;

        const preyDano = mod.prey?.multDanoPrey?.(efeitosPrey, alvo.pokeId) ?? 1;
        const multBst = mod.bestiario?.multBestiario?.(bpBestiario, tiposAlvo) ?? 1;
        extras += mod.prey?.extrasDeSpawnPrey?.(efeitosPrey, alvo.pokeId) ?? 0;
        const multEu = multPodio * multSazonal(tiposPk, tiposAlvoDia) * preyDano * multBst;

        const golpes = golpesPk.map(g => {
          const fis = g.category !== 'SPECIAL';
          const d = multEu * (((2 * pk.level / 5 + 2) * Math.max(15, g.power) * Math.max(1, fis ? pk.stats.atk : pk.stats.spAtk) / Math.max(1, fis ? defS : spDefS)) / 50 + 2)
            * (tiposPk.includes(g.type) ? 1.5 : 1) * ef(g.type, tiposAlvo[0], tiposAlvo[1]) * 0.925;
          return { d, cdS: g.cooldownMs / 1000 };
        });

        const tipoInv = (tiposPk[1] && ef(tiposPk[0], tiposAlvo[0], tiposAlvo[1]) === 0) ? tiposPk[1] : tiposPk[0];
        const investida = {
          d: multEu * (((2 * pk.level / 5 + 2) * 30 * Math.max(1, pk.stats.atk) / Math.max(1, defS)) / 50 + 2)
            * 1.5 * ef(tipoInv, tiposAlvo[0], tiposAlvo[1]) * 0.925,
          cdS: cdInvS
        };

        const multHp = Hub.welcome.multHpSelvagem ?? 5;
        const hps = [];
        for (let k = 0; k < 32; k++) {
          const iv = 1 + Math.floor(k * 32 / 32 + 0.5);
          const hpSt = ((alvo.baseHp ?? 0) + 2 * iv) * nivel / 100;
          hps.push(Math.max(24, Math.round(hpSt * 12)) * multHp);
        }

        const s = simAbate(golpes, investida, hps, sMapa);
        if (!Number.isFinite(s)) { inviavel = true; break; }
        ttk += w * s;
        lutas.push({ w, golpes, investida, hps });

        const preyDef = mod.prey?.multDefesaPrey?.(efeitosPrey, alvo.pokeId) ?? 1;
        const multAlvo = multDanoSelvagem * multSazonal(tiposAlvoDia, tiposPk) * preyDef;
        const golpesAlvo = (alvo.attacks ?? []).filter(a => (a.learnLevel ?? 1) <= nivel);
        const danosAlvo = golpesAlvo.map(a => {
          const fis = a.category !== 'SPECIAL';
          return (((2 * nivel / 5 + 2) * Math.max(15, a.power) * Math.max(1, fis ? atkS : spAtkS) / Math.max(1, fis ? pk.stats.def : pk.stats.spDef)) / 50 + 2)
            * (tiposAlvo.includes(a.type) ? 1.5 : 1) * ef(a.type, tiposPk[0], tiposPk[1]) * 0.925;
        });
        const invAlvo = (((2 * nivel / 5 + 2) * 30 * Math.max(1, atkS) / Math.max(1, pk.stats.def)) / 50 + 2)
          * 1.5 * ef(tiposAlvo[0], tiposPk[0], tiposPk[1]) * 0.925;
        const mediaAlvo = danosAlvo.length ? (danosAlvo.reduce((acc, x) => acc + x, 0) / danosAlvo.length) * 0.92 + invAlvo * 0.08 : invAlvo;
                dps += w * (mediaAlvo * multAlvo / 1.4);
        hitMax = Math.max(hitMax, (Math.max(invAlvo, ...danosAlvo) / 0.925) * multAlvo);
        xpKill += w * mod.recompensa.xpPorDerrota(h, nivel, alvo);
        ouroKill += w * mod.recompensa.ouroPorDerrotaHunt(h, nivel, alvo);
      }

      if (inviavel || !Number.isFinite(ttk)) continue;

      const tempoMortoFn = (F) => {
        const encurta = Math.max(0, 0.83 * sMapa - 1.41);
        return sMapa - encurta * (1 - Math.exp(-F / 2.8));
      };
      const piso = tempoMortoFn(Infinity);
      if (ttk > 0.02 && sMapa - piso > 0.02) {
        const noPiso = lutas.reduce((t, l) => t + l.w * simAbate(l.golpes, l.investida, l.hps, piso), 0);
        if (Number.isFinite(noPiso)) {
          const lutaCom = (m) => ttk + (m - sMapa) * (noPiso - ttk) / (piso - sMapa);
          let lo = piso, hi = sMapa;
          for (let i = 0; i < 30; i++) {
            const m = (lo + hi) / 2;
            if (tempoMortoFn(lutaCom(m)) >= m) lo = m; else hi = m;
          }
          ttk = lutaCom((lo + hi) / 2);
        }
      }

      const porGolpe = aoe ? 2 : 1;
      const luta = ttk / porGolpe;
      const morto = tempoMortoFn(luta);
      let porAbate = morto + luta;
      if (extras > 0 && onda > 0) {
        porAbate = (onda * porAbate + extras * (Math.min(0.5, morto) + luta)) / (onda + extras);
      }

      const kph = 3600 / porAbate;
      const umHit = hitMax >= hpPk;
      const abatesPorVida = umHit ? hpPk / hitMax : 999;
      const tempoMorte = 3 + 20.6 * 0.51;
      const vidaS = abatesPorVida * (3600 / kph);
      const uptime = vidaS / (vidaS + tempoMorte);
      const kphEf = kph * uptime;

      const principal = (h.especies ?? []).reduce((m, e) => (!m || Number(e.pontos) > Number(m.pontos) ? e : m), null);
      const espPrincipal = principal ? jogo.especies.get(principal.pokeId) : null;

      resultados.push({
        slug: h.slug,
        nome: h.nome,
        nivel,
        regiao: formatarRegiaoHunt(h, espPrincipal),
        looktype: Number(espPrincipal?.looktype) || 0,
        xpH: Math.round(kphEf * xpKill * multXpPk),
        ouroH: Math.round(kphEf * ouroKill),
        kph: Math.round(kphEf),
        ttk: Number(ttk.toFixed(1)),
        riscoPct: Math.round((hitMax / hpPk) * 100),
        umHit
      });
    }

    resultados.sort((a, b) => {
      if (ordem === 'ouro') return b.ouroH - a.ouroH;
      if (ordem === 'abates') return b.kph - a.kph;
      return b.xpH - a.xpH;
    });

    const atualObj = resultados.find(r => r.slug === Hub.huntAtual) || null;
    return {
      atualSlug: Hub.huntAtual,
      atual: atualObj,
      topList: resultados.slice(0, 15),
      diaSazonal: {
        tipoServidor,
        tipoAplicado: tipoDoDia,
        escudo,
        isSimulado: !!tipoOverride
      }
    };
  };

  // 7. Troca segura de hunt
  Hub.irParaHunt = function(slug) {
    if (!Hub.eu || !slug) return { ok: false, motivo: 'sem_estado' };
    if (Hub.eu.huntSlug === slug) return { ok: true, jaEstava: true };
    if (Hub.eu.noCentro || Hub.eu.safari?.dentro || Hub.eu.casa?.dentro || Hub.eu.boss?.arena) {
      return { ok: false, motivo: 'local_bloqueado' };
    }
    if (Date.now() - Hub.entrouEm < 12000) {
      return { ok: false, motivo: 'cooldown_entrada' };
    }
    const campoLimpo = Hub.viuSelvagem && ![...Hub.vivos.values()].some(Boolean);
    const foraCombate = (Number(Hub.eu.combateOndaSeq) || 0) < (Number(Hub.eu.ondaSeq) || 0);
    const agoraSrv = Date.now() + Hub.desvioRelogio;
    const travaLivre = agoraSrv >= (Number(Hub.eu.centroLivreEm) || 0) + 500;

    if (!campoLimpo && !foraCombate && !travaLivre) {
      return { ok: false, motivo: 'em_combate' };
    }

    const enviado = Hub.enviar({ t: 'hunt.select', slug });
    return { ok: enviado, motivo: enviado ? 'enviado' : 'rate_limit' };
  };

  // 8. Projeção de Evolução Final Natural (ignora formas Mega) + Looktype para Sprite
  Hub.avaliarEvolucaoNatural = async function(pk) {
    const jogo = await Hub.carregarJogo();
    const espInicial = jogo?.especies?.get(pk.speciesId);
    const looktype = pk.shiny
      ? (Hub.welcome?.shinyLooks?.[pk.speciesId] ?? Hub.welcome?.shinyLooksOutland?.[pk.speciesId] ?? espInicial?.looktype ?? 0)
      : (espInicial?.looktype ?? 0);

    if (!espInicial) {
      return { finalName: pk.nome, finalNote: Number(pk.nota) || 0, refEsp: {}, looktype: Number(looktype) || 0 };
    }

    const bstOf = (e) =>
      (Number(e.baseHp) || 0) +
      (Number(e.baseAtk) || 0) +
      (Number(e.baseDef) || 0) +
      (Number(e.baseSpAtk) || 0) +
      (Number(e.baseSpDef) || 0) +
      (Number(e.baseSpeed) || 0);

    let finalEsp = espInicial;
    const visited = new Set();

    while (finalEsp && Array.isArray(finalEsp.evolutions) && finalEsp.evolutions.length > 0 && !visited.has(finalEsp.pokeId)) {
      visited.add(finalEsp.pokeId);
      const naturalEvo = finalEsp.evolutions.find((ev) => {
        if (ev.isMega || ev.mega || ev.tipo === 'mega') return false;
        const nextId = String(ev.toSpeciesId ?? ev.pokeId ?? '').toLowerCase();
        if (nextId.includes('mega')) return false;
        const cand = jogo.especies.get(ev.toSpeciesId ?? ev.pokeId);
        return cand && !cand.isMega && !String(cand.name || '').toLowerCase().startsWith('mega ');
      });

      if (!naturalEvo) break;
      const nextEsp = jogo.especies.get(naturalEvo.toSpeciesId ?? naturalEvo.pokeId);
      if (!nextEsp) break;
      finalEsp = nextEsp;
    }

    const notaAtual = Number(pk.nota) || 0;
    const bstInicial = bstOf(espInicial);
    const bstFinal = bstOf(finalEsp);
    const notaProjetada = bstInicial > 0 && bstFinal > bstInicial
      ? Number((notaAtual * (bstFinal / bstInicial)).toFixed(3))
      : notaAtual;

    return {
      finalName: finalEsp.name || pk.nome,
      finalNote: Math.max(notaAtual, notaProjetada),
      refEsp: finalEsp,
      looktype: Number(looktype) || 0
    };
  };
})(globalThis);
`;

webFrame.executeJavaScript(INJECTED_SCRIPT).catch((err) => {
  console.error("Erro ao injetar script no webview:", err);
});
