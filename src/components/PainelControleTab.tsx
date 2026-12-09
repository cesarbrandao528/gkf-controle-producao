import React, { useState, useMemo } from 'react';
import { useData } from '../context/DataContext';
import {
  ordC,
  filtC,
  calc,
  calcOSE,
  exe,
  inP,
  per,
  dbr,
  fmt,
  pn,
  remTem,
  fechCt,
  fechTot,
  remP,
  remO,
  remDe,
} from '../engine/calc';
import {
  Search,
  AlertTriangle,
  Calendar,
  Link2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  EyeOff,
  ExternalLink,
  FileSpreadsheet,
} from 'lucide-react';
import { Contrato, Frente, Fechamento, OSE, OSERow, AvulsoItem } from '../types';
import { NumericInput } from './NumericInput';

type SortKey = 'default' | 'L' | 'M' | 'N' | 'O' | 'P' | 'Q' | 'R' | 'S' | 'T';

export const PainelControleTab: React.FC = () => {
  const {
    cfg,
    ln,
    prm,
    tpl,
    filt,
    setFilt,
    updateConfig,
    toast,
    openFrente,
  } = useData() as any;

  const [hideFinalizados, setHideFinalizados] = useState(false);
  const [quickFilter, setQuickFilter] = useState<'all' | 'prod' | 'semsaldo' | 'retido'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('default');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  const finalizedCount = useMemo(
    () => (cfg?.contratos || []).filter((c: Contrato) => !!c.bx).length,
    [cfg?.contratos]
  );

  if (!cfg) return null;

  const sortedContratos = ordC(cfg.contratos);
  const baseFilteredContratos = filtC(sortedContratos, filt, cfg);

  // Compute financial rows first so quick filters and sorting work on live calculated figures
  const allCalculatedRows = baseFilteredContratos.map((c) => ({
    c,
    r: calc(c, cfg, ln, prm, tpl),
  }));

  const visibleRows = allCalculatedRows
    .filter(({ c, r }) => {
      if (hideFinalizados && c.bx) return false;
      if (quickFilter === 'prod' && !(r.N > 0.005)) return false;
      if (quickFilter === 'semsaldo' && !(r.S < -0.005)) return false;
      if (quickFilter === 'retido' && !(r.Q > 0.005)) return false;
      return true;
    })
    .sort((a, b) => {
      if (sortKey === 'default') return 0;
      const valA = sortKey === 'L' ? a.c.L || 0 : a.r[sortKey];
      const valB = sortKey === 'L' ? b.c.L || 0 : b.r[sortKey];
      return sortDir === 'desc' ? valB - valA : valA - valB;
    });

  // Global totals across visible rows
  const T = {
    L: 0,
    M: 0,
    N: 0,
    nl: 0,
    O: 0,
    P: 0,
    Q: 0,
    R: 0,
    S: 0,
    T: 0,
  };

  const calculatedRows = visibleRows.map(({ c, r }) => {
    T.L += c.L || 0;
    T.nl += c.nl || 0;
    T.M += r.M;
    T.N += r.N;
    T.O += r.O;
    T.P += r.P;
    T.Q += r.Q;
    T.R += r.R;
    T.S += r.S;
    T.T += r.T;
    return { c, r };
  });

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      if (sortDir === 'desc') {
        setSortDir('asc');
      } else {
        setSortKey('default');
      }
    } else {
      setSortKey(key);
      setSortDir(key === 'S' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-40 inline ml-1" />;
    return sortDir === 'desc' ? (
      <ArrowDown className="w-3 h-3 text-[var(--cy)] inline ml-1" />
    ) : (
      <ArrowUp className="w-3 h-3 text-[var(--cy)] inline ml-1" />
    );
  };

  const handleUpdateField = (cId: string, key: string, val: any) => {
    updateConfig((prev: any) => ({
      ...prev,
      contratos: prev.contratos.map((c: Contrato) => {
        if (c.id === cId) {
          const isNum = ['L', 'nl', 'O', 'P'].includes(key);
          return {
            ...c,
            [key]: isNum ? (typeof val === 'number' ? val : pn(val)) : val,
          };
        }
        return c;
      }),
    }));
  };

  const handleUpdateAcumuladoP = (c: Contrato, currentTotalP: number, newTotalP: number) => {
    if (Math.abs(newTotalP - currentTotalP) < 0.005) return;
    const fechMedSum = fechCt(c, cfg, ln)
      .filter((x) => x.st === 'med')
      .reduce((t, x) => t + fechTot(x, cfg, prm), 0);
    const remNet = remP(c, cfg) - remDe(c, cfg);
    const nextBaseP = Math.round((newTotalP - fechMedSum - remNet + Number.EPSILON) * 100) / 100;
    handleUpdateField(c.id, 'P', nextBaseP);
  };

  const handleUpdatePendenteO = (c: Contrato, currentTotalO: number, newTotalO: number) => {
    if (Math.abs(newTotalO - currentTotalO) < 0.005) return;
    const fechPendSum = fechCt(c, cfg, ln)
      .filter((x) => x.st !== 'med')
      .reduce((t, x) => t + fechTot(x, cfg, prm), 0);
    const remPendSum = remO(c, cfg);
    const minClosed = Math.round((fechPendSum + remPendSum + Number.EPSILON) * 100) / 100;
    const rawBaseO = Math.round((newTotalO - minClosed + Number.EPSILON) * 100) / 100;
    if (rawBaseO < 0) {
      handleUpdateField(c.id, 'O', 0);
      toast?.(
        `O valor mínimo de Pendente Med. é R$ ${fmt(minClosed)} (medições fechadas). Para removê-las, reabra na aba Medição.`
      );
      return;
    }
    handleUpdateField(c.id, 'O', rawBaseO);
  };

  const validContractIds = new Set((cfg.contratos || []).map((c: Contrato) => c.id));
  const frentesDiag = (cfg.frentes || []).map((f: Frente) => {
    const fLanc = ln[f.id] || { itens: [], oses: [], fech: [] };
    const isLinked = !!f.contrato && validContractIds.has(f.contrato);
    const pAtivo = per(cfg, f.id);
    const fechs = fLanc.fech || [];
    const inClosedFech = (d: string) => fechs.some((fe: Fechamento) => d >= fe.ini && d <= fe.fim);

    const outDates: string[] = [];
    let outVal = 0;
    const periodVal = exe(f.id, cfg, ln, prm, tpl);

    // Value of launches across ALL unclosed dates (excluding closed BMs)
    (fLanc.oses || []).forEach((o: OSE) => {
      const oAvulsos = (fLanc.itens || []).filter((x: AvulsoItem) => x.oid === o.id);
      const hasOutRow = (o.rows || []).some(
        (r: OSERow) => r.d && /^\d{4}-\d{2}-\d{2}$/.test(r.d) && !inP(r.d, cfg, f.id) && !inClosedFech(r.d)
      );
      (o.rows || []).forEach((r: OSERow) => {
        if (r.d && /^\d{4}-\d{2}-\d{2}$/.test(r.d) && !inP(r.d, cfg, f.id) && !inClosedFech(r.d)) {
          outDates.push(r.d);
        }
      });
      oAvulsos.forEach((av: AvulsoItem) => {
        if (av.d && /^\d{4}-\d{2}-\d{2}$/.test(av.d) && !inP(av.d, cfg, f.id) && !inClosedFech(av.d)) {
          outDates.push(av.d);
        }
      });
      if (hasOutRow || oAvulsos.some((av: AvulsoItem) => av.d && !inP(av.d, cfg, f.id) && !inClosedFech(av.d))) {
        const allBounds = { ini: '0000-01-01', fim: '9999-12-31' };
        const fullRes = calcOSE(o, f.id, cfg, prm, tpl, undefined, undefined, allBounds, oAvulsos).total * (1 + (cfg.k || 0));
        const inRes = calcOSE(o, f.id, cfg, prm, tpl, undefined, undefined, null, oAvulsos).total * (1 + (cfg.k || 0));
        outVal += Math.max(0, fullRes - inRes);
      }
    });

    (fLanc.itens || [])
      .filter((x: AvulsoItem) => !x.oid)
      .forEach((av: AvulsoItem) => {
        if (av.d && /^\d{4}-\d{2}-\d{2}$/.test(av.d) && !inP(av.d, cfg, f.id) && !inClosedFech(av.d)) {
          outDates.push(av.d);
          outVal += (av.q || 0) * ((prm[av.c] || {}).p || 0) * (1 + (cfg.k || 0));
        }
      });

    outDates.sort();
    const hasActivity =
      periodVal > 0 ||
      outDates.length > 0 ||
      (fLanc.oses || []).some((o: OSE) => (o.rows || []).length > 0) ||
      (fLanc.itens || []).length > 0;

    return {
      f,
      isLinked,
      pAtivo,
      periodVal,
      outDates,
      outVal,
      minOutDate: outDates[0] || null,
      maxOutDate: outDates[outDates.length - 1] || null,
      hasActivity,
    };
  });

  const unlinkedActiveFrentes = frentesDiag.filter((d: any) => !d.isLinked && d.hasActivity);
  const outOfPeriodFrentes = frentesDiag.filter((d: any) => d.outDates.length > 0);

  const handleLinkFrenteContrato = (fId: string, cId: string) => {
    if (!cId) return;
    updateConfig((prev: any) => ({
      ...prev,
      frentes: (prev.frentes || []).map((f: Frente) => (f.id === fId ? { ...f, contrato: cId } : f)),
    }));
    const fr = cfg.frentes.find((f: Frente) => f.id === fId);
    const ct = cfg.contratos.find((c: Contrato) => c.id === cId);
    toast?.(`Frente "${fr?.nome}" vinculada a ${ct?.n} (${ct?.obra}) ✓`);
  };

  const handleExpandFrentePeriod = (diag: any) => {
    if (!diag.minOutDate || !diag.maxOutDate) return;
    const nextIni = diag.minOutDate < diag.pAtivo.ini ? diag.minOutDate : diag.pAtivo.ini;
    const nextFim = diag.maxOutDate > diag.pAtivo.fim ? diag.maxOutDate : diag.pAtivo.fim;
    updateConfig((prev: any) => ({
      ...prev,
      frentes: (prev.frentes || []).map((f: Frente) =>
        f.id === diag.f.id ? { ...f, periodo: { ini: nextIni, fim: nextFim } } : f
      ),
    }));
    toast?.(`Período de "${diag.f.nome}" ajustado para ${dbr(nextIni)} a ${dbr(nextFim)} ✓`);
  };

  return (
    <div className="space-y-5">
      {/* Search and Filters Bar */}
      <div className="gkf-card space-y-3 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--mu)] absolute left-3 top-2" />
              <input
                type="text"
                placeholder="Buscar por número, obra, polo..."
                value={filt.q}
                onChange={(e) => setFilt((prev: any) => ({ ...prev, q: e.target.value }))}
                className="pl-9 pr-3 py-1.5 rounded-xl bg-[rgba(var(--w),0.07)] border border-[var(--ln)] text-[var(--tx)] text-xs w-64 focus:outline-none focus:border-[var(--cy)]"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--mu)] font-medium">
              Situação:
              <select
                value={filt.s}
                onChange={(e) => setFilt((prev: any) => ({ ...prev, s: e.target.value }))}
                className="px-2.5 py-1.5 rounded-xl bg-[rgba(var(--w),0.07)] border border-[var(--ln)] text-[var(--tx)] text-xs cursor-pointer"
              >
                <option value="">Todas</option>
                <option value="vig">Vigentes</option>
                <option value="renov">A renovar (menos de 90 dias)</option>
                <option value="venc">Vencidos</option>
                <option value="fin">Finalizados</option>
                <option value="ag">Aguardando</option>
                <option value="sd">Sem data final</option>
              </select>
            </label>

            {(filt.q || filt.s || hideFinalizados || quickFilter !== 'all' || sortKey !== 'default') && (
              <button
                type="button"
                onClick={() => {
                  setFilt({ q: '', s: '' });
                  setHideFinalizados(false);
                  setQuickFilter('all');
                  setSortKey('default');
                }}
                className="px-2.5 py-1 text-xs text-[var(--mu)] hover:text-[var(--tx)] rounded-lg border border-[var(--ln)] cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
          </div>

          <span className="text-xs text-[var(--mu)] font-medium tabular-nums">
            {calculatedRows.length} de {cfg.contratos.length} contratos
          </span>
        </div>

        {/* Quick Operational Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--ln)] text-[11px]">
          <span className="text-[var(--mu)] font-semibold mr-1">Visão rápida:</span>
          <button
            type="button"
            onClick={() => setHideFinalizados((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold border transition-all cursor-pointer ${
              hideFinalizados
                ? 'bg-[var(--cy)] text-white border-[var(--cy)]'
                : 'bg-[rgba(var(--w),0.05)] text-[var(--tx2)] border-[var(--ln)] hover:border-[var(--cy)]'
            }`}
          >
            <EyeOff className="w-3 h-3" />
            Ocultar finalizados ({finalizedCount})
          </button>

          {[
            { id: 'all', label: 'Todos da lista' },
            { id: 'prod', label: 'Com produção no período (N)' },
            { id: 'semsaldo', label: 'Exec. s/ Saldo (S)' },
            { id: 'retido', label: 'Com saldo retido (Q)' },
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setQuickFilter(chip.id as any)}
              className={`px-2.5 py-1 rounded-lg font-semibold border transition-all cursor-pointer ${
                quickFilter === chip.id
                  ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                  : 'bg-[rgba(var(--w),0.04)] text-[var(--mu)] border-[var(--ln)] hover:text-[var(--tx)]'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* Diagnostic Alerts for Unlinked Frentes or Out-of-Period Launches */}
      {(unlinkedActiveFrentes.length > 0 || outOfPeriodFrentes.length > 0) && (
        <div className="space-y-2.5">
          {unlinkedActiveFrentes.map((d: any) => (
            <div
              key={`unlinked_${d.f.id}`}
              className="p-3.5 rounded-2xl bg-amber-950/35 border border-amber-500/40 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5">
                <Link2 className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <p className="font-bold text-amber-300">
                    Frente &ldquo;{d.f.nome}&rdquo; possui lançamentos (R$ {fmt(d.periodVal + d.outVal)}) sem contrato vinculado
                  </p>
                  <p className="text-[11px] text-amber-200/80">
                    Vincule a frente ao contrato correspondente para puxar automaticamente os valores para a coluna Exec. Período (N).
                  </p>
                </div>
              </div>
              <select
                value=""
                onChange={(e) => handleLinkFrenteContrato(d.f.id, e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-100 font-bold text-xs cursor-pointer"
              >
                <option value="">Vincular ao contrato…</option>
                {sortedContratos.map((c: Contrato) => (
                  <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                    {c.n} · {c.obra}
                  </option>
                ))}
              </select>
            </div>
          ))}

          {outOfPeriodFrentes.map((d: any) => (
            <div
              key={`outper_${d.f.id}`}
              className="p-3.5 rounded-2xl bg-amber-950/35 border border-amber-500/40 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5">
                <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <p className="font-bold text-amber-300">
                    Frente &ldquo;{d.f.nome}&rdquo; tem {d.outDates.length} lançamento(s) fora do período ativo ({dbr(d.pAtivo.ini)} a {dbr(d.pAtivo.fim)})
                    {d.outVal > 0 ? ` — R$ ${fmt(d.outVal)} não contabilizados` : ''}
                  </p>
                  <p className="text-[11px] text-amber-200/80">
                    Datas encontradas entre {dbr(d.minOutDate)} e {dbr(d.maxOutDate)}. Clique ao lado para incluir esses lançamentos no período ativo da frente.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleExpandFrentePeriod(d)}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors cursor-pointer"
              >
                Ajustar período da frente
              </button>
            </div>
          ))}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="gkf-kpi">
          <span>Medido no período (N)</span>
          <b>R$ {fmt(T.N)}</b>
        </div>
        <div className="gkf-kpi">
          <span>Possível medir (M)</span>
          <b>R$ {fmt(T.M)}</b>
        </div>
        <div className="gkf-kpi">
          <span>Saldo geral (R)</span>
          <b>R$ {fmt(T.R)}</b>
        </div>
        <div className="gkf-kpi">
          <span>Valor total para recebimento</span>
          <b>R$ {fmt(T.M - T.S)}</b>
        </div>
      </div>

      {/* Main Financial Spreadsheet */}
      <div className="gkf-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[var(--tx)]">
              Painel Geral de Controle de Contratos e Medições
            </h3>
            <p className="text-xs text-[var(--mu)]">
              Clique nos títulos numéricos para ordenar, ou no nome da frente vinculada para abrir direto em Trechos / Medição.
            </p>
          </div>
          <span className="text-[11px] text-[var(--mu)]">
            Colunas com <span className="font-bold text-[var(--tx)]">✎</span> permitem edição direta
          </span>
        </div>

        <div className="overflow-auto max-h-[68vh] rounded-xl border border-[var(--ln)]">
          <table className="w-full border-collapse text-xs tabular-nums gkf-table-sticky">
            <thead>
              <tr className="border-b border-[var(--ln)] text-[var(--mu)]">
                <th className="text-left font-bold py-2.5 px-2 text-[11px] leading-tight md:sticky md:left-0 md:z-30 gkf-sticky-surface min-w-[88px]">
                  Contrato
                </th>
                <th className="text-left font-bold py-2.5 px-2 text-[11px] leading-tight md:sticky md:left-[88px] md:z-30 gkf-sticky-surface md:border-r md:border-[var(--ln)] min-w-[156px]">
                  Obra / Frente
                </th>
                <th
                  onClick={() => toggleSort('L')}
                  className="text-right font-bold py-2.5 px-1.5 text-[11px] leading-tight cursor-pointer hover:text-[var(--tx)] select-none"
                  title="Clique para ordenar por Valor Contratado (editável)"
                >
                  Contratado ✎<br/>(L){renderSortIcon('L')}
                </th>
                <th
                  onClick={() => toggleSort('M')}
                  className="text-right font-bold py-2.5 px-1.5 text-[11px] leading-tight text-[var(--cy)] cursor-pointer hover:opacity-80 select-none"
                  title="Clique para ordenar por Previsto Faturamento"
                >
                  Previsto Faturam.<br/>(M){renderSortIcon('M')}
                </th>
                <th
                  onClick={() => toggleSort('N')}
                  className="text-right font-bold py-2.5 px-1.5 text-[11px] leading-tight text-blue-300 cursor-pointer hover:opacity-80 select-none"
                  title="Clique para ordenar por Exec. Período"
                >
                  Exec. Período<br/>(N){renderSortIcon('N')}
                </th>
                <th className="text-right font-bold py-2.5 px-1.5 text-[11px] leading-tight">
                  Exec. Legado ✎<br/>(nl)*
                </th>
                <th
                  onClick={() => toggleSort('O')}
                  className="text-right font-bold py-2.5 px-1.5 text-[11px] leading-tight text-amber-300 cursor-pointer hover:opacity-80 select-none"
                  title="Clique para ordenar por Pendente Med. (editável)"
                >
                  Pendente Med. ✎<br/>(O){renderSortIcon('O')}
                </th>
                <th
                  onClick={() => toggleSort('P')}
                  className="text-right font-bold py-2.5 px-1.5 text-[11px] leading-tight cursor-pointer hover:text-[var(--tx)] select-none"
                  title="Clique para ordenar por Acumulado Med. (editável)"
                >
                  Acumulado Med. ✎<br/>(P){renderSortIcon('P')}
                </th>
                <th
                  onClick={() => toggleSort('Q')}
                  className="text-right font-bold py-2.5 px-1.5 text-[11px] leading-tight text-amber-400 cursor-pointer hover:opacity-80 select-none"
                >
                  Saldo Retido<br/>(Q){renderSortIcon('Q')}
                </th>
                <th
                  onClick={() => toggleSort('R')}
                  className="text-right font-bold py-2.5 px-1.5 text-[11px] leading-tight text-emerald-400 cursor-pointer hover:opacity-80 select-none"
                >
                  Saldo c/ Exec.<br/>(R){renderSortIcon('R')}
                </th>
                <th
                  onClick={() => toggleSort('S')}
                  className="text-right font-bold py-2.5 px-1.5 text-[11px] leading-tight text-red-400 cursor-pointer hover:opacity-80 select-none"
                >
                  Exec. s/ Saldo<br/>(S){renderSortIcon('S')}
                </th>
                <th
                  onClick={() => toggleSort('T')}
                  className="text-right font-bold py-2.5 px-2 text-[11px] leading-tight cursor-pointer hover:text-[var(--tx)] select-none"
                >
                  Saldo Contratos<br/>(T){renderSortIcon('T')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(var(--w),0.05)]">
              {calculatedRows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="text-center py-8 text-xs text-[var(--mu)]">
                    Nenhum contrato encontrado para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                calculatedRows.map(({ c, r }) => {
                  const hasRem = remTem(c, cfg);
                  const linkedFrentes = (cfg.frentes || []).filter((f: Frente) => f.contrato === c.id);
                  const linkedOutVal = linkedFrentes.reduce((acc: number, f: Frente) => {
                    const fd = frentesDiag.find((x: any) => x.f.id === f.id);
                    return acc + (fd?.outVal || 0);
                  }, 0);
                  return (
                    <tr key={c.id} className="group hover:bg-white/5 transition-colors">
                      {/* Contrato number */}
                      <td className="py-1.5 px-2 md:sticky md:left-0 md:z-10 gkf-sticky-surface">
                        <input
                          type="text"
                          value={c.n || ''}
                          onChange={(e) => handleUpdateField(c.id, 'n', e.target.value)}
                          className="font-bold text-xs py-0.5 px-1.5 rounded border border-transparent hover:border-[var(--ln)] focus:border-[var(--cy)] bg-transparent w-20"
                        />
                      </td>

                      {/* Obra */}
                      <td className="py-1.5 px-2 md:sticky md:left-[88px] md:z-10 gkf-sticky-surface md:border-r md:border-[var(--ln)]">
                        <input
                          type="text"
                          value={c.obra || ''}
                          onChange={(e) => handleUpdateField(c.id, 'obra', e.target.value)}
                          className="text-xs font-medium py-0.5 px-1.5 rounded border border-transparent hover:border-[var(--ln)] focus:border-[var(--cy)] bg-transparent w-36 truncate"
                        />
                        {linkedFrentes.length > 0 && (
                          <div className="px-1.5 flex flex-col gap-0.5">
                            {linkedFrentes.map((lf: Frente) => (
                              <div key={lf.id} className="flex items-center gap-1 max-w-[148px]">
                                <button
                                  type="button"
                                  onClick={() => openFrente(lf.id, 't')}
                                  className="text-[10px] text-[var(--cy)] hover:underline truncate cursor-pointer flex items-center gap-0.5 font-semibold"
                                  title={`Abrir frente "${lf.nome}" em Trechos (OSE)`}
                                >
                                  <span>↳ {lf.nome}</span>
                                  <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openFrente(lf.id, 'm')}
                                  className="text-[var(--mu)] hover:text-[var(--cy)] cursor-pointer shrink-0"
                                  title={`Abrir medição BM de "${lf.nome}"`}
                                  aria-label={`Abrir medição de ${lf.nome}`}
                                >
                                  <FileSpreadsheet className="w-2.5 h-2.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        {c.bx && (
                          <span className="inline-block ml-1.5 mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold bg-slate-500/20 text-[var(--mu)] border border-[var(--ln)]">
                            Finalizado
                          </span>
                        )}
                      </td>

                    {/* Contratado (L) */}
                    <td className="text-right py-1 px-1.5">
                      <NumericInput
                        value={c.L}
                        onChange={(val) => handleUpdateField(c.id, 'L', val)}
                        className="text-right text-xs font-semibold py-0.5 px-1 rounded border border-transparent hover:border-[var(--ln)] focus:border-[var(--cy)] bg-transparent w-24"
                      />
                    </td>

                    {/* Previsto faturamento (M) */}
                    <td
                      className="text-right text-xs font-bold text-[var(--cy)] py-1 px-1.5"
                      title={
                        (c.L || 0) <= 0 && r.N > 0
                          ? 'Contrato sem valor licitado (L = 0): produção registrada em Exec. Período (N) e Exec. s/ Saldo (S).'
                          : undefined
                      }
                    >
                      {fmt(r.M)}
                    </td>

                    {/* Exec. período app (N) */}
                    <td
                      className="text-right text-xs text-blue-300 font-semibold py-1 px-1.5"
                      title={
                        linkedOutVal > 0
                          ? `Há R$ ${fmt(linkedOutVal)} em lançamentos fora do período ativo da frente.`
                          : undefined
                      }
                    >
                      {fmt(r.N)}
                      {linkedOutVal > 0 && (
                        <AlertTriangle className="w-3 h-3 text-amber-400 inline ml-1" />
                      )}
                    </td>

                    {/* Exec. legado (nl) */}
                    <td className="text-right py-1 px-1.5">
                      <NumericInput
                        value={c.nl}
                        onChange={(val) => handleUpdateField(c.id, 'nl', val)}
                        className="text-right text-xs text-[var(--mu)] py-0.5 px-1 rounded border border-transparent hover:border-[var(--ln)] focus:border-[var(--cy)] bg-transparent w-20"
                      />
                    </td>

                    {/* Pendente de medição (O) */}
                    <td className="text-right py-1 px-1.5">
                      <NumericInput
                        value={r.O}
                        onChange={(val) => handleUpdatePendenteO(c, r.O, val)}
                        className="text-right text-xs text-amber-300 font-semibold py-0.5 px-1 rounded border border-transparent hover:border-[var(--ln)] focus:border-[var(--cy)] bg-transparent w-24"
                      />
                    </td>

                    {/* Acumulado medido (P) */}
                    <td className="text-right text-xs font-medium py-1 px-1.5">
                      <div className="inline-flex items-center justify-end gap-1">
                        <NumericInput
                          value={r.P}
                          onChange={(val) => handleUpdateAcumuladoP(c, r.P, val)}
                          className="text-right text-xs font-medium py-0.5 px-1 rounded border border-transparent hover:border-[var(--ln)] focus:border-[var(--cy)] bg-transparent w-24"
                        />
                        {hasRem && <span>⇄</span>}
                      </div>
                    </td>

                    {/* Saldo retido (Q) */}
                    <td
                      className={`text-right text-xs py-1 px-1.5 ${
                        r.Q > 0 ? 'text-amber-400 font-bold' : 'text-[var(--mu)]'
                      }`}
                      title={c.qo !== undefined ? 'Valor fixado manualmente' : undefined}
                    >
                      {fmt(r.Q)} {c.qo !== undefined ? '✎' : ''}
                    </td>

                    {/* Saldo incluso exec. (R) */}
                    <td className="text-right text-xs font-semibold text-emerald-400 py-1 px-1.5">
                      {fmt(r.R)}
                    </td>

                    {/* Exec. sem saldo (S) */}
                    <td
                      className={`text-right text-xs py-1 px-1.5 ${
                        r.S < 0 ? 'text-red-400 font-bold' : 'text-[var(--mu)]'
                      }`}
                      title={c.so !== undefined ? 'Valor fixado manualmente' : undefined}
                    >
                      {fmt(r.S)} {c.so !== undefined ? '✎' : ''}
                    </td>

                      {/* Saldo de contratos (T) */}
                      <td className="text-right text-xs font-bold text-[var(--tx)] py-1.5 px-2">
                        {fmt(r.T)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="font-extrabold border-t border-[var(--ln)]">
                <td
                  colSpan={2}
                  className="py-2.5 px-2 text-xs md:sticky md:left-0 md:z-30 gkf-sticky-surface md:border-r md:border-[var(--ln)]"
                >
                  SUBTOTAL OBRAS
                </td>
                <td className="text-right py-2.5 px-1.5 text-xs">{fmt(T.L)}</td>
                <td className="text-right py-2.5 px-1.5 text-xs text-[var(--cy)]">{fmt(T.M)}</td>
                <td className="text-right py-2.5 px-1.5 text-xs text-blue-300">{fmt(T.N)}</td>
                <td className="text-right py-2.5 px-1.5 text-xs text-[var(--mu)]">{fmt(T.nl)}</td>
                <td className="text-right py-2.5 px-1.5 text-xs text-amber-300">{fmt(T.O)}</td>
                <td className="text-right py-2.5 px-1.5 text-xs">{fmt(T.P)}</td>
                <td className="text-right py-2.5 px-1.5 text-xs text-amber-400">{fmt(T.Q)}</td>
                <td className="text-right py-2.5 px-1.5 text-xs text-emerald-400">{fmt(T.R)}</td>
                <td className="text-right py-2.5 px-1.5 text-xs text-red-400">{fmt(T.S)}</td>
                <td className="text-right py-2.5 px-2 text-xs font-black">{fmt(T.T)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <p className="text-xs text-[var(--mu)] leading-relaxed pt-2 border-t border-[var(--ln)]">
          *<b>Exec. legado</b>: executado de obras cuja produção ainda não foi migrada para o aplicativo (valor da planilha de origem).
          O "<b>Pendente de medição</b>" soma o valor anterior (cadastro) e as medições fechadas ainda não marcadas como medidas;
          o "<b>Acumulado medido</b>" soma o valor anterior e as medições marcadas como medidas.
          O "<b>Exec. período (app)</b>" já inclui os lançamentos das frentes vinculadas ao contrato e o legado.
        </p>
      </div>
    </div>
  );
};
