import { FormEvent, useEffect, useState } from 'react'
import { supabase, recuperando } from './supabase'
import Movimentacoes from './Movimentacoes'
import Eventos from './Eventos'
import Aplicacao from './Aplicacao'
import { ArrowLeftRight, CalendarDays, PiggyBank, Trash2 } from 'lucide-react'

export default function Admin() {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [estado, setEstado] = useState<'carregando' | 'fora' | 'admin' | 'negado' | 'nova'>('carregando')
  const [aviso, setAviso] = useState('')
  const [aba, setAba] = useState('movs')

  async function verificar() {
    const { data } = await supabase.auth.getSession()
    if (!data.session) return setEstado('fora')
    if (recuperando) return setEstado('nova')
    const r = await supabase.rpc('is_admin')
    setEstado(r.data === true ? 'admin' : 'negado')
  }
  useEffect(() => { verificar() }, [])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setAviso('')
    if (estado === 'nova') {
      const { error } = await supabase.auth.updateUser({ password: senha })
      if (error) return setAviso('Senha não alterada: ' + error.message)
      location.assign('/admin')
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
      if (error) return setAviso('Não foi possível entrar. Confira o e-mail e a senha.')
      verificar()
    }
  }
  async function recuperar() {
    if (!email) return setAviso('Preencha o e-mail primeiro.')
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/admin' })
    setAviso(error ? 'Envio falhou: ' + error.message : 'Se o e-mail estiver cadastrado, você receberá um link.')
  }
  async function sair() { await supabase.auth.signOut(); setEstado('fora') }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <a href="/" className="underline">Voltar ao painel</a>
      <h1 className="text-2xl font-bold">Administração</h1>
      {estado === 'carregando' && <p>Carregando…</p>}
      {(estado === 'fora' || estado === 'nova') && <form onSubmit={enviar} className="space-y-3">
        {estado === 'fora' && <input type="email" required placeholder="E-mail" value={email} onChange={e => setEmail(e.target.value)} />}
        <input type="password" required minLength={estado === 'nova' ? 10 : undefined}
          placeholder={estado === 'nova' ? 'Nova senha (mínimo 10)' : 'Senha'} value={senha} onChange={e => setSenha(e.target.value)} />
        <button className="w-full">{estado === 'nova' ? 'Salvar nova senha' : 'Entrar'}</button>
        {estado === 'fora' && <a className="block cursor-pointer underline" onClick={recuperar}>Esqueci minha senha</a>}
      </form>}
      {estado === 'admin' && <>
        <nav className="grid grid-cols-3 gap-2">
          {([['movs', 'Movimentações', ArrowLeftRight], ['eventos', 'Eventos', CalendarDays], ['aplicado', 'Aplicado', PiggyBank]] as const).map(([id, nome, Icone]) =>
            <button key={id} onClick={() => setAba(id)} aria-pressed={aba === id} className="aria-[pressed=false]:opacity-50"><Icone size={18} />{nome}</button>)}
        </nav>
        <div key={aba} className="entra">{aba === 'movs' ? <Movimentacoes /> : aba === 'eventos' ? <Eventos admin /> : <Aplicacao />}</div>
        <button className="acao !text-red-800" onClick={async () => {
          if (window.prompt('Isso apaga TODAS as movimentações, eventos, contas e categorias, sem volta. Digite APAGAR para confirmar:') !== 'APAGAR') return
          const { error } = await supabase.rpc('zerar_tudo')
          if (error) return setAviso('Nada foi apagado: ' + error.message)
          location.reload()
        }}><Trash2 size={16} />Zerar todos os dados</button>
      </>}
      {estado === 'negado' && <p>Esta conta não tem permissão de administrador.</p>}
      {(estado === 'admin' || estado === 'negado') && <button onClick={sair}>Sair</button>}
      <p role="status">{aviso}</p>
    </main>
  )
}
