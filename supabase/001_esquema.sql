-- Clã Pioneiro: esquema inicial. Executar uma vez, em um projeto Supabase novo.
begin;

create table administrador (
  unico boolean primary key default true check (unico),  -- só uma linha
  user_id uuid not null references auth.users(id)
);
create table configuracoes (
  unico boolean primary key default true check (unico),
  nome_cla text not null default 'Clã Pioneiro',
  logo_url text,
  cor_destaque text not null default '#14532d'
);
create table contas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  saldo_inicial numeric(14,2) not null default 0,
  ativo boolean not null default true
);
create table categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  ativo boolean not null default true
);
create table eventos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  descricao text,
  data date not null,
  status text not null default 'planejado'
    check (status in ('planejado','em_andamento','concluido','cancelado'))
);
create table investimentos (
  id uuid primary key default gen_random_uuid(),
  instituicao text not null,
  identificacao text not null,
  percentual_cdi numeric(7,2) not null check (percentual_cdi > 0),
  vencimento date,
  liquidez text not null
);
create table emprestimos (  -- dados pessoais: nunca públicos
  id uuid primary key default gen_random_uuid(),
  beneficiario text not null,
  finalidade text not null,
  prazo date
);
create table movimentacoes (
  id uuid primary key default gen_random_uuid(), -- gerado pelo formulário: impede envio duplo
  tipo text not null check (tipo in ('receita','despesa','transferencia','aplicacao',
    'resgate','emprestimo','devolucao','patrocinio')),
  descricao text not null,
  valor numeric(14,2) not null check (valor > 0),
  data date not null,
  categoria_id uuid references categorias,
  evento_id uuid references eventos,
  origem_id uuid references contas,
  destino_id uuid references contas,
  investimento_id uuid references investimentos,
  emprestimo_id uuid references emprestimos,
  principal numeric(14,2) check (principal >= 0),       -- resgate: parte do principal
  impostos numeric(14,2) not null default 0 check (impostos >= 0),
  observacoes text,
  estornado_em timestamptz,
  motivo_estorno text,
  atualizado_em timestamptz not null default now(),
  check ((estornado_em is null) = (motivo_estorno is null)),
  check ((investimento_id is not null) = (tipo in ('aplicacao','resgate'))),
  check ((emprestimo_id is not null) = (tipo in ('emprestimo','devolucao'))),
  check ((principal is not null) = (tipo = 'resgate')),
  check (case
    when tipo in ('receita','resgate','devolucao') then origem_id is null and destino_id is not null
    when tipo in ('despesa','aplicacao','emprestimo') then origem_id is not null and destino_id is null
    when tipo = 'patrocinio' then (origem_id is null) <> (destino_id is null) -- recebido ou concedido
    else origem_id is not null and destino_id is not null and origem_id <> destino_id
  end)
);
create table cdi_diario (
  data date primary key,
  taxa_percentual numeric(12,8) not null,  -- % ao dia
  fonte text not null,
  obtido_em timestamptz not null default now()
);
create table rendimentos (
  id uuid primary key default gen_random_uuid(),
  investimento_id uuid not null references investimentos,
  data date not null,
  rendimento_bruto numeric(14,2),
  rendimento_liquido numeric(14,2),
  saldo_banco numeric(14,2),
  unique (investimento_id, data)
);
create table auditoria (
  id bigint generated always as identity primary key,
  tabela text not null,
  operacao text not null,
  antes jsonb,
  depois jsonb,
  usuario uuid,
  em timestamptz not null default now()
);

create function is_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.administrador where user_id = auth.uid()) $$;

create function proteger_movimentacao() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'Exclusão proibida: use estorno'; end if;
  if old.estornado_em is not null then raise exception 'Registro já estornado'; end if;
  new.atualizado_em := now();
  return new;
end $$;
create trigger proteger before update or delete on movimentacoes
  for each row execute function proteger_movimentacao();

create function validar_saldos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(1);
  if exists (select 1 from movimentacoes
      where estornado_em is null and emprestimo_id is not null group by emprestimo_id
      having sum(case when tipo = 'devolucao' then valor else -valor end) > 0) then
    raise exception 'Devoluções excedem o valor emprestado';
  end if;
  if exists (select 1 from movimentacoes
      where estornado_em is null and investimento_id is not null group by investimento_id
      having sum(case when tipo = 'resgate' then principal else -valor end) > 0) then
    raise exception 'Resgates excedem o principal aplicado';
  end if;
  return null;
end $$;
create trigger validar after insert or update on movimentacoes
  for each statement execute function validar_saldos();

create function auditar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into auditoria (tabela, operacao, antes, depois, usuario) values (
    tg_table_name, tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    auth.uid());
  return null;
end $$;

-- RLS: tabelas só para o administrador. Ninguém exclui pela API.
do $$
declare t text;
begin
  foreach t in array array['configuracoes','contas','categorias','eventos','investimentos',
    'emprestimos','movimentacoes','cdi_diario','rendimentos'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select, insert, update on %I to authenticated', t);
    execute format('create policy admin on %I for all to authenticated
      using (is_admin()) with check (is_admin())', t);
    if t <> 'cdi_diario' then
      execute format('create trigger auditar after insert or update or delete on %I
        for each row execute function auditar()', t);
    end if;
  end loop;
end $$;
alter table administrador enable row level security;
alter table auditoria enable row level security;
revoke all on administrador, auditoria from anon, authenticated;
grant select on auditoria to authenticated;
create policy admin on auditoria for select to authenticated using (is_admin());

-- Empréstimo e saída do dinheiro na mesma transação
create function criar_emprestimo(p_id uuid, p_beneficiario text, p_finalidade text,
  p_prazo date, p_valor numeric, p_data date, p_conta uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  insert into emprestimos values (p_id, p_beneficiario, p_finalidade, p_prazo);
  insert into movimentacoes (tipo, descricao, valor, data, origem_id, emprestimo_id)
  values ('emprestimo', 'Empréstimo concedido', p_valor, p_data, p_conta, p_id);
end $$;
revoke execute on function criar_emprestimo from public, anon;

-- VISÕES PÚBLICAS (rodam como dono, de propósito: expõem só colunas seguras)
create view v_configuracao as select nome_cla, logo_url, cor_destaque from configuracoes;

create view v_movimentacoes as
select m.id, m.tipo, m.valor, m.data,
  case m.tipo when 'emprestimo' then 'Empréstimo concedido'
    when 'devolucao' then 'Devolução de empréstimo' else m.descricao end as descricao,
  c.nome as categoria, m.evento_id, o.nome as conta_origem, d.nome as conta_destino,
  m.estornado_em is not null as estornado, m.atualizado_em
from movimentacoes m
left join categorias c on c.id = m.categoria_id
left join contas o on o.id = m.origem_id
left join contas d on d.id = m.destino_id;

create view v_eventos as
select e.*, r.receitas, r.despesas, r.receitas - r.despesas as resultado
from eventos e cross join lateral (
  select
    coalesce(sum(valor) filter (where tipo in ('receita','patrocinio') and destino_id is not null), 0) as receitas,
    coalesce(sum(valor) filter (where tipo in ('despesa','patrocinio') and origem_id is not null), 0) as despesas
  from movimentacoes where evento_id = e.id and estornado_em is null) r;

create view v_investimentos as
select i.*, p.principal, r.rendimento_bruto, r.rendimento_liquido, r.data as calculado_ate,
  p.principal + coalesce(r.rendimento_bruto, 0) as valor_atualizado,
  b.saldo_banco, b.data as saldo_banco_em
from investimentos i
cross join lateral (
  select coalesce(sum(case when tipo = 'aplicacao' then valor else -principal end), 0) as principal
  from movimentacoes where investimento_id = i.id and estornado_em is null) p
left join lateral (select * from rendimentos
  where investimento_id = i.id and rendimento_bruto is not null order by data desc limit 1) r on true
left join lateral (select * from rendimentos
  where investimento_id = i.id and saldo_banco is not null order by data desc limit 1) b on true;

create view v_resumo_emprestimos as
select count(*) filter (where emprestado > devolvido) as ativos,
  coalesce(sum(emprestado), 0) as total_emprestado,
  coalesce(sum(devolvido), 0) as total_devolvido,
  coalesce(sum(emprestado - devolvido), 0) as saldo_a_receber
from (select
    coalesce(sum(valor) filter (where tipo = 'emprestimo'), 0) as emprestado,
    coalesce(sum(valor) filter (where tipo = 'devolucao'), 0) as devolvido
  from movimentacoes where emprestimo_id is not null and estornado_em is null
  group by emprestimo_id) x;

create view v_resumo as
with s as (select
  (select coalesce(sum(saldo_inicial), 0) from contas)
  + (select coalesce(sum(case when destino_id is not null then valor else 0 end
        - case when origem_id is not null then valor else 0 end), 0)
     from movimentacoes where estornado_em is null) as saldo_disponivel,
  (select coalesce(sum(principal), 0) from v_investimentos) as principal_investido,
  (select coalesce(sum(valor_atualizado), 0) from v_investimentos) as valor_investimentos,
  (select saldo_a_receber from v_resumo_emprestimos) as a_receber,
  (select max(atualizado_em) from movimentacoes) as ultima_atualizacao)
select *, saldo_disponivel + valor_investimentos + a_receber as patrimonio_total from s;

-- Essencial: o Supabase concede escrita por padrão, inclusive em visões
revoke all on v_configuracao, v_movimentacoes, v_eventos, v_investimentos,
  v_resumo_emprestimos, v_resumo from anon, authenticated;
grant select on v_configuracao, v_movimentacoes, v_eventos, v_investimentos,
  v_resumo_emprestimos, v_resumo to anon, authenticated;

insert into configuracoes default values;
commit;
