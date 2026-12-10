# Conta e repositório do Refúgio do Exilado

**Status: conectado** — repositório criado e código publicado em
https://github.com/Danrleyhsz/refugio-do-exilado (branch `main`).

Já ligado no app (desde a 1.7.0):

- **Atualizador próprio**: o app checa este repositório e atualiza de verdade (com SHA-256 conferido) quando sai versão nova nossa.
- **Aviso de revisão do Guia**: continua checando o Guia do Exilado e só avisa quando sai versão nova lá, para decidirmos se portamos — nunca instala de lá.
- Links de Sobre/Configurações apontam para este repositório.

## Publicar uma versão nova

```
npm.cmd run dist
.\scripts\publish-release.ps1 -Tag vX.Y.Z -NotesFile notas.md -Repo Danrleyhsz/refugio-do-exilado
```

- A tag (`-Tag`) precisa bater com a versão do `package.json`.
- O script confere o pacote (procura dados pessoais), cria a release como **rascunho**, sobe portátil + instalador e só publica no fim.
- Nomes dos arquivos na release: `Refugio-do-Exilado-<versão>-portatil.exe` e `-instalador.exe` (é por esses nomes que o atualizador escolhe o download).

## Subir mudanças de código

```
git add -A
git commit -m "..."
git push
```

O exe da raiz (`Refúgio do Exilado.exe`) **não** vai pro Git de propósito (124 MB > limite de 100 MB do GitHub) — ele fica só no disco, e o `.gitignore` já cobre isso com `/*.exe`. As releases guardam os exes.

O workflow **Build** (aba Actions, manual) roda `check:i18n`, `check:ipc` e os testes de filtro/wiki/atualizador antes de compilar.
