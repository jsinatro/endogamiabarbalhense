"""Blog estático: lê exclusivamente textos públicos revisados em blog/posts."""
import datetime, html, re
from pathlib import Path
from email.utils import format_datetime
from urllib.parse import quote
from xml.sax.saxutils import escape as xml_escape

ORIGIN="https://endogamiabarbalhense.com.br"
CATEGORIES=("Comece por aqui","Fotografias e histórias","Pesquisa genealógica","Conceitos de genealogia","História de Barbalha")
OLD_CATEGORIES={
 "homonimos-na-genealogia-desafios-e-dicas-para-identificacao-precisa/":"Pesquisa genealógica",
 "endogamia-significado-historia-e-implicacoes-geneticas/":"Conceitos de genealogia",
 "numeracao-de-sosa-stradonitz/":"Pesquisa genealógica",
 "genealogia-explorando-as-raizes-e-historias-familiares/":"Comece por aqui",
}
def esc(s):return html.escape(str(s),quote=True)
def inline(text):
    # Texto escapado e links internos ou HTTPS; nenhum HTML arbitrário.
    out=[];last=0
    for m in re.finditer(r'\[([^\]\n]+)\]\((/[^\s)]*|https://[^\s)]+)\)',text):
        out.append(esc(text[last:m.start()]))
        href=m[2]
        if href.startswith('//') or '\\' in href:out.append(esc(m[0]))
        else:out.append(f'<a href="{esc(href)}">{esc(m[1])}</a>')
        last=m.end()
    out.append(esc(text[last:]))
    return ''.join(out)
def markdown(text):
    out=[]
    for block in re.split(r'\n\s*\n',text.strip()):
        block=block.strip()
        if not block:continue
        if block.startswith('## '):out.append('<h2>'+inline(block[3:].strip())+'</h2>')
        elif all(line.startswith('- ') for line in block.splitlines()):out.append('<ul>'+''.join('<li>'+inline(line[2:])+'</li>' for line in block.splitlines())+'</ul>')
        else:out.append('<p>'+inline(' '.join(block.splitlines()))+'</p>')
    return ''.join(out)
def load_posts(base,existing,overrides=None):
    posts=[]
    directory=Path(base)/'blog/posts'
    sources={p.name:p.read_text(encoding='utf-8-sig') for p in directory.glob('*.md')}
    sources.update(overrides or {})
    for filename,text in sorted(sources.items()):
        path=Path(filename)
        if path.name!=filename or path.suffix!='.md':raise ValueError('Arquivo de artigo inválido.')
        if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*',path.stem):raise ValueError('Nome de artigo inválido: '+path.name)
        if not text.startswith('---\n') or '\n---\n' not in text[4:]:raise ValueError('Cabeçalho ausente: '+path.name)
        meta,body=text[4:].split('\n---\n',1)
        fields={}
        for line in meta.splitlines():
            key,sep,val=line.partition(':')
            if not sep or key in fields:raise ValueError('Metadados inválidos: '+path.name)
            fields[key]=val.strip()
        if not all(fields.get(k) for k in ('title','description','category','date')) or fields['category'] not in CATEGORIES or not body.strip():raise ValueError('Artigo incompleto: '+path.name)
        date=datetime.date.fromisoformat(fields['date'])
        image=fields.get('image','')
        if image and (not re.fullmatch(r'/galeria/[A-Za-z0-9._/-]+\.(?:webp|png|jpe?g)',image,re.I) or '..' in image or not fields.get('alt') or not fields.get('credit')):raise ValueError('Imagem requer caminho do acervo, texto alternativo e crédito: '+path.name)
        url='blog/'+path.stem+'/'
        if url in existing:raise ValueError('URL duplicada: '+url)
        posts.append(dict(path=url,title=fields['title'],description=fields['description'],category=fields['category'],date=date,content=markdown(body),image=image,alt=fields.get('alt',''),credit=fields.get('credit',''),caption=fields.get('caption','')))
    return posts
def date_label(date):
    return date.strftime('%d/%m/%Y') if date else 'Do acervo'
def meta(p):
    return '<span class="blog-category">'+esc(p['category'])+'</span><span class="blog-date">'+esc(date_label(p['date']))+'</span><span class="blog-author">por João Sinatro</span>'
def figure(p,featured=False):
    if not p.get('image'):return ''
    cls='blog-feature-photo' if featured else 'blog-article-photo'
    return f'<figure class="{cls}"><img src="{esc(p["image"])}" alt="{esc(p["alt"])}" decoding="async"><figcaption>{esc(p["caption"])} <span>Crédito: {esc(p["credit"])}</span></figcaption></figure>'
def card(p):
    return f'<article class="blog-card" data-blog-card data-category="{esc(p["category"])}"><div class="blog-card-meta">{meta(p)}</div><h2><a href="/{esc(p["path"])}">{esc(p["title"])}</a></h2><p>{esc(p["description"])}</p><a class="blog-read" href="/{esc(p["path"])}" aria-label="Ler: {esc(p["title"])}">Leia o artigo <span aria-hidden="true">→</span></a></article>'
def render_blog(articles,base,page,files,overrides=None):
    old=[dict(path=path,title=t,description=d,category=OLD_CATEGORIES.get(path,'Pesquisa genealógica'),date=None,content=c,image='') for path,(t,d,c) in articles.items()]
    new=load_posts(base,articles,overrides)
    # Date descending, with a photograph prioritized only among posts of equal date.
    posts=sorted(new,key=lambda p:(p['date'],bool(p.get('image')),p['path']),reverse=True)+old
    if not posts:return
    feature=posts[0];other=posts[1:]
    categories=[c for c in CATEGORIES if any(p['category']==c for p in posts)]
    filters='<div class="blog-controls" hidden><label for="blog-search">Buscar artigos</label><input type="search" id="blog-search" placeholder="Título, assunto ou palavra-chave" autocomplete="off"><div class="blog-filter" role="group" aria-label="Filtrar por assunto"><button type="button" data-blog-filter="" aria-pressed="true">Todos</button>'+''.join(f'<button type="button" data-blog-filter="{esc(c)}" aria-pressed="false">{esc(c)}</button>' for c in categories)+'</div><p class="blog-count" role="status"></p></div>'
    body='<div class="blog-masthead"><p class="blog-kicker">Endogamia Barbalhense · Caderno de histórias</p><h1>Entre gerações</h1><p class="blog-lede">Histórias de família, fotografias, descobertas e caminhos para conhecer nossas origens em Barbalha e no Cariri.</p><a class="blog-rss" href="/blog/rss.xml">Acompanhar por RSS</a></div>'+filters
    body+=f'<article class="blog-feature" data-blog-card data-category="{esc(feature["category"])}">{figure(feature,True)}<div class="blog-feature-copy"><p class="blog-kicker">Em destaque</p><div class="blog-card-meta">{meta(feature)}</div><h2><a href="/{esc(feature["path"])}">{esc(feature["title"])}</a></h2><p>{esc(feature["description"])}</p><a class="blog-read" href="/{esc(feature["path"])}">Leia a história <span aria-hidden="true">→</span></a></div></article>'
    body+='<div class="blog-section-heading"><h2>Mais histórias e descobertas</h2><span>Do acervo à pesquisa de hoje</span></div><div class="blog-grid">'+''.join(card(p) for p in other)+'</div><p class="blog-empty" hidden>Nenhum artigo encontrado. Experimente outra palavra ou categoria.</p><aside class="blog-invitation"><h2>Tem uma história para contar?</h2><p>Uma fotografia, um documento ou uma lembrança pode abrir novos caminhos para a pesquisa.</p><a class="blog-read" href="/#colabore">Contribua com o projeto →</a></aside>'
    for p in old+new:
        related=[x for x in posts if x['path']!=p['path']][:2]
        share=f'<div class="blog-share"><button type="button" data-blog-share>Compartilhar artigo</button><a href="https://wa.me/?text={quote(p["title"]+" "+ORIGIN+"/"+p["path"],safe="")}" target="_blank" rel="noopener noreferrer">WhatsApp</a><button type="button" data-blog-copy>Copiar link</button><span role="status" data-blog-feedback></span></div>'
        article='<div class="blog-article"><a class="blog-back" href="/blog/">← Voltar ao blog</a><div class="blog-card-meta">'+meta(p)+'</div><h1>'+esc(p['title'])+'</h1><p class="blog-lede">'+esc(p['description'])+'</p>'+share+figure(p)+'<div class="blog-prose">'+p['content']+'</div><div class="blog-article-end"><p>Se a sua família ainda não está aqui, posso pesquisar para você: <a href="/dossies/">conheça os dossiês familiares</a>.</p><p>Conheça também o <a href="/livro-2/">árvore de ascendência</a> e a <a href="/metodologia.html">metodologia da pesquisa</a>.</p>'+share+'</div><h2 class="blog-related-title">Continue a leitura</h2><div class="blog-grid">'+''.join(card(x) for x in related)+'</div></div>'
        page(p['path'],p['title'],p['description'],article,blog='article',image=p.get('image',''))
    page('blog/','Entre gerações · Blog','Histórias de família, fotografias, descobertas e genealogia de Barbalha e do Cariri.',body,blog='index')
    items=[]
    for p in posts:
        url=ORIGIN+'/'+p['path']; pub=''
        if p['date']:pub='<pubDate>'+format_datetime(datetime.datetime.combine(p['date'],datetime.time(),tzinfo=datetime.timezone.utc))+'</pubDate>'
        items.append('<item><title>'+xml_escape(p['title'])+'</title><link>'+xml_escape(url)+'</link><guid isPermaLink="true">'+xml_escape(url)+'</guid><description>'+xml_escape(p['description'])+'</description>'+pub+'</item>')
    files['blog/rss.xml']=('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Entre gerações — Endogamia Barbalhense</title><link>'+ORIGIN+'/blog/</link><description>Histórias de família e genealogia de Barbalha e do Cariri.</description><language>pt-BR</language><atom:link href="'+ORIGIN+'/blog/rss.xml" rel="self" type="application/rss+xml"/>'+''.join(items)+'</channel></rss>\n').encode()
