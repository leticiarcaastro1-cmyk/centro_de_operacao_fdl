# Rotina agendada de atualização (Utmify → Supabase)

Texto exato da tarefa agendada que roda a cada 2 horas, das 7h às 23h (horário de Brasília).

---

Atualização automática do Centro de Operação FDL: copiar dados da Utmify para o banco do sistema. Rode tudo sem perguntar nada a ninguém; é uma rotina agendada.

CONTEXTO FIXO
- Utmify: dashboard id 66152fdef2bbe284efe384ef (fuso -03:00). Use SOMENTE ferramentas de leitura da Utmify (get_meta_ad_objects, get_dashboard_summary). Nunca altere nada na Utmify nem no Meta.
- Supabase: projeto mopjwrlwflrlnmymawhs. Use execute_sql. Só grave através das funções public.ingerir_anuncios, public.ingerir_estado, public.ingerir_resumo, dos DELETEs indicados abaixo e de um INSERT em public.sync_log. Não mexa em nenhuma outra tabela.
- Nunca digite números de cabeça: todo payload vem da saída do script carga.py abaixo.

PASSO 0
- Descubra HOJE e ONTEM no fuso America/Sao_Paulo (AAAA-MM-DD) e a hora atual. Guarde o horário de início (now()).
- Crie o arquivo ./carga.py com o código do final desta mensagem (ferramenta Write).
- Como salvar respostas da Utmify: se a ferramenta disser que salvou a resposta em um arquivo, use esse arquivo; se a resposta vier no texto, grave o JSON exatamente como veio em um arquivo .json com a ferramenta Write. O script aceita os dois formatos.

PASSO 1 — métricas por anúncio de HOJE e de ONTEM
Para cada dia D em [HOJE, ONTEM]:
- get_meta_ad_objects(dashboardId, level="ad", dateRange from D T00:00:00-03:00 to D T23:59:59-03:00). Salve em arquivo.
- python3 -I carga.py ARQUIVO anuncios  → PAYLOAD
- execute_sql: delete from public.metricas_dia where data = 'D'; select public.ingerir_anuncios('D', null, null, $j$PAYLOAD$j$::jsonb);
- Anote o untrackedCount da resposta de HOJE (vendas sem rastreio).

PASSO 2 — estado de campanhas, conjuntos e anúncios (gera os marcos automáticos)
- get_meta_ad_objects level="campaign" e depois level="adset", ambos com dateRange dos últimos 7 dias (HOJE-6 até HOJE) e adObjectStatuses ["ACTIVE","PAUSED"]. Salve cada um.
- Para cada arquivo, na ordem campanha, conjunto e depois o arquivo de anúncios de HOJE do passo 1: python3 -I carga.py ARQUIVO estado → PAYLOAD; execute_sql: select public.ingerir_estado($j$PAYLOAD$j$::jsonb);

PASSO 3 — resumo de pagamentos do dia
- get_dashboard_summary(dashboardId, dateRange de HOJE). Salve. python3 -I carga.py ARQUIVO resumo UNTRACKED_DE_HOJE → PAYLOAD; execute_sql: select public.ingerir_resumo('HOJE','HOJE','HOJE',$j$PAYLOAD$j$::jsonb);
- Se a hora atual for antes das 10h, faça o mesmo para ONTEM (fechamento do dia anterior), usando o untrackedCount de ONTEM do passo 1.

PASSO 4 — janela de 30 dias (só uma vez por dia)
- execute_sql: select coalesce((select (atualizado_em at time zone 'America/Sao_Paulo')::date from public.resumo where chave = '30d') < 'HOJE'::date, true) as precisa;
- Se precisa = true: DE = HOJE-29, ATE = HOJE.
  a) get_meta_ad_objects level="ad" com dateRange DE 00:00 até ATE 23:59:59 (-03:00). Salve. carga.py anuncios → PAYLOAD; execute_sql: delete from public.metricas_periodo where janela = '30d'; select public.ingerir_anuncios('30d','DE','ATE',$j$PAYLOAD$j$::jsonb);
  b) get_dashboard_summary com o mesmo dateRange. carga.py resumo UNTRACKED_DA_CHAMADA_a → PAYLOAD; select public.ingerir_resumo('30d','DE','ATE',$j$PAYLOAD$j$::jsonb);

PASSO 5 — completar o histórico diário (no máximo 2 dias por execução)
- execute_sql: select d from public.dias_faltando(30) d limit 2;
- Para cada data retornada, repita o PASSO 1 só para aquela data (anúncios; sem estado e sem resumo).

PASSO 6 — registro
- execute_sql: select count(*) from public.marcos where criado_em >= 'INICIO';
- execute_sql: insert into public.sync_log (etapa, detalhe, ok) values ('atualização', 'Hoje: N anúncios · ontem: M · marcos novos: K · janela 30d: sim/não · histórico: datas', true);
- Se algum passo falhar, continue os outros e registre no sync_log com ok = false e a mensagem do erro. Se o conector da Utmify ou do Supabase não estiver disponível, registre o que conseguir e encerre.
- Resposta final: uma linha com o resumo do que foi gravado.

CÓDIGO DE ./carga.py
```python
"""Converte respostas da Utmify no JSON compacto das funções de carga do banco.

Uso:
  python3 -I utmify_para_carga.py RESPOSTA.json anuncios  -> payload de public.ingerir_anuncios
  python3 -I utmify_para_carga.py RESPOSTA.json estado    -> payload de public.ingerir_estado
  python3 -I utmify_para_carga.py RESUMO.json resumo [NAO_RASTREADAS] -> payload de public.ingerir_resumo
RESPOSTA.json = o JSON devolvido por get_meta_ad_objects (com "results"); RESUMO.json = o de get_dashboard_summary.
Aceita também o arquivo salvo pela ferramenta quando a resposta é grande (formato [{"type":"text","text":"..."}]).
"""
import json, sys

def carregar(caminho):
    d = json.load(open(caminho))
    if isinstance(d, list) and d and isinstance(d[0], dict) and 'text' in d[0]:
        d = json.loads(d[0]['text'])
    return d

def num(v):
    return int(round(v)) if isinstance(v, (int, float)) else v

def anuncios(res):
    out = []
    for x in res:
        # ignora anúncios sem venda e com menos de R$ 5 de gasto (ruído)
        if not (x.get('approvedOrdersCount') or x.get('pendingOrdersCount')) and (x.get('spend') or 0) < 500:
            continue
        pr = {}
        for p in (x.get('approvedOrdersByProductId') or {}).values():
            pr[p['name']] = pr.get(p['name'], 0) + p['approvedOrdersCount']
        r = {'i': x['id'], 'a': x['accountId'], 'c': x['campaignId'], 's': x['adsetId'], 'n': x['name'],
             'g': num(x['spend']), 'im': x['impressions'], 'ck': x['inlineLinkClicks'], 'lp': x['landingPageViews'],
             'ic': x['initiateCheckout'], 'v': x['approvedOrdersCount'], 'p': x['pendingOrdersCount'],
             'r': x['refusedOrdersCount'], 'rf': x['refundedOrdersCount'], 'rl': num(x['revenue']),
             'rb': num(x['grossRevenue']), 'rp': num(x['pendingRevenue']), 'lu': num(x['profit']),
             'tx': num(x['metaAdsTax']), 'h3': x.get('videoViews3Seconds'), 'h75': x.get('video75Watched'),
             'vp': x.get('videoViews'), 'f': round(x['frequency'], 3) if x.get('frequency') else None}
        if pr: r['pr'] = pr
        out.append({k: v for k, v in r.items() if v not in (None, 0) or k in ('g', 'v')})
    return out

def estado(res):
    out = []
    for x in res:
        r = {'i': x['id'], 'l': x['level'], 'a': x['accountId'], 'an': x.get('ca'), 'c': x.get('campaignId'),
             's': x.get('adsetId'), 'n': x['name'], 'st': x.get('status'), 'es': x.get('effectiveStatus'),
             'ct': x.get('createdTime')}
        if x.get('dailyBudget') is not None: r['b'] = x['dailyBudget']
        if x.get('bidCap') is not None and x['level'] == 'adset': r['bc'] = x['bidCap']
        out.append({k: v for k, v in r.items() if v is not None})
    return out

def resumo(d, nao_rastreadas=None):
    oc, st, cm, ads, an = d['ordersCount'], d['statistics'], d['comissions'], d['ads'], d['analytics']
    hc = d.get('hourlyCumulative') or {}
    por_hora = [0] * 24
    for h in oc.get('byHour', []): por_hora[h['hour']] = h['count']
    lucro_hora = [0] * 24
    for h in d.get('profitByHourNet', []): lucro_hora[h['hour']] = num(h['cents'])
    def serie(lst):  # acumulado por hora; horas sem registro repetem o valor anterior
        m = {h['hour']: num(h['cents']) for h in lst or []}
        s, ult = [], 0
        for i in range(24):
            ult = m.get(i, ult)
            s.append(ult)
        return s
    dow = [0] * 7
    for x in oc.get('byDayOfWeek', []): dow[x['dayOfWeek']] = x['count']
    return {
        'pedidos': {'total': oc['total'], 'aprov': oc['approved'], 'pend': oc['pending'], 'reemb': oc['refunded'], 'cb': oc['chargedback']},
        'cartao': {'total': oc['totalCreditCard'], 'aprov': oc['approvedCreditCard'], 'recus': oc['refusedCreditCard'],
                   'reemb': oc['refundedCreditCard'], 'valor_aprov': num(st['card']['approved']['comission'] or 0),
                   'valor_recus': num(st['card']['refused']['comission'] or 0)},
        'pix': {'aprov': st['pix']['approved']['ordersCount'] or 0, 'valor_aprov': num(st['pix']['approved']['comission'] or 0),
                'pend': st['pix']['pending']['ordersCount'] or 0, 'valor_pend': num(st['pix']['pending']['comission'] or 0),
                'reemb': st['pix']['refunded']['ordersCount'] or 0},
        'receita': {'bruta': num(cm['gross']), 'liq': num(cm['net']), 'pend': num(cm['pendingGrossRevenue']), 'reemb': num(cm['refundedGrossRevenue'])},
        'ads': {'invest': num(ads['spent']), 'cliques': ads['clicks'], 'lpv': ads['pageViews'], 'ic': ads['initiateCheckouts'],
                'por_conta': {k: num(v) for k, v in (ads.get('meta', {}).get('spendByAccountId') or {}).items()}},
        'analytics': {'lucro': num(an['profit']), 'taxas': num(an['fees']), 'imposto_ads': num(an['metaAdsTax']),
                      'roas': an['roas'], 'roi': an['roi'], 'margem': an['profitMargin'], 'ticket': num(an['avgTicket']), 'cpa': num(an['cpa'])},
        'nao_rastreadas': nao_rastreadas,
        'vendas_hora': por_hora, 'lucro_hora': lucro_hora,
        'invest_acum': serie(hc.get('investmentByHourCumulative')), 'receita_acum': serie(hc.get('revenueByHourGrossCumulative')),
        'vendas_dia_semana': dow,
        'produtos': [[p['productName'], p['count'], num(p.get('revenue') or 0)] for p in sorted(oc.get('byProductName', []), key=lambda p: -p['count'])],
        'posicionamentos': [[p['utmTerm'] or '(sem)', p['count']] for p in sorted(oc.get('byUtmTerm', []), key=lambda p: -p['count'])[:10]],
        'fontes': [[p['utmSource'] or '(sem)', p['count']] for p in sorted(oc.get('byUtmSource', []), key=lambda p: -p['count'])[:6]],
    }

if __name__ == '__main__':
    d = carregar(sys.argv[1])
    modo = sys.argv[2]
    if modo == 'resumo':
        out = resumo(d, int(sys.argv[3]) if len(sys.argv) > 3 else None)
    else:
        res = d['results'] if isinstance(d, dict) else d
        out = anuncios(res) if modo == 'anuncios' else estado(res)
    print(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
```
