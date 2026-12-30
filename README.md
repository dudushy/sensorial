# Sensorial Fruits

Um show sem fim de frutas 3D com rosto feliz, que dançam e dão cambalhotas de 360° em câmera lenta em um fundo preto, com música infantil calma. Feito para abrir na TV ou no celular, em tela cheia, e deixar tocando.

**No ar:** https://sensorial.dudushy.dev

## Como usar

1. Abra o site e toque na tela (ou aperte OK no controle da TV): a música e a tela cheia ligam juntas. Os navegadores não liberam som nem tela cheia sem esse primeiro toque.
2. No iPhone, que não tem tela cheia para sites, use Compartilhar → **Adicionar à Tela de Início** e abra pelo ícone.

## Como funciona

Tudo é sorteado e desenhado na hora; não há vídeo, imagem nem arquivo de áudio.

- **Linha do tempo** (`src/app/show`): cenas de 5 a 10 minutos, uma atrás da outra, cada uma com andamento próprio. Dança e música usam o mesmo relógio.
- **Coreografia** (`src/app/scene/choreographer.ts`): a cada 30 a 60 segundos sorteia uma das 15 formações (`formations.ts`: coração, infinito, estrela, carrossel, valsa, pirâmide...), um jeito de o grupo combinar os passos (uníssono, espelho, cânone, onda, pergunta e resposta...) e uma sequência de passos (`moves.ts`) com refrão, que termina com um giro de todas juntas. As frutas caminham de uma formação para a outra sem parar de dançar, então não há corte.
- **Frutas** (`fruits.ts`, `faces.ts` e `looks.ts`): 20 espécies em 3D, modeladas em código e desenhadas com WebGL ([three.js](https://threejs.org)), com cor, proporção, rosto e enfeite sorteados. Toda fruta que sai da tela volta como outra.
- **Textura** (`skin.ts`): poros, pintas, riscos, manchas, penugem, rede do melão e gotas de orvalho, calculados no shader com parâmetros por espécie.
- **Objetos em volta** (`ambience.ts` e `toys.ts`): 19 tipos, como folhas, bolhas, confete, pétalas, balões, borboletas e luzes, caindo, subindo e voando atrás e na frente das frutas. O clima muda a cada 1 ou 2 minutos, sem corte.
- **Música** (`src/app/music`): `composer.ts` inventa melodia, harmonia, forma, tom e instrumentos; `synth.ts` toca com Web Audio.
- **Aparelho lento:** se os quadros demoram, a resolução cai sozinha para manter o movimento fluido.
- **Acessibilidade:** com "reduzir movimento" ligado no aparelho, as frutas não giram e quase não saem do lugar.

Para criar uma fruta, acrescente um item em `FRUITS`, dentro de uma esfera de raio 100. Para criar um objeto, acrescente um item em `TOY_CATALOG`. Para criar um passo, acrescente uma função em `MOVES` que comece e termine com a fruta em pé e parada.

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
