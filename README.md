# Peixe-leão Abrolhos · app de registro

App web para condutores, instrutores e mergulhadores registrarem avistamentos e capturas de peixe-leão no polígono Arquipélago–Parcel do PARNAM Abrolhos. Ele abre no navegador do celular, funciona sem internet e envia os registros para uma planilha Google quando o sinal volta.

## O que o app registra

- Tipo: avistamento, captura/remoção ou mergulho sem peixe-leão (registro zero, que entra na planilha como "Sem avistamento").
- Data, hora de entrada e de saída, tempo de fundo e número de mergulhadores na busca (para a CPUE).
- Localização pelo GPS do celular, ou digitada, e a célula da grade (123 setores, de A2 a F26), descoberta sozinha pelo GPS ou escolhida no mapa.
- Quantidade avistada e removida, tamanho por faixa e comportamento.
- Profundidade máxima e média, habitat dominante, visibilidade, temperatura da água e presença de coral-sol.
- Nas capturas, a biometria de cada peixe removido (comprimento total, peso, sexo, estádio reprodutivo e conteúdo estomacal) e o destino das carcaças e amostras, como pede o protocolo de dados da força-tarefa.
- Em **Meus registros**, um registro ainda não enviado pode ser alterado. Enquanto está aberto para alteração, ele não é enviado.
- Código da expedição (opcional): a equipe do projeto preenche; turistas deixam em branco. Na planilha, a coluna "origem" mostra "Expedição" ou "Público".
- Até 3 fotos: peixe, ambiente e outra. As fotos são reduzidas para cerca de 1600 px antes de salvar.
- Quem registrou, função, atividade, operadora e WhatsApp, com termo de autorização.

## Arquivos

| Arquivo | Para que serve |
| --- | --- |
| `index.html`, `style.css`, `app.js` | A página do app |
| `grid.js` | A grade de 123 setores e o cálculo do setor a partir do GPS |
| `config.js` | Onde vai o endereço da planilha |
| `sw.js`, `manifest.json`, ícones | Funcionar sem internet e instalar na tela inicial |
| `apps-script/Code.gs` | Cópia do script que recebe os dados na planilha Google. O que roda de verdade fica no Apps Script da conta da Scuba |

## Onde estão os dados (já configurado)

- Planilha: "Peixe-leão Abrolhos – registros", no Drive de scuba.caravelas@gmail.com.
- Fotos: pasta "Peixe-leão Abrolhos - fotos", no mesmo Drive.
- Script: projeto "Peixe-leão Abrolhos - app" no Apps Script da mesma conta.

Os passos abaixo só servem para montar tudo de novo em outra conta.

## Passo 1: criar a planilha que recebe os dados

1. No Google Drive da conta do projeto, crie uma planilha nova, por exemplo "Peixe-leão Abrolhos – registros".
2. Na planilha, abra **Extensões › Apps Script**.
3. Apague o que estiver lá, cole todo o conteúdo de `apps-script/Code.gs` e salve.
4. Clique em **Implantar › Nova implantação**, escolha o tipo **App da Web** e configure:
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
5. Clique em **Implantar**, autorize o acesso da sua conta e copie o **URL do app da Web** (termina em `/exec`).

Os registros vão para a aba "Registros", e as fotos para a pasta "Peixe-leão Abrolhos - fotos" no Drive da mesma conta. A planilha e a pasta continuam privadas: o app só consegue gravar.

## Passo 2: colocar o endereço no app

Abra `config.js` e cole o URL entre as aspas:

```js
SCRIPT_URL: "https://script.google.com/macros/s/XXXXXXXX/exec",
```

## Passo 3: publicar no GitHub Pages

1. Crie um repositório público no GitHub, por exemplo `peixe-leao-abrolhos`.
2. Envie todos os arquivos desta pasta para a raiz do repositório (**Add file › Upload files**).
3. Em **Settings › Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`, e salve.
4. Em um ou dois minutos o app fica em `https://SEU-USUARIO.github.io/peixe-leao-abrolhos/`.

## Passo 4: testar antes de distribuir

1. Abra o link no celular com internet e faça um registro de teste.
2. Confira se a linha e a foto chegaram na planilha.
3. Coloque o celular em modo avião, faça outro registro e veja se ele aparece como **pendente** em "Meus registros".
4. Volte a internet e toque em **Enviar pendentes**.
5. Apague as linhas de teste da planilha.

## Atualizações

Ao mudar qualquer arquivo, troque a versão em `sw.js` (por exemplo, `peixe-leao-v2`). Assim os celulares baixam a versão nova na próxima vez que abrirem o app com internet.

### Quando o app ganha campos novos

O script da planilha só grava as colunas que conhece. Depois de mudar `apps-script/Code.gs`, atualize o script que está no ar sem trocar o endereço:

1. Abra o projeto "Peixe-leão Abrolhos - app" no Apps Script da conta da Scuba.
2. Apague o conteúdo de `Code.gs`, cole o de `apps-script/Code.gs` e salve.
3. Rode a função `configurar` uma vez. Ela acrescenta as colunas novas no fim da aba "Registros" e cria a aba "Biometria".
4. Em **Implantar › Gerenciar implantações**, clique no lápis da implantação ativa, escolha **Versão: Nova versão** e clique em **Implantar**. O endereço `/exec` continua o mesmo, então `config.js` não muda.

## Cuidados

- Os registros ficam no celular até serem enviados. Se a pessoa limpar os dados do navegador antes, eles se perdem. Por isso o app também deixa baixar um CSV.
- As coordenadas exatas são de uso da equipe e do parque. Não publique a planilha.
- O app não substitui a autorização de remoção: só a equipe autorizada pode capturar.

## Resultados na planilha

O arquivo `apps-script/Resultados.gs` cria três abas que se atualizam sozinhas a cada registro:

- **Mapa**: mapa de calor da grade (A–F, 1–26). Escolha em "Mostrar" o valor: CPUE, ocorrência, avistados, removidos ou mergulhos.
- **Resumo por setor**: mergulhos, ocorrência, avistados, removidos, esforço e CPUE de cada um dos 123 setores. No alto escolha a origem (Expedição, Público ou Todos) e, se quiser, o código de uma campanha.
- **Por campanha**: os mesmos números por código de expedição, com o gráfico da CPUE. Se a CPUE cai de uma campanha para a outra, a remoção está funcionando.

CPUE = peixes removidos por mergulhador a cada 10 minutos de busca. Para comparar setores e campanhas, use só os registros da Expedição.

Para criar as abas, abra o endereço do app da Web com `?acao=resultados` no fim (`&refazer=1` recria do zero). Com `?acao=demonstracao`, o script monta uma planilha separada, com dados simulados, para mostrar como os resultados ficam.
