# Como eu atualizo o site

Um comando só, na pasta do repositório. O GEDCOM mestre fica no meu computador e nunca vai ao GitHub. Só entram falecidos: vivos e fragmentos desconectados ficam fora. Quem já está no site mantém ID, biografia, foto e endereço; quem entra ganha ID estável.

## Pessoa e relacionamentos

```sh
python3 atualizar.py ~/caminho/do/mestre.ged
```

Regenera o catálogo, as páginas das pessoas, a busca, os números e o sitemap, e valida tudo antes de gravar. Se algo quebrar, não grava nada.

## Biografia de uma pessoa

```sh
python3 atualizar.py --biografia ID texto-da-biografia.md
```

O ID é o da ficha no site. O texto substitui a biografia atual daquela pessoa.

## Foto de perfil

```sh
python3 atualizar.py --foto-perfil ID foto.jpg --legenda "..." --credito "..."
```

## Foto da galeria ligada à pessoa

```sh
python3 atualizar.py --foto-galeria ID foto.jpg --legenda "..." --credito "..."
```

## Postagem do blog

```sh
python3 atualizar.py --blog minha-postagem.md
```

A postagem é um Markdown com o cabeçalho das outras de `blog/posts/` (title, description, category, date). Mesmo nome de arquivo atualiza a postagem existente.

## Juntar tudo e publicar

Dá para juntar as opções num comando só e acrescentar `--publicar` para enviar ao GitHub no mesmo comando:

```sh
python3 atualizar.py ~/caminho/do/mestre.ged --biografia ID texto.md --publicar
```

Sem `--publicar`, ele só prepara os arquivos aqui; eu reviso e envio quando quiser. Depois de publicar, o GitHub Pages leva cerca de 1 minuto; recarrego a página antes de concluir que não atualizou.

Sem nenhum argumento, `python3 atualizar.py` abre a janela do atualizador, como antes.

## Ramo do Autor pelo celular

Abro o repositório no GitHub Mobile, entro em `conteudo/ramo-do-autor.md`, edito pelo lápis e salvo com commit na `main`. Nunca incluo dados de pessoas vivas no Markdown, nem envio GEDCOM completo ao repositório.
