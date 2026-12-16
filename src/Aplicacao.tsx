import { FormEvent, useEffect, useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, PiggyBank } from 'lucide-react'
import { supabase } from './supabase'

const brl = (v: unknown) => Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const novo = () => ({ id: crypto.randomUUID(), tipo: 'aplicar', conta: '', data: new Date().toLocaleDateString('sv-SE'), valor: '', rendimento: '' })

export default function Aplicacao() {
  const [inv, setInv] = useState<any>()
  const [contas, setContas] = useState<any[]>([])
  const [f, setF] = useState(novo)
  const [aviso, setAviso] = useState('')

  async function carregar() {
    const [a, b] = await Promise.all([supabase.from('v_investimentos').select().limit(1), supabase.from('contas').select().eq('ativo', true).order('nome')])
    if (a.error || b.error) return setAviso('Falha ao carregar.')
    setInv(a.data[0]); setContas(b.data)
  }
  useEffect(() => { carregar() }, [])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    const valor = Number(f.valor)
    const { error } = f.tipo === 'aplicar'
      ? await supabase.from('movimentacoes').insert({ id: f.id, tipo: 'aplicacao', descricao: 'Dinheiro guardado no investimento',
          valor, data: f.data, origem_id: f.conta, investimento_id: inv.id })
      : await supabase.rpc('retirar_investimento', { p_id: f.id, p_investimento: inv.id, p_total: valor,
          p_rendimento: Number(f.rendimento || 0), p_data: f.data, p_conta: f.conta })
    if (error) return setAviso(error.code === '23505' ? 'Já foi salvo.' : 'Não salvo: ' + error.message)
    setAviso('Salvo.'); setF(novo()); carregar()
  }

  if (!inv) return <p>Nenhum investimento encontrado. Execute o arquivo 004_aplicacao.sql no Supabase.</p>
  const retirar = f.tipo === 'retirar'
  return <section className="space-y-4">
    <p className="flex items-center gap-2 text-lg"><PiggyBank />Valor aplicado: <strong>{brl(inv.principal)}</strong></p>
    <p role="status" className="font-bold">{aviso}</p>
    <form onSubmit={salvar} className="grid gap-3 sm:grid-cols-2">
      <div className="grid grid-cols-2 gap-2 sm:col-span-2">
        <button type="button" aria-pressed={!retirar} className="aria-[pressed=false]:opacity-50" onClick={() => setF({ ...f, tipo: 'aplicar' })}><ArrowDownToLine size={18} />Guardar</button>
        <button type="button" aria-pressed={retirar} className="aria-[pressed=false]:opacity-50" onClick={() => setF({ ...f, tipo: 'retirar' })}><ArrowUpFromLine size={18} />Retirar</button>
      </div>
      <select aria-label="Conta" required value={f.conta} onChange={e => setF({ ...f, conta: e.target.value })}>
        <option value="">{retirar ? 'Entra na conta' : 'Sai da conta'}</option>
        {contas.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
      </select>
      <input type="date" required value={f.data} onChange={e => setF({ ...f, data: e.target.value })} />
      <input type="number" required min="0.01" step="0.01" placeholder={retirar ? 'Total retirado (R$)' : 'Valor guardado (R$)'}
        value={f.valor} onChange={e => setF({ ...f, valor: e.target.value })} />
      {retirar && <input type="number" min="0" step="0.01" placeholder="Rendimento incluso no total (R$)"
        value={f.rendimento} onChange={e => setF({ ...f, rendimento: e.target.value })} />}
      <button className="sm:col-span-2">{retirar ? 'Retirar e lançar rendimento' : 'Guardar dinheiro'}</button>
    </form>
    <p className="text-sm text-slate-600">{retirar
      ? 'O rendimento informado entra como receita. O restante reduz o valor aplicado.'
      : 'É uma transferência: o dinheiro sai da conta e passa a contar como valor aplicado.'}</p>
  </section>
}
