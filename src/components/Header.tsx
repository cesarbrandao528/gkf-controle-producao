import React, { useEffect, useState } from 'react';
import { useData } from '../context/DataContext';
import { per } from '../engine/calc';
import {
  Sun,
  Moon,
  Save,
  Check,
  Loader2,
  LogOut,
  Shield,
  KeyRound,
  User as UserIcon,
  Calendar,
} from 'lucide-react';
import { UserManagementModal } from './UserManagementModal';
import { ChangePasswordModal } from './ChangePasswordModal';

const TAB_DESCRIPTIONS: Record<string, string> = {
  t: 'Lançamento diário de trechos físicos executados e serviços complementares por OSE',
  m: 'Consolidação do Boletim de Medição (BM CASAN), histórico fechado e remanejamentos',
  c: 'Cadastro de contratos CASAN, prazos de vigência e vínculos com frentes de obra',
  p: 'Painel financeiro integrado de contratos, medições acumuladas, retenções e saldos',
  d: 'Visão executiva consolidada e indicadores visuais por contrato',
  f: 'Fluxo de caixa, despesas e resultado financeiro das obras',
};

export const Header: React.FC = () => {
  const {
    cfg,
    tab,
    setTab,
    frenteId,
    theme,
    toggleTheme,
    updateFrentePeriodo,
    saveAll,
    userProfile,
    canEdit,
    isGestor,
    logout,
    hasUnsavedChanges,
    isSaving,
    lastSavedAt,
  } = useData() as any;

  const [showUserModal, setShowUserModal] = useState(false);
  const [showPassModal, setShowPassModal] = useState(false);

  // Atalho global Ctrl+S / Cmd+S para salvar rapidamente
  useEffect(() => {
    if (!canEdit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveAll();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canEdit, saveAll]);

  if (!cfg) return null;

  const frente = cfg.frentes.find((x: any) => x.id === frenteId);
  const p = per(cfg, frenteId);
  const isPeriodTab = tab === 't' || tab === 'm';

  const handlePeriodChange = (key: 'ini' | 'fim', val: string) => {
    if (!frenteId) return;
    updateFrentePeriodo(frenteId, key, val);
  };

  const navItems =
    userProfile?.role === 'leitor'
      ? [
          { id: 'd', label: 'Dashboard' },
          { id: 'f', label: 'Fluxo e Resultado' },
        ]
      : [
          { id: 't', label: 'Trechos (OSE)' },
          { id: 'm', label: 'Medição (BM CASAN)' },
          { id: 'c', label: 'Cadastro de contratos' },
          { id: 'p', label: 'Painel de Controle' },
          { id: 'd', label: 'Dashboard' },
          { id: 'f', label: 'Fluxo e Resultado' },
        ];

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--ln)] bg-[var(--card)]/95 backdrop-blur-md shadow-sm">
      <div className="max-w-[1600px] w-full mx-auto px-4 md:px-6">
        {/* Faixa 1: Marca, Navegação e Conta */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
          {/* Brand */}
          <div className="flex items-center gap-3 shrink-0">
            <img
              src="/gkf-logo.png"
              alt="GKF Engenharia de Obras"
              className="h-9 bg-white rounded-lg px-2 py-1 shadow-sm border border-black/5 object-contain shrink-0"
              onError={(e) => {
                (e.target as HTMLElement).style.display = 'none';
              }}
            />
            <div className="min-w-0">
              <h1 className="text-base md:text-lg font-extrabold tracking-tight leading-none text-[var(--tx)] whitespace-nowrap">
                Controle de Produção
              </h1>
              <small className="block mt-0.5 text-[11px] text-[var(--mu)] font-medium whitespace-nowrap">
                Trechos · Medições CASAN · GKF Engenharia
              </small>
            </div>
          </div>

          {/* Navigation Tabs */}
          <nav
            className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5 order-3 xl:order-2 w-full xl:w-auto"
            role="tablist"
          >
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs md:text-[13px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-white bg-gradient-to-r from-[var(--cy)] to-blue-600 shadow-sm'
                      : 'text-[var(--tx2)] hover:text-[var(--tx)] bg-[rgba(var(--w),0.05)] hover:bg-[rgba(var(--w),0.1)] border border-[var(--ln)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Theme & User Profile Controls */}
          <div className="flex items-center gap-1.5 shrink-0 order-2 xl:order-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Alternar para tema ${theme === 'dark' ? 'claro' : 'escuro'}`}
              title={`Alternar para tema ${theme === 'dark' ? 'claro' : 'escuro'}`}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-[rgba(var(--w),0.06)] hover:bg-[rgba(var(--w),0.12)] border border-[var(--ln)] text-[var(--tx)] transition-all cursor-pointer whitespace-nowrap"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden md:inline">Tema claro</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-blue-600" />
                  <span className="hidden md:inline">Tema escuro</span>
                </>
              )}
            </button>

            {userProfile && (
              <div className="flex items-center gap-1.5 pl-1.5 border-l border-[var(--ln)]">
                <div
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[rgba(var(--w),0.04)] border border-[var(--ln)] text-xs"
                  title={`Logado como: ${userProfile.email}`}
                >
                  <UserIcon className="w-3.5 h-3.5 text-[var(--mu)] shrink-0" />
                  <span className="hidden 2xl:inline text-[var(--tx)] font-medium max-w-[130px] truncate">
                    {userProfile.displayName || userProfile.email.split('@')[0]}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                      userProfile?.role === 'gestor'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        : userProfile?.role === 'editor'
                        ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                        : 'bg-slate-500/20 text-slate-300 border border-slate-500/30'
                    }`}
                  >
                    {userProfile?.role === 'gestor'
                      ? 'Gestor'
                      : userProfile?.role === 'editor'
                      ? 'Editor'
                      : 'Leitor'}
                  </span>
                </div>

                {isGestor && (
                  <button
                    type="button"
                    onClick={() => setShowUserModal(true)}
                    title="Gestão de Usuários e Autorizações (Gestor)"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Shield className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden sm:inline">Acessos</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowPassModal(true)}
                  title="Alterar minha senha"
                  aria-label="Alterar senha"
                  className="p-1.5 rounded-xl text-xs font-semibold bg-[rgba(var(--w),0.06)] hover:bg-[rgba(var(--w),0.12)] border border-[var(--ln)] text-[var(--mu)] hover:text-[var(--tx)] transition-all cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={logout}
                  title="Encerrar sessão"
                  aria-label="Sair"
                  className="p-1.5 rounded-xl text-xs font-semibold bg-[rgba(var(--w),0.06)] hover:bg-rose-500/20 hover:text-rose-400 border border-[var(--ln)] text-[var(--mu)] transition-all cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Faixa 2: Contexto da Aba + Período + Salvamento Rápido (apenas para Gestor/Editor) */}
        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-t border-[var(--ln)] text-xs">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              {isPeriodTab ? (
                <div className="flex flex-wrap items-center gap-2 bg-[rgba(var(--w),0.04)] border border-[var(--ln)] px-2.5 py-1 rounded-xl">
                  <Calendar className="w-3.5 h-3.5 text-[var(--cy)] shrink-0" />
                  <span className="text-[var(--mu)] font-medium">
                    Período ativo {frente?.nome ? `(${frente.nome})` : ''}:
                  </span>
                  <input
                    type="date"
                    aria-label="Data início do período"
                    value={p?.ini || ''}
                    onChange={(e) => handlePeriodChange('ini', e.target.value)}
                    className="bg-transparent text-[var(--tx)] font-semibold border-0 text-xs focus:ring-0 focus:outline-none p-0 cursor-pointer"
                  />
                  <span className="text-[var(--mu)]">até</span>
                  <input
                    type="date"
                    aria-label="Data fim do período"
                    value={p?.fim || ''}
                    onChange={(e) => handlePeriodChange('fim', e.target.value)}
                    className="bg-transparent text-[var(--tx)] font-semibold border-0 text-xs focus:ring-0 focus:outline-none p-0 cursor-pointer"
                  />
                </div>
              ) : (
                <span className="text-[var(--mu)] truncate">{TAB_DESCRIPTIONS[tab] || ''}</span>
              )}
            </div>

            <div className="flex items-center gap-2.5 ml-auto shrink-0">
              {hasUnsavedChanges ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-400">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                  Alterações pendentes
                </span>
              ) : lastSavedAt ? (
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                  <Check className="w-3 h-3" />
                  Salvo às {lastSavedAt}
                </span>
              ) : null}

              <button
                type="button"
                onClick={saveAll}
                disabled={isSaving}
                title="Salvar alterações no banco central na nuvem (Ctrl+S)"
                aria-label="Salvar alterações"
                className={`flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm whitespace-nowrap ${
                  hasUnsavedChanges
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-blue-600 hover:bg-blue-500 text-white'
                } disabled:opacity-70`}
              >
                {isSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>{isSaving ? 'Salvando…' : hasUnsavedChanges ? 'Salvar alterações' : 'Salvar'}</span>
                <kbd className="hidden md:inline-block ml-1 px-1 py-0.2 text-[10px] rounded bg-black/15 font-mono opacity-80">
                  Ctrl+S
                </kbd>
              </button>
            </div>
          </div>
        )}
      </div>

      {showUserModal && userProfile && (
        <UserManagementModal
          currentUser={userProfile}
          onClose={() => setShowUserModal(false)}
        />
      )}

      {showPassModal && userProfile && (
        <ChangePasswordModal
          currentUser={userProfile}
          onClose={() => setShowPassModal(false)}
        />
      )}
    </header>
  );
};
