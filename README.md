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

O primeiro envio retorna HTTP 201. Reenvie o mesmo conteúdo com o mesmo carimbo para verificar a resposta HTTP 200 com `duplicada: true`. O painel deve exibir a intensidade, o movimento e o alerta do poste. Se a leitura mais recente indicar falha, o chamado aparece automaticamente em **Relatórios**. Na falha de conexão com a API, mantenha o carimbo original ao reenviar uma leitura.

Para consultar o histórico bruto no SQL Editor do Supabase, execute `select * from public.telemetria order by registrado_em desc limit 20;`.
