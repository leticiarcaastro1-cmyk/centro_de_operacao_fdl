-- =====================================================================
-- Centro de Operação FDL · banco de dados (Supabase)
-- Rode uma vez em: SQL Editor → New query → Run. Pode rodar de novo (idempotente).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Acesso: só e-mails desta lista enxergam os dados
-- ---------------------------------------------------------------------
create table if not exists public.emails_autorizados (
  email          text primary key,
  nome           text,
  admin          boolean not null default false,
  autorizado_por text,
  criado_em      timestamptz not null default now()
);

create table if not exists public.perfis (
  id        uuid primary key references auth.users on delete cascade,
  email     text,
  nome      text,
  criado_em timestamptz not null default now()
);

create table if not exists public.solicitacoes_acesso (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null check (length(trim(nome)) between 2 and 120),
  email        text not null check (email ~* '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  motivo       text check (motivo is null or length(motivo) <= 500),
  status       text not null default 'pendente' check (status in ('pendente','aprovado','recusado')),
  criado_em    timestamptz not null default now(),
  decidido_por text,
  decidido_em  timestamptz
);
create unique index if not exists solicitacoes_pendente_unica
  on public.solicitacoes_acesso (lower(email)) where status = 'pendente';

create or replace function public.tem_acesso() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.emails_autorizados e
                 where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.emails_autorizados e
                 where lower(e.email) = lower(coalesce(auth.jwt() ->> 'email', '')) and e.admin);
$$;
revoke all on function public.tem_acesso() from public;
revoke all on function public.eh_admin() from public;
grant execute on function public.tem_acesso() to authenticated;
grant execute on function public.eh_admin() to authenticated;

create or replace function public.nome_atual() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(trim(p.nome), '') from public.perfis p where p.id = auth.uid()),
                  auth.jwt() ->> 'email', 'Sistema');
$$;

create or replace function public.novo_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfis (id, email, nome)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'nome', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.novo_perfil();

-- Pedido de acesso: bloqueia quem já tem acesso e excesso de pedidos
create or replace function public.solicitacao_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.email := lower(trim(new.email));
  new.status := 'pendente';
  new.decidido_por := null; new.decidido_em := null;
  if exists (select 1 from public.emails_autorizados where email = new.email) then
    raise exception 'JA_TEM_ACESSO';
  end if;
  if (select count(*) from public.solicitacoes_acesso where criado_em > now() - interval '1 hour') > 20 then
    raise exception 'MUITOS_PEDIDOS';
  end if;
  return new;
end $$;
drop trigger if exists solicitacao_antes on public.solicitacoes_acesso;
create trigger solicitacao_antes before insert on public.solicitacoes_acesso
  for each row execute function public.solicitacao_antes();

create or replace function public.solicitacao_decidir() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    new.decidido_por := public.nome_atual();
    new.decidido_em := now();
  end if;
  return new;
end $$;
drop trigger if exists solicitacao_decidir on public.solicitacoes_acesso;
create trigger solicitacao_decidir before update on public.solicitacoes_acesso
  for each row execute function public.solicitacao_decidir();

-- ---------------------------------------------------------------------
-- Objetos de anúncio (estado atual: conta, campanha, conjunto, anúncio)
-- ---------------------------------------------------------------------
create table if not exists public.objetos (
  id             text primary key,
  nivel          text not null check (nivel in ('account','campaign','adset','ad')),
  conta_id       text,
  conta_nome     text,
  campanha_id    text,
  conjunto_id    text,
  nome           text not null,
  status         text,
  status_efetivo text,
  orcamento_dia  numeric(14,2),   -- R$
  lance          numeric(14,2),   -- R$ (bid cap)
  criado_meta    timestamptz,
  primeiro_visto timestamptz not null default now(),
  ultimo_visto   timestamptz not null default now()
);
create index if not exists objetos_campanha_idx on public.objetos (campanha_id);

-- ---------------------------------------------------------------------
-- Métricas por anúncio por dia (fonte: Utmify, nível anúncio)
-- Campanha e conjunto são a soma dos anúncios.
-- ---------------------------------------------------------------------
create table if not exists public.metricas_dia (
  data          date not null,
  objeto_id     text not null,
  conta_id      text,
  campanha_id   text,
  conjunto_id   text,
  invest        numeric(14,2) not null default 0,
  impressoes    bigint not null default 0,
  cliques       bigint not null default 0,   -- cliques no link
  lpv           bigint not null default 0,   -- visualizações da página de destino
  ic            bigint not null default 0,   -- inícios de checkout
  vendas        int not null default 0,      -- vendas aprovadas (cada order bump conta como 1)
  pendentes     int not null default 0,
  recusadas     int not null default 0,
  reembolsos    int not null default 0,
  receita_liq   numeric(14,2) not null default 0,
  receita_bruta numeric(14,2) not null default 0,
  receita_pend  numeric(14,2) not null default 0,
  lucro         numeric(14,2) not null default 0,
  imposto_ads   numeric(14,2) not null default 0,
  v3s           bigint,                      -- vídeo assistido 3s
  v75           bigint,                      -- vídeo assistido 75%
  vplays        bigint,                      -- vídeo iniciado
  freq          numeric(8,4),
  produtos      jsonb,                       -- {"Produto": vendas aprovadas}
  atualizado_em timestamptz not null default now(),
  primary key (data, objeto_id)
);
create index if not exists metricas_dia_campanha_idx on public.metricas_dia (campanha_id, data);

-- Janela fechada (ex.: últimos 30 dias) por anúncio — frequência correta da janela
create table if not exists public.metricas_periodo (
  janela        text not null,
  objeto_id     text not null,
  de            date not null,
  ate           date not null,
  conta_id      text, campanha_id text, conjunto_id text,
  invest        numeric(14,2) not null default 0,
  impressoes    bigint not null default 0, cliques bigint not null default 0,
  lpv           bigint not null default 0, ic bigint not null default 0,
  vendas        int not null default 0, pendentes int not null default 0,
  recusadas     int not null default 0, reembolsos int not null default 0,
  receita_liq   numeric(14,2) not null default 0, receita_bruta numeric(14,2) not null default 0,
  receita_pend  numeric(14,2) not null default 0, lucro numeric(14,2) not null default 0,
  imposto_ads   numeric(14,2) not null default 0,
  v3s bigint, v75 bigint, vplays bigint, freq numeric(8,4), produtos jsonb,
  atualizado_em timestamptz not null default now(),
  primary key (janela, objeto_id)
);

-- Resumo do dashboard (vendas por meio de pagamento, horas, produtos, posicionamentos)
create table if not exists public.resumo (
  chave         text primary key,            -- 'AAAA-MM-DD' (dia) ou '30d'
  de            date not null,
  ate           date not null,
  dados         jsonb not null,
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Marcos de alteração (automáticos e registrados pela equipe)
-- ---------------------------------------------------------------------
create table if not exists public.marcos (
  id            uuid primary key default gen_random_uuid(),
  quando        timestamptz not null default now(),
  data          date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  origem        text not null default 'manual' check (origem in ('auto','manual')),
  tipo          text not null check (tipo in ('status','orcamento','lance','novo','criativo','pagina','oferta',
                                              'checkout','publico','estrutura','rastreamento','outro')),
  objeto_id     text,
  nivel         text,
  objeto_nome   text,
  campanha_id   text,
  de            text,
  para          text,
  variacao      numeric(10,4),               -- ex.: +0,25 = +25% no orçamento
  reinicia_aprendizado boolean not null default false,
  texto         text,
  hipotese      text,
  autor_id      uuid,
  autor_nome    text,
  criado_em     timestamptz not null default now()
);
create index if not exists marcos_data_idx on public.marcos (data desc);
create index if not exists marcos_objeto_idx on public.marcos (objeto_id);

create or replace function public.marcos_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.autor_id := auth.uid();
    new.autor_nome := public.nome_atual();
    new.origem := 'manual';
  end if;
  return new;
end $$;
drop trigger if exists marcos_antes on public.marcos;
create trigger marcos_antes before insert on public.marcos
  for each row execute function public.marcos_antes();

-- Etiquetas de criativo (ângulo, formato, gancho…) e anotações da equipe
create table if not exists public.criativos (
  codigo        text primary key,
  titulo        text,
  angulo        text,
  formato       text,
  gancho        text,
  notas         text,
  link          text,
  atualizado_por text,
  atualizado_em timestamptz not null default now()
);
create or replace function public.criativos_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := public.nome_atual();
  return new;
end $$;
drop trigger if exists criativos_antes on public.criativos;
create trigger criativos_antes before insert or update on public.criativos
  for each row execute function public.criativos_antes();

-- Metas e parâmetros das regras (uma linha)
create table if not exists public.config (
  id                 int primary key default 1 check (id = 1),
  produtos_front     text[] not null default array['Fórmula da Leitura (LowTicket)','Letrix'],
  cpa_front_alvo     numeric(10,2),          -- R$ por comprador do produto principal; vazio = usa o de equilíbrio
  roas_alvo          numeric(6,2),           -- vazio = usa o de equilíbrio calculado
  min_vendas_julgar  int not null default 10,
  stop_loss_mult     numeric(4,2) not null default 2,    -- pausa se gastou N× o CPA sem venda
  freq_limite        numeric(4,2) not null default 2.5,
  queda_ctr_fadiga   numeric(4,2) not null default 0.20, -- 20% abaixo da própria base
  queda_hook_fadiga  numeric(4,2) not null default 0.15,
  alta_cpm_alerta    numeric(4,2) not null default 0.18,
  variacao_orcamento numeric(4,2) not null default 0.20, -- acima disso reinicia aprendizado
  atualizado_por     text,
  atualizado_em      timestamptz not null default now()
);
insert into public.config (id) values (1) on conflict (id) do nothing;

create table if not exists public.sync_log (
  id        bigserial primary key,
  quando    timestamptz not null default now(),
  etapa     text,
  detalhe   text,
  ok        boolean not null default true
);

-- =====================================================================
-- Funções de carga (usadas pela atualização automática da Utmify)
-- Valores monetários chegam em CENTAVOS e são gravados em reais.
-- =====================================================================

-- Estado atual de campanhas/conjuntos/anúncios. Gera marcos automáticos.
-- p: [{"i":id,"l":nivel,"a":conta_id,"an":conta_nome,"c":campanha,"s":conjunto,"n":nome,
--      "st":status,"es":status_efetivo,"b":orcamento_dia_centavos,"bc":lance_centavos,"ct":criado_iso}]
create or replace function public.ingerir_estado(p jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; o public.objetos; n int := 0;
  v_b numeric; v_bc numeric; v_var numeric; lim numeric;
begin
  select variacao_orcamento into lim from public.config where id = 1;
  for r in select * from jsonb_array_elements(p) loop
    v_b  := (r->>'b')::numeric / 100;
    v_bc := (r->>'bc')::numeric / 100;
    select * into o from public.objetos where id = r->>'i';
    if not found then
      insert into public.objetos (id, nivel, conta_id, conta_nome, campanha_id, conjunto_id, nome, status,
                                  status_efetivo, orcamento_dia, lance, criado_meta)
      values (r->>'i', r->>'l', r->>'a', r->>'an', r->>'c', r->>'s', r->>'n', r->>'st', r->>'es', v_b, v_bc,
              nullif(r->>'ct','')::timestamptz);
      -- objeto criado nos últimos 3 dias = marco de "novo"
      if nullif(r->>'ct','')::timestamptz > now() - interval '3 days' and r->>'l' in ('campaign','adset','ad') then
        insert into public.marcos (quando, data, origem, tipo, objeto_id, nivel, objeto_nome, campanha_id, para,
                                   reinicia_aprendizado, texto)
        values ((r->>'ct')::timestamptz, ((r->>'ct')::timestamptz at time zone 'America/Sao_Paulo')::date, 'auto',
                'novo', r->>'i', r->>'l', r->>'n', r->>'c', r->>'st', r->>'l' = 'ad',
                case r->>'l' when 'ad' then 'Anúncio novo no ar' when 'adset' then 'Conjunto novo'
                     else 'Campanha nova' end);
      end if;
    else
      if coalesce(r->>'st','') <> '' and r->>'st' is distinct from o.status then
        insert into public.marcos (origem, tipo, objeto_id, nivel, objeto_nome, campanha_id, de, para, texto)
        values ('auto', 'status', o.id, o.nivel, coalesce(r->>'n', o.nome), o.campanha_id, o.status, r->>'st',
                case r->>'st' when 'ACTIVE' then 'Ativado' when 'PAUSED' then 'Pausado' else 'Status alterado' end);
      end if;
      if v_b is distinct from o.orcamento_dia and v_b is not null and o.orcamento_dia is not null then
        v_var := case when o.orcamento_dia > 0 then v_b / o.orcamento_dia - 1 end;
        insert into public.marcos (origem, tipo, objeto_id, nivel, objeto_nome, campanha_id, de, para, variacao,
                                   reinicia_aprendizado, texto)
        values ('auto', 'orcamento', o.id, o.nivel, coalesce(r->>'n', o.nome), o.campanha_id,
                o.orcamento_dia::text, v_b::text, v_var, coalesce(abs(v_var) > lim, true),
                case when v_b > o.orcamento_dia then 'Orçamento aumentado' else 'Orçamento reduzido' end);
      end if;
      if v_bc is distinct from o.lance and v_bc is not null and o.lance is not null then
        v_var := case when o.lance > 0 then v_bc / o.lance - 1 end;
        insert into public.marcos (origem, tipo, objeto_id, nivel, objeto_nome, campanha_id, de, para, variacao,
                                   reinicia_aprendizado, texto)
        values ('auto', 'lance', o.id, o.nivel, coalesce(r->>'n', o.nome), o.campanha_id, o.lance::text, v_bc::text,
                v_var, true, case when v_bc > o.lance then 'Lance (bid) aumentado' else 'Lance (bid) reduzido' end);
      end if;
      update public.objetos set
        nome = coalesce(r->>'n', nome), conta_id = coalesce(r->>'a', conta_id),
        conta_nome = coalesce(r->>'an', conta_nome),
        campanha_id = coalesce(r->>'c', campanha_id), conjunto_id = coalesce(r->>'s', conjunto_id),
        status = coalesce(nullif(r->>'st',''), status), status_efetivo = coalesce(nullif(r->>'es',''), status_efetivo),
        orcamento_dia = case when r ? 'b' then v_b else orcamento_dia end,
        lance = case when r ? 'bc' then v_bc else lance end,
        criado_meta = coalesce(criado_meta, nullif(r->>'ct','')::timestamptz),
        ultimo_visto = now()
      where id = o.id;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Linhas de métricas de anúncio. Destino: dia ('AAAA-MM-DD') ou janela ('30d').
-- p: [{"i":ad_id,"a":conta,"c":campanha,"s":conjunto,"n":nome,"g":invest_cent,"im":impr,"ck":cliques_link,
--      "lp":lpv,"ic":ic,"v":aprovadas,"p":pendentes,"r":recusadas,"rf":reembolsos,"rl":receita_liq_cent,
--      "rb":receita_bruta_cent,"rp":receita_pend_cent,"lu":lucro_cent,"tx":imposto_ads_cent,
--      "h3":v3s,"h75":v75,"vp":plays,"f":freq,"pr":{"Produto":qtd}}]
create or replace function public.ingerir_anuncios(p_destino text, p_de date, p_ate date, p jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r jsonb; n int := 0;
begin
  for r in select * from jsonb_array_elements(p) loop
    -- garante que o anúncio exista em objetos (nome para o ranking)
    insert into public.objetos (id, nivel, conta_id, campanha_id, conjunto_id, nome)
    values (r->>'i', 'ad', r->>'a', r->>'c', r->>'s', coalesce(r->>'n', r->>'i'))
    on conflict (id) do update set nome = coalesce(excluded.nome, objetos.nome),
      campanha_id = coalesce(objetos.campanha_id, excluded.campanha_id),
      conjunto_id = coalesce(objetos.conjunto_id, excluded.conjunto_id),
      conta_id = coalesce(objetos.conta_id, excluded.conta_id);

    if p_destino ~ '^\d{4}-\d{2}-\d{2}$' then
      insert into public.metricas_dia as m (data, objeto_id, conta_id, campanha_id, conjunto_id, invest, impressoes,
        cliques, lpv, ic, vendas, pendentes, recusadas, reembolsos, receita_liq, receita_bruta, receita_pend, lucro,
        imposto_ads, v3s, v75, vplays, freq, produtos, atualizado_em)
      values (p_destino::date, r->>'i', r->>'a', r->>'c', r->>'s',
        coalesce((r->>'g')::numeric,0)/100, coalesce((r->>'im')::bigint,0), coalesce((r->>'ck')::bigint,0),
        coalesce((r->>'lp')::bigint,0), coalesce((r->>'ic')::bigint,0), coalesce((r->>'v')::int,0),
        coalesce((r->>'p')::int,0), coalesce((r->>'r')::int,0), coalesce((r->>'rf')::int,0),
        coalesce((r->>'rl')::numeric,0)/100, coalesce((r->>'rb')::numeric,0)/100, coalesce((r->>'rp')::numeric,0)/100,
        coalesce((r->>'lu')::numeric,0)/100, coalesce((r->>'tx')::numeric,0)/100,
        (r->>'h3')::bigint, (r->>'h75')::bigint, (r->>'vp')::bigint, (r->>'f')::numeric, r->'pr', now())
      on conflict (data, objeto_id) do update set
        conta_id = excluded.conta_id, campanha_id = excluded.campanha_id, conjunto_id = excluded.conjunto_id,
        invest = excluded.invest, impressoes = excluded.impressoes, cliques = excluded.cliques, lpv = excluded.lpv,
        ic = excluded.ic, vendas = excluded.vendas, pendentes = excluded.pendentes, recusadas = excluded.recusadas,
        reembolsos = excluded.reembolsos, receita_liq = excluded.receita_liq, receita_bruta = excluded.receita_bruta,
        receita_pend = excluded.receita_pend, lucro = excluded.lucro, imposto_ads = excluded.imposto_ads,
        v3s = excluded.v3s, v75 = excluded.v75, vplays = excluded.vplays, freq = excluded.freq,
        produtos = excluded.produtos, atualizado_em = now();
    else
      insert into public.metricas_periodo as m (janela, objeto_id, de, ate, conta_id, campanha_id, conjunto_id, invest,
        impressoes, cliques, lpv, ic, vendas, pendentes, recusadas, reembolsos, receita_liq, receita_bruta, receita_pend,
        lucro, imposto_ads, v3s, v75, vplays, freq, produtos, atualizado_em)
      values (p_destino, r->>'i', p_de, p_ate, r->>'a', r->>'c', r->>'s',
        coalesce((r->>'g')::numeric,0)/100, coalesce((r->>'im')::bigint,0), coalesce((r->>'ck')::bigint,0),
        coalesce((r->>'lp')::bigint,0), coalesce((r->>'ic')::bigint,0), coalesce((r->>'v')::int,0),
        coalesce((r->>'p')::int,0), coalesce((r->>'r')::int,0), coalesce((r->>'rf')::int,0),
        coalesce((r->>'rl')::numeric,0)/100, coalesce((r->>'rb')::numeric,0)/100, coalesce((r->>'rp')::numeric,0)/100,
        coalesce((r->>'lu')::numeric,0)/100, coalesce((r->>'tx')::numeric,0)/100,
        (r->>'h3')::bigint, (r->>'h75')::bigint, (r->>'vp')::bigint, (r->>'f')::numeric, r->'pr', now())
      on conflict (janela, objeto_id) do update set
        de = excluded.de, ate = excluded.ate, conta_id = excluded.conta_id, campanha_id = excluded.campanha_id,
        conjunto_id = excluded.conjunto_id, invest = excluded.invest, impressoes = excluded.impressoes,
        cliques = excluded.cliques, lpv = excluded.lpv, ic = excluded.ic, vendas = excluded.vendas,
        pendentes = excluded.pendentes, recusadas = excluded.recusadas, reembolsos = excluded.reembolsos,
        receita_liq = excluded.receita_liq, receita_bruta = excluded.receita_bruta, receita_pend = excluded.receita_pend,
        lucro = excluded.lucro, imposto_ads = excluded.imposto_ads, v3s = excluded.v3s, v75 = excluded.v75,
        vplays = excluded.vplays, freq = excluded.freq, produtos = excluded.produtos, atualizado_em = now();
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Regrava um dia (ou a janela '30d') de uma vez: limpa o que havia e carrega o novo payload.
create or replace function public.substituir_anuncios(p_destino text, p_de date, p_ate date, p jsonb) returns int
language plpgsql security definer set search_path = public as $$
begin
  if p_destino ~ '^\d{4}-\d{2}-\d{2}$' then
    delete from public.metricas_dia where data = p_destino::date;
  else
    delete from public.metricas_periodo where janela = p_destino;
  end if;
  return public.ingerir_anuncios(p_destino, p_de, p_ate, p);
end $$;

-- Resumo do dashboard (JSON já compactado pela atualização)
create or replace function public.ingerir_resumo(p_chave text, p_de date, p_ate date, p jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.resumo (chave, de, ate, dados, atualizado_em) values (p_chave, p_de, p_ate, p, now())
  on conflict (chave) do update set de = excluded.de, ate = excluded.ate, dados = excluded.dados, atualizado_em = now();
$$;

-- Dias sem histórico (para a atualização completar aos poucos)
create or replace function public.dias_faltando(p_dias int default 30) returns setof date
language sql stable security definer set search_path = public as $$
  select d::date from generate_series((now() at time zone 'America/Sao_Paulo')::date - p_dias,
                                       (now() at time zone 'America/Sao_Paulo')::date - 2, interval '1 day') d
  where not exists (select 1 from public.metricas_dia m where m.data = d::date)
  order by d desc;
$$;

revoke all on function public.ingerir_estado(jsonb), public.ingerir_anuncios(text,date,date,jsonb), public.substituir_anuncios(text,date,date,jsonb),
  public.ingerir_resumo(text,date,date,jsonb), public.dias_faltando(int) from public, anon, authenticated;

-- =====================================================================
-- Segurança (Row Level Security)
-- =====================================================================
alter table public.emails_autorizados  enable row level security;
alter table public.perfis              enable row level security;
alter table public.solicitacoes_acesso enable row level security;
alter table public.objetos             enable row level security;
alter table public.metricas_dia        enable row level security;
alter table public.metricas_periodo    enable row level security;
alter table public.resumo              enable row level security;
alter table public.marcos              enable row level security;
alter table public.criativos           enable row level security;
alter table public.config              enable row level security;
alter table public.sync_log            enable row level security;

drop policy if exists autorizados_ler_proprio on public.emails_autorizados;
create policy autorizados_ler_proprio on public.emails_autorizados for select to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email','')) or public.eh_admin());

drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select to authenticated using (public.tem_acesso());
drop policy if exists perfis_editar_proprio on public.perfis;
create policy perfis_editar_proprio on public.perfis for update to authenticated
  using (id = auth.uid() and public.tem_acesso()) with check (id = auth.uid());

drop policy if exists solicitar on public.solicitacoes_acesso;
create policy solicitar on public.solicitacoes_acesso for insert to anon, authenticated with check (status = 'pendente');
drop policy if exists solicitacoes_admin_ler on public.solicitacoes_acesso;
create policy solicitacoes_admin_ler on public.solicitacoes_acesso for select to authenticated using (public.eh_admin());
drop policy if exists solicitacoes_admin_decidir on public.solicitacoes_acesso;
create policy solicitacoes_admin_decidir on public.solicitacoes_acesso for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

do $$
declare t text;
begin
  foreach t in array array['objetos','metricas_dia','metricas_periodo','resumo','sync_log'] loop
    execute format('drop policy if exists ler on public.%I', t);
    execute format('create policy ler on public.%I for select to authenticated using (public.tem_acesso())', t);
  end loop;
end $$;

drop policy if exists marcos_ler on public.marcos;
create policy marcos_ler on public.marcos for select to authenticated using (public.tem_acesso());
drop policy if exists marcos_incluir on public.marcos;
create policy marcos_incluir on public.marcos for insert to authenticated with check (public.tem_acesso());
drop policy if exists marcos_editar_proprio on public.marcos;
create policy marcos_editar_proprio on public.marcos for update to authenticated
  using (public.tem_acesso() and (autor_id = auth.uid() or origem = 'auto' or public.eh_admin()))
  with check (public.tem_acesso());
drop policy if exists marcos_apagar on public.marcos;
create policy marcos_apagar on public.marcos for delete to authenticated
  using (public.tem_acesso() and origem = 'manual' and (autor_id = auth.uid() or public.eh_admin()));

drop policy if exists criativos_tudo on public.criativos;
create policy criativos_tudo on public.criativos for all to authenticated
  using (public.tem_acesso()) with check (public.tem_acesso());

drop policy if exists config_ler on public.config;
create policy config_ler on public.config for select to authenticated using (public.tem_acesso());
drop policy if exists config_admin on public.config;
create policy config_admin on public.config for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

revoke all on public.objetos, public.metricas_dia, public.metricas_periodo, public.resumo, public.marcos,
  public.criativos, public.config, public.sync_log, public.perfis, public.emails_autorizados from anon;

-- Tempo real (marcos e etiquetas aparecem na hora para todos)
do $$
declare t text;
begin
  foreach t in array array['marcos','criativos','sync_log','solicitacoes_acesso'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- Autor e data da última alteração das metas
create or replace function public.config_antes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := public.nome_atual();
  new.id := 1;
  return new;
end $$;
drop trigger if exists config_antes on public.config;
create trigger config_antes before update on public.config for each row execute function public.config_antes();

-- Meta de ROI e referência de "métricas boas" (período bom ou dias que bateram a meta)
alter table public.config
  add column if not exists roi_meta numeric(6,2) not null default 1.6,
  add column if not exists ref_modo text not null default 'periodo',
  add column if not exists ref_de date default '2026-11-27',
  add column if not exists ref_ate date default '2026-12-07',
  add column if not exists ref_snapshot jsonb;
alter table public.config drop constraint if exists config_ref_modo_check;
alter table public.config add constraint config_ref_modo_check check (ref_modo in ('periodo','dias_bons'));

-- =====================================================================
-- Esteira de criativos (ver migração esteira_criativos aplicada no projeto):
-- tabelas esteira e esteira_eventos, função codigo_criativo(nome), triggers
-- esteira_antes (permissões: só administradora muda etapa/veredito), esteira_depois
-- (histórico, etiquetas e marco "entrou em teste"), esteira_detectar (anúncio novo
-- com o código do criativo → "em teste") e coluna perfis.esteira_visto_em.
-- =====================================================================

-- =====================================================================
-- Projetos, financeiro, tarefas e notificações: migration "projetos_financeiro_tarefas"
-- (aplicada pelo Supabase; o texto completo fica em supabase_migrations.schema_migrations).
-- Tabelas: projetos, notificacoes, fin_categorias, gastos_fixos, gastos_variaveis, gastos_fixos_pagos,
-- socios, tarefas, tarefa_comentarios, tarefa_modelos; coluna esteira.projeto_id.
-- Funções: avisar, ids_admins, gerar_recorrentes (rotinas + avisos de prazo) e os gatilhos de aviso
-- (tarefa atribuída, mudança de etapa, comentário/menção, esteira, recado).
-- =====================================================================
-- Migrations "seis_melhorias" e "aviso_manha_nomes": esteira.resultado, licoes, metas_mes,
-- kiwify_eventos / kiwify_pedidos / kiwify_contatos + kiwify_receber (webhook), avisos_diarios + aviso_manha
-- (resumo da manhã no sino, disparado por gerar_recorrentes).
-- links_uteis + link_etiquetas: migração links_uteis (Links úteis da equipe, etiquetas livres)
