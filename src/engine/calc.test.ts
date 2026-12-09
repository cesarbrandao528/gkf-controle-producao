import test from 'node:test';
import assert from 'node:assert/strict';
import { Motor } from './motor';
import { calc, calcOSE, calcEscProfMedia, fmt, pn, dbr, ordC, stC, filtC, dashRows, buildDash } from './calc';
import { Config, Contrato, PrecoItem } from '../types';

test('Motor: parses and executes arithmetic and cell references', () => {
  const cells = {
    A1: 10,
    A2: 25,
    A3: '=A1+A2',
    B1: '=A3*2',
  };
  const compiled = Motor.build(cells);
  const runtime = Motor.run(compiled, {});
  assert.equal(runtime.get('A3'), 35);
  assert.equal(runtime.get('B1'), 70);
});

test('Motor: IF, SUM and ROUND functions work accurately', () => {
  const cells = {
    A1: 5.456,
    A2: 2.123,
    A3: '=ROUND(A1+A2, 2)',
    A4: '=IF(A3>7, "Alto", "Baixo")',
    A5: '=SUM(A1:A2)',
  };
  const compiled = Motor.build(cells);
  const runtime = Motor.run(compiled, {});
  assert.equal(runtime.get('A3'), 7.58);
  assert.equal(runtime.get('A4'), 'Alto');
  assert.ok(Math.abs(runtime.get('A5') - 7.579) < 1e-4);
});

test('Formatting: pt-BR currency and date helpers', () => {
  assert.equal(fmt(1234567.89), '1.234.567,89');
  assert.equal(fmt(0), '0,00');
  assert.equal(pn('1.234.567,89'), 1234567.89);
  assert.equal(pn(500), 500);
  assert.equal(dbr('2026-10-29'), '29/10/2026');
});

test('Calc: computes contract financial indicators L, M, N, O, P, Q, R, S, T', () => {
  const cfg: Config = {
    periodo: { ini: '2026-10-01', fim: '2026-10-31' },
    k: 0.015,
    precos: [{ c: '20201', d: 'Serviço Teste', u: 'm', p: 100, q: 10 }],
    contratos: [
      {
        id: 'c1',
        n: '4001/2026',
        obra: 'Obra Teste 1',
        L: 100000,
        O: 5000,
        P: 20000,
        nl: 0,
        p: 'Polo Central',
      },
    ],
    frentes: [],
    equipes: [],
    rem: [],
  };

  const prm: Record<string, PrecoItem> = {
    '20201': cfg.precos[0],
  };

  const c = cfg.contratos[0];
  const res = calc(c, cfg, {}, prm, {});

  // L = 100000, P = 20000
  // T = L - P = 80000
  // O = 5000, N = 0
  // M = T > 0 ? (T - N - O < 0 ? T : N + O) : 0 => N + O = 5000
  // R = Math.max(L - N - P - O, 0) = 100000 - 0 - 20000 - 5000 = 75000
  // Q = 0 (since L - P > 0)
  // S = 0
  assert.equal(res.T, 80000);
  assert.equal(res.M, 5000);
  assert.equal(res.R, 75000);
  assert.equal(res.Q, 0);
  assert.equal(res.S, 0);
});

test('Contracts ordering: standard numbers first sorted, Aguardando last', () => {
  const contracts: Contrato[] = [
    { id: '1', n: 'Aguardando', obra: 'Obra Z', L: 0, O: 0, P: 0, nl: 0, p: '' },
    { id: '2', n: '4084/2026', obra: 'Indaial', L: 0, O: 0, P: 0, nl: 0, p: '' },
    { id: '3', n: '4072/2026', obra: 'Pouso Redondo', L: 0, O: 0, P: 0, nl: 0, p: '' },
  ];

  const sorted = ordC(contracts);
  assert.equal(sorted[0].n, '4072/2026');
  assert.equal(sorted[1].n, '4084/2026');
  assert.equal(sorted[2].n, 'Aguardando');
});

test('buildDash: injects serialized dashboard rows into template script tag', () => {
  const template = '<html><head><script id="dados" type="application/json">{"rows":[],"atualizado":""}</script></head></html>';
  const rows = [{ c: '4072/2026', o: 'Pouso Redondo', v: 430000 }];
  const out = buildDash(template, rows, '2026-10-29');
  assert.ok(out.includes('"4072/2026"'));
  assert.ok(out.includes('"Pouso Redondo"'));
  assert.ok(out.includes('"2026-10-29"'));
});

test('Calc: remanejamento deducts from origin Q and relieves S, adds to destination P/O', () => {
  const cfg: Config = {
    periodo: { ini: '2026-10-01', fim: '2026-10-31' },
    k: 0.015,
    precos: [],
    contratos: [
      {
        id: 'c1',
        n: '4084/2026',
        obra: 'Indaial',
        L: 415000,
        O: 0,
        P: 415260.57, // baseQ = 260.57, baseS = -260.57
        nl: 0,
        p: 'Rio do Sul',
      },
      {
        id: 'c2',
        n: '4316/2026',
        obra: 'Rio do Sul',
        L: 1000000,
        O: 0,
        P: 100000,
        nl: 0,
        p: 'Rio do Sul',
      },
    ],
    frentes: [],
    equipes: [],
    rem: [
      {
        id: 'rem1',
        de: 'c1',
        para: 'c2',
        valor: 260.57,
        data: '2026-11-01',
        st: 'med',
      },
    ],
  };

  const resOrigem = calc(cfg.contratos[0], cfg, {}, {}, {});
  assert.equal(resOrigem.Q, 0); // 260.57 deducted from retained balance
  assert.equal(resOrigem.S, 0); // -260.57 + 260.57 = 0
  assert.equal(resOrigem.P, 415000); // 415260.57 - 260.57 = 415000 (deducted from origin P)

  const resDestino = calc(cfg.contratos[1], cfg, {}, {}, {});
  assert.equal(resDestino.P, 100260.57); // 260.57 added to accumulated measured
});

test('Calc: calcOSE filters out Meio Fio, Reposicao/Fornecimento, Pedrisco and Bica Corrida from ESC', () => {
  const dummyCfg: any = { periodo: { ini: '2026-10-01', fim: '2026-10-31' }, frentes: [] };
  const dummyTpl: any = {
    ESC: {
      r0: 1,
      r1: 1,
      cells: {},
      entradas: [],
      servicos: [
        { c: '20201', ref: 'A1' },
        { c: '100109', ref: 'A2' }, // Remoção Meio-Fio
        { c: '100201', ref: 'A3' }, // Reposição Paralelepípedo
        { c: '100404', ref: 'A4' }, // Revestimento com Pedrisco
        { c: '100406', ref: 'A5' }, // Revestimento com Bica Corrida
      ],
    },
  };
  const dummyOse: any = {
    id: 'ose1',
    tipo: 'ESC',
    nome: 'Trecho 1',
    rows: [],
  };
  const res = calcOSE(dummyOse, 'f1', dummyCfg, {}, dummyTpl);
  const codes = res.itens.map((x: any) => x.c);
  assert.ok(!codes.includes('100109'));
  assert.ok(!codes.includes('100201'));
  assert.ok(!codes.includes('100404'));
  assert.ok(!codes.includes('100406'));
});

test('Calc: ESC discounts rock volume from solo excavation/reaterro, excludes 40402, and 40805 uses dmtSolo', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const tplPath = path.resolve(process.cwd(), 'public/dados/templates.json');
  const tpl = JSON.parse(fs.readFileSync(tplPath, 'utf8'));

  const cfg: any = {
    periodo: { ini: '2026-10-21', fim: '2026-11-20' },
    k: 0.015,
    precos: [],
    contratos: [],
    frentes: [],
    equipes: [],
    rem: [],
  };

  const oseWithRock: any = {
    id: 'ose_rock',
    tipo: 'ESC',
    nome: 'R. Indaial',
    dmtPo: 5,
    dmtSolo: 5,
    rows: [
      { d: '2026-11-09', v: { A: '1', B: '100', C: '60', D: '0.1', F: '0.4', G: '0.6', H: '0.65', S: '0' } },
      { d: '2026-11-10', v: { A: '2', B: '50', C: '48', D: '0.1', F: '0.4', G: '0.55', H: '0.65', S: '0' } },
      { d: '2026-11-11', v: { A: '3', B: '50', C: '400', D: '0.1', F: '0.4', G: '0.55', H: '0.65', S: '0' } },
      { d: '2026-11-12', v: { A: '4', B: '50', C: '300', D: '0.1', F: '0.4', G: '0.55', H: '0.65', S: '0.25' } },
      { d: '2026-11-13', v: { A: '5', B: '50', C: '152', D: '0.1', F: '0.4', G: '0.55', H: '0.65', S: '0.35' } },
    ],
  };

  const res5 = calcOSE({ ...oseWithRock, dmtPo: 6.3 }, 'f1', cfg, {}, tpl);
  const byCode = (r: any, code: string) => r.itens.find((x: any) => x.c === code);

  assert.equal(byCode(res5, '40402'), undefined); // 40402 excluded from formula
  assert.equal(byCode(res5, '40403')?.q, 45.83);
  assert.equal(byCode(res5, '40201')?.q, 34.52); // 345.15 * 0.1 (volume total escavado * 10%)
  assert.equal(byCode(res5, '40301')?.q, 269.39); // (345.15 - 45.8315) * 0.9
  assert.equal(byCode(res5, '40602')?.q, 202.22); // Reaterro sem descontar rocha
  assert.equal(byCode(res5, '40607')?.q, 139.81); // Apenas areia (O24) + berço (P24), sem rocha (O32)
  assert.equal(byCode(res5, '40608')?.q, 880.81); // 139.8112 * 6.3
  assert.equal(byCode(res5, '40801')?.q, 142.93); // 345.15 - 202.2237
  assert.equal(byCode(res5, '40802')?.q, 45.83);
  assert.equal(byCode(res5, '40804')?.q, 714.63);
  assert.equal(byCode(res5, '40805')?.q, 229.16); // 45.8315 * 5

  // Changing dmtSolo updates both 40804 and 40805
  const res10 = calcOSE({ ...oseWithRock, dmtSolo: 10 }, 'f1', cfg, {}, tpl);
  assert.equal(byCode(res10, '40804')?.q, 1429.26);
  assert.equal(byCode(res10, '40805')?.q, 458.32);

  // Without rock, 40802 and 40805 do not appear
  const oseNoRock: any = {
    ...oseWithRock,
    rows: [{ d: '2026-11-09', v: { A: '1', B: '100', C: '60', D: '0.1', F: '0.4', G: '0.6', H: '0.65', S: '0' } }],
  };
  const resNoRock = calcOSE(oseNoRock, 'f1', cfg, {}, tpl);
  assert.equal(byCode(resNoRock, '40802'), undefined);
  assert.equal(byCode(resNoRock, '40805'), undefined);
});

test('Calc: MND Travessia maps missing pipe diameters to next larger diameter (e.g. DN 250 -> MND280)', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const tplPath = path.resolve(process.cwd(), 'public/dados/templates.json');
  const tpl = JSON.parse(fs.readFileSync(tplPath, 'utf8'));

  const cfg: any = {
    periodo: { ini: '2026-10-21', fim: '2026-11-20' },
    k: 0.0155,
    precos: [],
    contratos: [],
    frentes: [],
    equipes: [],
    rem: [],
  };

  const oseSalomao: any = {
    id: 'ose_mnd_250',
    tipo: 'MND',
    nome: 'R. Salomão Carneiro',
    rows: [
      { d: '2026-11-10', v: { A: '1', B: '250', C: '100' } },
      { d: '2026-11-11', v: { A: '2', B: '250', C: '60' } },
      { d: '2026-11-12', v: { A: '3', B: '250', C: '91' } },
      { d: '2026-11-13', v: { A: '4', B: '250', C: '90' } },
      { d: '2026-11-14', v: { A: '5', B: '250', C: '93' } },
      { d: '2026-11-16', v: { A: '6', B: '250', C: '42' } },
    ],
  };

  const res250 = calcOSE(oseSalomao, 'f1', cfg, {}, tpl);
  const byCode = (r: any, code: string) => r.itens.find((x: any) => x.c === code);
  assert.equal(byCode(res250, 'MND280')?.q, 476); // DN 250 -> MND280
  assert.equal(byCode(res250, 'MND225'), undefined);

  const oseMixed: any = {
    id: 'ose_mnd_mix',
    tipo: 'MND',
    nome: 'Misto',
    rows: [
      { d: '2026-11-10', v: { A: '1', B: '50', C: '10' } },  // -> MND63
      { d: '2026-11-10', v: { A: '2', B: '75', C: '20' } },  // -> MND90
      { d: '2026-11-10', v: { A: '3', B: '100', C: '30' } }, // -> MND110
      { d: '2026-11-10', v: { A: '4', B: '150', C: '40' } }, // -> MND160
      { d: '2026-11-10', v: { A: '5', B: '200', C: '50' } }, // -> MND225
      { d: '2026-11-10', v: { A: '6', B: '250', C: '60' } }, // -> MND280
      { d: '2026-11-10', v: { A: '7', B: '280', C: '15' } }, // -> MND280
      { d: '2026-11-10', v: { A: '8', B: '300', C: '70' } }, // -> MND315
    ],
  };

  const resMix = calcOSE(oseMixed, 'f1', cfg, {}, tpl);
  assert.equal(byCode(resMix, 'MND63')?.q, 10);
  assert.equal(byCode(resMix, 'MND90')?.q, 20);
  assert.equal(byCode(resMix, 'MND110')?.q, 30);
  assert.equal(byCode(resMix, 'MND160')?.q, 40);
  assert.equal(byCode(resMix, 'MND225')?.q, 50);
  assert.equal(byCode(resMix, 'MND280')?.q, 75);
  assert.equal(byCode(resMix, 'MND315')?.q, 70);
});

test('Seed data: config.json matches November 2026 panel totals with zeroed nl and zeroed OSE launches', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const dadosDir = path.resolve(process.cwd(), 'public/dados');
  const cfg = JSON.parse(fs.readFileSync(path.join(dadosDir, 'config.json'), 'utf8'));

  assert.equal(cfg.seedVersion, '2026-11-26-painel-e-ose-zerado');
  assert.equal(cfg.contratos.length, 37);
  assert.deepEqual(cfg.rem, []);
  cfg.frentes.forEach((f: any) => {
    assert.deepEqual(f.oses || [], []);
  });

  const lancFiles = fs.readdirSync(dadosDir).filter((f: string) => /^lanc_.*\.json$/.test(f));
  assert.ok(lancFiles.length >= 4);
  const ln: Record<string, any> = {};
  for (const lf of lancFiles) {
    const data = JSON.parse(fs.readFileSync(path.join(dadosDir, lf), 'utf8'));
    assert.deepEqual(data.itens || [], []);
    assert.deepEqual(data.oses || [], []);
    assert.deepEqual(data.fech || [], []);
    const fid = lf.replace(/^lanc_/, '').replace(/\.json$/, '');
    ln[fid] = data;
  }

  const prm = Object.fromEntries((cfg.precos || []).map((p: any) => [p.c, p]));
  const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

  let sumL = 0, sumM = 0, sumN = 0, sumO = 0, sumP = 0, sumQ = 0, sumR = 0, sumS = 0, sumT = 0;
  for (const c of cfg.contratos) {
    assert.equal(c.nl, 0);
    const res = calc(c, cfg, ln, prm, {});
    sumL += c.L || 0;
    sumM += res.M;
    sumN += res.N;
    sumO += res.O;
    sumP += res.P;
    sumQ += res.Q;
    sumR += res.R;
    sumS += res.S;
    sumT += res.T;
  }

  assert.equal(r2(sumL), 15652697.01);
  assert.equal(r2(sumN), 0);
  assert.equal(r2(sumO), 2499582.23);
  assert.equal(r2(sumP), 14242846.12);
  assert.equal(r2(sumQ), 12009.31);
  assert.equal(r2(sumS), -2300477.38);
  assert.equal(r2(sumT), 1409850.89);
  assert.equal(r2(sumM), 211114.16);
  assert.equal(r2(sumR), 1198736.73);
});

test('Calc: finalized contract (bx) zeroes Saldo c/ Exec. (R), Saldo Contratos (T) and M', () => {
  const cfg: Config = {
    periodo: { ini: '2026-11-21', fim: '2026-12-20' },
    k: 0.0155,
    precos: [],
    contratos: [
      {
        id: 'c_fin',
        n: '4181/2026',
        obra: 'Rodeio - SC',
        L: 500000,
        O: 25000,
        P: 300000,
        nl: 10000,
        p: 'Rio do Sul',
        bx: '2026-12-08',
      },
    ],
    frentes: [],
    equipes: [],
    rem: [],
  };

  const res = calc(cfg.contratos[0], cfg, {}, {}, {});
  assert.equal(res.R, 0);
  assert.equal(res.T, 0);
  assert.equal(res.M, 0);
  assert.equal(res.P, 300000);
});

test('Calc: ESC computes Prof. Media automatically as DN/1000 + Berço + Profundidade Pontual', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const tplPath = path.resolve(process.cwd(), 'public/dados/templates.json');
  const tpl = JSON.parse(fs.readFileSync(tplPath, 'utf8'));

  assert.equal(calcEscProfMedia({ B: '150', D: '0.1', F: '1.5' }), 1.75);
  assert.equal(calcEscProfMedia({ B: '200', D: '0,15', F: '1,25' }), 1.6);
  assert.equal(calcEscProfMedia({}), null);

  const cfg: any = {
    periodo: { ini: '2026-11-21', fim: '2026-12-20' },
    k: 0.0155,
    precos: [],
    contratos: [],
    frentes: [],
    equipes: [],
    rem: [],
  };

  // Even if G has a stale value (e.g. 0.5), ESC ignores it and uses DN/1000 + Berço + Prof. Pontual = 1.75
  const oseAutoG: any = {
    id: 'ose_esc_auto',
    tipo: 'ESC',
    nome: 'Vala Auto G',
    rows: [
      { d: '2026-11-25', v: { A: 'PV-1', B: '150', C: '10', D: '0.1', F: '1.5', G: '0.5', H: '0.6' } },
    ],
  };
  const res = calcOSE(oseAutoG, 'f1', cfg, {}, tpl);
  const esc125a200 = res.itens.find((x: any) => x.c === '40302'); // Escavação 1.25 <= G < 2.00 (1.75 * 0.6 * 10 = 10.5)
  assert.ok(esc125a200 && esc125a200.q > 0);
});

test('Calc: closed pending BM (fech pend) sums into r.O and matches r.S balance', () => {
  const cfg: Config = {
    periodo: { ini: '2026-10-21', fim: '2026-11-20' },
    k: 0,
    precos: [{ c: '20201', d: 'Serv', u: 'm', p: 100, q: 1 }],
    contratos: [
      {
        id: 'acuritibanos',
        n: 'Aguardando',
        obra: 'Curitibanos',
        L: 0,
        O: 505335.7,
        P: 0,
        nl: 0,
        p: 'Rio do Sul',
      },
    ],
    frentes: [{ id: 'curitibanos', nome: 'Curitibanos', contrato: 'acuritibanos' }],
    equipes: [],
    rem: [],
  };
  const ln: any = {
    curitibanos: {
      itens: [],
      oses: [],
      fech: [
        {
          n: 1,
          ini: '2026-10-21',
          fim: '2026-11-23',
          mun: 'Curitibanos',
          ct: 'Aguardando',
          cols: [{ nome: 'OSE 1', q: { '20201': 1192.165 } }],
          em: '2026-11-24T00:00:00Z',
          st: 'pend',
        },
      ],
    },
  };
  const prm = { '20201': cfg.precos[0] };
  const res = calc(cfg.contratos[0], cfg, ln, prm, {});
  assert.equal(res.O, 624552.2);
  assert.equal(res.S, -624552.2);

  // Negative base c.O must never cancel out closed pending BMs
  const negRes = calc({ ...cfg.contratos[0], O: -119216.5 }, cfg, ln, prm, {});
  assert.equal(negRes.O, 119216.5);
  assert.equal(negRes.S, -119216.5);
});



