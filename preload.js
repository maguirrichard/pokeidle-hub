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
    desvioRelogio: 0,
    ultimoServidorAgora: null,
    vivos: new Map(),
    viuSelvagem: false,
    entrouEm: 0,
    huntAtual: null,
    enviados: []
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
  // 5. Carregamento dos catálogos oficiais do servidor (com fallback resiliente)
  let promessaJogo = null;
  Hub.carregarJogo = function() {
    if (promessaJogo) return promessaJogo;
    promessaJogo = (async () => {
      const url = (p) => location.origin + '/' + p;
      const safeImport = (p) => import(url(p)).catch((e) => { console.warn('[Hub] Módulo opcional falhou:', p, e); return {}; });
      const getJson = (p) => fetch(url(p), { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);

      const [cooldown, especiais, planilhas, outland, baseOutland, golpesOrre, megas, evolucoes, alias, tm, recompensa, ajustes, vendaNpc, analyser, cr, novos, outlandNovos, overrides, itens] = await Promise.all([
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

      Hub.jogo = { mod: { cooldown, especiais, tm, recompensa, analyser }, especies, precoItem, itens: itens?.items ?? [] };
      return Hub.jogo;
    })().catch((err) => { promessaJogo = null; console.error('[Hub] Falha em carregarJogo:', err); throw err; });
    return promessaJogo;
  };
  // 6. Simulador Completo de Hunts (XP/h, Ouro/h, Abates/h, TTK e Risco %)
  Hub.avaliarHunts = async function(ordem = 'xp') {
    if (!Hub.welcome || !Hub.eu) return null;
    const jogo = await Hub.carregarJogo();
    const eu = Hub.eu;
    const pk = (eu.pokemons ?? []).find(p => p.id === eu.activeId);
    if (!pk || !pk.stats) return null;

    const esp = jogo.especies.get(pk.speciesId);
    if (!esp) return null;

    const tiposPk = pk.tipos?.length ? pk.tipos : [esp.type1, esp.type2].filter(Boolean);
    const tabela = Hub.welcome.tabelaTipos ?? {};
    const fatorHunt = Hub.welcome.ampliacaoHunt ?? 1.5;
    const multDanoSelvagem = Hub.welcome.multDanoSelvagem ?? 1.8;
    const ef = (atq, d1, d2) => {
      const v = jogo.mod.analyser.efetividade(atq, d1, d2 ?? null, tabela);
      return v === 0 || v === 1 ? v : v > 1 ? 1 + (v - 1) * fatorHunt : v / fatorHunt;
    };

    const comSpeed = (cd) => jogo.mod.cooldown.cooldownGolpeComSpeed(cd, esp.baseSpeed, pk.ivs?.speed);
    const golpesPk = (esp.attacks ?? [])
      .filter(a => (a.learnLevel ?? 1) <= (pk.level ?? 1))
      .map(a => ({ ...a, cooldownMs: comSpeed(a.cooldownMs) }));
    if (pk.tmElemental && jogo.mod.tm?.golpeTmElemental) {
      const tm = jogo.mod.tm.golpeTmElemental(pk.tmElemental);
      golpesPk.push({ ...tm, cooldownMs: comSpeed(tm.cooldownMs) });
    }

    const temAoe = pk.tmAoe === true || pk.tmAoe === 'true' || pk.tmAoe === 1;
    const hpPk = pk.maxHp ?? Math.max(24, Math.round(pk.stats.hp * 12));
    const nivelTr = Number(eu.level) || 1;
    const resultados = [];

    for (const h of Hub.welcome.hunts ?? []) {
      const nivel = h.nivel ?? 1;
      if (nivel > nivelTr) continue;

      const especiesHunt = (h.especies ?? [])
        .map(e => ({ esp: jogo.especies.get(e.pokeId), pontos: Number(e.pontos) || 0 }))
        .filter(e => e.esp && e.pontos > 0);
      const totalPontos = especiesHunt.reduce((s, e) => s + e.pontos, 0);
      if (!totalPontos) continue;

      let ttkTotal = 0, xpKill = 0, ouroKill = 0, lootKill = 0, hitMedioTotal = 0, hitMaxPior = 0, inviavel = false;
      const gapS = Math.max(400, 900 - (pk.ivs?.speed || 1) * 10) / 1000;

      for (const { esp: alvo, pontos } of especiesHunt) {
        const w = pontos / totalPontos;
        const tiposAlvo = [alvo.type1, alvo.type2].filter(Boolean);
        const atkS = ((alvo.baseAtk ?? 0) + 32) * nivel / 100;
        const defS = ((alvo.baseDef ?? 0) + 32) * nivel / 100;
        const spAtkS = ((alvo.baseSpAtk ?? 0) + 32) * nivel / 100;
        const spDefS = ((alvo.baseSpDef ?? 0) + 32) * nivel / 100;
        const hpAlvo = Math.max(24, Math.round((((alvo.baseHp ?? 0) + 32) * nivel / 100) * 12)) * (Hub.welcome.multHpSelvagem ?? 5);

        let melhorDps = 0;
        for (const g of golpesPk) {
          const fisico = g.category !== 'SPECIAL';
          const d = (((2 * pk.level / 5 + 2) * Math.max(15, g.power) * Math.max(1, fisico ? pk.stats.atk : pk.stats.spAtk) / Math.max(1, fisico ? defS : spDefS)) / 50 + 2)
            * (tiposPk.includes(g.type) ? 1.5 : 1) * ef(g.type, tiposAlvo[0], tiposAlvo[1]) * 0.925;
          const dps = d / Math.max(gapS, g.cooldownMs / 1000);
          if (dps > melhorDps) melhorDps = dps;
        }
        if (melhorDps <= 0) { inviavel = true; break; }
        ttkTotal += w * (hpAlvo / melhorDps);

        const golpesAlvo = (alvo.attacks ?? []).filter(a => (a.learnLevel ?? 1) <= nivel);
        const danosAlvo = golpesAlvo.map(a => {
          const fisico = a.category !== 'SPECIAL';
          return (((2 * nivel / 5 + 2) * Math.max(15, a.power) * Math.max(1, fisico ? atkS : spAtkS) / Math.max(1, fisico ? pk.stats.def : pk.stats.spDef)) / 50 + 2)
            * (tiposAlvo.includes(a.type) ? 1.5 : 1) * ef(a.type, tiposPk[0], tiposPk[1]) * 0.925;
        });
        const invAlvo = (((2 * nivel / 5 + 2) * 30 * Math.max(1, atkS) / Math.max(1, pk.stats.def)) / 50 + 2)
          * ef(tiposAlvo[0], tiposPk[0], tiposPk[1]) * 0.925;
        const mediaAlvo = danosAlvo.length ? (danosAlvo.reduce((s, x) => s + x, 0) / danosAlvo.length) * 0.92 + invAlvo * 0.08 : invAlvo;
        const maxAlvo = (Math.max(invAlvo, ...danosAlvo) / 0.925) * multDanoSelvagem;

        hitMedioTotal += w * (mediaAlvo * multDanoSelvagem);
        hitMaxPior = Math.max(hitMaxPior, maxAlvo);

        xpKill += w * jogo.mod.recompensa.xpPorDerrota(h, nivel, alvo);
        ouroKill += w * jogo.mod.recompensa.ouroPorDerrotaHunt(h, nivel, alvo);
        for (const l of alvo.loot ?? []) {
          const preco = jogo.precoItem.get(l.name) ?? 0;
          if (preco && l.chance > 0) lootKill += w * (l.chance / 100000) * (((l.minCount ?? 1) + (l.maxCount ?? 1)) / 2) * preco;
        }
      }

      if (inviavel || !Number.isFinite(ttkTotal)) continue;
      const nSpawns = Math.max(1, Math.min(16, Math.round(totalPontos)));
      const cicloS = Math.max(ttkTotal + 1.0, 1.8);
      let kph = Math.min(3600 / cicloS, nSpawns * 3600 / (nSpawns * (cicloS + 1.6) + 2.8));
      let engajados = 1;

      if (temAoe) {
        const kAoe = Math.min(nSpawns * 3600 / (15 * 1.9 + 2.8), 3600 * 15 / Math.max(ttkTotal, 1.8));
        if (kAoe > kph) kph = kAoe;
        engajados = Math.min(15, 1 + (kph * ttkTotal) / 3600);
      }
      if (nivel > 150) {
        const sinnoh = h.regiao === 'sinnoh' || String(h.slug).endsWith('_sinnoh');
        kph = Math.min(kph, nSpawns * 3600 / (sinnoh ? 30 : 65));
      }

      const hitPior = hitMaxPior + (engajados - 1) * hitMedioTotal;
      const riscoPct = Math.round((hitPior / hpPk) * 100);

      resultados.push({
        slug: h.slug,
        nome: h.nome,
        nivel,
        regiao: h.regiao ?? h.area ?? '',
        xpH: Math.round(kph * xpKill),
        ouroH: Math.round(kph * (ouroKill + lootKill)),
        kph: Math.round(kph),
        ttk: Number(ttkTotal.toFixed(1)),
        riscoPct,
        umHit: riscoPct >= 100
      });
    }

    resultados.sort((a, b) => {
      if (ordem === 'ouro') return b.ouroH - a.ouroH;
      if (ordem === 'abates') return b.kph - a.kph;
      return b.xpH - a.xpH;
    });

    const atualObj = resultados.find(r => r.slug === Hub.huntAtual) || null;
    return { atualSlug: Hub.huntAtual, atual: atualObj, topList: resultados.slice(0, 12) };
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

  // 8. Projeção de Evolução Final Natural (ignora formas Mega)
  Hub.avaliarEvolucaoNatural = async function(pk) {
    const jogo = await Hub.carregarJogo();
    const espInicial = jogo?.especies?.get(pk.speciesId);
    if (!espInicial) {
      return { finalName: pk.nome, finalNote: Number(pk.nota) || 0, refEsp: {} };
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
      refEsp: finalEsp
    };
  };
})(globalThis);
`;

webFrame.executeJavaScript(INJECTED_SCRIPT).catch((err) => {
  console.error("Erro ao injetar script no webview:", err);
});
