# Sensorial

Um show sem fim de frutas, legumes, doces, comidas, instrumentos e brinquedos 3D com rosto feliz, que dançam e dão cambalhotas de 360° em câmera lenta em um fundo preto, com música infantil que acompanha o movimento. Feito para abrir na TV ou no celular, em tela cheia, e deixar tocando.

**No ar:** https://sensorial.dudushy.dev

## Como usar

1. Abra o site e toque na tela (ou aperte OK no controle da TV): a música e a tela cheia ligam juntas. Os navegadores não liberam som nem tela cheia sem esse primeiro toque.
2. No iPhone, que não tem tela cheia para sites, use Compartilhar → **Adicionar à Tela de Início** e abra pelo ícone.

## Como funciona

Tudo é sorteado e desenhado na hora; não há vídeo, imagem nem arquivo de áudio.

- **Linha do tempo** (`src/app/show`): cenas de 5 a 10 minutos, uma atrás da outra, cada uma com andamento próprio. Dança e música usam o mesmo relógio.
- **Coreografia** (`src/app/scene/choreographer.ts`): a cada 30 a 60 segundos sorteia uma das 15 formações (`formations.ts`: coração, infinito, estrela, carrossel, valsa, pirâmide...), um jeito de o grupo combinar os passos (uníssono, espelho, cânone, onda, pergunta e resposta...) e uma sequência de passos (`moves.ts`) com refrão, que termina com um giro de todos juntos. Os personagens caminham de uma formação para a outra sem parar de dançar, então não há corte.
- **Personagens** (`cast.ts`, `faces.ts` e `looks.ts`): 132 modelos 3D feitos em código e desenhados com WebGL ([three.js](https://threejs.org)), em seis categorias: `fruits.ts`, `vegetables.ts`, `sweets.ts`, `foods.ts`, `instruments.ts` e `playthings.ts`. Vários têm versões inteira, cortada ao meio, descascada ou em fatia. Cor e rosto são sorteados, e chapéu, óculos, enfeite e gravata (`accessories.ts`) também, cada um à parte: o mesmo personagem aparece com ou sem cada um deles. Quem sai da tela volta como outro. Cada cena mistura todas as categorias ou fica em uma ou duas.
- **Textura** (`skin.ts`): poros, pintas, riscos, manchas, penugem, rede do melão e gotas de orvalho, calculados no shader com parâmetros por espécie.
- **Objetos em volta** (`ambience.ts` e `toys.ts`): 20 tipos, cada um com três modelos ou mais (menos as luzes), como folhas, bolhas, confete, pétalas, balões, borboletas e luzes, caindo, subindo e voando atrás e na frente dos personagens. O clima muda a cada 1 ou 2 minutos, sem corte.
- **Marcas** (`markings.ts`): frutas e legumes têm marquinhas e um lado mais corado pelo sol, diferentes em cada um. A forma nunca é distorcida: a variedade vem de modelos diferentes.
- **Palco** (`stage-lights.ts`): holofotes coloridos acendem e apagam devagar em partes da tela, com facho, clarão e reflexos de lente. Atrás há uma parede preta laqueada, que só aparece onde há luz e recebe as sombras e os reflexos dos personagens.
- **Imagem** (`pipeline.ts` e `occlusion.ts`): cena em HDR de 16 bits com bloom, convertida para as cores da tela no final (não é saída HDR para o monitor). A oclusão ambiente é calculada uma vez por modelo e guardada nas cores dos vértices, então não pesa nos quadros.
- **Música** (`src/app/music`): `composer.ts` inventa melodia, harmonia, forma, tom e instrumentos; `synth.ts` toca com Web Audio. São 9 estilos (`genres.ts`), da canção de ninar ao samba e à festa. A coreografia mede quanto os personagens se mexem: o compositor escolhe o estilo por essa medida e, a cada compasso, põe ou tira percussão e acompanhamento.
- **Ajustes** (`src/app/settings`): ver abaixo.
- **Aparelho lento** (`pace.ts`): se os quadros demoram, a resolução cai sozinha; se não bastar e os gráficos estiverem no automático, o nível também desce. Antes, o show para de desenhar por 12 quadros para saber se a demora é da tela: na bateria, muitos navegadores limitam a 30 quadros por segundo, e aí nada é reduzido. Janela coberta por outra, que o navegador desenha uma vez por segundo, também não conta. Com 20 segundos de folga, o automático volta a subir, com uma segunda chance por nível (TV fica no mínimo).
- **TVs antigas:** o site é compilado para Chrome 68 (LG webOS 5, de 2020). Navegadores sem as funções mais novas baixam também `src/compat.ts`. O build falha se sobrar sintaxe mais nova (`scripts/check-syntax.mjs`); por isso ele desliga a otimização de chunks do Angular, que a traz de volta. Se algo impedir a abertura, o motivo aparece na tela.
- **Desempenho em TV:** o nível mínimo, que o automático escolhe para TVs, calcula luz e textura por vértice (`economy.ts`), usa malhas com cerca de um quinto dos triângulos e desenha em até 720p. Em todos os níveis, cada personagem usa uma fatia do buffer de profundidade (`depth.ts`), então a placa de vídeo pula os pixels escondidos.
- **Acessibilidade:** com "reduzir movimento" ligado no aparelho, os personagens não giram e quase não saem do lugar.

### Ajustes

O botão de controles abre os quadros por segundo, gráficos, definição, volume, velocidade e densidade de elementos. Tudo começa no automático, que mede a placa de vídeo ao abrir (`benchmark.ts`, até um terço de segundo) e junta o resultado com o nome dela, memória, núcleos e tipo de aparelho (`graphics.ts`). Se depois os quadros atrasarem, ele desce sozinho. O console mostra o que foi medido. Tocar fora do painel fecha os ajustes. O que a pessoa mudar fica guardado no navegador.

| Gráficos | Bloom e HDR | Sombras | Verniz | Reflexos | Holofotes |
| -------- | ----------- | ------- | ------ | -------- | --------- |
| Mínimo   | não         | não     | não    | não      | 0         |
| Baixo    | não         | não     | não    | não      | 1         |
| Médio    | sim         | sim     | sim    | não      | 2         |
| Alto     | sim         | sim     | sim    | sim      | 3         |
| Ultra    | sim         | sim     | sim    | sim      | 4         |

A **definição** é separada dos efeitos: **Alta** usa a resolução cheia da tela (até 4K), suaviza as bordas em qualquer nível e nunca baixa a resolução; **Baixa** desenha com 60% da resolução e sem antisserrilhado; **Auto** segue o nível dos gráficos.

O **Ultra** desenha em até 4K e soma acabamento de cinema: mapas de textura com relevo, rugosidade e sombreado para 14 materiais (casca de cítrico, polpa, miolo de pão, madeira, metal, pelúcia, tecido...), luz que atravessa a polpa, neblina nos fachos, raios de luz, poeira no ar, sombras de 4096 pixels, malhas mais finas, aberração de lente, vinheta e grão de filme. É para placa de vídeo dedicada. Os mapas (`surface-maps.ts`) são desenhados na própria placa, sem baixar imagens, e nem o código deles é baixado nos outros níveis.

Para criar um personagem, acrescente um item na lista da categoria dele, com o material em `surface`, dentro de uma esfera de raio 100; `family` junta as versões da mesma coisa. Para criar um objeto, acrescente um item em `TOY_CATALOG`, com pelo menos três modelos. Para criar um acessório, acrescente um item em `HATS`, `EYEWEAR`, `CLIPS` ou `NECKWEAR`; o lugar dele em cada personagem é calculado pela malha. Para criar um passo, acrescente uma função em `MOVES` que comece e termine com o personagem em pé e parado, e diga em `MOVE_ENERGY` quanto ele agita a tela. Para criar um estilo de música, acrescente um item em `GENRES`.

## Desenvolvimento

Node 26, Angular, three.js e [`@shyland-dev/ui`](https://www.npmjs.com/package/@shyland-dev/ui).

```bash
npm install
npm start          # http://localhost:4200
npm test
npm run lint:css
npm run build
```

## Publicação

Worker só com arquivos estáticos na Cloudflare, configurado em `wrangler.jsonc`. Todo push na `main` roda os testes e, se passarem, publica (`.github/workflows/ci.yml`).

O deploy usa dois secrets do repositório: `CLOUDFLARE_ACCOUNT_ID` e `CLOUDFLARE_API_TOKEN` (token criado com o modelo **Edit Cloudflare Workers**, limitado à conta e ao domínio do site).

Para publicar da própria máquina:

```bash
npx wrangler login   # só na primeira vez
npm run deploy
```

## Tempo de tela

A Academia Americana de Pediatria recomenda evitar telas antes dos 18 meses, exceto chamadas de vídeo, e assistir junto com a criança depois disso.
