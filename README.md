# Refúgio do Exilado — Guia do Exilado + Chacal Wiki

Ferramenta gratuita para **Path of Exile 2**, em português e inglês. É a junção de dois apps, feita com a permissão dos autores (uso livre, com os créditos devidos no rodapé):

- **[Guia do Exilado](https://github.com/zahduk/guia-do-exilado)** (zahduk, v0.8.2) — a base.
- **[Chacal Wiki](https://github.com/ChacalCoach/Chacal-Wiki)** (ChacalCoach, v0.9.12) — a aba Wiki.

Créditos completos em [CREDITOS.txt](CREDITOS.txt) e [NOTICE.md](NOTICE.md). O rodapé do app também credita as duas fontes.

## O que tem dos dois

| Recurso | Origem |
|---|---|
| Campanha passo a passo, HUD, layouts das áreas (Alt+L), cronômetro | Guia |
| **Minha build** (Alt+B), árvore da build (Alt+T), gemas/runas (Alt+R) | Guia |
| Price check (Ctrl+D) com **busca ao vivo**, comparar item (Ctrl+Shift+C) e **Upgrader** com PoB2 | Guia |
| Regex (F6), mapas, apreços no baú (F7), unções, simulador de Craft | Guia |
| Filtro de itens com aparência por tier (cor, tamanho, ícone, feixe, som) | Guia |
| Economia (poe.ninja), guias, builds, ferramentas, OBS | Guia |
| **Buscar na wiki** (PoE2DB: gemas, únicos, moedas, monstros, áreas — 6.985 verbetes, PT+EN), com **páginas lidas dentro do app** (cache local) | **Chacal** |
| **Mods dos itens** (prefixos/sufixos com tiers por tipo de item, 81 categorias) + **marcar os mods do item colado** (Ctrl+Alt+C no jogo) | **Chacal** |
| **Bases de armadura** separadas por defesa (AR, EV, ES e misturas), em ordem de nível — na aba Wiki e como referência na aba Filtro | **Chacal** |
| **Mercado embutido** (site oficial de trade dentro do app) | **Chacal** |
| **Atualizações do Guia**: o app avisa quando sai versão nova do Guia do Exilado para revisarmos se compensa portar — nunca atualiza sozinho a partir dele | nosso |

Aba nova: **Wiki** (no menu, ao lado de Economia). Atalhos dos apps originais foram mantidos; onde os dois conflitam, vale o do Guia (F6 = Regex, F7 = preços no baú). Os atalhos do Chacal (F7 wiki, F6 mods, F4 price check) **não** foram portados — a wiki fica na aba.

## Rodar pelo código

Requisitos: Node.js 22+.

```
npm install
npm run dev     # app com recarga (porta 4300)
npm run dist    # instalador + portátil em release/
```

No Windows, se o `npm.ps1` for bloqueado pela política de execução, use `npm.cmd`.

Testes: `npm test` roda todos (checagens `check:*` e testes `test:*` do `package.json`); cada um também roda sozinho, ex.: `npm run test:lootfilter`.

## Dados da wiki (do Chacal)

Ficam em `renderer/public/data/` e são carregados pela aba Wiki:

- `wiki-index.json` — índice de busca do PoE2DB (valor, nome EN, nome PT, tipo)
- `wiki-mods.json` + `wiki-mods/*.json` — mods por tipo de item com tiers
- `wiki-bases.json` + `wiki-baselevels.json` — bases com nível exigido e defesa

Os módulos portados do Chacal Wiki estão em `main/src/wiki/` (com o scraper do PoE2DB que gera/atualiza esses dados); scripts em `dataParser/` regeneram os dados. O código original completo continua no repositório do autor (link acima).

## Licença

MIT (ver `LICENSE`). Licenças de terceiros em `NOTICE.md`; créditos de fontes em `CREDITOS.txt`.
Path of Exile 2 é marca da Grinding Gear Games; este projeto não é afiliado à GGG.

---

## English

Free companion app for **Path of Exile 2**, merging [Guia do Exilado](https://github.com/zahduk/guia-do-exilado) (base: campaign tracker, builds, item filter, price check/live search, PoB2 upgrader) with [Chacal Wiki](https://github.com/ChacalCoach/Chacal-Wiki) (new **Wiki** tab: PoE2DB search, per-item-type mods with tiers, and armour bases grouped by AR/EV/ES defence and level). Used with the authors' permission; full credits in `CREDITOS.txt`.
