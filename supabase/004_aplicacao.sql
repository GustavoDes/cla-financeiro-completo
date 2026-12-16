begin;
-- Um único "investimento" simples, sem dados de CDI
alter table investimentos alter column instituicao drop not null,
  alter column percentual_cdi drop not null, alter column liquidez drop not null;
insert into investimentos (identificacao) select 'CDB do Clã' where not exists (select 1 from investimentos);

-- Nome e cor
alter table configuracoes alter column nome_cla set default 'Clã Ytacolomy',
  alter column cor_destaque set default '#93212b';
update configuracoes set nome_cla = 'Clã Ytacolomy', cor_destaque = '#93212b';

-- O depósito de 15/11 deixa de ser despesa e vira aplicação (transferência para o investimento)
update movimentacoes set tipo = 'aplicacao', categoria_id = null,
  investimento_id = (select id from investimentos limit 1)
where tipo = 'despesa' and descricao like 'Depósito em CDB%';

-- Retirada: o rendimento informado vira receita; o resto volta como principal
create function retirar_investimento(p_id uuid, p_investimento uuid, p_total numeric,
  p_rendimento numeric, p_data date, p_conta uuid) returns void
language plpgsql security invoker set search_path = public as $$
declare v_principal numeric := p_total - p_rendimento; v_cat uuid; v_id uuid := p_id;
begin
  if p_rendimento < 0 or v_principal < 0 or p_total <= 0 then raise exception 'Valores inválidos'; end if;
  if v_principal > 0 then
    insert into movimentacoes (id, tipo, descricao, valor, data, destino_id, investimento_id, principal)
    values (v_id, 'resgate', 'Retirada do investimento', v_principal, p_data, p_conta, p_investimento, v_principal);
    v_id := gen_random_uuid();
  end if;
  if p_rendimento > 0 then
    insert into categorias (nome) values ('Rendimento') on conflict (nome) do nothing;
    select id into v_cat from categorias where nome = 'Rendimento';
    insert into movimentacoes (id, tipo, descricao, valor, data, destino_id, categoria_id)
    values (v_id, 'receita', 'Rendimento do investimento', p_rendimento, p_data, p_conta, v_cat);
  end if;
end $$;
revoke execute on function retirar_investimento from public, anon;
grant execute on function retirar_investimento to authenticated;

-- "Zerar tudo" passa a recriar o investimento
create or replace function zerar_tudo() returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Sem permissão'; end if;
  truncate movimentacoes, rendimentos, investimentos, emprestimos, eventos, categorias, contas, cdi_diario, auditoria;
  insert into investimentos (identificacao) values ('CDB do Clã');
end $$;
commit;
