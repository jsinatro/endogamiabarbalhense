#!/usr/bin/env python3
"""Páginas de sobrenome, lugar, Fontes do Cariri e Endogamia em números.

Tudo é contado do catálogo público a cada geração. Nenhum número é fixo aqui:
se o catálogo muda, as páginas mudam junto.
"""
import html
import re
import unicodedata
from collections import Counter, defaultdict


def esc(x):
    return html.escape(str(x or ''), quote=True)


def norm(s):
    return ''.join(c for c in unicodedata.normalize('NFD', str(s).lower())
                   if unicodedata.category(c) != 'Mn')


def surname_of(name):
    toks = [t.strip('.,;') for t in str(name).split() if t.strip('.,;')]
    if len(toks) >= 2 and any(c.isalpha() for c in toks[-1]):
        return toks[-1]
    return ''


# Grafias do mesmo lugar agrupadas numa forma só nas contagens e páginas.
# O dado de origem no catálogo não muda; isto é só exibição/geração.
LOCALITY_CANONICAL = {
    'missao velha': 'Missão Velha', 'ceara': 'Ceará', 'paraiba': 'Paraíba',
    'italia': 'Itália', 'sao paulo': 'São Paulo', 'sao francisco': 'São Francisco',
    'japao': 'Japão', 'sao joao do cariri': 'São João do Cariri',
    'sao sebastiao da pedreira': 'São Sebastião da Pedreira',
    'sao bernardo do campo': 'São Bernardo do Campo',
    'sitio chapada': 'Sítio Chapada', 'sitio cabiceira': 'Sítio Cabiceira',
    'varzea alegre': 'Várzea Alegre', 'quixeramobim': 'Quixeramobim',
}


def locality_of(place):
    if not place:
        return ''
    first = str(place).split(',')[0].strip()
    return LOCALITY_CANONICAL.get(norm(first), first)


def catalog_stats(people):
    surnames = defaultdict(list)
    for i, p in people.items():
        sn = surname_of(p['name'])
        if sn:
            surnames[sn].append(i)
    born, died = defaultdict(set), defaultdict(set)
    for i, p in people.items():
        if locality_of(p.get('birthPlace')):
            born[locality_of(p['birthPlace'])].add(i)
        if locality_of(p.get('deathPlace')):
            died[locality_of(p['deathPlace'])].add(i)
    names = Counter(p['name'] for p in people.values())
    homonyms = sorted(((n, c) for n, c in names.items() if c > 1),
                      key=lambda x: (-x[1], norm(x[0])))
    couples = set()
    for i, p in people.items():
        for j in p.get('spouseIds') or []:
            if j in people:
                couples.add(tuple(sorted((i, j))))

    def ancestor_paths(i, depth):
        counts = Counter()
        frontier = [i]
        for _ in range(depth):
            nxt = []
            for x in frontier:
                for par in (people[x].get('fatherId'), people[x].get('motherId')):
                    if par in people:
                        counts[par] += 1
                        nxt.append(par)
            frontier = nxt
            if not frontier:
                break
        return counts

    collapse = []
    for i in people:
        counts = ancestor_paths(i, 6)
        total = sum(counts.values())
        if total >= 20:
            collapse.append((total - len(counts), total, len(counts), i))
    collapse.sort(reverse=True)
    shared = sum(1 for a, b in couples
                 if set(ancestor_paths(a, 5)) & set(ancestor_paths(b, 5)))

    def descendants(i):
        seen, stack = set(), [i]
        while stack:
            x = stack.pop()
            for c in people[x].get('childrenIds') or []:
                if c in people and c not in seen:
                    seen.add(c)
                    stack.append(c)
        return seen

    return {
        'surnames': surnames, 'born': born, 'died': died,
        'homonyms': homonyms, 'couples': couples, 'collapse': collapse,
        'shared_couples': shared, 'descendants': descendants,
        'both_parents': sum(1 for p in people.values()
                            if p.get('fatherId') in people
                            and p.get('motherId') in people),
    }


def bar_rows(rows):
    top = max((v for _, v in rows), default=1)
    return '<div class="seo-bars">' + ''.join(
        f'<div class="seo-bar-row"><span>{esc(label)}</span>'
        f'<span class="seo-bar"><i style="width:{max(2, round(100 * v / top))}%"></i></span>'
        f'<b>{v}</b></div>' for label, v in rows) + '</div>'


def fmt(n):
    return f'{n:,}'.replace(',', '.')


FONTES_BODY = """
<p>Genealogia sem fonte é só uma história bem contada. Neste acervo, cada nome
entrou por um documento — ou está marcado como dúvida até o documento aparecer.
Esta página explica os tipos de fonte que sustentam a pesquisa no Cariri, o que
cada uma prova, o que costuma faltar e como eu cito. Serve para quem quer
conferir o meu trabalho e para quem está começando a pesquisar a própria família.</p>

<h2>Registros paroquiais: batismo, casamento e óbito</h2>
<p>Antes do registro civil, quem anotava a vida era a paróquia. O assento de
<strong>batismo</strong> costuma trazer a criança, os pais e os padrinhos — e os
padrinhos, quase sempre, são parentes ou vizinhos próximos, uma pista valiosa
quando a filiação falha. O de <strong>casamento</strong> nomeia os noivos, os
pais dos dois e as testemunhas; quando um dos noivos era viúvo, o termo diz de
quem, e isso desfaz muita confusão. O de <strong>óbito</strong> fecha a conta:
data, lugar, idade aproximada e, com sorte, o cônjuge e os filhos que ficaram.</p>
<p>O que costuma faltar: livros perdidos, páginas apagadas pela umidade,
caligrafia difícil e a idade redonda demais para ser verdade. Por isso eu leio o
termo inteiro, não só o índice — o índice erra, e erra calado.</p>

<h2>Dispensa matrimonial</h2>
<p>Quando os noivos eram parentes, o casamento precisava de dispensa da Igreja, e
o processo nomeava o parentesco: quem era primo de quem, por quais avós. Para
quem pesquisa endogamia, é a fonte mais direta que existe — a própria família
declarando, na época, como os ramos se cruzavam. Quando uma dispensa aparece,
ela vale mais que dez árvores copiadas da internet.</p>

<h2>Registro civil</h2>
<p>A partir do fim do século XIX, nascimento, casamento e óbito passam também
pelo cartório. O registro civil costuma ser mais completo que o paroquial:
profissão, naturalidade, filiação dos dois lados. Mas atenção ao registro
tardio, feito décadas depois a partir da memória de quem declarou — ele prova o
que a família lembrava, não necessariamente o que aconteceu.</p>

<h2>Inventários e testamentos</h2>
<p>Quando alguém morria deixando bens, o inventário listava os herdeiros um a
um, com idades e estados civis. É a fonte que resolve a pergunta "quantos filhos
eram, afinal?" e que liga gerações que os livros paroquiais não ligaram. O
testamento, quando existe, ainda conta a história na voz do próprio morto.</p>

<h2>Jornais, cemitérios e fotografias</h2>
<p>Jornal antigo guarda nomeação, notícia de casamento, nota de falecimento e
anúncio de missa — data e lugar que nenhum livro deu. O cemitério guarda a
lápide, e a lápide guarda datas que a família pagou para gravar; trato como
pista forte, não como prova sozinha. Fotografia de família, com crédito e
identificação de quem aparece, é documento também — e é onde a colaboração de
quem visita este site mais ajuda.</p>

<h2>Onde pesquisar</h2>
<p>Boa parte dos livros paroquiais e civis da região está digitalizada e pode ser
consultada pelo <strong>FamilySearch</strong>, que é a minha porta de acesso
principal aos livros de Barbalha, Missão Velha, Crato e das freguesias vizinhas.
Nem tudo está indexado: muito livro só se lê folheando imagem por imagem, e é
aí que a pesquisa de verdade acontece. O que não está digitalizado continua na
paróquia, no cartório ou no arquivo público — e parte do trabalho é saber
perguntar no lugar certo.</p>

<h2>Como eu cito</h2>
<p>Para cada fato, anoto o tipo de registro, a paróquia ou cartório, o livro e a
folha ou imagem, quando conhecidos. Se a fonte é um relato de família, digo que
é relato. Se duas fontes discordam, mostro a divergência em vez de escolher a
mais bonita. E quando não encontro, registro a busca sem resultado: saber onde
não está também é conhecimento, e poupa o próximo pesquisador de folhear o mesmo
livro à toa.</p>

<p>Veja também a <a href="/metodologia.html">metodologia</a> do acervo e os
<a href="/endogamia-em-numeros/">números que essas fontes revelam</a>.</p>
"""


def render_extra(ctx):
    people = ctx['people']
    page, intro, card, grid, note = ctx['page'], ctx['intro'], ctx['card'], ctx['grid'], ctx['note']
    person_link, slugify, lastmod = ctx['person_link'], ctx['slugify'], ctx['lastmod']
    stats = ctx['stats']
    surname_pages = ctx['surname_pages']
    place_pages = ctx['place_pages']

    # --- Sobrenomes (último nome da ficha, grafias separadas, corte de 10) ---
    surname_cards = []
    for sn in sorted(surname_pages, key=lambda x: (-len(surname_pages[x]), norm(x))):
        ids = surname_pages[sn]
        slug = slugify(sn)
        years_known = [people[i]['birthYear'] for i in ids if people[i].get('birthYear')]
        places = Counter(locality_of(people[i].get('birthPlace')) for i in ids
                         if locality_of(people[i].get('birthPlace')))
        desc = f'{len(ids)} pessoas com o sobrenome {sn} no catálogo público do Endogamia Barbalhense.'
        body = intro('Sobrenome ' + sn, desc)
        body += (f'<p>Conto aqui quem tem <strong>{esc(sn)}</strong> como último nome '
                 'na ficha, na grafia registrada — variantes como Sousa e Souza ficam '
                 'em páginas separadas, porque a grafia também é pista. Sobrenome '
                 'igual não prova parentesco: confira cada vínculo na ficha.</p>')
        if years_known:
            body += (f'<p>Anos de nascimento registrados vão de {min(years_known)} a '
                     f'{max(years_known)} ({len(years_known)} de {len(ids)} pessoas têm '
                     'ano de nascimento no catálogo).</p>')
        if places:
            body += '<h2>Onde nasceram</h2>' + bar_rows(places.most_common(8))
        body += ('<h2>Pessoas</h2><ul class="seo-list">'
                 + ''.join('<li>' + person_link(i) + '</li>' for i in ids) + '</ul>')
        body += f'<p><a href="/sobrenomes/{slug}/rss.xml">Seguir este sobrenome por RSS</a> · <a href="/sobrenomes/">Todos os sobrenomes</a> · <a href="/familias/">Famílias e linhagens</a></p>' + note()
        page('sobrenomes/' + slug + '/', 'Sobrenome ' + sn, desc, body)
        surname_cards.append(card('/sobrenomes/' + slug + '/', sn, f'{len(ids)} pessoas'))
    page('sobrenomes/', 'Sobrenomes do acervo',
         'Sobrenomes com mais pessoas no catálogo público do Endogamia Barbalhense.',
         intro('Sobrenomes do acervo',
               'Os sobrenomes que mais se repetem nas fichas públicas, um por página.')
         + f'<p>Entram os sobrenomes finais com 10 ou mais pessoas no catálogo público '
           f'atualizado em {lastmod}. A conta é pela grafia registrada na ficha; '
           'sobrenome igual não prova parentesco.</p>'
         + grid(surname_cards) + note())

    # --- Lugares (nascimento ou falecimento, corte de 10) ---
    place_cards = []
    for loc in sorted(place_pages, key=lambda x: (-len(place_pages[x]), norm(x))):
        ids = place_pages[loc]
        slug = slugify(loc)
        nb, nd = len(stats['born'][loc]), len(stats['died'][loc])
        years_known = [people[i]['birthYear'] for i in ids if people[i].get('birthYear')]
        sns = Counter(surname_of(people[i]['name']) for i in ids if surname_of(people[i]['name']))
        desc = f'{len(ids)} pessoas do acervo nasceram ou faleceram em {loc}, segundo o catálogo público.'
        body = intro(loc, desc)
        body += (f'<p>No catálogo público, <strong>{nb} pessoas nasceram</strong> e '
                 f'<strong>{nd} faleceram</strong> em {esc(loc)} — {len(ids)} pessoas ao '
                 'todo, contando quem aparece nas duas listas uma vez só. Junto as '
                 'grafias da mesma localidade; registro genérico, sem município, '
                 'aparece como foi anotado.</p>')
        if years_known:
            body += f'<p>Anos de nascimento registrados vão de {min(years_known)} a {max(years_known)}.</p>'
        if sns:
            body += '<h2>Sobrenomes mais frequentes aqui</h2>' + bar_rows(sns.most_common(8))
        body += ('<h2>Pessoas ligadas a este lugar</h2><ul class="seo-list">'
                 + ''.join('<li>' + person_link(i) + '</li>' for i in ids) + '</ul>')
        body += '<p><a href="/lugares/">Todos os lugares</a></p>' + note()
        page('lugares/' + slug + '/', loc + ' — pessoas do acervo', desc, body)
        place_cards.append(card('/lugares/' + slug + '/', loc,
                                f'{len(ids)} pessoas · {nb} nascimentos · {nd} falecimentos'))
    page('lugares/', 'Lugares do acervo',
         'Localidades de nascimento e falecimento das pessoas do catálogo público.',
         intro('Lugares do acervo',
               'De onde vieram e onde terminaram as pessoas deste acervo, lugar por lugar.')
         + f'<p>Entram as localidades com 10 ou mais pessoas nascidas ou falecidas '
           f'no catálogo público atualizado em {lastmod}.</p>'
         + grid(place_cards) + note())

    # --- Fontes do Cariri ---
    page('fontes-do-cariri/', 'Fontes do Cariri',
         'Registros paroquiais, civis, inventários e dispensas: onde pesquisar a '
         'genealogia de Barbalha e do Cariri e como este acervo cita as fontes.',
         intro('Fontes do Cariri',
               'Onde eu procuro — e onde você pode procurar — a prova de cada nome deste acervo.')
         + FONTES_BODY + note())

    # --- Endogamia em números ---
    total = len(people)
    couples = stats['couples']
    shared = stats['shared_couples']
    collapse = stats['collapse']
    with_repeat = sum(1 for c in collapse if c[0] > 0)
    homonyms = stats['homonyms']
    hom_people = sum(c for _, c in homonyms)
    top_surnames = sorted(((sn, len(ids)) for sn, ids in stats['surnames'].items()),
                          key=lambda x: (-x[1], norm(x[0])))[:10]
    top_born = sorted(((loc, len(ids)) for loc, ids in stats['born'].items()),
                      key=lambda x: (-x[1], norm(x[0])))[:8]
    desc_reinaldo = len(stats['descendants']('0')) if '0' in people else 0
    pct_shared = round(100 * shared / len(couples)) if couples else 0

    body = intro('Endogamia em números',
                 'O que o próprio catálogo revela sobre os casamentos entre parentes em Barbalha.')
    body += (f'<p>Este site se chama Endogamia Barbalhense por um motivo: aqui, os '
             f'ramos se cruzam o tempo todo. Em vez de só afirmar, eu conto. Os números '
             f'abaixo saem do catálogo público atualizado em {lastmod} — '
             f'<strong>{fmt(total)} pessoas</strong> com falecimento registrado e '
             f'<strong>{fmt(len(couples))} casais</strong> identificados. É um piso, '
             f'não um teto: pessoas vivas ficam fora, e só {fmt(stats["both_parents"])} '
             f'das {fmt(total)} fichas têm pai e mãe identificados no catálogo. '
             'Onde falta ancestral, o cruzamento some da conta — ele não deixa de '
             'ter acontecido.</p>')

    body += '<h2>Casais que já eram parentes</h2>'
    body += (f'<p>Dos {fmt(len(couples))} casais do catálogo, <strong>{shared} '
             f'({pct_shared}%)</strong> compartilham pelo menos um ancestral comum '
             'conhecido em até cinco gerações para cima de cada um. A conta é '
             'simples: subo a árvore dos dois cônjuges e vejo se os nomes se '
             'encontram. Como muita filiação ainda falta, o número real é maior — '
             'este é só o que já está documentado.</p>')

    body += '<h2>Ancestrais que aparecem mais de uma vez</h2>'
    body += (f'<p>Quando os pais são parentes, a árvore "dobra": o mesmo ancestral '
             f'ocupa várias posições. Entre as {len(collapse)} pessoas do catálogo '
             f'com pelo menos 20 posições de ancestral conhecidas em seis gerações, '
             f'<strong>{with_repeat} têm ancestral repetido</strong> — a árvore delas '
             'tem menos pessoas do que posições.</p>')
    if collapse:
        repeat, slots, distinct, who = collapse[0]
        body += (f'<p>O caso mais forte do catálogo público é o de '
                 f'{person_link(who)}: {slots} posições de ancestral conhecidas em '
                 f'seis gerações, ocupadas por apenas {distinct} pessoas distintas. '
                 f'São {repeat} repetições — os mesmos avós e bisavós voltando por '
                 'caminhos diferentes.</p>')

    body += '<h2>Os sobrenomes que se repetem</h2>'
    body += ('<p>Contando o último nome de cada ficha, na grafia registrada, os '
             'sobrenomes mais frequentes do acervo são estes. Sousa e Souza aparecem '
             'separados porque a grafia variava de livro para livro — na prática, é '
             'a mesma família de nomes.</p>')
    body += bar_rows(top_surnames)
    body += '<p><a href="/sobrenomes/">Ver todos os sobrenomes</a></p>'

    body += '<h2>Homônimos: o mesmo nome, pessoas diferentes</h2>'
    body += (f'<p><strong>{len(homonyms)} nomes</strong> se repetem no catálogo, '
             f'envolvendo <strong>{hom_people} pessoas</strong>. Os campeões: '
             + ', '.join(f'{esc(n)} ({c} pessoas)' for n, c in homonyms[:5])
             + '. É por isso que nome sozinho não identifica ninguém aqui: cada ficha '
               'tem identificador próprio, e a distinção se faz por filiação, datas e '
               'lugares — nunca pelo nome.</p>')

    body += '<h2>De onde vieram</h2>'
    body += ('<p>Lugares de nascimento mais frequentes no catálogo. Barbalha domina, '
             'mas a história começa antes e fora: Sousa, na Paraíba, Portugal e até '
             'Briatico, na Itália, aparecem nas fichas.</p>')
    body += bar_rows(top_born)
    body += '<p><a href="/lugares/">Ver todos os lugares</a> · <a href="/origens/">Origens e linha do tempo</a></p>'

    if desc_reinaldo:
        body += '<h2>O tamanho de um ramo</h2>'
        body += (f'<p>O Capitão Reinaldo Alves de Sousa, ponto de partida desta '
                 f'pesquisa, tem <strong>{fmt(desc_reinaldo)} descendentes</strong> '
                 'identificados no catálogo público — só os falecidos e documentados. '
                 'Com os vivos e os ramos ainda não ligados, a descendência real é '
                 'bem maior.</p>')

    body += ('<p class="seo-note">Estes números descrevem o catálogo público, não a '
             'população de Barbalha. Eles mudam a cada atualização, conforme novas '
             'fontes ligam — ou desligam — pessoas. A conta é refeita do catálogo, '
             'nunca digitada à mão.</p>')
    body += ('<p><a class="seo-button" href="/#parentesco">Investigar um parentesco</a> '
             '<a class="seo-button" href="/fontes-do-cariri/">Fontes do Cariri</a></p>')
    page('endogamia-em-numeros/', 'Endogamia em números',
         'Casais parentes, ancestrais repetidos, sobrenomes e homônimos contados '
         'do catálogo público do Endogamia Barbalhense.', body)
