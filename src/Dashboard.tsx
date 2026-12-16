import { useEffect, useState } from 'react'
import { Bar, BarChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { supabase } from './supabase'
import Eventos from './Eventos'
import { Lock, PiggyBank, Search, TrendingDown, TrendingUp, Wallet } from 'lucide-react'

const brl = (v: unknown) => Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dia = (d: string) => d.split('-').reverse().join('/')
const entrada = (m: any) => m.tipo === 'receita' || (m.tipo === 'patrocinio' && m.conta_destino)
const saida = (m: any) => m.tipo === 'despesa' || (m.tipo === 'patrocinio' && m.conta_origem)
const soma = (l: any[]) => l.reduce((s, m) => s + Math.round(Number(m.valor) * 100), 0) / 100

async function carregar() {
  const hoje = new Date()
  const meses = [5, 4, 3, 2, 1, 0].map(n => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - n, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })
  const r = await Promise.all([
    supabase.from('v_configuracao').select().single(),
    supabase.from('v_resumo').select().single(),
    supabase.from('v_movimentacoes').select().eq('estornado', false).gte('data', meses[0] + '-01').order('data', { ascending: false }),
    supabase.from('v_movimentacoes').select().order('data', { ascending: false }).limit(8),
  ])
  const erro = r.find(x => x.error)?.error
  if (erro) throw erro
  const [config, resumo, movs, ultimas] = r.map(x => x.data as any)
  const mensal = meses.map(m => {
    const l = movs.filter((x: any) => x.data.startsWith(m))
    return { mes: m.slice(5) + '/' + m.slice(2, 4), Receitas: soma(l.filter(entrada)), Despesas: soma(l.filter(saida)) }
  })
  const doMes = movs.filter((x: any) => x.data.startsWith(meses[5]) && saida(x))
  const categorias = [...new Set<string>(doMes.map((x: any) => x.categoria ?? 'Sem categoria'))]
    .map(nome => ({ nome, valor: soma(doMes.filter((x: any) => (x.categoria ?? 'Sem categoria') === nome)) }))
    .sort((a, b) => b.valor - a.valor)
  return { config, resumo, ultimas, mensal, categorias }
}

function Linhas({ itens, vazio }: { itens: [string, string, string][]; vazio: string }) {
  if (!itens.length) return <p className="text-slate-600">{vazio}</p>
  return <ul className="divide-y">{itens.map(([a, b, c], i) =>
    <li key={i} className="flex justify-between gap-3 py-3">
      <span>{a}<small className="block text-slate-600">{b}</small></span>
      <strong className="whitespace-nowrap tabular-nums">{c}</strong>
    </li>)}</ul>
}

export default function Dashboard() {
  const [d, setD] = useState<Awaited<ReturnType<typeof carregar>>>()
  const [erro, setErro] = useState('')
  useEffect(() => {
    carregar().then(x => {
      document.documentElement.style.setProperty('--destaque', x.config.cor_destaque)
      setD(x)
    }).catch(e => setErro(e.message))
  }, [])
  if (erro) return <p className="p-6">Não foi possível carregar os dados: {erro}</p>
  if (!d) return <p className="p-6">Carregando…</p>
  const r = d.resumo, atual = d.mensal[5]
  return (
    <main className="mx-auto max-w-4xl space-y-8 p-4 md:p-8">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-destaque">{d.config.nome_cla}</h1>
        <nav className="flex gap-4"><a href="/consulta" className="text-sm text-slate-600 underline"><Search size={14} className="inline" /> Consulta</a><a href="/admin" className="text-sm text-slate-600 underline" ><Lock size={14} className="inline" /> Administração</a></nav>
      </header>
      <section className="rounded-3xl bg-destaque p-6 text-white">
        <p className="flex items-center gap-2"><Wallet size={20} />Patrimônio total</p>
        <p className="my-2 text-4xl font-bold tabular-nums md:text-6xl">{brl(r.patrimonio_total)}</p>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <span>Em conta: {brl(r.saldo_disponivel)}</span>
          <span className="flex items-center gap-2"><PiggyBank size={18} />Aplicado: {brl(r.valor_investimentos)}</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
          <span className="flex items-center gap-2"><TrendingUp size={18} />Receitas do mês: {brl(atual.Receitas)}</span>
          <span className="flex items-center gap-2"><TrendingDown size={18} />Despesas do mês: {brl(atual.Despesas)}</span>
        </div>
        {r.ultima_atualizacao && <p className="mt-3 text-sm opacity-80">Atualizado em {new Date(r.ultima_atualizacao).toLocaleString('pt-BR')}</p>}
      </section>
      <section>
        <h2>Receitas e despesas</h2>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={d.mensal}><XAxis dataKey="mes" /><YAxis width={55} /><Tooltip formatter={brl} /><Legend />
            <Bar dataKey="Receitas" fill="var(--destaque)" /><Bar dataKey="Despesas" fill="#6b7280" /></BarChart>
        </ResponsiveContainer>
      </section>
      <div className="grid gap-8 md:grid-cols-2">
        <section><h2>Despesas do mês por categoria</h2>
          <Linhas vazio="Nenhuma despesa neste mês." itens={d.categorias.map(c => [c.nome, '', brl(c.valor)])} /></section>
        <Eventos />
      </div>
      <section><h2>Últimas movimentações</h2>
        <Linhas vazio="Nenhuma movimentação registrada." itens={d.ultimas.map((m: any) =>
          [m.descricao, dia(m.data) + (m.estornado ? ' (estornada)' : ''), brl(m.valor)])} /></section>
    </main>
  )
}
