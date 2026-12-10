# Conta e repositório do Refúgio do Exilado

Quando a conta do GitHub estiver pronta, são 3 passos:

## 1. Criar o repositório vazio

No GitHub, **New repository**:

- Nome: `refugio-do-exilado`
- Público, **sem** README, sem .gitignore e sem licença (o código já vai com tudo)

## 2. Conectar este projeto e subir

Nesta pasta (`D:\ProjetoPOE2 2.0`), com o endereço do seu repositório:

```
git remote add origin https://github.com/SEU_USUARIO/refugio-do-exilado.git
git push -u origin main
```

A branch já está como `main`. Na primeira vez o Git Credential Manager pede o login da conta nova.

## 3. Me passar o endereço

Com o endereço (`usuario/refugio-do-exilado`) eu ligo, num build só:

- o **atualizador próprio** (`OWN_REPO` em `main/src/app/updater.cjs`) — o app passa a atualizar de verdade pelas nossas releases, mantendo o aviso de revisão do Guia do Exilado;
- os **links de Sobre/Ajuda** pro nosso repositório;
- o **script de publicação** já está pronto e seguro (pede o `-Repo` explicitamente, nunca publica no repo do Guia).

## Publicar uma versão (depois do passo 3)

```
npm.cmd run dist
.\scripts\publish-release.ps1 -Tag v1.5.0 -NotesFile notas.md -Repo SEU_USUARIO/refugio-do-exilado
```

O script confere o pacote (procura dados pessoais), cria a release como **rascunho**, sobe portátil + instalador e só publica no fim. A tag precisa bater com a versão do `package.json`.

O workflow **Build** (aba Actions) roda manualmente e já inclui `check:i18n`, `check:ipc` e os testes de filtro/wiki/atualizador antes de compilar.
