# Central de Operações Millenium

Sistema da equipe para acompanhar o tráfego pago (Meta Ads) com os dados da **Utmify**: campanhas, criativos, marcos de alteração e sinais do dia. Mesmo caminho do *Casos Fora de Norma*: Next.js na Vercel + Supabase (banco, login e tempo real).

## Telas

- **Visão geral** — investimento, faturamento, lucro, ROAS e CPA por comprador contra o ponto de equilíbrio real (com taxas e imposto), funil completo, produtos/order bumps, pagamentos (Pix pendente, cartão recusado), vendas por hora, contas e últimos marcos.
- **Sinais do dia** — o que pede ação: stop-loss, criativos sangrando, oportunidades de escala (respeitando a fase de aprendizado), fadiga, frequência, quedas no funil, pagamento e rastreio. Com rotina sugerida.
- **Campanhas** — árvore campanha → conjunto → anúncio com status, orçamento, lance, selo de decisão e métricas; gráfico dia a dia com os marcos.
- **Criativos** — ranking por criativo (o código no nome do anúncio junta o mesmo criativo em campanhas diferentes), selo (Escalar, Lucrativo, No limite, Em teste, Abaixo do equilíbrio, Cortar), onde o funil quebra e fadiga. Ficha de cada criativo com gráficos, anúncios e etiquetas (ângulo, formato, gancho, link do Drive).
- **Esteira de criativos** — quem cria registra o criativo novo (código, ângulo, formato, gancho, link do Drive); a administradora marca “entrou em teste” e dá o veredito com feedback. Quando a Utmify encontra um anúncio com o código no nome, o card vai para “Em teste” sozinho. Mostra desempenho no teste, tempo da criação ao teste, taxa de acerto por ângulo/formato/criador e avisos no menu.
- **Marcos** — linha do tempo de alterações. Status, orçamento, lance e lançamentos entram sozinhos; a equipe registra página, oferta, checkout, público etc. Cada marco mostra o **antes × depois** (3 dias antes × 3 dias depois).
- **Método** — o benchmark de mercado (direct response, 2026) que embasa as regras, com as referências da própria conta.
- **Metas** (administradoras) — ROI meta, referência de métricas boas (período bom ou dias que bateram a meta), stop-loss, limites de fadiga, produtos principais.
- **Acessos** (administradoras) — liberar/remover pessoas, criar senhas, aprovar pedidos de acesso.

## Como os dados chegam

Uma **tarefa agendada do Claude** roda a cada 2 horas, das 7h às 23h, lê a Utmify pelo conector e grava no Supabase pelas funções `ingerir_anuncios`, `ingerir_estado` e `ingerir_resumo` (ver `sync/ROTINA.md` e `sync/utmify_para_carga.py`). Comparando com a leitura anterior, o banco registra os marcos automáticos. A janela de 30 dias é refeita uma vez por dia e o histórico diário é completado aos poucos (2 dias por execução).

## Publicar na Vercel (uma vez)

1. O banco já está criado no Supabase: projeto **painel-trafego** (`supabase/schema.sql` já aplicado).
2. Na Vercel: **Add New → Project → Import** o repositório `centro_de_operacao_fdl`.
3. Em **Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://mopjwrlwflrlnmymawhs.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = a chave *publishable* do projeto (Supabase → Project Settings → API Keys)
   - `SUPABASE_SERVICE_ROLE_KEY` = chave *service_role* (aba Legacy API Keys) — só para a tela Acessos criar senhas; nunca vai para o navegador.
4. **Deploy**.

## Primeiro acesso

O e-mail da administradora já está autorizado. Crie o login uma vez no Supabase: **Authentication → Users → Add user → Create new user** (e-mail + senha, com *Auto Confirm User*). Depois disso, novas pessoas são liberadas pela tela **Acessos** do próprio sistema. Em **Authentication → Sign In / Providers**, deixe "Allow new users to sign up" desligado.
