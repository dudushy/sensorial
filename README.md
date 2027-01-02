# Sensorial

Um show sem fim de frutas, legumes, doces, comidas, instrumentos, brinquedos e animais 3D com rosto feliz, que dançam e dão cambalhotas de 360° em câmera lenta em um fundo preto, com música inventada na hora, de vários gêneros, em sincronia com a dança, as luzes e os objetos. Em aparelho fraco, o mesmo show vira um desenho animado em 2D. Feito para abrir na TV ou no celular, em tela cheia, e deixar tocando.

O site abre no **modo bebê**, pensado para acalmar e distrair recém-nascidos: fundo preto, poucos personagens grandes e lentos, música calma e baixa, e mais nada. O **show completo**, com luzes, palco, objetos e música animada, é opcional e fica nos ajustes.

**No ar:** https://sensorial.dudushy.dev

## Como usar

1. Abra o site e toque na tela (ou aperte OK no controle da TV): a música e a tela cheia ligam juntas. Os navegadores não liberam som nem tela cheia sem esse primeiro toque.
2. No iPhone, que não tem tela cheia para sites, use Compartilhar → **Adicionar à Tela de Início** e abra pelo ícone.

## Como funciona

Tudo é sorteado e desenhado na hora; não há vídeo, imagem nem arquivo de áudio.

- **Partitura** (`src/app/show/score.ts` e `timeline.ts`): cada cena é uma música inteira, de 2 a 6 minutos, dividida em partes: chegada, estrofe, refrão, ponte e despedida, ou subida, refrão e respiro nas de pista. Cada parte tem um nível de animação, e tudo sai dele: quantos personagens dançam, o vigor dos passos, quantos objetos passam no fundo e a que velocidade, quais instrumentos tocam e o andamento. Quem entra caminha durante o fim de uma parte e chega ao lugar junto com a próxima. No último acorde o palco esvazia, e a música seguinte traz outro elenco e outro gênero. Música lenta tem pouca gente e fundo calmo.
- **Coreografia** (`src/app/scene/choreographer.ts`): a cada entrada, sorteia uma das 15 formações (`formations.ts`: coração, infinito, estrela, carrossel, valsa, pirâmide...), um jeito de o grupo combinar os passos (uníssono, espelho, cânone, onda, pergunta e resposta...) e uma sequência de passos (`moves.ts`) com refrão. Todos giram juntos no começo de cada refrão da música e no fim de cada dança. Os personagens caminham de uma formação para a outra sem parar de dançar, então não há corte.
- **Trupe** (`choreographer.ts`): no modo show, o elenco de cada música é pequeno, como em um musical: um personagem de destaque e dois grupos de coro, cada um com o mesmo personagem repetido em pequenas variações (roupa, tom, tamanho e, às vezes, outra versão da mesma família). As três famílias são escolhidas entre as de cores mais distantes. A complexidade vem da encenação, e não da quantidade: quem entra e quem sai vai um de cada vez, em fila, e o último chega junto com a parte nova da música; nas partes calmas o coro pode sair e deixar o palco para um solo (`spotlight`); e no desfile (`parade`) o grupo atravessa o palco junto enquanto o destaque costura por dentro dele. No modo bebê, sem chão, cada personagem continua diferente dos outros.
- **Danças de palco** (`stage.ts`, `steps.ts` e `gestures.ts`): em pouco mais da metade do show (de 50% a 60% do tempo), o grupo desce para um chão (`floor.ts`) e dança com o pé nele; no resto, flutua e dá cambalhotas. O sorteio pesa o estilo e a parte da música (a explosão pede voo) e o que veio antes: depois de duas danças seguidas no chão, a chance de mais uma cai para menos da metade; depois de três, a próxima é no ar; e um tempo longo no ar puxa o grupo de volta. Enquanto se dança no chão, metade dos objetos em volta some, para os olhos ficarem em quem dança. O chão é o único espelho do show: reflete de leve os personagens, com o reflexo preso ao pé de cada um (`pipeline.ts`). A luz do chão também muda a cada parte (`direction.ts`): aceso, à meia-luz, só com as manchas dos holofotes ou quase escuro. No chão, os grupos são casal, baile, tango, fila de coristas, corpo de balé, quadrilha, conga e solos em que cada um tem a sua vez antes de todos juntos.
- **Número de cada um** (`tricks.ts`): o caranguejo anda de lado, o baiacu incha, a banana se descasca, os anéis do brinquedo saem do lugar, o polvo e a lula nadam com os tentáculos.
- **Braços** (`arms.ts`): só os bichos que têm patas da frente, e curtas. Peixe tem nadadeira, ave tem asa, polvo tem tentáculo, e objeto não tem braço.
- **Personagens** (`cast.ts`, `faces.ts` e `looks.ts`): 176 modelos 3D feitos em código e desenhados com WebGL 2 por um motor próprio (`src/app/engine`), sem biblioteca de terceiros, em sete categorias: `fruits.ts`, `vegetables.ts`, `sweets.ts`, `foods.ts`, `instruments.ts`, `playthings.ts` e `animals.ts`. Vários têm versões inteira, cortada ao meio, descascada ou em fatia. Cor e rosto são sorteados, e chapéu, óculos, enfeite e gravata (`accessories.ts`) também, cada um à parte: o mesmo personagem aparece com ou sem cada um deles. Quem sai da tela volta como outro. Cada cena mistura todas as categorias ou fica em duas ou três.
- **Rostos** (`faces.ts` e `natures.ts`): cada um tem a cara do que é. Bicho tem focinho, íris e boca na própria malha, com dentes dentro dela; o robô tem uma tela de tubo; os brinquedos e instrumentos, olhos de desenho antigo; as pelúcias, botões; as frutas e os doces, o rosto de anime. O rosto é um adesivo sobre a casca e fica à vista até sair de vista de verdade, em giro, cambalhota ou inclinação: só some o pedaço que já está de perfil para quem olha (a mais de 80 graus).
- **Física** (`motion.ts` e `limbs.ts`): cada material se comporta como é. O pudim treme, o pão amassa, a fruta cortada escorre suco e o robô não cede. Uma simulação de molas mede o tranco do corpo, e o vertex shader move a malha. As partes presas por articulação (asas, rabos, línguas, patas, pinças, cascas, folhas) mexem-se na batida da música e seguem o embalo com atraso, como tecido.
- **Malhas fechadas** (`geometry.ts` e `solid.ts`): toda peça nasce com tampa e virada para fora. O teste `solid.spec.ts` olha cada personagem, acessório e enfeite de 26 direções, nas malhas leves e nas normais, e falha se aparecer o lado de dentro de algum.
- **Textura** (`skin.ts`): poros, pintas, riscos, manchas, penugem, rede do melão e gotas de orvalho, calculados no shader com parâmetros por espécie.
- **Objetos em volta** (`ambience.ts` e `toys.ts`): 20 tipos, cada um com três modelos ou mais (menos as luzes), como folhas, bolhas, confete, pétalas, balões, borboletas e luzes, caindo, subindo e voando atrás e na frente dos personagens. O clima mistura de um a três tipos e muda a cada 35 a 70 segundos, sem corte.
- **Direção de cena** (`direction.ts`): luzes e objetos não disputam a atenção. Quando a música anima, o fundo fica limpo e os holofotes dançam na batida, com um plano por parte (varredura, cruzamento, perseguição, solo...). Na parte calma, as luzes param e os objetos passeiam. Nada pisca. A luz também segue quem dança: cada personagem no chão tem um disco de luz da cor dele, que anda com ele e aparece mais quanto mais escuro o piso; um holofote desce reto sobre quem tem o destaque e o acompanha, enquanto o fundo se esvazia; as luzinhas embutidas no piso acendem uma a uma enquanto a parte dançada avança; e quando o refrão explode vem uma chuva curta de confete, que some em poucos compassos.
- **Tudo na batida** (`pulse.ts`): cada música diz onde caem o bumbo e a caixa dela, e luzes e objetos pulsam nesses tempos, menos de três vezes por segundo. Os objetos também balançam na contagem, em dois grupos opostos, e os tipos novos chegam junto com uma parte nova. O gênero pesa na escolha da dança de palco: country puxa quadrilha, música brasileira e latina puxam conga, jazz puxa fila de coristas. O atraso da saída de som do aparelho é descontado.
- **Cores** (`colors.ts` e `tones.ts`): o cenário nunca fica de uma cor só. As peças de um personagem mudam de cor junto com o corpo (`palette.ts`), sem ficar todas iguais. No modo bebê, quem entra no palco é, entre os próximos da fila, o de cor mais diferente de quem já está lá; no show, as três famílias da trupe são as de cores mais distantes; os enfeites usam sempre o arco-íris inteiro; e cada holofote acende longe da cor dos outros.
- **Marcas** (`markings.ts`): frutas e legumes têm marquinhas e um lado mais corado pelo sol, diferentes em cada um. A forma nunca é distorcida: a variedade vem de modelos diferentes.
- **Palco** (`stage-lights.ts`): holofotes coloridos acendem e apagam devagar em partes da tela, com facho, clarão e reflexos de lente. Atrás não há parede: o fundo é sempre preto, e os personagens não deixam sombra nem reflexo em nada além do chão.
- **Imagem** (`pipeline.ts` e `occlusion.ts`): cena em HDR de 16 bits com bloom, convertida para as cores da tela no final (não é saída HDR para o monitor). A oclusão ambiente é calculada uma vez por modelo e guardada nas cores dos vértices, então não pesa nos quadros.
- **Música** (`src/app/music`): são 62 gêneros em 11 estilos (`styles.ts`): infantis, pop, rock, eletrônicas, brasileiras, latinas, jazz, folk e country, videogame, clássicas e calmas. Ficam em `genres.ts`, `dances.ts`, `acoustic.ts`, `modern.ts` e `club.ts`. O gênero define andamento, instrumentos, ritmos e batida; o resto é inventado a cada música por `composer.ts`: tom maior ou menor (`mode.ts`), harmonia, melodia, forma, e uma batida e um baixo só dela (`variation.ts`). `synth.ts` toca tudo com Web Audio, sem gravação nenhuma. As de pista têm estrofe, subida, refrão e respiro, com baixo que oscila na batida, viradas e o resto abaixando a cada bumbo. As ondas são somadas uma vez só e guardadas em memória, para a TV aguentar.
- **Ajustes** (`src/app/settings`): ver abaixo.
- **Carregamento** (`index.html`, `boot.ts` e `load` em `scene-renderer.ts`): a barra aparece antes do Angular e diz o que está sendo feito. Nesse tempo, o site monta o elenco e testa o aparelho com o show de verdade, no momento mais pesado e no tamanho da tela cheia. Se um arquivo não existir mais, como nos instantes de uma publicação, a página se recarrega sozinha até cinco vezes.
- **Aparelho lento** (`pace.ts`): o nível que o teste da abertura escolheu fica até o fim da visita. Durante o show o automático nunca sobe: cada troca refaz os materiais, e em aparelho fraco a subida virava gargalo, descia de novo e o nível ficava variando. Ele só cede mais um pouco se os quadros atrasarem por três medições seguidas (uns 5 segundos), para um engasgo passageiro não custar um degrau. Antes, o show para de desenhar por 12 quadros para saber se a demora é da tela: na bateria, muitos navegadores limitam a 30 quadros por segundo, e aí nada é reduzido. Janela coberta por outra, que o navegador desenha uma vez por segundo, também não conta.
- **Nada estreia no meio do show:** as malhas dos personagens e dos acessórios são montadas em outra thread (`species.worker.ts`), e quem está na fila de entrada já espera pronto e copiado para a placa de vídeo (`prepareSpares` em `scene-renderer.ts`). Na abertura, o site também monta todos os objetos do cenário, resolve as formações de contorno (`prepareFigures`) e ensaia centenas de trocas de cena, para o navegador otimizar esse código antes do primeiro quadro. O elenco inteiro não fica na memória: são centenas de malhas, e um celular não aguentaria; por isso só os próximos a entrar são guardados. Navegador que não carrega o ajudante, como o da TV, monta na própria página, um pouco por quadro.
- **Menos trabalho por quadro:** sombras e reflexo se revezam, um quadro cada. Quando o nível muda no meio do show, as malhas são refeitas aos poucos.
- **TVs antigas:** o site é compilado para Chrome 68 (LG webOS 5, de 2020). Navegadores sem as funções mais novas baixam também `src/compat.ts`. O build falha se sobrar sintaxe mais nova (`scripts/check-syntax.mjs`); por isso ele desliga a otimização de chunks do Angular, que a traz de volta. O CSS entra por um `<link>` comum, sem o carregamento adiado que o Angular usa por padrão (`inlineCritical`): com o CSS da `@shyland-dev/ui`, ele derruba a página de outro site no Chromium 120, o do LG webOS 25, e a TV mostra um aviso de falta de memória. O build falha se ele voltar. Se algo impedir a abertura, o motivo aparece na tela.
- **Tela sempre acesa** (`keepScreenOn` em `app.ts` e `still-video.ts`): em celular e computador, o site pede ao navegador para não apagar a tela (Screen Wake Lock). A TV da LG não segue esse pedido e só abre exceção para [vídeo em tela cheia](https://webostv.developer.lge.com/develop/guides/screensaver); por isso, em TV, um vídeo preto e sem som (`public/awake.mp4`, 45 KB) toca atrás do show. Ele ocupa a janela inteira e fica com uma fresta de um ou dois pontos descoberta embaixo, porque o navegador poderia descartar um vídeo todo coberto. Não entra no benchmark. Os timers de energia da própria TV continuam valendo: nenhum site os desliga. Para refazer o arquivo: `ffmpeg -f lavfi -i color=black:s=640x360:r=5:d=300 -an -c:v libx264 -profile:v baseline -pix_fmt yuv420p -g 50 -crf 40 -movflags +faststart -map_metadata -1 public/awake.mp4`.
- **3D leve** (`VERTEX_LIT` em `engine/shaders.ts` e `simpleSkinMaterial` em `skin.ts`): em placa de vídeo de TV, o que pesa não são os triângulos nem o script, é a conta feita em cada pixel. Medido em uma TV de 1 GB (Mali-G31, 1280x720), o 3D mais simples levava 116 ms por quadro com 31 mil triângulos e 119 ms com 128 mil, e caía para 41 ms com um quarto dos pixels. O nível **3D leve** desenha os mesmos personagens, com a mesma dança e a mesma física, mas calcula a luz (as mesmas luzes e fórmulas do material completo) e a casca (manchas, riscos, polpa, lado corado e cor) em cada vértice: o pixel só recebe a cor pronta, e o do rosto só a multiplica pela textura. Ficam de fora o que é miúdo demais para um vértice (poros, pintas, rede, gotas), o verniz e a sombra de holofote. Usa a resolução cheia e as bordas lisas, e a mesma memória de vídeo do Baixo. O piso do palco segue a mesma regra no 3D leve e no 2D (`plainFloorMaterial` em `floor.ts`): ele cobre quase metade da tela, então a luz dele e as manchas dos holofotes são calculadas nos vértices de uma grade, e o pixel só recebe a cor. Esse piso é liso, sem as placas e sem as luzinhas embutidas dos níveis de cima.
- **Desenho animado em 2D** (`cartoon.ts`, `ink.ts` e `flat-lights.ts`): no nível mínimo, nada do que está na tela é 3D. Personagens e objetos são recortes planos com contorno preto grosso, os holofotes são fachos planos e a cena inteira tem menos de cem triângulos, fora a grade do piso. Cada pose é desenhada uma vez a partir da malha leve (`economy.ts`), guardada e reaproveitada; a placa de vídeo só move, gira e achata os recortes, na mesma coreografia. Os desenhos saem em alta definição: cada folha tem pelo menos um ponto por ponto da tela, com bordas lisas. Sombra dos pés, reflexo no chão e brilho em volta dos fachos também são planos. Os desenhos guardados têm um teto de memória, que acompanha a fluidez escolhida. O contorno, que é a parte cara de cada desenho, só é procurado na faixa em volta do corpo: dentro dele e no papel em branco a resposta já é conhecida. Em aparelho de 1 ou 2 GB a volta do movimento tem menos poses (4 ou 6) e a folha tem tamanho máximo (768 pontos com 1 GB, então um personagem grande sai um pouco menos nítido), e cada personagem guarda pelo menos a volta inteira e mais dois desenhos: sem isso, toda troca de pose era um desenho novo, e numa TV de 1 GB cada um travava a tela.
- **Menos pixels:** nos outros níveis, cada personagem usa uma fatia do buffer de profundidade (`depth.ts`), então a placa de vídeo pula os pixels escondidos; os opacos são desenhados da frente para trás, para haver o que pular.
- **Acessibilidade:** com "reduzir movimento" ligado no aparelho, os personagens não giram e quase não saem do lugar.

### Modos

O primeiro item dos ajustes escolhe o modo. Cada um guarda os próprios ajustes, então dá para somar ao do bebê só o que quiser (uma luz, alguns objetos, outro estilo de música) sem mexer no show.

|                          | Bebê (padrão)           | Show completo           |
| ------------------------ | ----------------------- | ----------------------- |
| Fundo                    | preto                   | holofotes, neblina      |
| Chão do palco            | não                     | às vezes                |
| Objetos em volta         | nenhum                  | conforme a música       |
| Personagens              | poucos                  | conforme a música       |
| Velocidade               | 80%                     | 100%                    |
| Música no automático     | calmas, em volume baixo | animadas, de 10 estilos |
| Entre uma música e outra | sempre há alguém        | o palco esvazia         |

Sem holofotes, os personagens quase pretos (gato preto, orca, tucano e sushi) ganham uma borda de luz branca, para não sumirem no fundo. O vídeo gravado segue o modo escolhido. O padrão do modo bebê está em `BABY`, em `settings.ts`.

### Ajustes

O botão de ajustes abre um painel (`shy-drawer`: sobe de baixo com o celular em pé, vem do lado nos outros casos) com o modo e três abas, na ordem das prioridades do automático: **Música** (estilos e volume), **Qualidade** (gráficos, nitidez, quadros por segundo, quantidade de personagens e de objetos, velocidade) e **Efeitos**. O show continua visível atrás, para a pessoa ver o que cada ajuste muda. A gravação de vídeo tem um botão próprio, ao lado, que só aparece onde o navegador sabe gravar. Tudo começa no automático, e o que a pessoa mudar fica guardado no navegador. Tocar fora do painel fecha os ajustes. No mesmo painel dá para gravar um vídeo.

Em **Música**, dá para escolher um ou mais estilos. No **Auto** do show, eles se revezam, só com os gêneros animados: nem os de ninar nem os mais agitados. Se a música que toca não é de um estilo escolhido, ela se despede em poucos compassos e a próxima já é do estilo novo. O vídeo gravado segue a mesma escolha.

O automático dos gráficos não é um pacote pronto: é uma escada (`autopilot.ts`) que o teste da abertura sobe ou desce até caber em 60 quadros por segundo. O limite é um número inteiro de batidas da tela: uma em 60 Hz, duas em 120 Hz e uma só em 90 Hz (11,1 ms), porque lá um quadro de 17 ms cai para a batida seguinte e o show acaba a 30 por segundo. A prioridade é, do que mais se protege ao que cede primeiro:

1. **Música:** nunca é reduzida.
2. **Qualidade:** personagens em 3D até o fim. O Ultra cede primeiro o que menos se nota: metade das amostras das bordas, depois a resolução interna (80% e 67%; a cena é desenhada menor e o filme a amplia com nitidez, com o grão e a lente na resolução da tela) e as malhas mais finas. Texturas, verniz, holofotes, sombras, reflexo, neblina, raios e bloom ficam até o último degrau, que em placa dedicada custa o mesmo que o Alto inteiro. No modo bebê, que não tem filme, o Ultra não perde resolução. Do nível médio para baixo, o 3D perde nitidez (80%, 65% e, por último, 50% da resolução) antes de perder detalhe, e o mais simples deles fica sem alisar as bordas, sem holofotes e com menos triângulos. Depois do Baixo vem o 3D leve, que recomeça na resolução cheia, porque nele o pixel quase não custa: cede primeiro as malhas finas, que são o que pesa nele (na TV de 1 GB, o show foi de 23,7 ms com 60 quadros atrasados em 180 para 17 ms com 3), depois as bordas lisas e o holofote, depois a nitidez (80%, 65% e 50%) e, por último, vira pixelado. Dentro do Médio, o brilho sai antes das sombras: sem brilho o nível dispensa a cena em HDR, que no celular medido pelo benchmark custava mais que todo o resto dele (31 ms por quadro com brilho, 14,4 ms sem; tirar as sombras não mudou nada). O desenho em 2D só entra quando nem o 3D leve passa de 28 quadros por segundo; se passar, o show fica nele, mesmo abaixo de 60. O 2D fica sempre na resolução cheia. O último 3D antes dele é o **pixelado**: o 3D leve mais simples desenhado com poucos pontos (perto de 256 linhas no lado menor da tela) e ampliado em blocos nítidos, sem borrar, como em videogame de 16 bits. Cada bloco é um quadrado inteiro de pontos da tela, e o custo por pixel quase some. Primeiro com as bordas lisas, para os blocos da borda não ficarem trocando de cor na dança, e por último sem alisar. Na TV de 1 GB o 2D não é mais leve que o 3D leve e gasta o triplo da memória de vídeo, então o pixelado vem antes dele. Em aparelho com até 1 GB de memória, e em TV de pouca memória (até 2 GB, ou que não informa), o automático nem troca o 3D pelo 2D: lá o 2D chegou a fechar o navegador. Quem escolhe o 2D à mão continua com ele. Do médio para baixo, a nitidez volta se a perda inteira não deixar o show pelo menos 15% mais rápido, e daí em diante o automático não mexe mais nela. Quem escolhe o nível à mão fica com ele: o automático só usa os degraus do mesmo tipo de desenho, 3D ou 2D.
3. **Efeitos:** cedem um de cada vez (suavização, reflexos, sombras, neblina, raios, bloom, holofotes) antes de descer de nível.
4. **Densidade:** já começa baixa, para sobrar placa de vídeo para a beleza, e é a primeira a cair.

O teste começa pelo palpite de uma medição rápida da placa (`benchmark.ts` e `graphics.ts`), e o console mostra o que foi escolhido. TV com mais de 2 GB de memória e celular seguem a mesma regra dos outros aparelhos (a TV de pouca memória começa no 3D leve e para no Baixo); o celular só começa um nível abaixo, porque esquenta. Placa muito fraca na medição rápida (abaixo de 20; a TV de 1 GB marca 3) começa pelo 3D leve e sobe se couber, em vez de gastar a abertura em testes que não têm como passar. Até o aparelho mais fraco começa por um 3D: o 2D nunca é escolhido sem o 3D ter sido testado, a não ser quando não há placa de vídeo. O teste desenha o momento mais pesado do show um quadro por vez, no ritmo da tela, como o show faz: cronometrar a placa de vídeo à força errava muito no celular. Se couber em 60 quadros por segundo, ele tenta o nível de cima inteiro, por até 6 segundos; quando não cabe, cede um efeito por vez até caber. Em aparelho lento, a medição do ritmo da tela espera até dois segundos o que ainda está sendo preparado, o teste acontece mesmo sem ritmo limpo (com o limite de 60 Hz) e um teste que já passou de três vezes o limite acaba antes do fim. O que o teste escolhe vale para a visita inteira: durante o show o automático não tenta mais o degrau de cima. Aba aberta em segundo plano espera ficar visível para testar.

| Gráficos | Holofotes | Sombras | Reflexos | Bloom | Extras                                                   |
| -------- | --------- | ------- | -------- | ----- | -------------------------------------------------------- |
| 2D       | alto      | alto    | leve     | leve  | tudo plano                                               |
| 3D leve  | leve      | não     | não      | não   | luz e casca por vértice                                  |
| Baixo    | leve      | não     | não      | não   |                                                          |
| Médio    | médio     | leve    | não      | alto  | verniz                                                   |
| Alto     | alto      | médio   | leve     | alto  | verniz                                                   |
| Ultra    | ultra     | alto    | alto     | alto  | verniz, texturas realistas, neblina, raios, lente e grão |

Cada efeito é um ajuste próprio, em três seções do painel. Todos têm **Auto**, que segue a escada e mostra o valor em uso; o que a pessoa escolhe fica como está, e o automático continua cuidando do resto. O painel só mostra o que faz diferença no nível atual.

| Seção                   | Ajuste              | Valores                                    | Vale em |
| ----------------------- | ------------------- | ------------------------------------------ | ------- |
| Luz e palco             | Chão do palco       | não, sim                                   | todos   |
| Luz e palco             | Holofotes           | não, leve, médio, alto, ultra              | todos   |
| Luz e palco             | Sombras             | não, leve, médio, alto                     | todos   |
| Luz e palco             | Oclusão de ambiente | não, leve, alto                            | todos   |
| Luz e palco             | Reflexos            | não, leve, alto                            | todos   |
| Luz e palco             | Brilho (bloom)      | não, leve, alto                            | todos   |
| Luz e palco             | Clarão na lente     | não, sim                                   | 3D      |
| Luz e palco             | Neblina e poeira    | não, sim                                   | 3D      |
| Luz e palco             | Raios de luz        | não, sim                                   | 3D      |
| Personagens e materiais | Detalhe das formas  | leve, médio, alto, ultra                   | todos   |
| Personagens e materiais | Texturas realistas  | não, sim                                   | 3D      |
| Personagens e materiais | Verniz              | não, sim                                   | 3D      |
| Personagens e materiais | Contorno            | leve, médio, alto                          | 2D      |
| Personagens e materiais | Fluidez da animação | leve, médio, alto                          | 2D      |
| Imagem e lente          | Pixelado            | não, suave, serrilhado                     | 3D leve |
| Imagem e lente          | Bordas lisas        | não, leve, médio, alto (sem HDR: não, sim) | todos   |
| Imagem e lente          | Lente de cinema     | não, sim                                   | 3D      |
| Imagem e lente          | Grão de filme       | não, sim                                   | 3D      |

No 3D leve, sombras, reflexo, texturas realistas e verniz não existem, e o painel não os mostra.

A **definição** é separada dos efeitos: **Alta** usa a resolução cheia da tela (até 4K), suaviza as bordas em qualquer nível e nunca perde resolução; **Baixa** desenha com 60% da resolução e sem antisserrilhado; **Auto** é como a alta, com a exceção acima.

O **Ultra** desenha em até 4K e soma acabamento de cinema: mapas de textura com relevo, rugosidade e sombreado para 25 materiais (casca de cítrico, polpa, miolo de pão, madeira, metal, pelúcia, pelo, escama, pena...), vários no mesmo personagem, luz que atravessa a polpa, neblina nos fachos, raios de luz, poeira no ar, sombras de 4096 pixels, malhas mais finas, aberração de lente, vinheta e grão de filme. É para placa de vídeo dedicada. Os mapas (`surface-maps.ts`) são desenhados na própria placa, sem baixar imagens, e nem o código deles é baixado nos outros níveis.

### Gravar vídeo

Em **Gravar vídeo**, nos ajustes, escolha de 1 a 10 minutos e a resolução. O site gera um MP4 no Ultra enquanto o show continua na tela, e avisa quando estiver pronto para baixar.

| Resolução | Vídeo                       | Som           | Tamanho por minuto |
| --------- | --------------------------- | ------------- | ------------------ |
| Full HD   | H.264, 60 quadros, 40 Mbps  | AAC, 192 kbps | 300 MB             |
| 4K        | H.264, 60 quadros, 100 Mbps | AAC, 192 kbps | 750 MB             |

O código fica em `src/app/video`:

- **Outro palco** (`video.worker.ts`): um worker desenha com a própria tela, os próprios personagens e um relógio que anda um quadro por vez. Nenhum quadro se perde, por mais lento que seja o aparelho, e sombras e reflexos são refeitos em todos.
- **Prioridade da tela** (`Courtesy` em `film.ts`): se o show perder quadros, a gravação descansa mais entre um quadro e outro. O automático também não reduz os gráficos por causa dela. Com a aba escondida, o show pausa e a gravação não descansa.
- **Final marcado** (`score.ts`): a última música é escrita para acabar junto com o vídeo, tirando ou repetindo partes e ajustando de leve o andamento.
- **Som** (`soundtrack.ts`): a mesma partitura é tocada em silêncio, mais rápido que o tempo real, antes da imagem.
- **Arquivo:** um gravador próprio (`mp4.ts`) monta o MP4 direto no disco privado do site, então 10 minutos não enchem a memória. O arquivo é apagado na próxima gravação ou visita.

Precisa de um navegador com WebCodecs e H.264, como Chrome, Edge ou Brave; nos outros e nas TVs, a opção não aparece. Onde o navegador não faz AAC, como no Linux, o som sai em Opus.

### Benchmark do aparelho

Abra o site com `?benchmark` no fim do endereço (`https://sensorial.dudushy.dev/?benchmark`; o nome antigo, `?diagnostico`, ainda abre) e não toque na tela. A página mede o aparelho sozinha, em até 26 etapas de poucos segundos, e a tela de carregamento e o aviso dizem qual etapa está rodando: o show com os ajustes automáticos (com o que o teste da abertura mediu: ritmo da tela, limite, custo de cada tentativa e um ensaio longo com os ajustes escolhidos, primeiro e último terço) e depois todos os níveis, do Mínimo ao Ultra, primeiro no modo bebê e depois no modo show, com o 2D e o 3D leve medidos também no mais leve deles (nos dois modos), o 3D leve do show também sem o piso e sem uma coisa de cada vez (bordas lisas, holofote e malhas finas), o pixelado nos dois modos, o 2D sem alisar as bordas, e o Médio sem brilho e sem sombras. A medição vai de ponta a ponta: nível lento também é medido. Só quando um nível em 3D falha ou passa de 250 ms por quadro os mais pesados do mesmo modo são pulados, para o aparelho não fechar o navegador e perder o que já mediu. Uma etapa que trave é abandonada depois de três minutos, e a que rodou com a janela escondida é marcada com `janela escondida` e não pula nada. Se uma etapa fechar o navegador, abrir `?benchmark` de novo em até meia hora continua de onde parou: a etapa é anotada como falha e o resto do modo dela é pulado.

No fim aparece um texto com os dados do aparelho (navegador, placa de vídeo, tela, frequência, núcleos, memória e o que a placa sabe fazer; e, em linhas próprias, o sistema e o modelo quando o navegador conta, a janela, a nota do processador em `cpu`, a versão e os limites do WebGL e a saída de som) e uma linha por etapa, com o tempo de quadro, do script e da placa (média/p99/máximo, em ms), os quadros atrasados, os triângulos e o tempo de cada passe. No 2D a linha traz também `poses`, os desenhos novos feitos durante a medição. Há um botão para copiar e um QR Code, que fica sempre inteiro na tela (só o lado do texto rola): em TV ou aparelho sem teclado, a câmera do celular abre o mesmo texto no celular, pronto para copiar. Quando o texto não cabe em um QR Code pequeno, ele é repartido em vários (três ou quatro, em geral), mostrados um de cada vez com os botões Anterior e Próximo: o celular lê cada um, em qualquer ordem, e a página junta as partes e avisa quais faltam.

O código fica em `src/app/diagnosis`. Cada etapa recarrega a página e leva o que já mediu no próprio endereço, depois do `#`, e guarda a etapa em andamento no próprio aparelho (`localStorage`), então uma etapa que derrube o navegador não apaga as anteriores, e nada é enviado para lugar nenhum. Para imitar um aparelho fraco numa máquina forte, `?benchmark&carga=12` desenha cada quadro doze vezes em todas as etapas, e cada linha sai marcada com `carga 12`: isso imita o peso na placa, não o aparelho. O QR Code é desenhado por um codificador próprio (`qr.ts`), sem biblioteca. Para a câmera do celular conseguir ler da TV, o endereço dele leva o texto num formato curto (`compact.ts`): só letras do modo alfanumérico do QR Code, e os trechos que se repetem em toda linha viram duas letras. O benchmark de uma TV caía assim de 157 para 105 quadradinhos de lado, e ainda era grande para algumas câmeras: hoje nenhum QR Code passa de 77 (`CODE_VERSION` em `diagnosis.ts`), e o que sobra vai para o QR Code seguinte. As partes lidas ficam guardadas no celular (`localStorage`) até o texto se completar. A nota `cpu` é o tempo de uma conta fixa em um núcleo (`device-details.ts`); um computador de mesa atual marca perto de 15 ms.

### Memória e fechamento do navegador

Em TV e celular de pouca memória, o que fecha o navegador não é o tempo do quadro: é a memória. Cada linha do benchmark traz, no fim da etapa, a memória de vídeo pelas contas do motor (`vid 161 MB (146+0+11+4)`: imagens onde o show é desenhado, sombras, texturas e malhas) e a da página (`pag`, onde o navegador conta). Medido em 1280x720, a memória de vídeo vai de 27 MB (Baixo e Médio do modo bebê) a 366 MB (Ultra do modo show); o desenho em 2D, que guarda as poses já desenhadas, fica entre 66 e 173 MB.

O que o site faz para não fechar:

- Entre uma etapa e outra do benchmark, a memória de vídeo é devolvida antes de a página seguinte carregar.
- No modo bebê, sem objetos em cena, nenhum objeto é montado.
- Em TV que informa até 2 GB de memória, ou que não informa (`isTight` em `graphics.ts`), o automático começa no 3D leve e só testa até o Baixo. Testar um nível já gasta a memória dele, mesmo que ele não seja escolhido: na simulação em 1920x1080, a abertura do modo bebê levava o navegador de 451 MB no 3D leve para 950 MB no teste do Ultra. Um ajudante só monta os personagens, em vez de dois. A regra é só da TV porque, nos outros aparelhos, o Brave inventa a memória. Quem quiser um nível mais pesado ainda pode escolhê-lo nos ajustes.
- Nessas TVs, se o navegador fechar até no 3D leve, a visita seguinte abre no pixelado e sem ajudante, e não no 2D, que gasta mais memória que o 3D leve. O nível que estava escolhido à mão é desfeito, mas dá para escolher de novo.
- Em aparelho que informa 1 ou 2 GB de memória, o desenho em 2D guarda menos poses por personagem e usa folhas menores para os objetos (`THRIFT` em `cartoon.ts`).
- Vigia de fechamento (`settings/guard.ts`): ao começar a desenhar um nível, o site anota qual é, com a hora, e renova a anotação a cada 2 segundos; ela é apagada 30 segundos depois de o show carregar ou quando a página sai de vista. Anotação renovada há menos de 6 segundos é de outra aba aberta, e não de um fechamento. Se a anotação ainda estiver lá na visita seguinte, o navegador fechou com aquele nível: o automático passa a ter um teto um nível abaixo, a escolha manual acima do teto é desfeita e um aviso aparece antes do primeiro toque. Escolher à mão um nível acima do teto tira o teto; se fechar de novo, ele volta.

### Medir o show

Para comparar duas versões do código, `?medir=60&semente=7&nivel=ultra&modo=show` roda um roteiro que não depende do acaso nem do relógio: com a mesma semente, as músicas, o elenco e as danças são os mesmos, o tempo anda 1/60 de segundo por quadro, e três tomadas são escolhidas no show (o chão cheio com reflexo, o voo com holofotes e a troca de elenco). O resultado fica em `window.sensorialReport`, com o tempo da placa por passe (sombra, reflexo, cena, brilho, raios e filme) onde o navegador mede (`EXT_disjoint_timer_query_webgl2`), e a memória de vídeo. Outros pedidos: `tela=3440x1440`, `densidade=1`, `efeitos=shadows:off,rays:off`, `escala=0.67` (resolução interna), `carga=4` (desenha cada quadro quatro vezes, para a placa não descansar entre um quadro e outro e o tempo valer por desenho) e `parar=120` (para naquele quadro, para tirar uma imagem). O código fica em `src/app/scene/trial.ts` e `probe.ts`.

Para uma parte se mexer, prenda-a com `rig` no ponto e no eixo da articulação, depois de posicionar a peça. Para criar um personagem, acrescente um item na lista da categoria dele e a cor dele em `tones.ts` (o teste diz o valor), com o material em `surface`, dentro de uma esfera de raio 100; `made` dá a uma peça um material diferente do resto, e `trim` é o das peças sem material próprio; `family` junta as versões da mesma coisa. Para criar um objeto, acrescente um item em `TOY_CATALOG`, com pelo menos três modelos. Para criar um acessório, acrescente um item em `HATS`, `EYEWEAR`, `CLIPS` ou `NECKWEAR`; o lugar dele em cada personagem é calculado pela malha. Para criar um passo, acrescente uma função em `MOVES` que comece e termine com o personagem em pé e parado, e diga em `MOVE_ENERGY` quanto ele agita a tela. Para criar um número, acrescente o personagem em `TRICKS`, em `tricks.ts`. Para criar um gênero de música, acrescente um item em `ACOUSTIC` ou `MODERN`, com nome na tela (`label`), estilo (`style`), andamento (`tempo`) e energia, usando os ritmos de `patterns.ts`; com `club`, ele ganha subida e refrão, e com `dance`, escolhe a dança da cena.

## Desenvolvimento

Node 26, Angular e [`@shyland-dev/ui`](https://www.npmjs.com/package/@shyland-dev/ui).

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
