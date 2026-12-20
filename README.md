# Cavaleiros do Redondo

Overlay de Path of Exile 2 feito para o grupo do Discord Cavaleiros do Redondo. Ele diz por quanto anunciar um item, vigia o mercado atrás do que você procura e mostra onde pôr cada carta no Atziri's Temple.

O app partiu do [Guia do Exilado](https://github.com/zahduk/guia-do-exilado), que é MIT. A leitura do item, o price check, o regex e as janelas por cima do jogo vêm de lá. Os créditos completos estão no `NOTICE.md`.

## Baixar

Na página de [Releases](https://github.com/ThePoyer/cavaleiros-do-redondo/releases), baixe o zip da versão mais nova, descompacte numa pasta sua e abra o `Cavaleiros do Redondo.exe`. Não precisa instalar. Para atualizar, apague a pasta velha e descompacte a nova. As buscas e os ajustes ficam em `%APPDATA%\Cavaleiros do Redondo` e não se perdem.

O programa não tem assinatura digital, e por isso o Windows mostra a tela azul "O Windows protegeu o computador" na primeira vez. Clique em **Mais informações** e depois em **Executar assim mesmo**.

## Teclas

As teclas só respondem com o jogo em foco. Deixe o jogo em janela sem borda (Windowed Fullscreen): em tela cheia exclusiva o F4 não enxerga a tela. O F2 lê o item com o cliente em inglês ou em português.

- **F2:** preço do item embaixo do mouse. No topo vem o preço recomendado para anunciar, com a venda rápida e o preço com paciência ao lado. Os mods que mais pesam no preço já vêm marcados.
- **F4:** com o Temple Console aberto e o mouse fora do tabuleiro, lê o templo e diz a ordem: o número da lista é o mesmo da casa no tabuleiro. Em Ajustes, na parte Templo, você escolhe se o guia monta para farmar ou para chegar na Atziri. Apertar de novo relê a tela, e Esc fecha.
- **F6:** menu de regex para o vendedor e o baú.
- **F9:** abre e fecha a janela do app.

## Monitor de mercado

Na aba Monitor, **Adicionar item** monta uma busca com o item, os atributos que você quer (com mínimo) e quanto você topa pagar. Em **Importar código** você cola o link de uma busca do site de trade, ou o código que alguém do grupo copiou da mesa dele. Enquanto o jogo está aberto, o app repete as buscas no site e toca um som baixo quando aparece anúncio novo dentro do preço.

## O que o F4 lê

Só a tela do jogo, e só quando você aperta a tecla. Ele reconhece as salas, as cartas e os medalhões pelo desenho, não guarda a imagem e não manda nada para fora. A ordem das cartas é uma estimativa, porque ninguém publicou quanto cada sala dropa. Medalhão de sala, de cadeado e de tier só se usa no console de fora, antes de abrir o templo: no console do Architect o jogo não deixa, e o quadro avisa.

## Sobre a conta

O app não entra na sua conta, não compra, não viaja para hideout e não aperta tecla no jogo por você. Cada tecla faz uma busca e respeita o limite do site de trade. Mesmo assim a GGG não aprova ferramenta de terceiro nenhuma, então o uso é por sua conta.

## Para quem quer mexer no código

Precisa do Node 22.22 ou do 24.15 em diante.

```
npm ci
npm run app:novo   # compila e abre
npm test
npm run dist       # gera o app em release/win-unpacked
```

## Licença

MIT (arquivo `LICENSE`). Path of Exile é marca registrada da Grinding Gear Games, e este projeto não tem ligação com ela.
