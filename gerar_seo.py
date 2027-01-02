#!/usr/bin/env python3
"""Gera páginas HTML estáticas e sitemap somente a partir do catálogo público.
Não lê o GEDCOM mestre, o livro privado, nem publica IDs não elegíveis.
"""
import datetime, html, json, re, unicodedata
from pathlib import Path
from urllib.parse import quote
from xml.sax.saxutils import escape as xml_escape
from blog_editorial import load_posts, render_blog
from conteudo_assinatura import bar_rows, catalog_stats, fmt, locality_of, render_extra, surname_of
from collections import Counter
from email.utils import format_datetime

BASE=Path(__file__).resolve().parent
ORIGIN='https://endogamiabarbalhense.com.br'
MANIFEST='seo-manifest.json'
FAMILIES={
 'alves-de-sousa':('Alves de Sousa',r'\balves\s+(?:de\s+)?sou[sz]a\b'),
 'viardo':('Viardo',r'\bviardo\b'),
 'saraiva':('Saraiva',r'\bsaraiva\b'),
 'vidal-de-lima':('Vidal de Lima',r'\bvidal\s+(?:de\s+)?lima\b'),
 'machado':('Machado',r'\bmachado\b'),
 'wakatsuki':('Wakatsuki',r'\bwakatsuki\b'),
 'queiroz':('Queiroz e Queirós',r'\bqueir(?:oz|os)\b'),
 'silva-caldas':('Silva Caldas',r'\bsilva\s+(?:de\s+)?caldas\b'),
}
CHAPTERS=[
 ('I','Pais e irmãos','Uma introdução aos vínculos mais próximos, de onde parte a investigação familiar. Esta seção não enumera pessoas vivas.',[]),
 ('II','Avós, tios e primos paternos','O ramo paterno se organiza a partir dos avós e das relações documentadas que os ligam às gerações anteriores.',['GDWY-K2Q','GDWY-DGN']),
 ('III','Avós, tios e primos maternos','O ramo materno reúne as conexões com as famílias de Barbalha registradas na pesquisa.',['GDWY-KS2']),
 ('IV','Bisavós e tios-avós paternos','A pesquisa dos bisavós paternos permite remontar às raízes familiares do século XIX.',['GDK3-L4Q']),
 ('V','Bisavós e tios-avós maternos','Os registros deste ramo ajudam a compreender a ligação das famílias Saraiva e Sousa.',['GDWY-L7B','GDWY-F1L']),
 ('VI','Trisavós e tios-bisavós paternos','Os registros mais antigos requerem comparação cuidadosa de nomes, datas, lugares e fontes. Consulte a árvore para aprofundar o ramo.',[]),
 ('VII','Trisavós e tios-bisavós maternos','As linhagens deste ramo revelam relações familiares documentadas entre os Sousa e Saraiva.',['GDCS-7TJ','KLQW-QQ2']),
]
FEATURED=['0','G6ML-4LZ','GDLM-86C','G6MD-VQH','GDCS-D1D']+[i for _,_,_,ids in CHAPTERS for i in ids]
ARTICLES={
 'homonimos-na-genealogia-desafios-e-dicas-para-identificacao-precisa/':(
 'Homônimos na genealogia: como identificar pessoas com o mesmo nome',
 'Aprenda a distinguir homônimos em registros históricos e evitar vínculos genealógicos incorretos.',
 '''<p>Na pesquisa de família, encontrar duas pessoas com nomes iguais é comum. Homônimos são pessoas diferentes que compartilham um nome; isso não demonstra parentesco nem significa que sejam o mesmo indivíduo. Em registros antigos do Cariri, a repetição de sobrenomes e prenomes exige cuidado adicional.</p><h2>Como distinguir homônimos?</h2><ol><li>Compare filiação, cônjuges e outras relações, não apenas o nome.</li><li>Verifique datas, freguesias, localidades e a sequência cronológica dos acontecimentos.</li><li>Considere variações de grafia, como Sousa e Souza, sem presumir que sejam prova de identidade.</li><li>Compare o registro original com outras fontes independentes e anote eventuais contradições.</li><li>Se a evidência não bastar, mantenha os registros separados e sinalize a dúvida.</li></ol><h2>O que é um filho homônimo?</h2><p>A expressão pode indicar um filho cujo nome coincide com o do pai, da mãe ou de outro familiar. Por si só, a coincidência não confirma identidade, filiação ou parentesco. Verifique quem aparece como pai e mãe no assento.</p><h2>Como aplicar no Endogamia Barbalhense</h2><p>Na árvore, cada ficha possui um identificador estável. Compare as relações documentadas e consulte as fontes antes de considerar duas fichas equivalentes. Uma fusão precipitada pode alterar todos os ramos de descendência.</p>'''),
 'endogamia-significado-historia-e-implicacoes-geneticas/':(
 'O que é endogamia? Significado e história na genealogia',
 'Entenda o conceito de endogamia, suas diferenças em relação à consanguinidade e seu papel na história familiar.',
 '''<p>Endogamia é a prática ou tendência de formar uniões dentro de um grupo social, cultural, religioso ou geográfico. Em estudos genealógicos, ela pode explicar por que determinadas famílias aparecem repetidamente em uma árvore.</p><h2>Endogamia e consanguinidade são a mesma coisa?</h2><p>Não. A endogamia diz respeito ao grupo em que as uniões ocorrem. A consanguinidade se refere a parentesco biológico. Uma união dentro de uma comunidade não prova, por si só, que os cônjuges sejam parentes próximos.</p><h2>Como o fenômeno aparece na árvore?</h2><p>Quando dois ramos compartilham ascendentes, uma pessoa pode aparecer em posições diferentes na árvore. A pesquisa documental permite investigar a conexão, mas não se deve deduzir parentesco apenas pelo sobrenome.</p><h2>História familiar de Barbalha e do Cariri</h2><p>O Endogamia Barbalhense investiga os vínculos entre linhagens documentadas em Barbalha e no Cariri. O objetivo é compreender as conexões familiares ao longo das gerações, distinguindo fatos registrados de hipóteses de pesquisa.</p><h2>O significado genético</h2><p>A existência de antepassados compartilhados em um catálogo não é suficiente para concluir riscos genéticos individuais. A árvore histórica não se destina a avaliações de saúde.</p>'''),
 'numeracao-de-sosa-stradonitz/':(
 'Numeração de Sosa-Stradonitz: como organizar os antepassados',
 'Aprenda a numeração genealógica utilizada nas árvores de ascendência.',
 '''<p>O sistema Sosa-Stradonitz atribui números aos antepassados de uma pessoa de referência. A pessoa inicial recebe o número 1; seu pai recebe 2 e sua mãe, 3. Para uma pessoa de número n, o pai recebe 2n e a mãe, 2n + 1.</p><h2>Exemplo de três gerações</h2><ul><li>1: pessoa de referência.</li><li>2 e 3: pai e mãe.</li><li>4 e 5: avós paternos.</li><li>6 e 7: avós maternos.</li><li>8 a 15: bisavós.</li></ul><p>Se um antepassado ocupa mais de uma posição na árvore, pode aparecer com vários números. A numeração indica a posição no caminho de ascendência, não um identificador único da pessoa.</p><p>O Atlas permite explorar a ascendência em formato de leque, facilitando a leitura dos diferentes ramos.</p>'''),
 'genealogia-explorando-as-raizes-e-historias-familiares/':(
 'Genealogia: como começar a pesquisar suas raízes familiares',
 'Um guia para começar uma pesquisa genealógica com nomes, fontes e registros históricos.',
 '''<p>Comece pelas informações familiares que você pode verificar: nomes, locais, datas aproximadas e relatos. Registre a origem de cada informação e distinga documentos de lembranças orais.</p><h2>Da família aos documentos</h2><ol><li>Organize os nomes conhecidos, respeitando a privacidade de pessoas vivas.</li><li>Procure registros de batismo, casamento e óbito, além de registros civis.</li><li>Compare os documentos antes de identificar parentescos ou homônimos.</li><li>Guarde as referências de livro, folha, instituição e data de consulta.</li></ol><h2>Pesquise a história de Barbalha</h2><p>Se você tem antepassados no Cariri, comece pela pesquisa do nome de um ascendente falecido, consulte a ficha e explore os vínculos conhecidos na árvore.</p>'''),
}

def esc(x):return html.escape(str(x or ''),quote=True)
def norm(s):return ''.join(c for c in unicodedata.normalize('NFD',str(s).lower()) if unicodedata.category(c)!='Mn')
def eligible(p,year):
    return bool(p.get('name') and p.get('name')!='Pessoa protegida' and p.get('isLiving') is False and p.get('deathRecorded') is True)
def years(p):
    b=p.get('birthYear');d=p.get('deathYear')
    return f'{b}–{d}' if b and d else f'nasc. {b}' if b else f'fal. {d}' if d else ''
MONTHS={'JAN':1,'FEB':2,'MAR':3,'APR':4,'MAY':5,'JUN':6,'JUL':7,'AUG':8,'SEP':9,'OCT':10,'NOV':11,'DEC':12,
 'janeiro':1,'fevereiro':2,'março':3,'marco':3,'abril':4,'maio':5,'junho':6,'julho':7,'agosto':8,
 'setembro':9,'outubro':10,'novembro':11,'dezembro':12,
 'january':1,'february':2,'march':3,'april':4,'june':6,'july':7,'august':8,'september':9,'october':10,'november':11,'december':12}
MONTH_PT=['','janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro']

def esc(x):return html.escape(str(x or ''),quote=True)
def norm(s):return ''.join(c for c in unicodedata.normalize('NFD',str(s).lower()) if unicodedata.category(c)!='Mn')
def eligible(p):return bool(p.get('name') and p.get('name')!='Pessoa protegida' and p.get('isLiving') is False and p.get('deathRecorded') is True)
def year_of(p,key):
    if p.get(key+'Year'):return p[key+'Year']
    m=re.search(r'\b(1\d{3}|20\d{2})\b',str(p.get(key+'Date') or ''))
    return int(m[1]) if m else None
def years(p):
    b=year_of(p,'birth');d=year_of(p,'death')
    return f'{b}–{d}' if b and d else f'nasc. {b}' if b else f'fal. {d}' if d else ''
def slugify(name):
    s=re.sub(r'[^a-z0-9]+','-',norm(name)).strip('-')
    return s or 'pessoa'
def assign_slugs(people,previous=None):
    # Endereço já publicado não muda. Quem entra ganha slug legível com ano;
    # colisão resolve com o ID, sempre igual entre execuções.
    slugs={}
    taken=set()
    for i,slug in (previous or {}).items():
        if i in people and slug not in taken:
            slugs[i]=slug; taken.add(slug)
    bases={}
    for i,p in people.items():
        if i in slugs: continue
        base=slugify(p['name'])
        if base=='pessoa':base='pessoa-'+slugify(i)
        base+=(f"-{p['birthYear']}" if p.get('birthYear') else '')
        bases.setdefault(base,[]).append(i)
    for base,ids in bases.items():
        for i in sorted(ids):
            cand=base
            if cand in taken:
                cand=base+'-'+slugify(i)
                k=2
                while cand in taken: cand=f'{base}-{slugify(i)}-{k}';k+=1
            slugs[i]=cand; taken.add(cand)
    assert len(set(slugs.values()))==len(slugs)
    return slugs

def parse_date(value):
    """Devolve (texto em português, ISO ou None). Sem inventar precisão."""
    v=str(value or '').strip().strip('()').strip()
    if not v:return ('',None)
    low=v.lower().rstrip('.')
    qual=''
    m=re.match(r'^(abt|est|cal|about|aproximadamente|aproxima|cerca de|c\.)\s+',low)
    if m: qual='aproximadamente '; v=v[m.end():]; low=v.lower()
    m=re.match(r'^(bef|before|antes de|antes)\s+',low)
    if m: qual='antes de '; v=v[m.end():]; low=v.lower()
    m=re.match(r'^(aft|after|depois de|após|apos)\s+',low)
    if m: qual='depois de '; v=v[m.end():]; low=v.lower()
    m=re.match(r'^(?:bet\s+(\d{3,4})\s+and|de\s+(\d{3,4})\s+a)\s+(\d{3,4})$',low)
    if m:return (f'entre {m[1] or m[2]} e {m[3]}',None)
    m=re.match(r'^início da década de (\d{3,4})$',low)
    if m:return (f'início da década de {m[1]}',None)
    def iso(y,mo=None,d=None):
        if qual:return None
        if d:return f'{int(y):04d}-{mo:02d}-{int(d):02d}'
        if mo:return f'{int(y):04d}-{mo:02d}'
        return f'{int(y):04d}'
    m=re.match(r'^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{3,4})$',v)
    if m and (m[2].upper() in MONTHS or m[2].lower() in MONTHS):
        mo=MONTHS.get(m[2].upper()) or MONTHS[m[2].lower()]
        return (f'{qual}{int(m[1])} de {MONTH_PT[mo]} de {m[3]}',iso(m[3],mo,m[1]))
    m=re.match(r'^(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{3,4})$',low)
    if m and m[2] in MONTHS:
        mo=MONTHS[m[2]]
        return (f'{qual}{int(m[1])} de {MONTH_PT[mo]} de {m[3]}',iso(m[3],mo,m[1]))
    m=re.match(r'^([A-Za-z]{3,9})\s+(\d{3,4})$',v)
    if m and (m[1].upper() in MONTHS or m[1].lower() in MONTHS):
        mo=MONTHS.get(m[1].upper()) or MONTHS[m[1].lower()]
        return (f'{qual}{MONTH_PT[mo]} de {m[2]}',iso(m[2],mo))
    m=re.match(r'^([a-zç]+)\s+de\s+(\d{3,4})$',low)
    if m and m[1] in MONTHS:
        mo=MONTHS[m[1]]
        return (f'{qual}{MONTH_PT[mo]} de {m[2]}',iso(m[2],mo))
    m=re.match(r'^(\d{3,4})$',v)
    if m:return (f'{qual}{m[1]}',iso(m[1]))
    return (v,None)

def card(url,title,desc):
    return f'<a class="seo-card" href="{esc(url)}"><strong>{esc(title)}</strong><small>{esc(desc)}</small></a>'
def url_atlas(i):return '/arvore.html#pessoa='+quote(i,safe='-')
def parse_bios(text):
    headers=list(re.finditer(r'^##[ \t]+ID:[ \t]*(\S+)[ \t]*$',text,re.M|re.I))
    return {m[1]:text[m.end():headers[n+1].start() if n+1<len(headers) else len(text)].strip() for n,m in enumerate(headers)}
def markdown_safe(text):
    # Escapa HTML arbitrário; mantém a apresentação e o texto editorial aprovado.
    output=[]
    for block in re.split(r'\n\s*\n',text.strip()):
        s=block.strip()
        if not s:continue
        if s.startswith('<!--'):continue
        if s.startswith('#'):
            output.append('<h2>'+esc(s.lstrip('# ').strip())+'</h2>');continue
        s=s.replace('**','').replace('*','').lstrip('> ')
        output.append('<p>'+esc(s).replace('\n','<br>')+'</p>')
    return ''.join(output)


# Posições de ascendência do livro; repetições Sosa não são duplicatas de pessoa.
SOSA_POSITIONS=[4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,36,37,38,39,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,96,97,98,99,100,101,102,103,104,105,106,107,112,113,114,115,124,125,126,127]
SOSA_REPEAT={28:26, 29:27, 52:48, 53:57, 56:48, 58:54, 59:55, 96:36, 97:37, 104:36, 105:37, 112:36, 113:37, 124:48, 125:57}
SOSA_GENERATIONS=["Ponto de partida","Pais","Avós","Bisavós","Trisavós","Tataravós","Pentavós"]
def render_sosa(people):
    by={}
    for p in people.values():
        book=str(p.get('bookId') or '')
        if re.fullmatch(r'[0-9]+',book):
            by.setdefault(int(book),[]).append(p)
    slots={}
    for n in SOSA_POSITIONS:
        candidates=by.get(SOSA_REPEAT.get(n,n),[])
        if len(candidates)==1:slots[n]=candidates[0]
    conflicts=set()
    for n,p in slots.items():
        child=slots.get(n//2)
        if child:
            linked=child.get('motherId' if n%2 else 'fatherId')
            if linked and linked!=p['id']:conflicts.add(n)
    def node(n):
        p=slots.get(n)
        relation=f'<small class="sosa-relation">{"Mãe" if n%2 else "Pai"} de nº {n//2}</small>' if n>1 else ''
        start=f'<div class="sosa-card{" sosa-private" if n<4 else ""}{" sosa-review" if n in conflicts else ""}"><span class="sosa-number">Nº {n}</span>'+relation
        if n<4:return start+'<strong>'+['','Pessoa de referência','Pai','Mãe'][n]+'</strong><small>Identidade reservada</small></div>'
        if not p:return start+'<strong>Sem ficha pública</strong></div>'
        name=esc(p['name']);date=esc(years(p))
        content='<strong>'+name+'</strong><small>Vínculo em revisão</small>' if n in conflicts else '<a href="'+url_atlas(p['id'])+'"><strong>'+name+'</strong></a>'+('<small>'+date+'</small>' if date else '')
        if n in SOSA_REPEAT:content+=f'<small>Também nº {SOSA_REPEAT[n]}</small>'
        return start+content+'</div>'
    body="<p class=\"seo-kicker\">Endogamia Barbalhense · Ascendência direta</p><h1>Minha árvore genealógica</h1><p class=\"seo-lede\">Ascendentes diretos da pesquisa familiar, organizados por geração e pela numeração Sosa-Stradonitz.</p><p>Esta árvore mostra a linhagem que deu origem à pesquisa, não uma árvore de todos os parentes. Se reconhecer um antepassado, abra a ficha para conhecer a família e investigue a conexão com a sua própria linhagem.</p><div class=\"sosa-help\"><strong>Como ler a árvore</strong><p>O nº 1 é a pessoa de referência. O pai de uma pessoa de nº n tem o número 2n; a mãe, 2n + 1. Um mesmo ancestral pode ocupar várias posições. As três primeiras posições são reservadas.</p></div>"+'<div class="sosa-tree">'
    for g,label in enumerate(SOSA_GENERATIONS):
        a=2**g;b=a*2-1
        heading=label+' · '+('nº '+str(a) if a==b else f'nº {a}–{b}')
        inner=f'<div class="sosa-level sosa-g{g}">'+''.join(node(n) for n in range(a,b+1))+'</div>'
        if g<3:body+='<section class="sosa-generation"><h2>'+heading+'</h2>'+inner+'</section>'
        else:
            count=sum(a<=n<=b for n in slots)
            body+=f'<details class="sosa-generation" id="sosa-{g}"'+(' open' if g==3 else '')+f'><summary>{heading} <small>{count} registros públicos</small></summary>'+inner+'</details>'
    return body+'</div>'+"<p class=\"seo-note\">Apenas fichas elegíveis do catálogo público são exibidas. Uma posição sem ficha pode corresponder a um registro protegido, ausente ou ainda não confirmado. Divergências de filiação entre a numeração do livro e o catálogo são sinalizadas, sem fusão automática.</p><p><a class=\"seo-button\" href=\"/#parentesco\">Investigar um parentesco</a> <a class=\"seo-button\" href=\"/arvore.html\">Pesquisar um antepassado</a></p>"

def ficha_seal(p,people):
    """Selo de completude declarada: conta 6 campos do catálogo público.
    Não é selo de fonte: o catálogo não traz fonte por fato."""
    checks=[('data de nascimento',bool(p.get('birthDate'))),
            ('local de nascimento',bool(p.get('birthPlace'))),
            ('data de falecimento',bool(p.get('deathDate'))),
            ('local de falecimento',bool(p.get('deathPlace'))),
            ('pai identificado',p.get('fatherId') in people),
            ('mãe identificada',p.get('motherId') in people)]
    score=sum(ok for _,ok in checks)
    label='Ficha completa' if score>=5 else 'Ficha parcial' if score>=3 else 'Ficha em construção'
    return label,score,checks

def generate(db,bio_text,gallery,template,base=BASE,post_overrides=None):
    year=datetime.date.today().year
    people={str(i):p for i,p in db.get('individuals',{}).items() if re.fullmatch(r'[A-Za-z0-9-]+',str(i)) and eligible(p)}
    if '0' not in people:raise ValueError('Catálogo público sem registro elegível do Capitão Reinaldo.')
    aliases=db.get('legacyIds',{})
    bios={aliases.get(i,i):b for i,b in parse_bios(bio_text).items() if b and aliases.get(i,i) in people}
    previous_slugs={}
    slugs_file=Path(base)/'data/pessoas-slugs.json'
    if slugs_file.is_file():
        try: previous_slugs=json.loads(slugs_file.read_text(encoding='utf-8'))
        except Exception: previous_slugs={}
    slugs=assign_slugs(people,previous_slugs)
    stats=catalog_stats(people)
    # Nome vazio ou só pontuação no catálogo (ex.: '.') vira 'Nome não registrado'
    # na exibição pública. O dado de origem e o endereço atual não mudam:
    # os slugs já foram calculados acima, a partir do nome original.
    people={i:(dict(p,name='Nome não registrado') if not any(c.isalpha() for c in str(p.get('name') or '')) else p) for i,p in people.items()}
    surname_pages={sn:sorted(ids,key=lambda i:(norm(people[i]['name']),i)) for sn,ids in stats['surnames'].items() if len(ids)>=10}
    place_pages={loc:sorted(stats['born'][loc]|stats['died'][loc],key=lambda i:(norm(people[i]['name']),i)) for loc in set(stats['born'])|set(stats['died']) if len(stats['born'][loc]|stats['died'][loc])>=10}
    lastmod=str(db.get('meta',{}).get('generatedAt') or datetime.date.today().isoformat())[:10]
    def url_person(i):return '/pessoas/'+slugs[i]+'/'
    files={};canon=['','arvore.html','galeria.html','ramo-do-autor/','dossies/']
    def page(path,title,desc,body,blog='',image='',jsonld=None):
        assert path.endswith('/') or path.endswith('.html')
        url=ORIGIN+'/'+path
        filename=path+'index.html' if path.endswith('/') else path
        s=template.replace('@@TITLE@@',esc(title+' | Endogamia Barbalhense')).replace('@@DESC@@',esc(desc)).replace('@@CANON@@',esc(url)).replace('@@BODY@@',body)
        if blog:
            s=s.replace('<body class="memorial-editorial">','<body class="memorial-editorial eb-blog">')
            s=s.replace('</head>','<link rel="alternate" type="application/rss+xml" title="Entre gerações" href="/blog/rss.xml"><link rel="stylesheet" href="/blog/blog.css?v=1"></head>')
            s=s.replace('</body>','<script src="/blog/blog.js?v=1"></script></body>')
            if blog=='article':s=s.replace('property="og:type" content="website"','property="og:type" content="article"')
            if image:s=s.replace('property="og:image" content="https://endogamiabarbalhense.com.br/images/brasao-sousa-transparente.webp"','property="og:image" content="'+esc(ORIGIN+image)+'"')
        if image and not blog:
            s=s.replace('property="og:image" content="https://endogamiabarbalhense.com.br/images/brasao-sousa-transparente.webp"','property="og:image" content="'+esc(ORIGIN+image)+'"')
            s=s.replace('property="og:type" content="website"','property="og:type" content="profile"')
            s=s.replace('</head>','<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="'+esc(ORIGIN+image)+'"></head>')
        if jsonld is not None:
            s=s.replace('</head>','<script type="application/ld+json">'+json.dumps(jsonld,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')+'</script></head>')
        if '@@' in s:raise ValueError('Marcador de template não resolvido.')
        files[filename]=s.encode('utf-8');canon.append(path)
    def redirect(path,target):
        assert target.startswith('/')
        files[path+'index.html']=f'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Página transferida | Endogamia Barbalhense</title><link rel="canonical" href="{esc(ORIGIN+target)}"><meta http-equiv="refresh" content="0; url={esc(target)}"></head><body><p>Esta página mudou de endereço. <a href="{esc(target)}">Acessar conteúdo</a>.</p></body></html>'.encode()
    def person_link(i):
        if i not in people:return ''
        p=people[i];name=esc(p['name']);date=esc(years(p))
        return f'<a href="{url_person(i)}">{name}</a>'+(' · '+date if date else '')
    def person_card(i):
        p=people[i];return card(url_person(i),p['name'],years(p) or 'Ficha histórica')
    def grid(items):return '<div class="seo-grid">'+''.join(items)+'</div>'
    def note():return '<p class="seo-note">O recorte público omite pessoas protegidas e relações não publicadas. A ausência de um nome não comprova ausência de parentesco. Consulte os documentos originais.</p>'
    def intro(title,desc):return '<p class="seo-kicker">Endogamia Barbalhense · Acervo editorial</p><h1>'+esc(title)+'</h1><p class="seo-lede">'+esc(desc)+'</p>'
    # Índice por letra: a lista inteira numa página só pesava demais.
    ordered=sorted(people,key=lambda i:(norm(people[i]['name']),i))
    groups={}
    for i in ordered:
        initial=norm(people[i]['name'])[:1].upper()
        if not initial.isalpha():initial='Outros'
        groups.setdefault(initial,[]).append(i)
    letters=sorted(groups,key=lambda x:(x=='Outros',x))
    directory=f'<p><strong>{len(ordered):,} pessoas com falecimento registrado</strong> no catálogo público atualizado em {lastmod}. Cada nome tem página própria; procure pelo nome na Árvore ou percorra a lista por letra. Meu acervo de pesquisa é maior: pessoas vivas e registros protegidos ficam fora daqui.</p>'.replace(',','.')+'<p><a class="seo-button" href="/arvore.html">Pesquisar na Árvore</a></p>'
    directory+=grid([card('/pessoas/letra-'+l.lower()+'/',l,f'{len(groups[l])} pessoas') for l in letters])
    page('pessoas/','Pessoas e fichas históricas','Lista de todas as pessoas falecidas no acervo genealógico do Endogamia Barbalhense, por letra.',intro('Pessoas e fichas históricas','Catálogo público completo, uma página para cada pessoa.')+directory+note())
    for l in letters:
        ids=groups[l]
        body=intro(f'Pessoas — {l}',f'{len(ids)} pessoas do acervo cujo nome começa com {l}.')
        body+='<p>'+ ' · '.join('<a href="/pessoas/letra-'+x.lower()+'/">'+esc(x)+'</a>' for x in letters)+'</p>'
        body+=grid([person_card(i) for i in ids])+note()
        page('pessoas/letra-'+l.lower()+'/',f'Pessoas — {l}',f'Pessoas do acervo genealógico do Endogamia Barbalhense com nome começando por {l}.',body)
    # Uma página para cada pessoa do catálogo público.
    for i in ordered:
        p=people[i];name=p['name'];date=years(p)
        title='Capitão Reinaldo Alves de Sousa' if i=='0' else name
        desc=f'{title}'+(f' ({date})' if date else '')+' — ficha histórica do acervo genealógico de Barbalha e do Cariri.'
        body=intro(title,desc)
        # Keep the full archive photograph; a person-specific crop is only used on the profile.
        def resolves(value):return aliases.get(str(value),str(value))
        relevant=[g for g in gallery if i in [resolves(v) for v in g.get('ids',[])]]
        portrait_file=next((v['file'] for g in relevant for key,v in g.get('portraits',{}).items()
                            if resolves(key)==i and isinstance(v,dict) and re.fullmatch(r'retrato-[A-Z0-9-]+\.webp',str(v.get('file','')))),None)
        if not portrait_file:
            portrait_file=next((g['file'] for g in relevant if g.get('portrait') is True and re.fullmatch(r'[^/\\]+\.(?:webp|jpe?g|png|avif)',str(g.get('file','')),re.I)),None)
        if portrait_file:
            body+=f'<figure><img class="seo-photo" src="/galeria/{quote(portrait_file)}" alt="{esc(title)}" loading="lazy"><figcaption>Acervo fotográfico · <a href="/galeria.html">Galeria</a></figcaption></figure>'
        if i in bios:body+='<article id="biografia">'+markdown_safe(bios[i])+'</article>'
        birth_text,birth_iso=parse_date(p.get('birthDate') or (str(p['birthYear']) if p.get('birthYear') else ''))
        death_text,death_iso=parse_date(p.get('deathDate') or (str(p['deathYear']) if p.get('deathYear') else ''))
        body+='<h2>Registro histórico</h2><dl>'
        rows=[('Nome',name),('ID',i)]
        if p.get('alternateNames'):rows.append(('Também registrado como',', '.join(p['alternateNames'])))
        rows+=[('Nascimento',birth_text),('Local de nascimento',p.get('birthPlace')),('Falecimento',death_text),('Local de falecimento',p.get('deathPlace'))]
        for label,value in rows:
            if value:body+=f'<dt><strong>{esc(label)}</strong></dt><dd>{esc(value)}</dd>'
        body+='</dl>'
        for label,ids in [('Pais',[p.get('fatherId'),p.get('motherId')]),('Cônjuges',p.get('spouseIds',[])),('Filhos no catálogo histórico',p.get('childrenIds',[]))]:
            links=[person_link(j) for j in ids if j in people]
            if links:body+=f'<h2>{label}</h2><ul class="seo-list">'+''.join('<li>'+x+'</li>' for x in links)+'</ul>'
        # Como sei disso: completude declarada, sem fingir fonte por fato.
        seal,score,checks=ficha_seal(p,people)
        have=[label for label,ok in checks if ok]
        missing=[label for label,ok in checks if not ok]
        body+='<h2>Como sei disso</h2>'
        body+=f'<p><span class="seo-seal">{seal}</span> {score} de 6 campos principais preenchidos no catálogo público: '+(', '.join(have) if have else 'nenhum ainda')+'.</p>'
        if missing:
            body+='<p>Ainda falta: '+', '.join(missing)+'.</p>'
        # Gancho para fontes: se o catálogo um dia trouxer p['sources'], elas aparecem aqui.
        sources=p.get('sources') or []
        if sources:
            body+='<p>Fontes registradas para esta ficha:</p><ul class="seo-list">'+''.join('<li>'+esc(s)+'</li>' for s in sources)+'</ul>'
        else:
            body+='<p>O catálogo público ainda não traz a fonte de cada fato desta ficha — as fontes ficam na minha pesquisa e entram aqui conforme eu as publico. O selo acima mede completude da ficha, não prova documental. Veja o critério na <a href="/metodologia.html">metodologia</a> e os tipos de fonte em <a href="/fontes-do-cariri/">Fontes do Cariri</a>.</p>'
        if i in bios:
            body+='<p>Há um <a href="#biografia">texto biográfico</a> sobre esta pessoa nesta página, escrito a partir do acervo.</p>'
        if p.get('familySearchId'):
            body+=f'<p><a href="https://www.familysearch.org/tree/person/details/{quote(str(p["familySearchId"]),safe="-")}" target="_blank" rel="noopener noreferrer">Ver no FamilySearch</a> — o perfil correspondente na árvore colaborativa, onde parte dos registros pode ser conferida.</p>'
        wa_text=quote(f'Olá, João! Quero sugerir uma correção na ficha de {name} (ID {i}) no Endogamia Barbalhense. A correção é: ___ . A fonte é: ___',safe='')
        body+=f'<p>Encontrou erro ou tem documento que completa esta ficha? <a href="https://wa.me/5511996495465?text={wa_text}" target="_blank" rel="noopener noreferrer">Sugerir correção</a> — me diga a fonte, que é ela que faz a correção entrar.</p>'
        explore=[]
        sn=surname_of(name)
        if sn in surname_pages: explore.append(f'<a href="/sobrenomes/{slugify(sn)}/">Outras pessoas {esc(sn)} no acervo</a>')
        for loc in dict.fromkeys([locality_of(p.get('birthPlace')),locality_of(p.get('deathPlace'))]):
            if loc in place_pages: explore.append(f'<a href="/lugares/{slugify(loc)}/">Pessoas ligadas a {esc(loc)}</a>')
        if explore: body+='<h2>Continue explorando</h2><p>'+' · '.join(explore)+'</p>'
        body+=f'<p><a class="seo-button" href="{url_atlas(i)}">Abrir ficha e árvore no Atlas</a></p>'+note()  # o botão Como citar e o ID visível entram pela navegação do portal
        def ref(j):
            return {'@type':'Person','name':people[j]['name'],'url':ORIGIN+url_person(j)}
        ld={'@context':'https://schema.org','@type':'Person','name':name,'url':ORIGIN+url_person(i)}
        if p.get('alternateNames'):ld['alternateName']=list(p['alternateNames'])
        if birth_iso:ld['birthDate']=birth_iso
        if death_iso:ld['deathDate']=death_iso
        if p.get('birthPlace'):ld['birthPlace']={'@type':'Place','name':p['birthPlace']}
        if p.get('deathPlace'):ld['deathPlace']={'@type':'Place','name':p['deathPlace']}
        if portrait_file:ld['image']=ORIGIN+'/galeria/'+quote(portrait_file)
        parents=[ref(j) for j in [p.get('fatherId'),p.get('motherId')] if j in people]
        if parents:ld['parent']=parents
        spouses=[ref(j) for j in p.get('spouseIds',[]) if j in people]
        if spouses:ld['spouse']=spouses
        children=[ref(j) for j in p.get('childrenIds',[]) if j in people]
        if children:ld['children']=children
        if p.get('familySearchId'):
            ld['sameAs']=['https://www.familysearch.org/tree/person/details/'+quote(str(p['familySearchId']),safe='-')]
        page(url_person(i).lstrip('/'),title,desc,body,jsonld=ld,image=('/galeria/'+quote(portrait_file)) if portrait_file else '')
        # API estática: só o que já é público nesta página, em JSON.
        def api_ref(j):
            return {'id':j,'name':people[j]['name'],'slug':slugs[j],'url':ORIGIN+url_person(j)} if j in people else None
        api={'id':i,'slug':slugs[i],'name':name,'alternateNames':list(p.get('alternateNames') or []),
             'sex':p.get('sex') or None,'birthDate':birth_text or None,'birthYear':year_of(p,'birth'),
             'birthPlace':p.get('birthPlace') or None,'deathDate':death_text or None,
             'deathYear':year_of(p,'death'),'deathPlace':p.get('deathPlace') or None,
             'father':api_ref(p.get('fatherId')),'mother':api_ref(p.get('motherId')),
             'spouses':[api_ref(j) for j in p.get('spouseIds',[]) if j in people],
             'children':[api_ref(j) for j in p.get('childrenIds',[]) if j in people],
             'familySearchId':p.get('familySearchId') or None,
             'photo':(ORIGIN+'/galeria/'+quote(portrait_file)) if portrait_file else None,
             'url':ORIGIN+url_person(i),'catalogVersion':lastmod,'license':'CC BY 4.0 — cite Endogamia Barbalhense'}
        files['api/pessoas/'+slugs[i]+'.json']=(json.dumps(api,ensure_ascii=False,indent=1)+'\n').encode()
    # Endereços antigos por ID continuam funcionando, apontando para o slug.
    for i in sorted((set(FEATURED)|set(bios))&set(people)):
        redirect('pessoas/'+quote(i,safe='-')+'/',url_person(i))
    fcards=[]
    for slug,(name,pattern) in FAMILIES.items():
        ids=sorted([i for i,p in people.items() if re.search(pattern,norm(' '.join([p['name'],*p.get('alternateNames',[])])))],key=lambda i:(norm(people[i]['name']),i))
        url='familias/'+slug+'/'
        desc=f'Explore registros históricos com o sobrenome {name} no acervo público do Endogamia Barbalhense.'
        body=intro('Família '+name,desc)+f'<p>{len(ids)} registros públicos encontrados pela grafia do nome. Sobrenomes são pistas, não provas de parentesco.</p>'
        body+='<ul class="seo-list">'+''.join('<li>'+person_link(i)+'</li>' for i in ids)+'</ul>' if ids else '<p>Ainda não há registros públicos identificados com essa grafia no catálogo. A pesquisa continua.</p>'
        if slug=='viardo':
            body+='<h2>Memória fotográfica da família Viardo</h2><p>A pesquisa e o álbum histórico do projeto preservam a memória da família Viardo. As fotografias de Raimundo Francisco Viardo e de outros integrantes estão disponíveis no acervo fotográfico; os vínculos com o catálogo ainda precisam de confirmação.</p><p><a href="/galeria.html">Consultar os retratos do acervo →</a></p>'
        body+='<p><a href="/arvore.html">Investigue os vínculos no Atlas →</a></p>'+note()
        page(url,'Família '+name,desc,body);fcards.append(card('/'+url,'Família '+name,f'{len(ids)} registros públicos com esse sobrenome'))
    page('familias/','Famílias e linhagens','Pesquise sobrenomes e linhagens documentadas no portal genealógico.',intro('Famílias e linhagens','Explore os sobrenomes presentes na pesquisa familiar.')+f'<p>As contagens são do catálogo público atualizado em {lastmod}, com {len(people):,} pessoas com falecimento registrado. Meu acervo de pesquisa é maior: pessoas vivas e registros protegidos ficam fora daqui.</p>'.replace(',','.')+grid(fcards)+'<p><a href="/sobrenomes/">Sobrenomes mais frequentes</a> · <a href="/lugares/">Lugares do acervo</a> · <a href="/endogamia-em-numeros/">Endogamia em números</a></p>'+note())
    render_extra({'people':people,'page':page,'intro':intro,'card':card,'grid':grid,'note':note,'person_link':person_link,'slugify':slugify,'lastmod':lastmod,'stats':stats,'surname_pages':surname_pages,'place_pages':place_pages})
    render_blog(ARTICLES,base,page,files,post_overrides)
    # Perguntas frequentes: respostas curtas, ligando para as páginas que aprofundam.
    faq=[
     ('Meu avô era de Barbalha. Por onde começo?','Comece pelo que você já sabe: nome completo, nome da esposa, uma data aproximada, um sítio ou distrito. Procure esse nome na <a href="/arvore.html">Árvore</a> — a busca aceita nome parcial e sem acento. Se não encontrar, junte o que a família lembra e veja em <a href="/fontes-do-cariri/">Fontes do Cariri</a> quais registros procurar primeiro: batismo e casamento paroquial costumam ser a porta de entrada.'),
     ('O que é dispensa matrimonial?','Quando os noivos eram parentes, a Igreja exigia uma dispensa para o casamento acontecer. O processo dessa dispensa costuma dizer exatamente qual era o parentesco entre eles — por isso é uma das fontes mais ricas para quem pesquisa família no Cariri. Expliquei melhor em <a href="/fontes-do-cariri/">Fontes do Cariri</a>.'),
     ('Por que tantos homônimos?','Porque as famílias repetiam os mesmos nomes por gerações, e os sobrenomes circulavam entre poucos troncos. No catálogo público há dezenas de nomes repetidos — várias pessoas chamadas Maria Alves de Sousa, por exemplo. Nome igual não é pessoa igual: eu só junto duas fichas quando filiação, cônjuge, datas e lugares batem.'),
     ('O que significa endogamia aqui?','Significa que, por gerações, os casamentos aconteceram dentro de um círculo pequeno de famílias de Barbalha e do Cariri. Com o tempo, os mesmos antepassados aparecem em vários lugares da árvore. Contei isso com os números do próprio catálogo em <a href="/endogamia-em-numeros/">Endogamia em números</a>.'),
     ('Posso corrigir uma ficha?','Pode, e eu agradeço. Se você encontrou um erro ou tem um documento que muda uma data, um nome ou um vínculo, me mande pela seção <a href="/#colabore">Colabore</a> dizendo de onde veio a informação. Correção com fonte entra; sem fonte, fica anotada como pista até eu conferir.'),
     ('Por que as pessoas vivas não aparecem?','Por privacidade. O catálogo público só reúne pessoas com falecimento registrado; quem está vivo, ou não tem óbito comprovado, fica fora — inclusive os vínculos. Meu acervo de pesquisa é maior que o que está publicado aqui.'),
     ('Você faz a pesquisa para mim?','Faço. Além do acervo gratuito, trabalho com dossiês familiares documentados e sites de família sob encomenda. Está tudo explicado em <a href="/dossies/">Dossiês &amp; Sites Familiares</a>, sem compromisso para conversar.'),
    ]
    faq_body=intro('Perguntas frequentes','As dúvidas que mais chegam de quem procura a própria história em Barbalha e no Cariri.')
    for q,a in faq:
        faq_body+='<h2>'+esc(q)+'</h2><p>'+a+'</p>'
    faq_body+='<p>Não achou a sua dúvida? Veja a <a href="/metodologia.html">Metodologia e fontes</a> ou fale comigo pela seção <a href="/#colabore">Colabore</a>.</p>'+note()
    faq_ld={'@context':'https://schema.org','@type':'FAQPage','mainEntity':[{'@type':'Question','name':q,'acceptedAnswer':{'@type':'Answer','text':re.sub('<[^>]+>','',a)}} for q,a in faq]}
    page('perguntas-frequentes/','Perguntas frequentes','Dúvidas comuns de quem pesquisa genealogia em Barbalha e no Cariri: por onde começar, dispensas, homônimos, endogamia e correções.',faq_body,jsonld=faq_ld)
    # Neste dia: JSON leve derivado do catálogo, página lê a data do visitante.
    neste=[]
    for i in ordered:
        p=people[i]
        for kind,key in [('nascimento','birthDate'),('falecimento','deathDate')]:
            text,iso=parse_date(p.get(key) or '')
            if iso and len(iso)==10:
                neste.append({'d':iso[5:],'y':int(iso[:4]),'t':kind,'n':p['name'],'u':url_person(i)})
    neste.sort(key=lambda e:(e['d'],e['y'],norm(e['n'])))
    files['data/neste-dia.json']=(json.dumps({'generatedAt':lastmod,'events':neste},ensure_ascii=False,separators=(',',':'))+'\n').encode()
    neste_body=intro('Neste dia','Nascimentos e falecimentos do acervo que caem no dia de hoje, e os aniversários redondos do ano.')
    neste_body+='<p id="neste-dia-data">Carregando o calendário do acervo…</p><div id="neste-dia-lista"></div><h2>Aniversários redondos deste ano</h2><div id="neste-dia-redondos"></div>'
    neste_body+='<p class="seo-note">Só entram datas completas do catálogo público, com dia e mês conhecidos. Data aproximada ou só o ano fica de fora, para não comemorar no dia errado.</p>'
    neste_body+='''<script>
fetch('/data/neste-dia.json').then(r=>r.json()).then(data=>{
 const hoje=new Date(),mm=String(hoje.getMonth()+1).padStart(2,'0'),dd=String(hoje.getDate()).padStart(2,'0'),chave=mm+'-'+dd,ano=hoje.getFullYear();
 const meses=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
 document.getElementById('neste-dia-data').textContent='Hoje é '+hoje.getDate()+' de '+meses[hoje.getMonth()]+' de '+ano+'.';
 const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
 const linha=e=>'<li><a href="'+e.u+'">'+esc(e.n)+'</a> — '+e.t+' em '+e.y+' ('+(ano-e.y)+' anos)</li>';
 const doDia=data.events.filter(e=>e.d===chave);
 document.getElementById('neste-dia-lista').innerHTML=doDia.length?'<ul class="seo-list">'+doDia.map(linha).join('')+'</ul>':'<p>Nenhum nascimento ou falecimento do acervo cai neste dia. Volte amanhã — o calendário tem '+data.events.length+' datas completas.</p>';
 const redondos=data.events.filter(e=>(ano-e.y)>0&&(ano-e.y)%50===0).sort((a,b)=>a.y-b.y);
 document.getElementById('neste-dia-redondos').innerHTML=redondos.length?'<ul class="seo-list">'+redondos.map(linha).join('')+'</ul>':'<p>Nenhum aniversário redondo neste ano.</p>';
}).catch(()=>{document.getElementById('neste-dia-data').textContent='Não consegui carregar o calendário agora. Tente recarregar a página.'});
</script>'''
    page('neste-dia/','Neste dia','Nascimentos e falecimentos do acervo genealógico de Barbalha que caem no dia de hoje.',neste_body)
    # Dados abertos: só o catálogo já público, com licença e citação.
    dados_body=intro('Dados abertos','O catálogo público do Endogamia Barbalhense, para baixar, usar e citar.')
    dados_body+=f'<p>O arquivo abaixo é o mesmo catálogo que alimenta a Árvore e as páginas de pessoa: <strong>{len(people):,} pessoas</strong> com falecimento registrado, na versão de {lastmod}. Pessoas vivas e registros protegidos não estão nele, e o GEDCOM mestre da pesquisa continua privado — não há GEDCOM público para baixar.</p>'.replace(',','.')
    dados_body+='<p><a class="seo-button" href="/data/catalogo-publico.json" download>Baixar o catálogo público (JSON)</a></p>'
    dados_body+='<h2>Licença</h2><p>Você pode usar, copiar e redistribuir estes dados, inclusive em outro site ou pesquisa, desde que cite a fonte: <strong>Endogamia Barbalhense</strong>, com link para <a href="https://endogamiabarbalhense.com.br/">endogamiabarbalhense.com.br</a> e a data da versão que você baixou. É a licença Creative Commons Atribuição (CC BY 4.0) aplicada a este catálogo. Fotografias do acervo têm créditos próprios e não entram nesta licença.</p>'
    dados_body+=f'<h2>Como citar</h2><p>Endogamia Barbalhense. Catálogo público de pessoas falecidas de Barbalha e do Cariri, versão de {lastmod}. Disponível em https://endogamiabarbalhense.com.br/dados-abertos/. Acesso em [data da sua consulta].</p>'
    dados_body+='<h2>Uma pessoa por vez, em JSON</h2><p>Para quem programa: cada pessoa do catálogo também tem um arquivo JSON próprio, com nome, datas, lugares, pais, cônjuges e filhos já ligados às páginas deles. O endereço segue o mesmo nome da página: <code>/api/pessoas/&lt;nome-da-pessoa&gt;.json</code> — por exemplo, <a href="/api/pessoas/reinaldo-alves-de-sousa-1840.json">/api/pessoas/reinaldo-alves-de-sousa-1840.json</a>. É dado público, na mesma licença acima, refeito a cada atualização do catálogo.</p>'
    dados_body+='<p>Se você encontrar erro nos dados, me avise pela seção <a href="/#colabore">Colabore</a> — correção com fonte melhora o catálogo para todo mundo.</p>'
    page('dados-abertos/','Dados abertos','Baixe o catálogo público do Endogamia Barbalhense em JSON, com licença de uso com atribuição e como citar.',dados_body+note())
    # Sobre o autor: sem foto, só fatos já publicados no site.
    autor_body=intro('Sobre o autor','Quem pesquisa, escreve e mantém este acervo.')
    autor_body+='''
<p>Meu nome é <strong>João Sinatro de Sousa</strong>. Pesquiso genealogia desde
2006, e este projeto, o Endogamia Barbalhense, nasceu em 2021 a partir da
minha família Alves de Sousa e dos vínculos dela com as famílias de Barbalha e
do Cariri. Sou genealogista e engenheiro — as duas coisas aparecem aqui: o
cuidado com o documento e o gosto por organizar o acervo para qualquer pessoa
conseguir usar.</p>
<h2>Como eu trabalho</h2>
<p>Pesquisa antes de narrativa. Cada nome entra por um registro — batismo,
casamento, óbito, inventário, dispensa matrimonial — ou fica marcado como
dúvida até o documento aparecer. Leio o termo inteiro, não só o índice;
comparo homônimos por filiação, cônjuge, datas e lugares; e quando duas fontes
discordam, mostro a divergência em vez de escolher a mais bonita. O método está
detalhado na <a href="/metodologia.html">metodologia</a> e nas
<a href="/fontes-do-cariri/">Fontes do Cariri</a>.</p>
<h2>O que eu faço — e o que não faço</h2>
<p>Mantenho este acervo gratuito e aberto, com as pessoas falecidas do catálogo
público, e trabalho sob encomenda com
<a href="/dossies/">dossiês familiares documentados e sites de família</a>.
Não publico dados de pessoas vivas, não junto fichas por semelhança de nome e
não prometo encontrar o que o arquivo não guardou: quando a busca não dá
resultado, eu digo onde procurei.</p>
<p>Se você reconheceu um antepassado aqui, tem uma fotografia ou quer corrigir
uma ficha, fale comigo pela seção <a href="/#colabore">Colabore</a>. Correção
com fonte é o que faz este acervo crescer certo.</p>
<p><em>João Sinatro — Genealogista, engenheiro e criador do acervo Endogamia Barbalhense</em></p>
'''
    page('sobre-o-autor/','Sobre o autor','João Sinatro de Sousa, genealogista e criador do Endogamia Barbalhense: trajetória, método e limites da pesquisa.',autor_body+note())
    # Origens e linha do tempo, contados do catálogo.
    born_places={}
    for i,p in people.items():
        loc=locality_of(p.get('birthPlace'))
        if loc:born_places.setdefault(loc,[]).append(i)
    top_places=sorted(born_places.items(),key=lambda kv:(-len(kv[1]),norm(kv[0])))[:12]
    origens_body=intro('Origens e linha do tempo','De onde vieram as pessoas deste acervo, e em que séculos elas viveram.')
    origens_body+=f'<p>Conto aqui os lugares de nascimento registrados no catálogo público atualizado em {lastmod}. Nem toda ficha tem local de nascimento — são {fmt(sum(len(v) for v in born_places.values()))} de {fmt(len(people))} pessoas —, então isto é o mapa do que já documentei, não o censo de Barbalha.</p>'
    origens_body+='<h2>Onde nasceram</h2>'+bar_rows([(loc,len(ids)) for loc,ids in top_places])
    origens_body+='<ul class="seo-list">'
    for loc,ids in top_places:
        ys=[people[i]['birthYear'] for i in ids if people[i].get('birthYear')]
        period=f' · nascimentos de {min(ys)} a {max(ys)}' if ys else ''
        link=f'<a href="/lugares/{slugify(loc)}/">{esc(loc)}</a>' if loc in place_pages else esc(loc)
        origens_body+=f'<li>{link} — {len(ids)} pessoas{period}</li>'
    origens_body+='</ul>'
    origens_body+='<p>Barbalha é o centro, mas a história vem de fora: Sousa, na Paraíba, Portugal e até Briatico, na Itália, aparecem nas fichas. Cada lugar com página própria está em <a href="/lugares/">Lugares do acervo</a>.</p>'
    def decade_rows(key):
        counts=Counter()
        for p in people.values():
            y=year_of(p,key.replace('Year',''))
            if y:counts['antes de 1800' if y<1800 else f'{y//10*10}']+=1
        order=['antes de 1800']+[str(d) for d in range(1800,2030,10)]
        return [(f'década de {d}' if d!='antes de 1800' else d,counts[d]) for d in order if counts[d]]
    origens_body+='<h2>Nascimentos por década</h2><p>Ano de nascimento registrado na ficha, quando conhecido.</p>'+bar_rows(decade_rows('birthYear'))
    origens_body+='<h2>Falecimentos por década</h2><p>Ano de falecimento registrado na ficha, quando conhecido. O acervo só reúne pessoas falecidas, e as décadas recentes pesam porque é delas que sobrou mais documento — e mais memória.</p>'+bar_rows(decade_rows('deathYear'))
    origens_body+='<p>Veja também <a href="/endogamia-em-numeros/">Endogamia em números</a> e <a href="/neste-dia/">Neste dia</a>.</p>'
    page('origens/','Origens e linha do tempo','Lugares de nascimento e décadas de nascimento e falecimento das pessoas do catálogo público do Endogamia Barbalhense.',origens_body+note())
    # Novidades, RSS e seguir uma família.
    try:
        dated_posts=sorted(load_posts(base,ARTICLES,post_overrides),key=lambda p:p['date'],reverse=True)
    except Exception:
        dated_posts=[]
    nov_body=intro('Novidades do acervo','O que entrou de novo na pesquisa — e como acompanhar sem depender de rede social.')
    nov_body+=f'<p>O catálogo público foi atualizado em {lastmod}, com {fmt(len(people))} pessoas. As páginas de pessoa, sobrenome e lugar são refeitas a cada atualização do catálogo.</p>'
    if dated_posts:
        nov_body+='<h2>Artigos recentes</h2><ul class="seo-list">'+''.join(
            f'<li><a href="/{esc(p["path"])}">{esc(p["title"])}</a> · {p["date"].strftime("%d/%m/%Y")}</li>' for p in dated_posts)+'</ul>'
    nov_body+='<h2>Páginas novas do acervo</h2><ul class="seo-list">'
    for href,label in [('/origens/','Origens e linha do tempo'),('/sobre-o-autor/','Sobre o autor'),('/neste-dia/','Neste dia'),('/perguntas-frequentes/','Perguntas frequentes'),('/dados-abertos/','Dados abertos'),('/fontes-do-cariri/','Fontes do Cariri'),('/endogamia-em-numeros/','Endogamia em números')]:
        nov_body+=f'<li><a href="{href}">{label}</a></li>'
    nov_body+='</ul>'
    nov_body+='<h2>Acompanhar por RSS</h2><p>Sem cadastro e sem algoritmo: assine o <a href="/blog/rss.xml">RSS do blog Entre gerações</a> no seu leitor de feeds e receba cada artigo novo.</p>'
    nov_body+='<h2>Seguir uma família</h2><p>Para os sobrenomes com mais pessoas no acervo, gero um RSS próprio: quando uma pessoa nova daquele sobrenome entrar no catálogo, ela aparece no seu leitor. É a forma mais simples e honesta que tenho hoje — não peço seu e-mail nem prometo aviso que não consigo mandar.</p><ul class="seo-list">'
    for sn in sorted(surname_pages,key=lambda x:(-len(surname_pages[x]),norm(x))):
        nov_body+=f'<li><a href="/sobrenomes/{slugify(sn)}/">{esc(sn)}</a> ({len(surname_pages[sn])} pessoas) · <a href="/sobrenomes/{slugify(sn)}/rss.xml">RSS</a></li>'
    nov_body+='</ul>'
    page('novidades/','Novidades do acervo','Artigos e páginas recentes do Endogamia Barbalhense, RSS do blog e RSS por sobrenome para seguir uma família.',nov_body+note())
    # RSS por sobrenome: um item por pessoa do sobrenome, refeito a cada geração.
    try:
        pub=format_datetime(datetime.datetime.combine(datetime.date.fromisoformat(lastmod),datetime.time(),tzinfo=datetime.timezone.utc))
    except Exception:
        pub=''
    for sn,ids in surname_pages.items():
        items=[]
        for i in ids:
            p=people[i];url=ORIGIN+url_person(i)
            desc=years(p)+((' · '+p['birthPlace']) if p.get('birthPlace') else '')
            items.append('<item><title>'+xml_escape(p['name'])+'</title><link>'+xml_escape(url)+'</link><guid isPermaLink="true">'+xml_escape(url)+'</guid><description>'+xml_escape(desc)+'</description>'+(f'<pubDate>{pub}</pubDate>' if pub else '')+'</item>')
        feed=('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>'
              '<title>Sobrenome '+xml_escape(sn)+' — Endogamia Barbalhense</title>'
              '<link>'+ORIGIN+'/sobrenomes/'+slugify(sn)+'/</link>'
              '<description>Pessoas com o sobrenome '+xml_escape(sn)+' no catálogo público. Novas fichas aparecem aqui a cada atualização.</description>'
              '<language>pt-BR</language><atom:link href="'+ORIGIN+'/sobrenomes/'+slugify(sn)+'/rss.xml" rel="self" type="application/rss+xml"/>'
              +''.join(items)+'</channel></rss>\n')
        files['sobrenomes/'+slugify(sn)+'/rss.xml']=feed.encode()
    # Sobre o autor: sem foto, só fatos já publicados no site.
    autor_body=intro('Sobre o autor','Quem pesquisa, escreve e mantém este acervo.')
    autor_body+='''
<p>Meu nome é <strong>João Sinatro de Sousa</strong>. Pesquiso genealogia desde
2006, e este projeto, o Endogamia Barbalhense, nasceu em 2021 a partir da
minha família Alves de Sousa e dos vínculos dela com as famílias de Barbalha e
do Cariri. Sou genealogista e engenheiro — as duas coisas aparecem aqui: o
cuidado com o documento e o gosto por organizar o acervo para qualquer pessoa
conseguir usar.</p>
<h2>Como eu trabalho</h2>
<p>Pesquisa antes de narrativa. Cada nome entra por um registro — batismo,
casamento, óbito, inventário, dispensa matrimonial — ou fica marcado como
dúvida até o documento aparecer. Leio o termo inteiro, não só o índice;
comparo homônimos por filiação, cônjuge, datas e lugares; e quando duas fontes
discordam, mostro a divergência em vez de escolher a mais bonita. O método está
detalhado na <a href="/metodologia.html">metodologia</a> e nas
<a href="/fontes-do-cariri/">Fontes do Cariri</a>.</p>
<h2>O que eu faço — e o que não faço</h2>
<p>Mantenho este acervo gratuito e aberto, com as pessoas falecidas do catálogo
público, e trabalho sob encomenda com
<a href="/dossies/">dossiês familiares documentados e sites de família</a>.
Não publico dados de pessoas vivas, não junto fichas por semelhança de nome e
não prometo encontrar o que o arquivo não guardou: quando a busca não dá
resultado, eu digo onde procurei.</p>
<p>Se você reconheceu um antepassado aqui, tem uma fotografia ou quer corrigir
uma ficha, fale comigo pela seção <a href="/#colabore">Colabore</a>. Correção
com fonte é o que faz este acervo crescer certo.</p>
<p><em>João Sinatro — Genealogista, engenheiro e criador do acervo Endogamia Barbalhense</em></p>
'''
    page('sobre-o-autor/','Sobre o autor','João Sinatro de Sousa, genealogista e criador do Endogamia Barbalhense: trajetória, método e limites da pesquisa.',autor_body+note())
    # Origens e linha do tempo, contados do catálogo.
    born_places={}
    for i,p in people.items():
        loc=locality_of(p.get('birthPlace'))
        if loc:born_places.setdefault(loc,[]).append(i)
    top_places=sorted(born_places.items(),key=lambda kv:(-len(kv[1]),norm(kv[0])))[:12]
    origens_body=intro('Origens e linha do tempo','De onde vieram as pessoas deste acervo, e em que séculos elas viveram.')
    origens_body+=f'<p>Conto aqui os lugares de nascimento registrados no catálogo público atualizado em {lastmod}. Nem toda ficha tem local de nascimento — são {fmt(sum(len(v) for v in born_places.values()))} de {fmt(len(people))} pessoas —, então isto é o mapa do que já documentei, não o censo de Barbalha.</p>'
    origens_body+='<h2>Onde nasceram</h2>'+bar_rows([(loc,len(ids)) for loc,ids in top_places])
    origens_body+='<ul class="seo-list">'
    for loc,ids in top_places:
        ys=[people[i]['birthYear'] for i in ids if people[i].get('birthYear')]
        period=f' · nascimentos de {min(ys)} a {max(ys)}' if ys else ''
        link=f'<a href="/lugares/{slugify(loc)}/">{esc(loc)}</a>' if loc in place_pages else esc(loc)
        origens_body+=f'<li>{link} — {len(ids)} pessoas{period}</li>'
    origens_body+='</ul>'
    origens_body+='<p>Barbalha é o centro, mas a história vem de fora: Sousa, na Paraíba, Portugal e até Briatico, na Itália, aparecem nas fichas. Cada lugar com página própria está em <a href="/lugares/">Lugares do acervo</a>.</p>'
    def decade_rows(key):
        counts=Counter()
        for p in people.values():
            y=year_of(p,key.replace('Year',''))
            if y:counts['antes de 1800' if y<1800 else f'{y//10*10}']+=1
        order=['antes de 1800']+[str(d) for d in range(1800,2030,10)]
        return [(f'década de {d}' if d!='antes de 1800' else d,counts[d]) for d in order if counts[d]]
    origens_body+='<h2>Nascimentos por década</h2><p>Ano de nascimento registrado na ficha, quando conhecido.</p>'+bar_rows(decade_rows('birthYear'))
    origens_body+='<h2>Falecimentos por década</h2><p>Ano de falecimento registrado na ficha, quando conhecido. O acervo só reúne pessoas falecidas, e as décadas recentes pesam porque é delas que sobrou mais documento — e mais memória.</p>'+bar_rows(decade_rows('deathYear'))
    origens_body+='<p>Veja também <a href="/endogamia-em-numeros/">Endogamia em números</a> e <a href="/neste-dia/">Neste dia</a>.</p>'
    page('origens/','Origens e linha do tempo','Lugares de nascimento e décadas de nascimento e falecimento das pessoas do catálogo público do Endogamia Barbalhense.',origens_body+note())
    # Novidades, RSS e seguir uma família.
    try:
        dated_posts=sorted(load_posts(base,ARTICLES,post_overrides),key=lambda p:p['date'],reverse=True)
    except Exception:
        dated_posts=[]
    nov_body=intro('Novidades do acervo','O que entrou de novo na pesquisa — e como acompanhar sem depender de rede social.')
    nov_body+=f'<p>O catálogo público foi atualizado em {lastmod}, com {fmt(len(people))} pessoas. As páginas de pessoa, sobrenome e lugar são refeitas a cada atualização do catálogo.</p>'
    if dated_posts:
        nov_body+='<h2>Artigos recentes</h2><ul class="seo-list">'+''.join(
            f'<li><a href="/{esc(p["path"])}">{esc(p["title"])}</a> · {p["date"].strftime("%d/%m/%Y")}</li>' for p in dated_posts)+'</ul>'
    nov_body+='<h2>Páginas novas do acervo</h2><ul class="seo-list">'
    for href,label in [('/origens/','Origens e linha do tempo'),('/sobre-o-autor/','Sobre o autor'),('/neste-dia/','Neste dia'),('/perguntas-frequentes/','Perguntas frequentes'),('/dados-abertos/','Dados abertos'),('/fontes-do-cariri/','Fontes do Cariri'),('/endogamia-em-numeros/','Endogamia em números')]:
        nov_body+=f'<li><a href="{href}">{label}</a></li>'
    nov_body+='</ul>'
    nov_body+='<h2>Acompanhar por RSS</h2><p>Sem cadastro e sem algoritmo: assine o <a href="/blog/rss.xml">RSS do blog Entre gerações</a> no seu leitor de feeds e receba cada artigo novo.</p>'
    nov_body+='<h2>Seguir uma família</h2><p>Para os sobrenomes com mais pessoas no acervo, gero um RSS próprio: quando uma pessoa nova daquele sobrenome entrar no catálogo, ela aparece no seu leitor. É a forma mais simples e honesta que tenho hoje — não peço seu e-mail nem prometo aviso que não consigo mandar.</p><ul class="seo-list">'
    for sn in sorted(surname_pages,key=lambda x:(-len(surname_pages[x]),norm(x))):
        nov_body+=f'<li><a href="/sobrenomes/{slugify(sn)}/">{esc(sn)}</a> ({len(surname_pages[sn])} pessoas) · <a href="/sobrenomes/{slugify(sn)}/rss.xml">RSS</a></li>'
    nov_body+='</ul>'
    page('novidades/','Novidades do acervo','Artigos e páginas recentes do Endogamia Barbalhense, RSS do blog e RSS por sobrenome para seguir uma família.',nov_body+note())
    # RSS por sobrenome: um item por pessoa do sobrenome, refeito a cada geração.
    try:
        pub=format_datetime(datetime.datetime.combine(datetime.date.fromisoformat(lastmod),datetime.time(),tzinfo=datetime.timezone.utc))
    except Exception:
        pub=''
    for sn,ids in surname_pages.items():
        items=[]
        for i in ids:
            p=people[i];url=ORIGIN+url_person(i)
            desc=years(p)+((' · '+p['birthPlace']) if p.get('birthPlace') else '')
            items.append('<item><title>'+xml_escape(p['name'])+'</title><link>'+xml_escape(url)+'</link><guid isPermaLink="true">'+xml_escape(url)+'</guid><description>'+xml_escape(desc)+'</description>'+(f'<pubDate>{pub}</pubDate>' if pub else '')+'</item>')
        feed=('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>'
              '<title>Sobrenome '+xml_escape(sn)+' — Endogamia Barbalhense</title>'
              '<link>'+ORIGIN+'/sobrenomes/'+slugify(sn)+'/</link>'
              '<description>Pessoas com o sobrenome '+xml_escape(sn)+' no catálogo público. Novas fichas aparecem aqui a cada atualização.</description>'
              '<language>pt-BR</language><atom:link href="'+ORIGIN+'/sobrenomes/'+slugify(sn)+'/rss.xml" rel="self" type="application/rss+xml"/>'
              +''.join(items)+'</channel></rss>\n')
        files['sobrenomes/'+slugify(sn)+'/rss.xml']=feed.encode()
    page('metodologia.html','Metodologia e fontes','Conheça os critérios documentais, a proteção do acervo e a identificação de parentescos.',intro('Metodologia e fontes','Como é organizada e validada a pesquisa histórica do Endogamia Barbalhense.')+'''<h2>Fontes documentais</h2><p>Registros eclesiásticos e civis, fotografias de família, documentos históricos e relatos são pistas para a investigação. A identificação deve considerar livro, folha, data, localidade e instituição de guarda, quando conhecidos.</p><h2>Validação de vínculos</h2><p>O catálogo público deriva do GEDCOM mestre mantido pelo pesquisador. O Atlas apresenta os vínculos registrados, que podem ser corrigidos diante de novas evidências. Homônimos e grafias divergentes exigem análise cuidadosa.</p><h2>Privacidade</h2><p>A edição pública contém apenas registros com falecimento ou sepultamento registrado. Pessoas vivas, protegidas ou sem comprovação de falecimento ficam fora do catálogo e de seus vínculos públicos. O arquivo GEDCOM mestre permanece privado.</p><h2>Como citar</h2><p>Indique Endogamia Barbalhense, título da ficha ou artigo, endereço permanente e data de consulta. Sempre que possível, cite a fonte documental original.</p><h2>Fontes e números</h2><p>Detalhei os tipos de fonte e onde pesquisar na página <a href="/fontes-do-cariri/">Fontes do Cariri</a>, e o que o catálogo revela sobre casamentos entre parentes em <a href="/endogamia-em-numeros/">Endogamia em números</a>.</p><p>As dúvidas mais comuns estão nas <a href="/perguntas-frequentes/">Perguntas frequentes</a>, e o catálogo público pode ser baixado em <a href="/dados-abertos/">Dados abertos</a>.</p><h2>O selo de completude das fichas</h2><p>Cada página de pessoa mostra um selo — <strong>ficha completa</strong>, <strong>ficha parcial</strong> ou <strong>ficha em construção</strong> — contando quantos destes seis campos estão preenchidos no catálogo público: data e local de nascimento, data e local de falecimento, pai identificado e mãe identificada. Completa é 5 ou 6 campos; parcial, 3 ou 4; em construção, 0 a 2. O selo mede completude, não prova: o catálogo público ainda não traz a fonte de cada fato, e eu não vou fingir que traz. As fontes ficam na minha pesquisa e entram nas fichas conforme eu as publico; enquanto isso, o bloco “Como sei disso” de cada página diz o que a ficha tem, o que falta e onde conferir.</p><h2>Colaboração</h2><p>Envie informações, fotografias ou correções com sua procedência e autorização quando necessária.</p><p><a class="seo-button" href="/#colabore">Colabore com a pesquisa</a></p>''')
    redirect('livro/','/ramo-do-autor/');redirect('livro-2/','/ramo-do-autor/')
    redirect('arvore/','/arvore.html')
    redirect('descobrindo-nossas-raizes-trisavos-e-tios-bisavos-maternos/','/ramo-do-autor/')
    redirect('galeria/','/galeria.html')
    for slug in ('fotos-parte-01','fotos-parte-2','fotos-parte-3','fotos-parte-4','fotos-parte-5','tag/fotos-de-familia'):
        redirect(slug+'/','/galeria.html')
    for slug,i in [('josefa-alves-de-sousa','G6MD-VQH'),('reinaldo-severino-de-sousa','GDCS-D1D'),('severo-de-sousa-lima-mestre-sousa','GDLM-86C')]:
        if i in people:redirect(slug+'/',url_person(i))
    # Maria de Sousa Lima: fichas EB-13 e GDWY-F1L fundidas em GDWY-F1L.
    if 'GDWY-F1L' in people:redirect('pessoas/maria-de-sousa-lima-1914-gdwy-f1l/',url_person('GDWY-F1L'))
    # Duplicatas fundidas (auditoria e decisões de 2027-01-01): endereço antigo -> ficha principal.
    # Maria Alves de Sousa (1885) GLV4-YLQ e GLV4-G7F são gêmeas: sem redirecionamento, cada uma com sua página.
    for slug,i in [('manoel-severino-de-sousa-1949','GDCS-N72'),('maria-de-lourdes-de-sousa-1937','GDPY-YH7'),('joao-saraiva-do-monte-1871-pf18-n8k','P6FT-1D7'),('maria-alves-de-sousa-1924','EB-EXT-21379'),('jose-alves-de-sousa-1860','PZMB-KYD'),('antonio-severino-de-sousa-1965','GDKT-KDD'),('manoel-alves-de-sousa-1900','G69W-M23')]:
        if i in people:redirect('pessoas/'+slug+'/',url_person(i))
    # Fichas antigas fora do catálogo (agrupamentos e removidos): endereço
    # antigo não volta a responder como ficha; vai para a ficha certa quando
    # ela existe, senão para o índice de pessoas.
    for slug,i in [('antonio-francisco-de-magalhaes-pxh7-jky','PXH7-JKY'),('damiana-maria-da-conceicao-1857','LDNG-S3D'),('ignacia-francisca-saraiva-pxvg-46r','PXVG-46R')]:
        if i in people:redirect('pessoas/'+slug+'/',url_person(i))
    for slug in ('antonia-alves-de-carvalho-leite-p48w-553','deolindos-do-ceara','deolindos-do-crato','izabel-saraiva-da-silva-1839','maisa-macedo-sousa-2011','maria-da-gloria-alves-1891','outros-provaveis-filhos-de-lourenco-que-ainda-nao-foram-confirmados','saraivas-crateus','saraivas-da-paraiba','saraivas-da-paraiba-pzbp-rf7','saraivas-da-silva-no-nordeste','saraivas-de-barbalha','saraivas-de-baturite','saraivas-do-crato','saraivas-do-piaui','saraivas-do-rio-grande-do-norte','saraivas-exu','saraivas-itapiuna','saraivas-lavras','saraivas-missao-velha'):
        redirect('pessoas/'+slug+'/','/pessoas/')
    redirect('tag/sosa-stradonitz/','/numeracao-de-sosa-stradonitz/')
    redirect('tag/viardo/','/familias/viardo/')
    for slug,target in [('atlas','/arvore.html'),('ferramentas','/nta/'),('parentesco','/#parentesco'),('sobre','/#sobre'),('contato','/#contato'),('apoie','/#apoio-projeto'),('colabore','/#colabore'),('meu-ramo','/#meu-ramo'),('encontre-seu-ramo','/#meu-ramo')]:
        redirect(slug+'/',target)
    # Mapa slug↔ID para a Árvore e usos futuros.
    files['data/pessoas-slugs.json']=(json.dumps({i:slugs[i] for i in ordered},ensure_ascii=False,indent=1,sort_keys=True)+'\n').encode()
    # O sitemap contém apenas URLs canônicos, não redirecionamentos.
    files['sitemap.xml']=('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join('  <url><loc>'+xml_escape(ORIGIN+'/'+p)+'</loc><lastmod>'+lastmod+'</lastmod></url>\n' for p in dict.fromkeys(canon))+'</urlset>\n').encode()
    files[MANIFEST]=(json.dumps(sorted(files),ensure_ascii=False,indent=2)+'\n').encode()
    return files

def changes(db,bio_text,gallery,base=BASE,post_overrides=None):
    generated=generate(db,bio_text,gallery,(base/'seo-template.html').read_text(encoding='utf-8'),base,post_overrides)
    prior=json.loads((base/MANIFEST).read_text(encoding='utf-8')) if (base/MANIFEST).is_file() else []
    result={}
    for rel,content in generated.items():
        path=base/rel
        if not path.is_file() or path.read_bytes()!=content:result[path]=content
    # Só apaga HTML gerenciado pelo próprio gerador, identificado no manifesto anterior.
    for rel in set(prior)-set(generated):
        if re.fullmatch(r'(?:pessoas/[A-Za-z0-9-]+|(?:josefa-alves-de-sousa|reinaldo-severino-de-sousa|severo-de-sousa-lima-mestre-sousa))/index\.html|api/pessoas/[A-Za-z0-9-]+\.json',rel):
            path=base/rel
            if path.is_file():result[path]=None
    # Resíduo anterior ao manifesto: ficha em /pessoas/ ou JSON em /api/pessoas/
    # que o catálogo atual não gera não pode continuar respondendo como ficha.
    pessoas_dir=base/'pessoas'
    if pessoas_dir.is_dir():
        for child in sorted(pessoas_dir.iterdir()):
            rel='pessoas/'+child.name+'/index.html'
            if child.is_dir() and rel not in generated and (child/'index.html').is_file():
                result[child/'index.html']=('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Página transferida | Endogamia Barbalhense</title><link rel="canonical" href="'+ORIGIN+'/pessoas/"><meta http-equiv="refresh" content="0; url=/pessoas/"></head><body><p>Esta página mudou de endereço. <a href="/pessoas/">Acessar conteúdo</a>.</p></body></html>').encode()
    api_dir=base/'api'/'pessoas'
    if api_dir.is_dir():
        for child in sorted(api_dir.glob('*.json')):
            if 'api/pessoas/'+child.name not in generated:
                result[child]=None
    return result

def apply(changeset):
    for path,content in changeset.items():
        if content is None:
            path.unlink(missing_ok=True)
        else:
            path.parent.mkdir(parents=True,exist_ok=True)
            tmp=path.with_name(path.name+'.tmp');tmp.write_bytes(content);tmp.replace(path)

if __name__=='__main__':
    db=json.loads((BASE/'data/catalogo-publico.json').read_text(encoding='utf-8'))
    gallery=json.loads((BASE/'galeria/indice.json').read_text(encoding='utf-8'))
    delta=changes(db,(BASE/'biografias.md').read_text(encoding='utf-8'),gallery)
    apply(delta)
    print(f'{len(delta)} arquivos SEO atualizados.')

