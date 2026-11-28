# 💡 Light Monitoration — Monitoramento Inteligente de Iluminação Pública

Sistema IoT desenvolvido para monitoramento e controle inteligente de iluminação pública, utilizando ESP32, sensores e um dashboard web.

O projeto tem como objetivo demonstrar uma solução capaz de monitorar postes de iluminação, identificar falhas e controlar a intensidade luminosa de acordo com a presença de pessoas ou veículos.

> 🚧 Projeto acadêmico em desenvolvimento.

---

## 📌 Sobre o projeto

O **Light Monitoration** é uma solução de Internet das Coisas (IoT) voltada ao monitoramento de iluminação pública.

Cada poste monitorado contará com um dispositivo baseado em **ESP32**, responsável por coletar informações dos sensores e enviar os dados para o sistema.

O sistema possui dois comportamentos principais:

- 💡 **Controle automático da iluminação:** quando não há movimento, a intensidade da iluminação é reduzida para 50%. Quando o sensor detecta movimento, a intensidade aumenta para 100%.
- 🚨 **Monitoramento de falhas:** um botão físico será utilizado para simular uma falha no poste, permitindo testar a identificação e o registro de ocorrências.

As informações coletadas serão disponibilizadas em um **dashboard web**, permitindo visualizar o estado dos postes, suas localizações e as ocorrências registradas.

---

## 🎯 Objetivos

### Objetivo geral

Desenvolver um protótipo de sistema IoT para monitoramento e controle inteligente da iluminação pública.

### Objetivos específicos

- Desenvolver um sistema embarcado utilizando ESP32;
- Detectar movimento utilizando um sensor PIR;
- Controlar a intensidade de uma luminária de acordo com a presença detectada;
- Reduzir a intensidade da iluminação para 50% quando não houver movimento;
- Aumentar a intensidade para 100% quando houver movimento;
- Simular falhas utilizando um botão físico;
- Registrar ocorrências de falha;
- Desenvolver um dashboard para acompanhamento dos postes;
- Armazenar os dados coletados;
- Permitir a visualização do status dos postes;
- Demonstrar a comunicação entre dispositivo IoT, backend, banco de dados e aplicação web.

---


## Arquitetura

- **Supabase (PostgreSQL)** guarda cadastros, credenciais dos dispositivos, chamados e o histórico particionado de telemetria. O Supabase Auth controla o acesso dos operadores e o Realtime avisa o painel sobre alterações nos cadastros e chamados.
- **React** consulta a última leitura de cada poste diretamente no Supabase a cada três segundos, usando a sessão do operador.
- **Ingestão** ocorre pela Edge Function `telemetria` ou pela API Node.js em `POST /api/telemetria`. Ambas gravam pelo mesmo procedimento do Supabase, que abre um chamado ao receber uma falha na leitura mais recente do poste.

## Configuração local

Use Node.js 24, npm e um projeto Supabase.

1. Para um projeto Supabase novo, execute os arquivos de [`database/supabase/migrations/`](database/supabase/migrations/) uma vez no SQL Editor, em ordem pelo nome. A instância precisa de PostgreSQL 17 com pg_partman 5.3.1 e pg_cron disponíveis. Se estiver usando o projeto remoto de origem, siga para a criação do operador, pois o schema já está instalado.
2. Em **Authentication → Users**, crie e confirme um usuário com e-mail e senha. Marque-o como operador pelo SQL Editor, substituindo o e-mail.

   ```sql
   update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"operador": true}'::jsonb
   where email = 'operador@exemplo.com';
   ```

3. Copie `.env.example` para `.env` na pasta do projeto. Preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` para o painel. Para executar também a API Node.js, preencha `SUPABASE_URL` e `SUPABASE_SECRET_KEY`. As variáveis `VITE_` são públicas. Guarde a chave secreta no servidor.
4. Na pasta do projeto, instale as dependências e inicie o painel.

   ```sh
   npm ci
   npm run dev
   ```

5. Abra o endereço mostrado pelo Vite e entre com o usuário operador. Para usar o endpoint Node.js, execute `npm start` em outro terminal. Para servir também o painel pelo mesmo servidor, execute `npm run build` e acesse `http://127.0.0.1:3001`.

### Arquivos do Supabase

- `database/supabase/migrations/` contém o snapshot da estrutura remota, incluindo tabelas, partições, funções SQL, permissões, políticas RLS, Realtime e o agendamento de manutenção.
- `database/supabase/historico/` guarda as duas migrações originais para consulta. O snapshot já inclui o efeito delas.
- `database/supabase/functions/telemetria/` contém o código implantado. O `config.toml` reproduz a configuração de verificação JWT da função, que valida a credencial do dispositivo e lê as credenciais administrativas do ambiente de execução.

Execute os comandos da CLI do Supabase a partir de `database`. Se estiver usando o ZIP, extraia-o na raiz do repositório para colocar os arquivos em `database/supabase`. O pacote contém código e estrutura e exclui dados das tabelas, valores de segredos e configurações gerenciadas da plataforma, como as de Auth.

## Cadastro de poste e ESP32

Cadastre os bairros, postes e equipes no Table Editor do Supabase. Em `postes`, preencha `bairro_id` e `rua`. Para mostrar o poste no mapa de Francisco Morato, informe também `latitude` e `longitude` em graus decimais. O mapa usa Leaflet e OpenStreetMap e precisa de acesso à internet.

Gere um token por dispositivo no terminal.

```sh
node -e "const c = require('node:crypto'); const t = c.randomBytes(32).toString('hex'); console.log('token', t); console.log('hash', c.createHash('sha256').update(t).digest('hex'))"
```

Insira uma linha em `dispositivos` com o ID do poste e o hash em `token_hash`. Configure o token original no ESP32. O servidor identifica o poste pela credencial.

### Envio e verificação de leituras

O ESP32 deve sincronizar o relógio por NTP e enviar um `POST /api/telemetria` com `Authorization: Bearer TOKEN_DO_POSTE` e `Content-Type: application/json`. O campo `medido_em` aceita ISO 8601 em UTC com até três casas decimais. Use valores booleanos para `movimento` e `falha`. Envie a intensidade aplicada como número inteiro, `50` ou `100`. O campo `falha` é opcional e tem valor padrão `false`.

Em uma rede com o ESP32, disponibilize a API por um proxy HTTPS que encaminhe para `127.0.0.1:3001` na máquina do servidor. Configure a validação do certificado no firmware.

Para verificar a ingestão pelo PowerShell na máquina do servidor, substitua o token original no comando abaixo.

```powershell
$body = @{
  medido_em = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
  movimento = $true
  intensidade = 100
  falha = $true
} | ConvertTo-Json -Compress

Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:3001/api/telemetria' `
  -Headers @{ Authorization = 'Bearer TOKEN_DO_POSTE' } -ContentType 'application/json' -Body $body
```

O primeiro envio retorna HTTP 201. Reenvie o mesmo conteúdo com o mesmo carimbo para verificar a resposta HTTP 200 com `duplicada: true`. O painel deve exibir a intensidade, o movimento e o alerta do poste. Se a leitura mais recente indicar falha, a ocorrência aparece em **Chamados**. O histórico de leituras fica em **Relatórios**. Na falha de conexão com a API, mantenha o carimbo original ao reenviar uma leitura.

Para consultar o histórico bruto no SQL Editor do Supabase, execute `select * from public.telemetria order by registrado_em desc limit 20;`.

## Decisão de banco de dados

**Quais postes cuja última leitura indica falha ainda têm chamado aberto?** Para responder, o painel precisa identificar o poste, ordenar suas leituras, verificar a mais recente e cruzar o resultado com chamados sem conclusão. O PostgreSQL permite expressar isso em SQL e registrar a leitura e a abertura automática do chamado na mesma transação. As chaves estrangeiras preservam os vínculos e um índice único parcial garante um único chamado aberto por poste, mesmo com envios concorrentes.

| Critério | PostgreSQL no Supabase | MongoDB | InfluxDB 3 Core |
| --- | --- | --- | --- |
| Consistência | Transação para leitura e chamado, com chaves estrangeiras e unicidade no banco. | Documentos flexíveis e transações em coleções comuns. Referências entre coleções e invariantes exigiriam modelagem e validação adicionais. Coleções de séries temporais têm restrições próprias. | Modelagem orientada a pontos e tempo. Para preservar as regras relacionais de manutenção, o desenho considerado manteria cadastros e chamados em um banco transacional, com sincronização entre serviços. |
| Consultas | SQL com junções, agregações, janelas e busca da última leitura no mesmo banco. | Facilita receber documentos com campos variáveis. A consulta de manutenção pode usar uma agregação com `$lookup` ou duplicar o estado no documento do poste e administrar sua atualização. | Facilita agregações por janela, filtros de tempo e retenção. O SQL do InfluxDB 3 Core suporta junções, mas cruzar ocorrências mantidas em outro sistema exigiria integração. |
| Latência | Índice por poste e horário para a última leitura e partições para faixas de tempo. A atualização do painel também depende do polling. | Leituras por documento podem ser diretas. Joins e latência em múltiplos shards dependem de índices, escolha da chave de partição e distribuição da carga. | Adequado para avaliar ingestão e consultas temporais. No desenho híbrido, sincronização e consultas cruzadas adicionariam latência operacional. |
| Escala | Partições mensais, ajuste de capacidade e otimização de escrita e leitura conforme métricas. | Sharding oferece escala horizontal com atenção à chave de shard e ao equilíbrio da carga. | Banco especializado para séries temporais com retenção por banco. A capacidade deve ser avaliada com a edição e a carga reais. |
| Custo e manutenção | O projeto usa o mesmo serviço para dados, autenticação e avisos de alterações. Custos crescem com computação, armazenamento, tráfego e backup. | A implantação teria custo de infraestrutura e trabalho adicional para recriar integração de acesso, consultas e regras atuais. | No desenho híbrido, haveria custo de manter duas infraestruturas, sincronização, observabilidade, backup e recuperação coordenada. |

A escolha priorizou consistência entre falha e chamado, consultas cruzadas e manutenção com uma única base para o protótipo. A comparação descreve as implicações de projeto. Latência, capacidade e custo total das alternativas não foram medidos no ensaio. [PostgreSQL e particionamento](https://www.postgresql.org/docs/17/ddl-partitioning.html) · [MongoDB e junções](https://www.mongodb.com/docs/manual/reference/operator/aggregation/lookup/) · [Restrições de séries temporais no MongoDB](https://www.mongodb.com/docs/manual/core/timeseries/timeseries-limitations/) · [SQL no InfluxDB](https://docs.influxdata.com/influxdb3/core/reference/sql/) · [Retenção no InfluxDB](https://docs.influxdata.com/influxdb3/core/reference/internals/data-retention/)

## Modelo de dados

### Conceitual

Um bairro reúne postes. Um poste pode ter uma credencial de dispositivo, produzir muitas leituras e acumular chamados ao longo do tempo. Uma equipe pode atender vários chamados. O chamado pode existir antes da designação de uma equipe. A leitura descreve o estado medido, enquanto o chamado acompanha o trabalho de manutenção.

### Lógico

O diagrama representa as relações verificadas no schema do Supabase. Para consultar a estrutura interativa, abra o [Schema Visualizer do projeto](https://supabase.com/dashboard/project/zfovcbltnnjdaxnofchc/database/schemas) e selecione `public`.

```mermaid
erDiagram
  BAIRROS ||--o{ POSTES : agrupa
  POSTES ||--o| DISPOSITIVOS : autentica
  POSTES ||--o{ TELEMETRIA : gera
  POSTES ||--o{ CHAMADOS : origina
  EQUIPES o|--o{ CHAMADOS : atende
```

Os nomes de bairro e equipe ficam em cadastros próprios. Leituras e chamados referenciam o poste sem copiar endereço ou equipe para cada evento. Leitura e chamado têm ciclos de vida distintos e se relacionam pelo poste. Essa estrutura evita dependências transitivas como armazenar o nome do bairro na telemetria. A tabela de dispositivos usa a FK do poste como PK, o que implementa o vínculo opcional 1:1.

### Físico e dicionário

O PostgreSQL 17 usa o schema `public` para as tabelas de negócio. O [snapshot SQL](database/supabase/migrations/20261128000000_remote_schema_snapshot.sql) define as tabelas e as políticas. A [migração de geolocalização](database/supabase/migrations/20261128174646_geolocalizacao_postes_francisco_morato.sql) adiciona latitude e longitude. PK indica chave primária e FK, chave estrangeira. Os campos da tabela abaixo são obrigatórios, exceto os marcados como opcionais.

| Tabela | Campo | Tipo | Significado | Regras |
| --- | --- | --- | --- | --- |
| `bairros` | `id` | `integer` | Identificador do bairro | PK, identidade gerada pelo banco |
| `bairros` | `nome` | `text` | Nome do bairro | Único e não vazio após aparar espaços |
| `equipes` | `id` | `integer` | Identificador da equipe | PK, identidade gerada pelo banco |
| `equipes` | `nome` | `text` | Nome da equipe | Único e não vazio após aparar espaços |
| `postes` | `id` | `integer` | Identificador do poste | PK, identidade gerada pelo banco |
| `postes` | `bairro_id` | `integer` | Bairro cadastrado | FK para `bairros.id` |
| `postes` | `rua` | `text` | Logradouro do poste | Não vazio após aparar espaços |
| `postes` | `x` | `numeric` | Posição horizontal no mapa esquemático | Opcional, 0 a 100, preenchido junto de `y` |
| `postes` | `y` | `numeric` | Posição vertical no mapa esquemático | Opcional, 0 a 100, preenchido junto de `x` |
| `postes` | `latitude` | `numeric` | Latitude em graus decimais | Opcional, −90 a 90, preenchida junto de `longitude` |
| `postes` | `longitude` | `numeric` | Longitude em graus decimais | Opcional, −180 a 180, preenchida junto de `latitude` |
| `dispositivos` | `poste_id` | `integer` | Poste vinculado à credencial | PK e FK para `postes.id` |
| `dispositivos` | `token_hash` | `text` | Hash SHA-256 do token do dispositivo | Único, 64 caracteres hexadecimais minúsculos |
| `telemetria` | `evento_id` | `uuid` | Identificador do evento de medição | Parte da PK composta |
| `telemetria` | `poste_id` | `integer` | Poste que originou a leitura | FK para `postes.id` |
| `telemetria` | `registrado_em` | `timestamptz` | Instante medido no dispositivo | Parte da PK, chave de partição, entrada UTC na API |
| `telemetria` | `recebido_em` | `timestamptz` | Instante de recebimento gravado pelo banco | Padrão `now()` |
| `telemetria` | `movimento_pir` | `boolean` | Detecção de movimento pelo PIR | `true` ou `false` |
| `telemetria` | `intensidade` | `smallint` | Intensidade aplicada em porcentagem | Somente 0, 50 ou 100 no banco e na Edge Function. A API Node.js aceita 50 ou 100 |
| `telemetria` | `falha` | `boolean` | Falha sinalizada pelo dispositivo | Padrão `false` no banco. A Edge Function exige o valor explícito |
| `chamados` | `id` | `integer` | Identificador do chamado | PK, identidade gerada pelo banco |
| `chamados` | `poste_id` | `integer` | Poste que requer manutenção | FK para `postes.id`. Até um chamado aberto por poste |
| `chamados` | `equipe_id` | `integer` | Equipe designada | Opcional, FK para `equipes.id` |
| `chamados` | `descricao` | `text` | Motivo ou descrição da ocorrência | Entre 1 e 500 caracteres após aparar espaços |
| `chamados` | `criado_em` | `timestamptz` | Instante de abertura | Padrão `now()` |
| `chamados` | `concluido_em` | `timestamptz` | Instante de conclusão | Opcional. `NULL` identifica chamado aberto |

A autenticação é mantida no schema gerenciado `auth`. O campo booleano `app_metadata.operador` integra a autorização do painel sem reproduzir a conta do Supabase Auth nas tabelas de negócio.

| Índice existente | Operação que o justifica |
| --- | --- |
| `idx_telemetria_poste_data (poste_id, registrado_em DESC)` | Busca da última leitura por poste e consulta do histórico de um poste por intervalo. |
| `telemetria_pkey (evento_id, registrado_em)` | Localização de reenvios e execução de `ON CONFLICT`. Incluir o horário atende à regra de unicidade em tabela particionada por tempo. |
| `chamado_aberto_por_poste (poste_id) WHERE concluido_em IS NULL` | Busca de chamado aberto por poste e garantia de unicidade para ocorrências pendentes. |
| PK de `dispositivos` e `dispositivos_token_hash_key` | Busca da credencial pelo poste, busca pelo hash na API Node.js e unicidade dos tokens cadastrados. |
| PK de `bairros`, `equipes`, `postes` e `chamados` | Junções por identificador, listagem ordenada por ID e conclusão de um chamado pelo ID. |
| `bairros_nome_key` e `equipes_nome_key` | Unicidade cadastral e busca pelo nome exato. |

As partições mensais por `registrado_em` permitem excluir meses irrelevantes dos planos de consultas com filtros de data. O índice de leituras começa pelo identificador do poste. Relatórios globais por período podem exigir ordenação mesmo quando o banco elimina partições fora do intervalo.

## Cinco consultas de negócio com resultados

As consultas foram executadas no PostgreSQL do protótipo. Para reproduzir um ensaio de **100 eventos**, foi selecionada uma amostra dos dados disponíveis em **28/11/2026**, com corte às **20:11:40 UTC**. O recorte padroniza a representação dos postes virtuais com 25 leituras do poste 2 e 15 de cada poste de 3 a 7. São as leituras mais recentes de cada um dentro do corte, ordenadas por horário de medição e UUID. A amostra contém medições de **20:00:53.177 a 20:11:38 UTC**. O histórico disponível permite reproduzir esse recorte. O lote exato descrito no ensaio anterior não pôde ser identificado nos arquivos do projeto.

#### 1. Quais postes em falha ainda tinham chamado aberto?

A consulta considera a última leitura do poste dentro da amostra e o estado do chamado no horário de corte. A hora da leitura está em UTC.

```sql
WITH amostra AS (
  SELECT evento_id, poste_id, registrado_em, recebido_em,
         movimento_pir, intensidade, falha
  FROM (
    SELECT t.*, row_number() OVER (
      PARTITION BY poste_id ORDER BY registrado_em DESC, evento_id DESC
    ) AS ordem
    FROM public.telemetria t
    WHERE poste_id BETWEEN 2 AND 7
      AND registrado_em >= TIMESTAMPTZ '2026-11-28 03:00:00+00'
      AND registrado_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
      AND recebido_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
  ) AS numeradas
  WHERE ordem <= CASE WHEN poste_id = 2 THEN 25 ELSE 15 END
)
SELECT p.id AS poste, p.rua, c.id AS chamado,
       to_char(u.registrado_em AT TIME ZONE 'UTC', 'HH24:MI:SS.MS') AS leitura_utc
FROM public.postes p
JOIN LATERAL (
  SELECT a.falha, a.registrado_em
  FROM amostra a
  WHERE a.poste_id = p.id
  ORDER BY a.registrado_em DESC, a.evento_id DESC
  LIMIT 1
) u ON u.falha
JOIN public.chamados c ON c.poste_id = p.id
WHERE c.criado_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
  AND (c.concluido_em IS NULL OR c.concluido_em >= TIMESTAMPTZ '2026-11-28 20:11:40+00')
ORDER BY p.id;
```

| poste | rua | chamado | leitura_utc |
| --- | --- | --- | --- |
| 2 | Rua João Mendes Júnior | 11 | 20:11:38.000 |

#### 2. Quais postes concentraram mais leituras com falha?

Cada linha usa como denominador as leituras daquele poste na amostra. A seleção tem cotas por poste, portanto os percentuais descrevem o recorte.

```sql
WITH amostra AS (
  SELECT evento_id, poste_id, registrado_em, recebido_em,
         movimento_pir, intensidade, falha
  FROM (
    SELECT t.*, row_number() OVER (
      PARTITION BY poste_id ORDER BY registrado_em DESC, evento_id DESC
    ) AS ordem
    FROM public.telemetria t
    WHERE poste_id BETWEEN 2 AND 7
      AND registrado_em >= TIMESTAMPTZ '2026-11-28 03:00:00+00'
      AND registrado_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
      AND recebido_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
  ) AS numeradas
  WHERE ordem <= CASE WHEN poste_id = 2 THEN 25 ELSE 15 END
)
SELECT poste_id AS poste, count(*) AS leituras,
       count(*) FILTER (WHERE falha) AS falhas,
       round(100.0 * count(*) FILTER (WHERE falha) / count(*), 2) AS falhas_pct
FROM amostra
GROUP BY poste_id
ORDER BY falhas DESC, poste_id;
```

| poste | leituras | falhas | falhas_pct |
| --- | --- | --- | --- |
| 2 | 25 | 1 | 4.00 |
| 3 | 15 | 0 | 0.00 |
| 4 | 15 | 0 | 0.00 |
| 5 | 15 | 0 | 0.00 |
| 6 | 15 | 0 | 0.00 |
| 7 | 15 | 0 | 0.00 |

#### 3. Como movimento e intensidade se combinaram nas leituras sem falha?

O cruzamento permite verificar o comportamento do protótipo. Houve oito leituras de 0% sem falha sinalizada. Esses registros merecem investigação no emissor antes de serem tratados como falhas.

```sql
WITH amostra AS (
  SELECT evento_id, poste_id, registrado_em, recebido_em,
         movimento_pir, intensidade, falha
  FROM (
    SELECT t.*, row_number() OVER (
      PARTITION BY poste_id ORDER BY registrado_em DESC, evento_id DESC
    ) AS ordem
    FROM public.telemetria t
    WHERE poste_id BETWEEN 2 AND 7
      AND registrado_em >= TIMESTAMPTZ '2026-11-28 03:00:00+00'
      AND registrado_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
      AND recebido_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
  ) AS numeradas
  WHERE ordem <= CASE WHEN poste_id = 2 THEN 25 ELSE 15 END
)
SELECT movimento_pir AS movimento, intensidade,
       count(*) AS leituras
FROM amostra
WHERE NOT falha
GROUP BY movimento_pir, intensidade
ORDER BY movimento_pir, intensidade;
```

| movimento | intensidade | leituras |
| --- | --- | --- |
| false | 0 | 7 |
| false | 50 | 38 |
| true | 0 | 1 |
| true | 100 | 53 |

#### 4. Quais postes cadastrados ficaram sem leitura na amostra?

A ausência vale para este recorte. Para investigar disponibilidade do dispositivo, consulte também seu histórico completo.

```sql
WITH amostra AS (
  SELECT evento_id, poste_id, registrado_em, recebido_em,
         movimento_pir, intensidade, falha
  FROM (
    SELECT t.*, row_number() OVER (
      PARTITION BY poste_id ORDER BY registrado_em DESC, evento_id DESC
    ) AS ordem
    FROM public.telemetria t
    WHERE poste_id BETWEEN 2 AND 7
      AND registrado_em >= TIMESTAMPTZ '2026-11-28 03:00:00+00'
      AND registrado_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
      AND recebido_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
  ) AS numeradas
  WHERE ordem <= CASE WHEN poste_id = 2 THEN 25 ELSE 15 END
)
SELECT p.id AS poste, p.rua
FROM public.postes p
WHERE NOT EXISTS (
  SELECT 1 FROM amostra a WHERE a.poste_id = p.id
)
ORDER BY p.id;
```

| poste | rua |
| --- | --- |
| 1 | Rua Gerônimo Caetano Garcia |

#### 5. Quantos chamados abertos no período da amostra foram concluídos e em quanto tempo?

A média em minutos considera somente as ocorrências concluídas antes do corte. A janela de abertura começa na primeira medição da amostra.

```sql
WITH amostra AS (
  SELECT evento_id, poste_id, registrado_em, recebido_em,
         movimento_pir, intensidade, falha
  FROM (
    SELECT t.*, row_number() OVER (
      PARTITION BY poste_id ORDER BY registrado_em DESC, evento_id DESC
    ) AS ordem
    FROM public.telemetria t
    WHERE poste_id BETWEEN 2 AND 7
      AND registrado_em >= TIMESTAMPTZ '2026-11-28 03:00:00+00'
      AND registrado_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
      AND recebido_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
  ) AS numeradas
  WHERE ordem <= CASE WHEN poste_id = 2 THEN 25 ELSE 15 END
)
SELECT poste_id AS poste, count(*) AS chamados,
       count(*) FILTER (
         WHERE concluido_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
       ) AS concluidos,
       round(avg(extract(epoch FROM concluido_em - criado_em) / 60)
         FILTER (WHERE concluido_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'), 2) AS media_min
FROM public.chamados
WHERE criado_em >= (SELECT min(registrado_em) FROM amostra)
  AND criado_em < TIMESTAMPTZ '2026-11-28 20:11:40+00'
GROUP BY poste_id
ORDER BY poste_id;
```

| poste | chamados | concluidos | media_min |
| --- | --- | --- | --- |
| 2 | 4 | 3 | 0.61 |

## Diagnóstico e governança

### Fontes, tipos e padrão de acesso

- **ESP32 e simuladores** enviam eventos JSON. A telemetria inclui UUID, identificador inteiro do poste, data e hora em UTC, booleanos do PIR e de falha e intensidade numérica discreta. A ingestão acrescenta o horário de recebimento.
- **Cadastros operacionais** descrevem bairros, equipes e postes por identificadores, nomes e coordenadas decimais. Chamados registram texto e horários de abertura e conclusão.
- **Supabase Auth** mantém e-mail e credenciais do operador fora do schema de negócio. A autorização usa metadados administrativos do usuário. O mapa usa dados do OpenStreetMap como base cartográfica.
- **Escrita** é majoritariamente de inserção de telemetria, com eventuais reenvios. Cadastro, abertura e conclusão de chamados ocorrem com frequência menor.
- **Leitura** combina a consulta à última leitura de cada poste, repetida a cada três segundos por painel aberto, com consultas históricas paginadas por intervalo e exportação. O Realtime avisa sobre mudanças nos cadastros e nos chamados. A telemetria do painel usa polling.

| V | Aplicação no projeto |
| --- | --- |
| Volume | Uma linha por leitura aceita. Sete postes com emissão de uma leitura por minuto produziriam 302.400 leituras em 30 dias. |
| Velocidade | Eventos chegam continuamente e podem ocorrer em rajadas após reconexão. A atualização visível depende do envio, da ingestão e do próximo polling. |
| Variedade | Eventos JSON tipados, cadastros relacionais, coordenadas, descrições de manutenção e informações de autenticação. |
| Veracidade | Token por poste, validações de tipo e tempo, deduplicação e comparação entre os horários medido e recebido. O ensaio mostrou leituras de 0% sem indicativo de falha e casos de medição posterior ao recebimento. Isso sinaliza a necessidade de verificar o emissor e a sincronização do relógio. |
| Valor | Localizar postes com falha, priorizar chamados e acompanhar a frequência de falhas e o tempo de resolução. |

**Estimativa mensal.** O cenário de referência adota emissão contínua, uma leitura a cada 60 segundos por poste e mês de 30 dias. Cálculo: `7 × 30 × 24 × 60 = 302.400` registros, antes de considerar períodos offline. Com 100 vezes mais postes, mantendo o mesmo intervalo, seriam 700 postes, **30.240.000 registros/mês** e cerca de **11,7 inserções/s em média**. Essa média não prevê picos nem o espaço usado por índices, WAL e backups. A taxa de envio de um simulador ou do firmware pode ser ajustada. O intervalo de leitura do painel não entra no cálculo de gravações.

### Validação, acesso e recuperação

- **Ingestão.** A Edge Function verifica método, conteúdo JSON, limite de 4 KiB, formato do UUID e da data UTC, tipos e valores permitidos. O RPC autentica o vínculo entre poste e hash e aceita medições com até cinco minutos no futuro ou até 30 dias no passado. A API Node.js aplica um limite adicional de 60 segundos no futuro. O relógio do dispositivo deve ser sincronizado por NTP.
- **Deduplicação e concorrência.** Preserve UUID, horário e conteúdo em reenvios pela Edge Function. O banco reconhece a combinação `(evento_id, registrado_em)`. Reenvio idêntico é duplicado e conteúdo divergente com a mesma chave é conflito. A API Node.js deriva o UUID do poste e do horário normalizado. O RPC serializa a ingestão por poste e grava a leitura e o eventual chamado na mesma transação. Uma falha histórica não abre ocorrência quando já há uma leitura mais recente.
- **Particionamento e retenção.** A telemetria tem partições mensais por horário de medição e uma partição padrão. `pg_partman` gerencia as partições com manutenção diária via `pg_cron`. A configuração verificada está com a manutenção ativa e sem descarte automático. Definir a retenção com a equipe e monitorar a partição padrão e a execução do job são ações operacionais.
- **Acesso.** As políticas RLS de leitura exigem sessão autenticada com `app_metadata.operador = true`. A abertura manual tem política de inserção para operadores e a conclusão usa uma função que verifica o mesmo perfil. O dispositivo envia seu token individual via HTTPS, e o banco guarda o hash. Chaves administrativas ficam no servidor, e arquivos de credenciais locais ficam fora do Git.
- **Dados pessoais.** O PIR registra presença booleana, sem imagem ou identificação de pedestres. E-mails de operadores e eventuais dados pessoais em descrições devem ter acesso restrito. Evite nomes, contatos e tokens em chamados, logs e exportações. Aplique minimização, prazo de retenção e descarte também aos arquivos exportados.
- **Backup e recuperação.** O snapshot SQL versionado recupera a estrutura. Os dados exigem backup próprio. Conferir o plano e os backups disponíveis no Supabase, prever cópias lógicas criptografadas quando necessárias e testar restauração em ambiente separado, incluindo dados, políticas e autenticação. Como meta inicial a validar, considerar perda máxima de 24 horas e retorno em até quatro horas. Se o negócio exigir perda menor, avaliar PITR e seu custo. Essas metas e a configuração de backup não foram verificadas no ambiente do ensaio. [Backups e recuperação no Supabase](https://supabase.com/docs/guides/platform/backups)

### Revisão com crescimento de 100 vezes

1. Testar carga sustentada e rajadas de reenvio mantendo deduplicação e consistência de chamados. Medir latência p95 e taxa de erros na ingestão, atraso entre medição e recebimento, volume diário, CPU, I/O e tamanho de índices e WAL.
2. Medir o custo do polling por operador. Com lotes de até 500 postes, 700 postes exigem pelo menos duas requisições por varredura. Se a carga justificar, manter uma tabela de última leitura por poste, atualizada na mesma transação, e avaliar notificações seletivas para o painel. Evitar distribuir todos os eventos brutos a todos os operadores.
3. Validar os planos com `EXPLAIN (ANALYZE, BUFFERS)` em ambiente de teste. Ajustar granularidade de partições e índices conforme as consultas reais. Avaliar resumos por hora ou dia, execução assíncrona de exportações grandes e arquivamento de partições antigas.
4. Comparar custo de armazenamento, computação, tráfego e backups com os objetivos de serviço. Testar restauração na nova escala. Se a janela de retenção ou os relatórios dominarem o custo, reavaliar armazenamento histórico separado após medir o impacto na consistência e na manutenção.

